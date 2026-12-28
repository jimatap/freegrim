import type {
  FaceDetector as MpFaceDetector,
  FilesetResolver,
  ImageSegmenter as MpImageSegmenter,
} from '@mediapipe/tasks-vision';
import type { FaceDetector as TfFaceDetector } from '@tensorflow-models/face-detection';
import type { BodySegmenter as TfBodySegmenter } from '@tensorflow-models/body-segmentation';
import type { Track, TrackProcessor, VideoProcessorOptions } from 'livekit-client';

export interface VideoEffectsConfig {
  autoFrame: boolean;
  backgroundBlur: boolean;
}

export type VideoEffectsStatus = 'idle' | 'loading' | 'active' | 'error';

export interface VideoEffectsState {
  status: VideoEffectsStatus;
  error: string | null;
}

const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';
const SEGMENTER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';
const TFJS_WASM_CDN_URL =
  'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-wasm@4.22.0/dist/';

const OUTPUT_WIDTH = 480;
const OUTPUT_HEIGHT = 360;
const DETECT_WIDTH = 320;
const DETECT_HEIGHT = 240;
const TARGET_FPS = 20;
const FRAME_INTERVAL_MS = Math.round(1000 / TARGET_FPS);
const FACE_DETECT_INTERVAL_MS = 100; // 10 Hz
const TF_FACE_DETECT_INTERVAL_MS = 160; // ~6 Hz on pure WASM
const NO_FACE_RESET_MS = 3500;
const REFRAME_DELAY_MS = 450; // Wait ~0.45s before gliding to a new position
const LERP_FACTOR = 0.06; // Gentle, calm glide at 20 fps
const DEADZONE_RATIO = 0.045; // Ignore small talking/nodding movements
const FACE_HEIGHT_MULTIPLIER = 2.05; // Comfortable head + shoulders framing
const MIN_CROP_HEIGHT_RATIO = 0.46; // Max ~2.15x zoom

type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;

// Cached MediaPipe singletons (used when WebGL is available)
let visionModulePromise: Promise<typeof import('@mediapipe/tasks-vision')> | null = null;
let filesetPromise: Promise<VisionFileset> | null = null;
let mpFaceDetectorPromise: Promise<MpFaceDetector> | null = null;
let mpSegmenterPromise: Promise<MpImageSegmenter> | null = null;

// Cached TensorFlow.js WASM singletons (pure-CPU fallback when WebGL is unavailable)
let tfWasmReadyPromise: Promise<void> | null = null;
let tfFaceDetectorPromise: Promise<TfFaceDetector> | null = null;
let tfSegmenterPromise: Promise<TfBodySegmenter> | null = null;

// MediaPipe VIDEO mode requires strictly increasing integer timestamps per model instance.
let lastFaceTimestampMs = 0;
let lastSegTimestampMs = 0;

function nextFaceTimestamp(): number {
  const now = Math.floor(performance.now());
  lastFaceTimestampMs = now > lastFaceTimestampMs ? now : lastFaceTimestampMs + 1;
  return lastFaceTimestampMs;
}

function nextSegTimestamp(): number {
  const now = Math.floor(performance.now());
  lastSegTimestampMs = now > lastSegTimestampMs ? now : lastSegTimestampMs + 1;
  return lastSegTimestampMs;
}

function createWebGLCanvas(): HTMLCanvasElement | null {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    return gl ? canvas : null;
  } catch {
    return null;
  }
}

function isWebGLAvailable(): boolean {
  return createWebGLCanvas() !== null;
}

function getVisionModule(): Promise<typeof import('@mediapipe/tasks-vision')> {
  if (!visionModulePromise) {
    visionModulePromise = import('@mediapipe/tasks-vision').catch((err) => {
      visionModulePromise = null;
      throw err;
    });
  }
  return visionModulePromise;
}

function getVisionFileset(): Promise<VisionFileset> {
  if (!filesetPromise) {
    filesetPromise = (async () => {
      const { FilesetResolver } = await getVisionModule();
      return FilesetResolver.forVisionTasks();
    })().catch((err) => {
      console.warn('[VideoEffects] Failed to initialize MediaPipe WASM fileset:', err);
      filesetPromise = null;
      throw err;
    });
  }
  return filesetPromise;
}

async function getMpFaceDetector(): Promise<MpFaceDetector> {
  if (!mpFaceDetectorPromise) {
    mpFaceDetectorPromise = (async () => {
      const glCanvas = createWebGLCanvas();
      if (!glCanvas) {
        throw new Error('WebGL unavailable');
      }
      const [{ FaceDetector }, vision] = await Promise.all([
        getVisionModule(),
        getVisionFileset(),
      ]);
      return await FaceDetector.createFromOptions(vision, {
        canvas: glCanvas,
        baseOptions: {
          modelAssetPath: FACE_MODEL_URL,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        minDetectionConfidence: 0.4,
      });
    })().catch((err) => {
      mpFaceDetectorPromise = null;
      throw err;
    });
  }
  return mpFaceDetectorPromise;
}

async function getMpImageSegmenter(): Promise<MpImageSegmenter> {
  if (!mpSegmenterPromise) {
    mpSegmenterPromise = (async () => {
      const glCanvas = createWebGLCanvas();
      if (!glCanvas) {
        throw new Error('WebGL unavailable');
      }
      const [{ ImageSegmenter }, vision] = await Promise.all([
        getVisionModule(),
        getVisionFileset(),
      ]);
      return await ImageSegmenter.createFromOptions(vision, {
        canvas: glCanvas,
        baseOptions: {
          modelAssetPath: SEGMENTER_MODEL_URL,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      });
    })().catch((err) => {
      mpSegmenterPromise = null;
      throw err;
    });
  }
  return mpSegmenterPromise;
}

function ensureTfWasmReady(): Promise<void> {
  if (!tfWasmReadyPromise) {
    tfWasmReadyPromise = (async () => {
      const [tf, wasmBackend] = await Promise.all([
        import('@tensorflow/tfjs-core'),
        import('@tensorflow/tfjs-backend-wasm'),
        import('@tensorflow/tfjs-converter'),
      ]);
      wasmBackend.setWasmPaths(TFJS_WASM_CDN_URL);
      await tf.setBackend('wasm');
      await tf.ready();
    })().catch((err) => {
      console.warn('[VideoEffects] Failed to initialize TFJS WASM backend:', err);
      tfWasmReadyPromise = null;
      throw err;
    });
  }
  return tfWasmReadyPromise;
}

async function getTfFaceDetector(): Promise<TfFaceDetector> {
  if (!tfFaceDetectorPromise) {
    tfFaceDetectorPromise = (async () => {
      await ensureTfWasmReady();
      const faceDetection = await import('@tensorflow-models/face-detection');
      return await faceDetection.createDetector(
        faceDetection.SupportedModels.MediaPipeFaceDetector,
        {
          runtime: 'tfjs',
          modelType: 'short',
          maxFaces: 2,
        }
      );
    })().catch((err) => {
      console.warn('[VideoEffects] Failed to initialize TFJS FaceDetector:', err);
      tfFaceDetectorPromise = null;
      throw err;
    });
  }
  return tfFaceDetectorPromise;
}

async function getTfBodySegmenter(): Promise<TfBodySegmenter> {
  if (!tfSegmenterPromise) {
    tfSegmenterPromise = (async () => {
      await ensureTfWasmReady();
      const bodySegmentation = await import('@tensorflow-models/body-segmentation');
      return await bodySegmentation.createSegmenter(
        bodySegmentation.SupportedModels.MediaPipeSelfieSegmentation,
        {
          runtime: 'tfjs',
          modelType: 'landscape',
        }
      );
    })().catch((err) => {
      console.warn('[VideoEffects] Failed to initialize TFJS BodySegmenter:', err);
      tfSegmenterPromise = null;
      throw err;
    });
  }
  return tfSegmenterPromise;
}

interface CropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Unified LiveKit TrackProcessor that provides:
 * 1. Face detection + smooth auto-framing (center and zoom on the primary face)
 * 2. Background blur using selfie segmentation (no virtual backgrounds)
 *
 * Uses MediaPipe Tasks Vision when WebGL is available, and automatically falls back
 * to pure-CPU TensorFlow.js WASM when WebGL is disabled in the browser.
 */
export class VideoEffectsProcessor
  implements TrackProcessor<Track.Kind.Video, VideoProcessorOptions>
{
  name = 'grimcircle-video-effects';
  processedTrack?: MediaStreamTrack;

  private config: VideoEffectsConfig;
  private videoEl: HTMLVideoElement | null = null;
  private outputCanvas: HTMLCanvasElement | null = null;
  private outputCtx: CanvasRenderingContext2D | null = null;
  private detectCanvas: HTMLCanvasElement | null = null;
  private detectCtx: CanvasRenderingContext2D | null = null;
  private cropCanvas: HTMLCanvasElement | null = null;
  private cropCtx: CanvasRenderingContext2D | null = null;
  private blurCanvas: HTMLCanvasElement | null = null;
  private blurCtx: CanvasRenderingContext2D | null = null;
  private fgCanvas: HTMLCanvasElement | null = null;
  private fgCtx: CanvasRenderingContext2D | null = null;
  private maskCanvas: HTMLCanvasElement | null = null;
  private maskCtx: CanvasRenderingContext2D | null = null;
  private maskImageData: ImageData | null = null;

  private timerId: number | null = null;
  private destroyed = false;
  private useTfFallback = false;

  // MediaPipe engines
  private mpFaceDetector: MpFaceDetector | null = null;
  private mpSegmenter: MpImageSegmenter | null = null;

  // TensorFlow.js WASM fallback engines
  private tfFaceDetector: TfFaceDetector | null = null;
  private tfSegmenter: TfBodySegmenter | null = null;
  private tfFaceBusy = false;
  private tfSegBusy = false;
  private hasTfMask = false;

  private loadingFace = false;
  private loadingSeg = false;
  private lastError: string | null = null;
  private onStateChange?: (state: VideoEffectsState) => void;

  private currentBox: CropBox | null = null;
  private targetBox: CropBox | null = null;
  private pendingMoveSince: number | null = null;
  private lastFaceCheckAt = 0;
  private lastFaceSeenAt = 0;

  constructor(
    initialConfig: VideoEffectsConfig,
    onStateChange?: (state: VideoEffectsState) => void
  ) {
    this.config = { ...initialConfig };
    this.onStateChange = onStateChange;
    this.useTfFallback = !isWebGLAvailable();
  }

  private emitState(): void {
    if (!this.onStateChange || this.destroyed) return;
    const needsFace = this.config.autoFrame;
    const needsBlur = this.config.backgroundBlur;
    if (!needsFace && !needsBlur) {
      this.onStateChange({ status: 'idle', error: null });
      return;
    }
    if (this.loadingFace || this.loadingSeg) {
      this.onStateChange({ status: 'loading', error: null });
      return;
    }
    const faceReady = !needsFace || Boolean(this.mpFaceDetector || this.tfFaceDetector);
    const blurReady = !needsBlur || Boolean(this.mpSegmenter || this.tfSegmenter);
    if (faceReady && blurReady) {
      this.onStateChange({ status: 'active', error: null });
    } else if (this.lastError) {
      this.onStateChange({ status: 'error', error: this.lastError });
    }
  }

  updateConfig(nextConfig: VideoEffectsConfig): void {
    this.config = { ...nextConfig };
    this.lastError = null;
    if (!nextConfig.backgroundBlur) {
      this.hasTfMask = false;
    }
    this.ensureModelsLoaded();
    this.emitState();
  }

  async init(opts: VideoProcessorOptions): Promise<void> {
    this.destroyed = false;
    this.setupCanvases();
    await this.attachSourceTrack(opts.track);
    this.ensureModelsLoaded();

    if (this.outputCanvas) {
      const stream = this.outputCanvas.captureStream(TARGET_FPS);
      this.processedTrack = stream.getVideoTracks()[0];
    }

    this.startLoop();
  }

  async restart(opts: VideoProcessorOptions): Promise<void> {
    this.currentBox = null;
    this.targetBox = null;
    this.pendingMoveSince = null;
    this.hasTfMask = false;
    await this.attachSourceTrack(opts.track);
    this.ensureModelsLoaded();
    if (!this.processedTrack && this.outputCanvas) {
      const stream = this.outputCanvas.captureStream(TARGET_FPS);
      this.processedTrack = stream.getVideoTracks()[0];
    }
    this.startLoop();
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.videoEl) {
      this.videoEl.pause();
      this.videoEl.srcObject = null;
      this.videoEl = null;
    }
    if (this.processedTrack) {
      this.processedTrack.stop();
      this.processedTrack = undefined;
    }
    this.outputCanvas = null;
    this.outputCtx = null;
    this.detectCanvas = null;
    this.detectCtx = null;
    this.cropCanvas = null;
    this.cropCtx = null;
    this.blurCanvas = null;
    this.blurCtx = null;
    this.fgCanvas = null;
    this.fgCtx = null;
    this.maskCanvas = null;
    this.maskCtx = null;
    this.maskImageData = null;
    this.currentBox = null;
    this.targetBox = null;
    this.pendingMoveSince = null;
    this.hasTfMask = false;
  }

  private setupCanvases(): void {
    if (!this.outputCanvas) {
      this.outputCanvas = document.createElement('canvas');
      this.outputCanvas.width = OUTPUT_WIDTH;
      this.outputCanvas.height = OUTPUT_HEIGHT;
      this.outputCtx = this.outputCanvas.getContext('2d', { alpha: false });
    }
    if (!this.detectCanvas) {
      this.detectCanvas = document.createElement('canvas');
      this.detectCanvas.width = DETECT_WIDTH;
      this.detectCanvas.height = DETECT_HEIGHT;
      this.detectCtx = this.detectCanvas.getContext('2d', {
        alpha: false,
        willReadFrequently: true,
      });
    }
    if (!this.cropCanvas) {
      this.cropCanvas = document.createElement('canvas');
      this.cropCanvas.width = OUTPUT_WIDTH;
      this.cropCanvas.height = OUTPUT_HEIGHT;
      this.cropCtx = this.cropCanvas.getContext('2d', {
        alpha: false,
        willReadFrequently: true,
      });
    }
    if (!this.blurCanvas) {
      this.blurCanvas = document.createElement('canvas');
      this.blurCanvas.width = Math.round(OUTPUT_WIDTH / 3);
      this.blurCanvas.height = Math.round(OUTPUT_HEIGHT / 3);
      this.blurCtx = this.blurCanvas.getContext('2d', { alpha: false });
    }
    if (!this.fgCanvas) {
      this.fgCanvas = document.createElement('canvas');
      this.fgCanvas.width = OUTPUT_WIDTH;
      this.fgCanvas.height = OUTPUT_HEIGHT;
      this.fgCtx = this.fgCanvas.getContext('2d');
    }
    if (!this.maskCanvas) {
      this.maskCanvas = document.createElement('canvas');
      this.maskCanvas.width = 256;
      this.maskCanvas.height = 256;
      this.maskCtx = this.maskCanvas.getContext('2d');
    }
  }

  private async attachSourceTrack(track: MediaStreamTrack): Promise<void> {
    if (!this.videoEl) {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      this.videoEl = video;
    }
    this.videoEl.srcObject = new MediaStream([track]);
    try {
      await this.videoEl.play();
    } catch {
      // Autoplay can reject before metadata loads; the render loop checks readyState.
    }
  }

  private ensureModelsLoaded(): void {
    const hasFace = Boolean(this.mpFaceDetector || this.tfFaceDetector);
    if (this.config.autoFrame && !hasFace && !this.loadingFace) {
      this.loadingFace = true;
      this.emitState();
      const loadFace = this.useTfFallback
        ? getTfFaceDetector().then((det) => {
            if (!this.destroyed) this.tfFaceDetector = det;
          })
        : getMpFaceDetector()
            .then((det) => {
              if (!this.destroyed) this.mpFaceDetector = det;
            })
            .catch(async () => {
              // Automatically fall back to pure-WASM TFJS if MediaPipe fails.
              this.useTfFallback = true;
              const det = await getTfFaceDetector();
              if (!this.destroyed) this.tfFaceDetector = det;
            });

      void loadFace
        .catch((err) => {
          if (!this.destroyed) {
            this.lastError = err instanceof Error ? err.message : 'Face detector failed to load';
          }
        })
        .finally(() => {
          this.loadingFace = false;
          this.emitState();
        });
    }

    const hasSeg = Boolean(this.mpSegmenter || this.tfSegmenter);
    if (this.config.backgroundBlur && !hasSeg && !this.loadingSeg) {
      this.loadingSeg = true;
      this.emitState();
      const loadSeg = this.useTfFallback
        ? getTfBodySegmenter().then((seg) => {
            if (!this.destroyed) this.tfSegmenter = seg;
          })
        : getMpImageSegmenter()
            .then((seg) => {
              if (!this.destroyed) this.mpSegmenter = seg;
            })
            .catch(async () => {
              this.useTfFallback = true;
              const seg = await getTfBodySegmenter();
              if (!this.destroyed) this.tfSegmenter = seg;
            });

      void loadSeg
        .catch((err) => {
          if (!this.destroyed) {
            this.lastError = err instanceof Error ? err.message : 'Background blur failed to load';
          }
        })
        .finally(() => {
          this.loadingSeg = false;
          this.emitState();
        });
    }
  }

  private startLoop(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
    }
    // Use setInterval instead of requestAnimationFrame so the camera track stays alive
    // when the user switches browser tabs during a game.
    this.timerId = window.setInterval(() => {
      this.renderFrame();
    }, FRAME_INTERVAL_MS);
  }

  private fullFrameBox(srcW: number, srcH: number): CropBox {
    const outAspect = OUTPUT_WIDTH / OUTPUT_HEIGHT;
    const srcAspect = srcW / srcH;
    if (srcAspect > outAspect) {
      const w = srcH * outAspect;
      return { x: (srcW - w) / 2, y: 0, w, h: srcH };
    }
    const h = srcW / outAspect;
    return { x: 0, y: (srcH - h) / 2, w: srcW, h };
  }

  private applyDetectedFaceBox(
    originX: number,
    originY: number,
    width: number,
    height: number,
    srcW: number,
    srcH: number,
    now: number
  ): void {
    if (width <= 0 || height <= 0) return;
    this.lastFaceSeenAt = now;
    const scaleX = srcW / DETECT_WIDTH;
    const scaleY = srcH / DETECT_HEIGHT;
    const bb = {
      originX: originX * scaleX,
      originY: originY * scaleY,
      width: width * scaleX,
      height: height * scaleY,
    };
    const outAspect = OUTPUT_WIDTH / OUTPUT_HEIGHT;

    // Size crop box tightly around the face so it fills circular seat tokens well.
    let cropH = bb.height * FACE_HEIGHT_MULTIPLIER;
    cropH = Math.max(srcH * MIN_CROP_HEIGHT_RATIO, Math.min(srcH, cropH));
    let cropW = cropH * outAspect;
    if (cropW > srcW) {
      cropW = srcW;
      cropH = cropW / outAspect;
    }

    const faceCenterX = bb.originX + bb.width / 2;
    // Shift slightly above geometric face center to preserve headroom for hair.
    const faceCenterY = bb.originY + bb.height * 0.42;

    const nextX = Math.max(0, Math.min(srcW - cropW, faceCenterX - cropW / 2));
    const nextY = Math.max(0, Math.min(srcH - cropH, faceCenterY - cropH / 2));

    const candidate: CropBox = { x: nextX, y: nextY, w: cropW, h: cropH };

    // On initial face lock, commit right away so framing starts promptly.
    if (!this.targetBox) {
      this.targetBox = candidate;
      this.pendingMoveSince = null;
      return;
    }

    // Deadzone ignores small head movements while talking or nodding.
    const movedOutsideDeadzone =
      Math.abs(candidate.x - this.targetBox.x) > srcW * DEADZONE_RATIO ||
      Math.abs(candidate.y - this.targetBox.y) > srcH * DEADZONE_RATIO ||
      Math.abs(candidate.w - this.targetBox.w) > srcW * DEADZONE_RATIO;

    if (!movedOutsideDeadzone) {
      this.pendingMoveSince = null;
      return;
    }

    // Wait a brief moment before reframing so quick glances or gestures don't shift the camera.
    if (this.pendingMoveSince === null) {
      this.pendingMoveSince = now;
      return;
    }
    if (now - this.pendingMoveSince >= REFRAME_DELAY_MS) {
      this.targetBox = candidate;
    }
  }

  private updateFaceFraming(video: HTMLVideoElement, srcW: number, srcH: number, now: number): CropBox {
    const fallback = this.fullFrameBox(srcW, srcH);

    if (!this.config.autoFrame) {
      this.targetBox = fallback;
    } else if (
      this.mpFaceDetector &&
      this.detectCanvas &&
      this.detectCtx &&
      now - this.lastFaceCheckAt >= FACE_DETECT_INTERVAL_MS
    ) {
      this.lastFaceCheckAt = now;
      try {
        this.detectCtx.drawImage(video, 0, 0, DETECT_WIDTH, DETECT_HEIGHT);
        const result = this.mpFaceDetector.detectForVideo(this.detectCanvas, nextFaceTimestamp());
        const detections = result.detections;
        if (detections && detections.length > 0) {
          let primary = detections[0];
          let maxArea = 0;
          for (const d of detections) {
            const bb = d.boundingBox;
            if (!bb) continue;
            const area = bb.width * bb.height;
            if (area > maxArea) {
              maxArea = area;
              primary = d;
            }
          }
          const rawBb = primary.boundingBox;
          if (rawBb) {
            this.applyDetectedFaceBox(
              rawBb.originX,
              rawBb.originY,
              rawBb.width,
              rawBb.height,
              srcW,
              srcH,
              now
            );
          }
        } else if (now - this.lastFaceSeenAt > NO_FACE_RESET_MS) {
          this.targetBox = fallback;
        }
      } catch (err) {
        console.warn('[VideoEffects] MediaPipe face detection failed, switching to WASM fallback:', err);
        this.mpFaceDetector = null;
        this.useTfFallback = true;
        this.ensureModelsLoaded();
      }
    } else if (
      this.tfFaceDetector &&
      this.detectCanvas &&
      this.detectCtx &&
      !this.tfFaceBusy &&
      now - this.lastFaceCheckAt >= TF_FACE_DETECT_INTERVAL_MS
    ) {
      this.lastFaceCheckAt = now;
      this.tfFaceBusy = true;
      this.detectCtx.drawImage(video, 0, 0, DETECT_WIDTH, DETECT_HEIGHT);
      const detector = this.tfFaceDetector;
      const detectCanvas = this.detectCanvas;
      void detector
        .estimateFaces(detectCanvas, { flipHorizontal: false })
        .then((faces) => {
          if (this.destroyed || !this.config.autoFrame) return;
          if (faces && faces.length > 0) {
            let primary = faces[0];
            let maxArea = 0;
            for (const f of faces) {
              const area = f.box.width * f.box.height;
              if (area > maxArea) {
                maxArea = area;
                primary = f;
              }
            }
            this.applyDetectedFaceBox(
              primary.box.xMin,
              primary.box.yMin,
              primary.box.width,
              primary.box.height,
              srcW,
              srcH,
              performance.now()
            );
          } else if (performance.now() - this.lastFaceSeenAt > NO_FACE_RESET_MS) {
            this.targetBox = this.fullFrameBox(srcW, srcH);
          }
        })
        .catch((err) => {
          console.warn('[VideoEffects] TFJS face detection frame error:', err);
        })
        .finally(() => {
          this.tfFaceBusy = false;
        });
    }

    const goal = this.targetBox ?? fallback;
    if (!this.currentBox) {
      this.currentBox = { ...goal };
    } else {
      this.currentBox = {
        x: this.currentBox.x + (goal.x - this.currentBox.x) * LERP_FACTOR,
        y: this.currentBox.y + (goal.y - this.currentBox.y) * LERP_FACTOR,
        w: this.currentBox.w + (goal.w - this.currentBox.w) * LERP_FACTOR,
        h: this.currentBox.h + (goal.h - this.currentBox.h) * LERP_FACTOR,
      };
    }

    return this.currentBox;
  }

  private compositeBlurWithCurrentMask(): boolean {
    if (
      !this.cropCanvas ||
      !this.outputCtx ||
      !this.blurCanvas ||
      !this.blurCtx ||
      !this.fgCanvas ||
      !this.fgCtx ||
      !this.maskCanvas
    ) {
      return false;
    }

    // 1. Draw downscaled blurred background onto outputCanvas.
    this.blurCtx.save();
    this.blurCtx.filter = 'blur(4px)';
    this.blurCtx.drawImage(
      this.cropCanvas,
      0,
      0,
      this.blurCanvas.width,
      this.blurCanvas.height
    );
    this.blurCtx.restore();

    this.outputCtx.drawImage(this.blurCanvas, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);

    // 2. Mask sharp foreground onto fgCanvas.
    this.fgCtx.clearRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
    this.fgCtx.save();
    this.fgCtx.globalCompositeOperation = 'source-over';
    this.fgCtx.filter = 'blur(1.5px)';
    this.fgCtx.drawImage(this.maskCanvas, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
    this.fgCtx.filter = 'none';
    this.fgCtx.globalCompositeOperation = 'source-in';
    this.fgCtx.drawImage(this.cropCanvas, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
    this.fgCtx.restore();

    // 3. Composite sharp person over blurred background.
    this.outputCtx.drawImage(this.fgCanvas, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
    return true;
  }

  private writeAlphaMaskFromScores(scores: Float32Array, maskW: number, maskH: number): void {
    if (!this.maskCanvas || !this.maskCtx) return;
    if (this.maskCanvas.width !== maskW || this.maskCanvas.height !== maskH) {
      this.maskCanvas.width = maskW;
      this.maskCanvas.height = maskH;
      this.maskImageData = null;
    }
    if (!this.maskImageData) {
      this.maskImageData = this.maskCtx.createImageData(maskW, maskH);
    }
    const data = this.maskImageData.data;
    const total = maskW * maskH;
    for (let i = 0; i < total; i++) {
      const alpha = Math.round(smoothstep(0.32, 0.68, scores[i]) * 255);
      const offset = i * 4;
      data[offset] = 255;
      data[offset + 1] = 255;
      data[offset + 2] = 255;
      data[offset + 3] = alpha;
    }
    this.maskCtx.putImageData(this.maskImageData, 0, 0);
  }

  private renderBlurredBackground(): boolean {
    if (!this.cropCanvas || !this.maskCanvas || !this.maskCtx) {
      return false;
    }

    // Fast path: MediaPipe ImageSegmenter (synchronous)
    if (this.mpSegmenter) {
      let result: ReturnType<MpImageSegmenter['segmentForVideo']> | null = null;
      try {
        result = this.mpSegmenter.segmentForVideo(this.cropCanvas, nextSegTimestamp());
        const masks = result.confidenceMasks;
        if (!masks || masks.length === 0) {
          return false;
        }
        const personMask = masks.length >= 2 ? masks[1] : masks[0];
        this.writeAlphaMaskFromScores(
          personMask.getAsFloat32Array(),
          personMask.width,
          personMask.height
        );
        return this.compositeBlurWithCurrentMask();
      } catch (err) {
        console.warn('[VideoEffects] MediaPipe segmentation failed, switching to WASM fallback:', err);
        this.mpSegmenter = null;
        this.useTfFallback = true;
        this.ensureModelsLoaded();
        return false;
      } finally {
        result?.close();
      }
    }

    // Pure-WASM fallback path: TensorFlow.js BodySegmenter (asynchronous, non-blocking)
    if (this.tfSegmenter) {
      if (!this.tfSegBusy) {
        this.tfSegBusy = true;
        const seg = this.tfSegmenter;
        const cropCanvas = this.cropCanvas;
        void seg
          .segmentPeople(cropCanvas)
          .then(async (people) => {
            if (this.destroyed || !this.config.backgroundBlur || !people || people.length === 0) {
              return;
            }
            const imgData = await people[0].mask.toImageData();
            if (this.destroyed || !this.maskCanvas || !this.maskCtx) return;

            const maskW = imgData.width;
            const maskH = imgData.height;
            if (this.maskCanvas.width !== maskW || this.maskCanvas.height !== maskH) {
              this.maskCanvas.width = maskW;
              this.maskCanvas.height = maskH;
              this.maskImageData = null;
            }
            if (!this.maskImageData) {
              this.maskImageData = this.maskCtx.createImageData(maskW, maskH);
            }

            // In TFJS MediaPipeSelfieSegmentation toImageData(), the red channel holds
            // the foreground confidence (0..255) and alpha is 255.
            const src = imgData.data;
            const dst = this.maskImageData.data;
            const total = maskW * maskH;
            for (let i = 0; i < total; i++) {
              const offset = i * 4;
              const score = src[offset] / 255;
              const alpha = Math.round(smoothstep(0.32, 0.68, score) * 255);
              dst[offset] = 255;
              dst[offset + 1] = 255;
              dst[offset + 2] = 255;
              dst[offset + 3] = alpha;
            }
            this.maskCtx.putImageData(this.maskImageData, 0, 0);
            this.hasTfMask = true;
          })
          .catch((err) => {
            console.warn('[VideoEffects] TFJS segmentation frame error:', err);
          })
          .finally(() => {
            this.tfSegBusy = false;
          });
      }

      if (this.hasTfMask) {
        return this.compositeBlurWithCurrentMask();
      }
    }

    return false;
  }

  private renderFrame(): void {
    if (this.destroyed || !this.videoEl || !this.cropCtx || !this.cropCanvas || !this.outputCtx) {
      return;
    }
    const video = this.videoEl;
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }

    const srcW = video.videoWidth;
    const srcH = video.videoHeight;
    const now = performance.now();

    const box = this.updateFaceFraming(video, srcW, srcH, now);

    // Draw framed source onto working cropCanvas.
    this.cropCtx.drawImage(
      video,
      box.x,
      box.y,
      box.w,
      box.h,
      0,
      0,
      OUTPUT_WIDTH,
      OUTPUT_HEIGHT
    );

    if (this.config.backgroundBlur && this.renderBlurredBackground()) {
      return;
    }

    // No blur (or segmenter still loading): output framed video directly.
    this.outputCtx.drawImage(this.cropCanvas, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
  }
}
