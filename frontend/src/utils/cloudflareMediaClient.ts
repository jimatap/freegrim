import { api, type CFPeerInfo } from '../api/client';
import type { ParticipantConnectionQuality } from '../hooks/useMediaRoom';
import { VideoEffectsProcessor, type VideoEffectsConfig, type VideoEffectsState } from './videoEffectsProcessor';

export interface CFMediaSnapshot {
  connectedIds: Set<string>;
  videoTracks: Record<string, MediaStreamTrack>;
  audioTracks: Map<string, MediaStreamTrack>;
  micEnabled: boolean;
  camEnabled: boolean;
  connectionQualities: Record<string, ParticipantConnectionQuality>;
  participants: {
    identity: string;
    name: string;
    isLocal: boolean;
    videoTrack?: MediaStreamTrack;
    micEnabled: boolean;
    connectionQuality: ParticipantConnectionQuality;
  }[];
  audioBlocked: boolean;
}

interface CFClientCallbacks {
  onSnapshot: (snap: CFMediaSnapshot) => void;
  onReconnecting: (reconnecting: boolean) => void;
  onDisconnected: (unexpected?: boolean) => void;
  onEffectsState: (state: VideoEffectsState) => void;
  getParticipantVolume: (identity: string) => number; // 0.0..1.0
}

interface RemoteTrackBinding {
  identity: string;
  sessionId: string;
  trackName: string;
  kind: 'audio' | 'video';
  mid: string;
  track?: MediaStreamTrack;
}

const VIDEO_MAX_BITRATE = 300_000;

/**
 * WebRTC client for Cloudflare Realtime SFU (Cloudveil relay).
 * Manages a single RTCPeerConnection per joined subroom with strictly serialized
 * SDP offer/answer renegotiation, per-peer audio playback, VideoEffectsProcessor
 * integration, and periodic getStats() connection quality estimation.
 */
export class CloudflareMediaClient {
  private gameCode: string;
  private roomId: string;
  private identity: string;
  private displayName: string;
  private hidden: boolean;
  private callbacks: CFClientCallbacks;

  private sessionId: string | null = null;
  private pc: RTCPeerConnection | null = null;
  private closed = false;
  private opQueue: Promise<void> = Promise.resolve();

  private localMicTrack: MediaStreamTrack | null = null;
  private localMicTransceiver: RTCRtpTransceiver | null = null;
  private localMicPublished = false;
  private localMicEnabled = false;

  private localRawCamTrack: MediaStreamTrack | null = null;
  private localCamTrack: MediaStreamTrack | null = null;
  private localCamTransceiver: RTCRtpTransceiver | null = null;
  private localCamPublished = false;
  private localCamEnabled = false;
  private processor: VideoEffectsProcessor | null = null;
  private effectsConfig: VideoEffectsConfig = { autoFrame: true, backgroundBlur: false };

  private peers = new Map<string, CFPeerInfo>();
  private pulledTracks = new Map<string, RemoteTrackBinding>(); // key = `${sessionId}:${trackName}`
  private midToKey = new Map<string, string>();
  private audioElements = new Map<string, HTMLAudioElement>(); // key = `${sessionId}:${trackName}`
  private audioBlocked = false;

  private qualities = new Map<string, ParticipantConnectionQuality>();
  private statsInterval: number | null = null;
  private pollInterval: number | null = null;
  private iceDisconnectTimer: number | null = null;
  private unexpectedDropFired = false;
  private lastOutboundPacketsLost = 0;
  private lastOutboundPacketsSent = 0;

  constructor(opts: {
    gameCode: string;
    roomId: string;
    identity: string;
    displayName: string;
    hidden: boolean;
    effectsConfig: VideoEffectsConfig;
    callbacks: CFClientCallbacks;
  }) {
    this.gameCode = opts.gameCode;
    this.roomId = opts.roomId;
    this.identity = opts.identity;
    this.displayName = opts.displayName;
    this.hidden = opts.hidden;
    this.effectsConfig = { ...opts.effectsConfig };
    this.callbacks = opts.callbacks;
  }

  private clearIceDisconnectTimer(): void {
    if (this.iceDisconnectTimer !== null) {
      window.clearTimeout(this.iceDisconnectTimer);
      this.iceDisconnectTimer = null;
    }
  }

  private triggerUnexpectedDisconnect(reason: string): void {
    if (this.closed || this.unexpectedDropFired) return;
    this.unexpectedDropFired = true;
    this.clearIceDisconnectTimer();
    console.warn(`[Cloudveil] Session dropped (${reason}); requesting recovery.`);
    this.callbacks.onDisconnected(true);
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.opQueue.then(fn, fn);
    this.opQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  async connect(): Promise<{ configured: boolean; hidden: boolean; error?: string }> {
    const res = await api.cfCreateSession({
      gameCode: this.gameCode,
      room: this.roomId,
      name: this.displayName,
      spectator: this.hidden,
    });
    if (!res.configured) {
      return { configured: false, hidden: this.hidden, error: res.error };
    }
    if (!res.sessionId) {
      return { configured: true, hidden: this.hidden, error: res.error || 'Could not create Cloudveil session.' };
    }

    this.sessionId = res.sessionId;
    this.hidden = Boolean(res.hidden || this.hidden);

    const iceServers: RTCIceServer[] =
      res.iceServers && res.iceServers.length > 0
        ? res.iceServers
        : [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

    const pc = new RTCPeerConnection({
      iceServers,
      bundlePolicy: 'max-bundle',
    });
    this.pc = pc;

    pc.ontrack = (ev) => {
      const mid = ev.transceiver?.mid ?? '';
      const key = this.midToKey.get(mid);
      if (!key) return;
      const binding = this.pulledTracks.get(key);
      if (!binding) return;
      binding.track = ev.track;

      if (ev.track.kind === 'audio') {
        this.attachRemoteAudio(key, binding.identity, ev.track);
      }
      ev.track.onended = () => {
        if (binding.track === ev.track) {
          binding.track = undefined;
          this.detachRemoteAudio(key);
          this.emitSnapshot();
        }
      };
      this.emitSnapshot();
    };

    pc.oniceconnectionstatechange = () => {
      if (this.closed || this.pc !== pc) return;
      const st = pc.iceConnectionState;
      if (st === 'disconnected') {
        this.callbacks.onReconnecting(true);
        if (this.iceDisconnectTimer === null) {
          this.iceDisconnectTimer = window.setTimeout(() => {
            this.iceDisconnectTimer = null;
            if (this.closed || this.pc !== pc) return;
            const current = pc.iceConnectionState;
            if (current === 'disconnected' || current === 'failed') {
              this.triggerUnexpectedDisconnect(`ice-${current}-timeout`);
            }
          }, 5000);
        }
      } else if (st === 'connected' || st === 'completed') {
        this.clearIceDisconnectTimer();
        this.callbacks.onReconnecting(false);
        this.emitSnapshot();
      } else if (st === 'failed') {
        this.callbacks.onReconnecting(true);
        // Cloudflare Realtime SFU requires a full session/renegotiation recovery on ICE failure.
        this.triggerUnexpectedDisconnect('ice-failed');
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.closed || this.pc !== pc) return;
      if (pc.connectionState === 'connected') {
        this.clearIceDisconnectTimer();
        this.callbacks.onReconnecting(false);
      } else if (pc.connectionState === 'disconnected') {
        this.callbacks.onReconnecting(true);
      } else if (pc.connectionState === 'failed') {
        this.callbacks.onReconnecting(true);
        this.triggerUnexpectedDisconnect('connection-failed');
      } else if (pc.connectionState === 'closed') {
        this.clearIceDisconnectTimer();
        if (!this.unexpectedDropFired) {
          this.callbacks.onDisconnected(false);
        }
      }
    };

    this.applyPeersList(res.peers ?? []);
    await this.reconcileRemoteTracks();

    this.statsInterval = window.setInterval(() => {
      void this.pollStats();
    }, 3000);

    // Gentle safety sync in case a WebSocket cf_voice_update was missed during a reconnect.
    this.pollInterval = window.setInterval(() => {
      if (!this.closed) {
        void this.syncPeers();
      }
    }, 10000);

    this.emitSnapshot();
    return { configured: true, hidden: this.hidden };
  }

  async syncPeers(): Promise<void> {
    if (this.closed || !this.sessionId) return;
    try {
      const res = await api.cfGetPeers(this.gameCode, this.roomId);
      if (this.closed) return;
      this.applyPeersList(res.peers ?? []);
      await this.reconcileRemoteTracks();
      this.emitSnapshot();
    } catch {
      // Ignore transient peer sync failures; next WS update or interval will retry.
    }
  }

  private applyPeersList(list: CFPeerInfo[]): void {
    const next = new Map<string, CFPeerInfo>();
    for (const p of list) {
      if (!p.identity || p.identity === this.identity || p.hidden) continue;
      next.set(p.identity, p);
    }
    this.peers = next;
  }

  private async reconcileRemoteTracks(): Promise<void> {
    if (this.closed || !this.pc || !this.sessionId) return;

    await this.enqueue(async () => {
      const pc = this.pc;
      const sessionId = this.sessionId;
      if (this.closed || !pc || !sessionId) return;

      const desiredKeys = new Set<string>();
      const toPull: {
        key: string;
        identity: string;
        sessionId: string;
        trackName: string;
        kind: 'audio' | 'video';
      }[] = [];

      for (const peer of this.peers.values()) {
        if (!peer.sessionId || !peer.tracks) continue;
        for (const tr of peer.tracks) {
          if (!tr.trackName) continue;
          const key = `${peer.sessionId}:${tr.trackName}`;
          desiredKeys.add(key);
          if (!this.pulledTracks.has(key)) {
            toPull.push({
              key,
              identity: peer.identity,
              sessionId: peer.sessionId,
              trackName: tr.trackName,
              kind: tr.kind === 'video' ? 'video' : 'audio',
            });
          }
        }
      }

      // Drop stale remote tracks whose peers left or unpublished.
      const toClose: { mid: string; key: string }[] = [];
      for (const [key, binding] of this.pulledTracks.entries()) {
        if (!desiredKeys.has(key)) {
          toClose.push({ mid: binding.mid, key });
        }
      }

      if (toClose.length > 0) {
        const closePayload: { mid: string }[] = [];
        for (const item of toClose) {
          const binding = this.pulledTracks.get(item.key);
          this.pulledTracks.delete(item.key);
          if (binding?.mid) {
            this.midToKey.delete(binding.mid);
            closePayload.push({ mid: binding.mid });
            const tr = pc.getTransceivers().find((t) => t.mid === binding.mid);
            if (tr) {
              try {
                tr.direction = 'inactive';
              } catch {
                // ignore
              }
            }
          }
          this.detachRemoteAudio(item.key);
        }
        if (closePayload.length > 0) {
          try {
            await api.cfCloseTracks({
              gameCode: this.gameCode,
              room: this.roomId,
              sessionId,
              tracks: closePayload,
              force: true,
            });
          } catch {
            // Best-effort close on stale remote tracks.
          }
        }
      }

      if (toPull.length === 0) {
        this.emitSnapshot();
        return;
      }

      try {
        const pullResp = await api.cfPullTracks({
          gameCode: this.gameCode,
          room: this.roomId,
          sessionId,
          tracks: toPull.map((t) => ({
            location: 'remote',
            sessionId: t.sessionId,
            trackName: t.trackName,
          })),
        });
        if (this.closed || this.pc !== pc) return;

        const returnedTracks = pullResp.tracks ?? [];
        for (let i = 0; i < returnedTracks.length; i++) {
          const rt = returnedTracks[i];
          const reqItem = toPull[i];
          if (!rt || !reqItem || rt.errorCode || !rt.mid) continue;
          const binding: RemoteTrackBinding = {
            identity: reqItem.identity,
            sessionId: reqItem.sessionId,
            trackName: reqItem.trackName,
            kind: reqItem.kind,
            mid: rt.mid,
          };
          this.pulledTracks.set(reqItem.key, binding);
          this.midToKey.set(rt.mid, reqItem.key);
        }

        if (pullResp.requiresImmediateRenegotiation && pullResp.sessionDescription) {
          await pc.setRemoteDescription(
            new RTCSessionDescription({
              type: pullResp.sessionDescription.type as RTCSdpType,
              sdp: pullResp.sessionDescription.sdp,
            })
          );
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await api.cfRenegotiate({
            gameCode: this.gameCode,
            room: this.roomId,
            sessionId,
            sessionDescription: {
              type: answer.type,
              sdp: answer.sdp || '',
            },
          });
        }
      } catch (err) {
        console.warn('[Cloudveil] Failed to pull remote tracks:', err);
      }

      this.emitSnapshot();
    });
  }

  async setMicrophoneEnabled(enabled: boolean): Promise<void> {
    if (this.closed || this.hidden || !this.pc || !this.sessionId) return;

    // Fast path: mic track already published, toggle enabled instantly for Push-to-Talk.
    if (this.localMicPublished && this.localMicTrack && this.localMicTrack.readyState === 'live') {
      this.localMicTrack.enabled = enabled;
      this.localMicEnabled = enabled;
      this.emitSnapshot();
      void api
        .cfUpdateState({
          gameCode: this.gameCode,
          room: this.roomId,
          sessionId: this.sessionId,
          micEnabled: enabled,
        })
        .catch(() => {});
      return;
    }

    if (!enabled) {
      this.localMicEnabled = false;
      this.emitSnapshot();
      return;
    }

    // Acquire microphone and publish it to Cloudflare Realtime SFU.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
    const track = stream.getAudioTracks()[0];
    if (!track) {
      throw new Error('No microphone track available');
    }
    if (this.closed) {
      track.stop();
      return;
    }

    this.localMicTrack = track;

    await this.enqueue(async () => {
      const pc = this.pc;
      const sessionId = this.sessionId;
      if (this.closed || !pc || !sessionId) {
        track.stop();
        if (this.localMicTrack === track) this.localMicTrack = null;
        return;
      }

      const transceiver = pc.addTransceiver(track, { direction: 'sendonly' });
      this.localMicTransceiver = transceiver;

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const mid = transceiver.mid || '';
        const trackName = `audio-${this.identity}`;
        const resp = await api.cfPushTracks({
          gameCode: this.gameCode,
          room: this.roomId,
          sessionId,
          sessionDescription: {
            type: offer.type,
            sdp: offer.sdp || '',
          },
          tracks: [
            {
              location: 'local',
              trackName,
              mid: mid || undefined,
              kind: 'audio',
            },
          ],
          micEnabled: true,
        });
        if (this.closed || this.pc !== pc) return;

        if (resp.sessionDescription) {
          await pc.setRemoteDescription(
            new RTCSessionDescription({
              type: resp.sessionDescription.type as RTCSdpType,
              sdp: resp.sessionDescription.sdp,
            })
          );
        }
        this.localMicPublished = true;
        this.localMicEnabled = true;
        this.emitSnapshot();
      } catch (err) {
        if (pc.signalingState === 'have-local-offer') {
          try {
            await pc.setLocalDescription({ type: 'rollback' });
          } catch {
            // ignore rollback errors
          }
        }
        try {
          await transceiver.sender.replaceTrack(null);
          transceiver.direction = 'inactive';
        } catch {
          // ignore cleanup errors
        }
        track.stop();
        if (this.localMicTrack === track) this.localMicTrack = null;
        if (this.localMicTransceiver === transceiver) this.localMicTransceiver = null;
        this.localMicPublished = false;
        this.localMicEnabled = false;
        this.emitSnapshot();
        throw err;
      }
    });
  }

  async setCameraEnabled(enabled: boolean): Promise<void> {
    if (this.closed || this.hidden || !this.pc || !this.sessionId) return;

    if (!enabled) {
      await this.stopCamera();
      return;
    }

    if (this.localCamEnabled && this.localCamTrack && this.localCamTrack.readyState === 'live') {
      return;
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 20, max: 20 },
      },
    });
    const rawTrack = stream.getVideoTracks()[0];
    if (!rawTrack) {
      throw new Error('No camera track available');
    }
    if (this.closed) {
      rawTrack.stop();
      return;
    }

    this.localRawCamTrack = rawTrack;
    const outboundTrack = await this.prepareCameraTrack(rawTrack);
    if (this.closed) {
      rawTrack.stop();
      return;
    }
    this.localCamTrack = outboundTrack;

    await this.enqueue(async () => {
      const pc = this.pc;
      const sessionId = this.sessionId;
      if (this.closed || !pc || !sessionId) {
        rawTrack.stop();
        if (this.localRawCamTrack === rawTrack) this.localRawCamTrack = null;
        if (this.localCamTrack === outboundTrack) this.localCamTrack = null;
        return;
      }

      const transceiver = pc.addTransceiver(outboundTrack, {
        direction: 'sendonly',
        sendEncodings: [{ maxBitrate: VIDEO_MAX_BITRATE, maxFramerate: 20 }],
      });
      this.localCamTransceiver = transceiver;

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const mid = transceiver.mid || '';
        const trackName = `video-${this.identity}-${Date.now()}`;
        const resp = await api.cfPushTracks({
          gameCode: this.gameCode,
          room: this.roomId,
          sessionId,
          sessionDescription: {
            type: offer.type,
            sdp: offer.sdp || '',
          },
          tracks: [
            {
              location: 'local',
              trackName,
              mid: mid || undefined,
              kind: 'video',
            },
          ],
          camEnabled: true,
        });
        if (this.closed || this.pc !== pc) return;

        if (resp.sessionDescription) {
          await pc.setRemoteDescription(
            new RTCSessionDescription({
              type: resp.sessionDescription.type as RTCSdpType,
              sdp: resp.sessionDescription.sdp,
            })
          );
        }

        // Enforce 300 kbps cap via sender parameters as well.
        try {
          const params = transceiver.sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) {
            params.encodings = [{}];
          }
          params.encodings[0].maxBitrate = VIDEO_MAX_BITRATE;
          params.encodings[0].maxFramerate = 20;
          await transceiver.sender.setParameters(params);
        } catch {
          // Some browsers reject setParameters when no encodings are active yet.
        }

        this.localCamPublished = true;
        this.localCamEnabled = true;
        this.emitSnapshot();
      } catch (err) {
        if (pc.signalingState === 'have-local-offer') {
          try {
            await pc.setLocalDescription({ type: 'rollback' });
          } catch {
            // ignore rollback errors
          }
        }
        try {
          await transceiver.sender.replaceTrack(null);
          transceiver.direction = 'inactive';
        } catch {
          // ignore cleanup errors
        }
        if (this.processor) {
          try {
            await this.processor.destroy();
          } catch {
            // ignore
          }
          this.processor = null;
        }
        rawTrack.stop();
        if (this.localRawCamTrack === rawTrack) this.localRawCamTrack = null;
        if (this.localCamTrack === outboundTrack) this.localCamTrack = null;
        if (this.localCamTransceiver === transceiver) this.localCamTransceiver = null;
        this.localCamPublished = false;
        this.localCamEnabled = false;
        this.emitSnapshot();
        throw err;
      }
    });
  }

  private async prepareCameraTrack(rawTrack: MediaStreamTrack): Promise<MediaStreamTrack> {
    const needsProcessor = this.effectsConfig.autoFrame || this.effectsConfig.backgroundBlur;
    if (!needsProcessor) {
      if (this.processor) {
        await this.processor.destroy();
        this.processor = null;
      }
      this.callbacks.onEffectsState({ status: 'idle', error: null });
      return rawTrack;
    }

    if (this.processor) {
      this.processor.updateConfig(this.effectsConfig);
      if (this.processor.processedTrack && this.processor.processedTrack.readyState === 'live') {
        return this.processor.processedTrack;
      }
    }

    const proc = new VideoEffectsProcessor(this.effectsConfig, (st) => {
      this.callbacks.onEffectsState(st);
    });
    await proc.init({ track: rawTrack } as Parameters<VideoEffectsProcessor['init']>[0]);
    this.processor = proc;
    return proc.processedTrack || rawTrack;
  }

  async updateEffectsConfig(nextConfig: VideoEffectsConfig): Promise<void> {
    this.effectsConfig = { ...nextConfig };
    if (!this.localCamEnabled || !this.localRawCamTrack || this.localRawCamTrack.readyState !== 'live') {
      return;
    }
    try {
      const nextTrack = await this.prepareCameraTrack(this.localRawCamTrack);
      this.localCamTrack = nextTrack;
      if (this.localCamTransceiver?.sender) {
        await this.localCamTransceiver.sender.replaceTrack(nextTrack);
      }
      this.emitSnapshot();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to apply video effects';
      this.callbacks.onEffectsState({ status: 'error', error: msg });
    }
  }

  private async stopCamera(): Promise<void> {
    const transceiver = this.localCamTransceiver;
    const mid = transceiver?.mid || '';
    const wasPublished = this.localCamPublished;

    this.localCamEnabled = false;
    this.localCamPublished = false;
    this.localCamTransceiver = null;
    this.localCamTrack = null;

    if (this.processor) {
      await this.processor.destroy();
      this.processor = null;
    }
    this.callbacks.onEffectsState({ status: 'idle', error: null });

    if (this.localRawCamTrack) {
      this.localRawCamTrack.stop();
      this.localRawCamTrack = null;
    }

    this.emitSnapshot();

    if (wasPublished && mid && this.pc && this.sessionId) {
      await this.enqueue(async () => {
        const pc = this.pc;
        const sessionId = this.sessionId;
        if (this.closed || !pc || !sessionId) return;
        try {
          if (transceiver) {
            await transceiver.sender.replaceTrack(null);
            transceiver.direction = 'inactive';
          }
          await api.cfCloseTracks({
            gameCode: this.gameCode,
            room: this.roomId,
            sessionId,
            tracks: [{ mid }],
            force: true,
            camEnabled: false,
          });
        } catch {
          // Best-effort close.
        }
      });
    }
  }

  private attachRemoteAudio(key: string, participantIdentity: string, track: MediaStreamTrack): void {
    this.detachRemoteAudio(key);
    const el = document.createElement('audio');
    el.autoplay = true;
    el.style.display = 'none';
    el.srcObject = new MediaStream([track]);
    el.volume = this.callbacks.getParticipantVolume(participantIdentity);
    document.body.appendChild(el);
    this.audioElements.set(key, el);

    void el.play().then(
      () => {
        if (this.audioBlocked) {
          this.audioBlocked = false;
          this.emitSnapshot();
        }
      },
      () => {
        this.audioBlocked = true;
        this.emitSnapshot();
      }
    );
  }

  private detachRemoteAudio(key: string): void {
    const el = this.audioElements.get(key);
    if (!el) return;
    el.pause();
    el.srcObject = null;
    el.remove();
    this.audioElements.delete(key);
  }

  setParticipantVolume(targetIdentity: string, mediaVol: number): void {
    for (const [key, binding] of this.pulledTracks.entries()) {
      if (binding.identity === targetIdentity && binding.kind === 'audio') {
        const el = this.audioElements.get(key);
        if (el) {
          el.volume = mediaVol;
        }
      }
    }
  }

  setAllParticipantVolumes(mediaVol: number): void {
    for (const el of this.audioElements.values()) {
      el.volume = mediaVol;
    }
  }

  async unlockAudio(): Promise<boolean> {
    let anyBlocked = false;
    for (const el of this.audioElements.values()) {
      try {
        await el.play();
      } catch {
        anyBlocked = true;
      }
    }
    this.audioBlocked = anyBlocked;
    this.emitSnapshot();
    return !anyBlocked;
  }

  private async pollStats(): Promise<void> {
    const pc = this.pc;
    if (this.closed || !pc || pc.connectionState !== 'connected') return;
    try {
      const stats = await pc.getStats();
      let rttMs: number | null = null;
      let lossPct = 0;

      stats.forEach((report) => {
        if (report.type === 'candidate-pair' && report.state === 'succeeded' && typeof report.currentRoundTripTime === 'number') {
          rttMs = report.currentRoundTripTime * 1000;
        }
        if (report.type === 'remote-inbound-rtp' && typeof report.packetsLost === 'number') {
          const sent = this.lastOutboundPacketsSent;
          const deltaLost = Math.max(0, report.packetsLost - this.lastOutboundPacketsLost);
          this.lastOutboundPacketsLost = report.packetsLost;
          if (sent > 0) {
            lossPct = Math.max(lossPct, (deltaLost / Math.max(1, sent)) * 100);
          }
        }
        if (report.type === 'outbound-rtp' && typeof report.packetsSent === 'number') {
          this.lastOutboundPacketsSent = report.packetsSent;
        }
      });

      let localQuality: ParticipantConnectionQuality = 'unknown';
      if (rttMs !== null) {
        if (rttMs < 120 && lossPct < 2) localQuality = 'excellent';
        else if (rttMs < 250 && lossPct < 5) localQuality = 'good';
        else localQuality = 'poor';
      }
      if (!this.hidden) {
        this.qualities.set(this.identity, localQuality);
      }
      for (const peer of this.peers.values()) {
        if (!this.qualities.has(peer.identity)) {
          this.qualities.set(peer.identity, 'good');
        }
      }
      this.emitSnapshot();
    } catch {
      // Ignore stats polling errors.
    }
  }

  get isMicrophoneEnabled(): boolean {
    return this.localMicEnabled;
  }

  get isCameraEnabled(): boolean {
    return this.localCamEnabled;
  }

  private emitSnapshot(): void {
    if (this.closed) return;
    const connectedIds = new Set<string>();
    const videoTracks: Record<string, MediaStreamTrack> = {};
    const audioTracks = new Map<string, MediaStreamTrack>();
    const connectionQualities: Record<string, ParticipantConnectionQuality> = {};
    const participants: CFMediaSnapshot['participants'] = [];

    if (!this.hidden) {
      connectedIds.add(this.identity);
      const localQ = this.qualities.get(this.identity) ?? 'excellent';
      connectionQualities[this.identity] = localQ;
      const localVid =
        this.localCamEnabled && this.localCamTrack && this.localCamTrack.readyState === 'live'
          ? this.localCamTrack
          : undefined;
      if (localVid) {
        videoTracks[this.identity] = localVid;
      }
      if (this.localMicEnabled && this.localMicTrack && this.localMicTrack.readyState === 'live') {
        audioTracks.set(this.identity, this.localMicTrack);
      }
      participants.push({
        identity: this.identity,
        name: this.displayName,
        isLocal: true,
        videoTrack: localVid,
        micEnabled: this.localMicEnabled,
        connectionQuality: localQ,
      });
    }

    for (const peer of this.peers.values()) {
      connectedIds.add(peer.identity);
      const q = this.qualities.get(peer.identity) ?? 'good';
      connectionQualities[peer.identity] = q;

      let remoteVideo: MediaStreamTrack | undefined;
      for (const binding of this.pulledTracks.values()) {
        if (binding.identity !== peer.identity || !binding.track || binding.track.readyState !== 'live') {
          continue;
        }
        if (binding.kind === 'video' && peer.camEnabled) {
          remoteVideo = binding.track;
        } else if (binding.kind === 'audio' && peer.micEnabled) {
          audioTracks.set(peer.identity, binding.track);
        }
      }
      if (remoteVideo) {
        videoTracks[peer.identity] = remoteVideo;
      }
      participants.push({
        identity: peer.identity,
        name: peer.name || peer.identity,
        isLocal: false,
        videoTrack: remoteVideo,
        micEnabled: Boolean(peer.micEnabled),
        connectionQuality: q,
      });
    }

    this.callbacks.onSnapshot({
      connectedIds,
      videoTracks,
      audioTracks,
      micEnabled: this.localMicEnabled,
      camEnabled: this.localCamEnabled,
      connectionQualities,
      participants,
      audioBlocked: this.audioBlocked,
    });
  }

  async disconnect(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.clearIceDisconnectTimer();

    if (this.statsInterval !== null) {
      window.clearInterval(this.statsInterval);
      this.statsInterval = null;
    }
    if (this.pollInterval !== null) {
      window.clearInterval(this.pollInterval);
      this.pollInterval = null;
    }

    if (this.processor) {
      try {
        await this.processor.destroy();
      } catch {
        // ignore
      }
      this.processor = null;
    }
    if (this.localMicTrack) {
      this.localMicTrack.stop();
      this.localMicTrack = null;
    }
    if (this.localRawCamTrack) {
      this.localRawCamTrack.stop();
      this.localRawCamTrack = null;
    }
    this.localCamTrack = null;

    for (const key of Array.from(this.audioElements.keys())) {
      this.detachRemoteAudio(key);
    }
    this.pulledTracks.clear();
    this.midToKey.clear();
    this.peers.clear();

    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }

    const sid = this.sessionId;
    this.sessionId = null;
    if (sid) {
      try {
        await api.cfLeaveSession({
          gameCode: this.gameCode,
          room: this.roomId,
          sessionId: sid,
        });
      } catch {
        // Best-effort cleanup on leave.
      }
    }
  }
}
