import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AudioPresets,
  ConnectionQuality,
  DisconnectReason,
  LocalVideoTrack,
  Participant,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type LocalTrackPublication,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from 'livekit-client';
import { api } from '../api/client';
import type { VoiceProvider } from '../types/game';
import { CloudflareMediaClient } from '../utils/cloudflareMediaClient';
import { VideoEffectsProcessor, type VideoEffectsStatus } from '../utils/videoEffectsProcessor';

export type MediaVideoTrack = Track | MediaStreamTrack;

export function formatVoiceProviderName(provider: VoiceProvider): string {
  return provider === 'cloudflare' ? 'Cloudveil' : 'Lantern';
}

export type VoiceRoomId =
  | 'town-square'
  | 'whisper-1'
  | 'whisper-2'
  | 'whisper-3'
  | 'sanctum'
  | `private-${string}`;

export const VOICE_ROOMS: { id: VoiceRoomId; label: string; description: string }[] = [
  { id: 'town-square', label: 'Town Square', description: 'Main table gathering' },
  { id: 'whisper-1', label: 'The Tavern', description: 'Private side conversation' },
  { id: 'whisper-2', label: 'The Library', description: 'Private side conversation' },
  { id: 'whisper-3', label: 'The Courtyard', description: 'Private side conversation' },
  { id: 'sanctum', label: 'Storyteller Sanctum', description: 'Private ST consultations' },
];

export function createPrivateRoomId(): VoiceRoomId {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `private-${suffix}`;
}

export function formatVoiceRoomLabel(roomId: VoiceRoomId): string {
  const found = VOICE_ROOMS.find((r) => r.id === roomId);
  if (found) return found.label;
  return 'Private Room';
}

export type ParticipantConnectionQuality = 'excellent' | 'good' | 'poor' | 'lost' | 'unknown';

export const DEFAULT_PARTICIPANT_VOLUME = 100;
export const MAX_PARTICIPANT_VOLUME = 120;

const PARTICIPANT_VOLUMES_STORAGE_KEY = 'wt_participant_volumes';

function clampVolumePct(pct: number): number {
  if (!Number.isFinite(pct)) return DEFAULT_PARTICIPANT_VOLUME;
  return Math.max(0, Math.min(MAX_PARTICIPANT_VOLUME, Math.round(pct)));
}

/**
 * Maps visual 0..120% slider range to native HTMLMediaElement / LiveKit 0.0..1.0 volume,
 * treating 120% as 1.0 and default 100% as ~0.833 so players can be adjusted up or down
 * without needing a Web Audio GainNode.
 */
function toMediaVolume(pct: number): number {
  return Math.max(0, Math.min(1, clampVolumePct(pct) / MAX_PARTICIPANT_VOLUME));
}

function loadStoredParticipantVolumes(): Record<string, number> {
  try {
    const raw = localStorage.getItem(PARTICIPANT_VOLUMES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [id, val] of Object.entries(parsed)) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        const clamped = clampVolumePct(val);
        if (clamped !== DEFAULT_PARTICIPANT_VOLUME) {
          out[id] = clamped;
        }
      }
    }
    return out;
  } catch {
    return {};
  }
}

function mapConnectionQuality(q: ConnectionQuality): ParticipantConnectionQuality {
  switch (q) {
    case ConnectionQuality.Excellent:
      return 'excellent';
    case ConnectionQuality.Good:
      return 'good';
    case ConnectionQuality.Poor:
      return 'poor';
    case ConnectionQuality.Lost:
      return 'lost';
    default:
      return 'unknown';
  }
}

export interface RoomParticipantInfo {
  identity: string;
  name: string;
  isLocal: boolean;
  videoTrack?: MediaVideoTrack;
  micEnabled: boolean;
  connectionQuality: ParticipantConnectionQuality;
}

export interface MediaRoomState {
  activeRoom: VoiceRoomId;
  voiceProvider: VoiceProvider;
  switchingProvider: boolean;
  joined: boolean;
  connecting: boolean;
  reconnecting: boolean;
  hiddenSpectator: boolean;
  configured: boolean;
  error: string | null;
  audioBlocked: boolean;
  micEnabled: boolean;
  camEnabled: boolean;
  camPausedForNight: boolean;
  autoFrame: boolean;
  backgroundBlur: boolean;
  effectsStatus: VideoEffectsStatus;
  effectsError: string | null;
  pushToTalk: boolean;
  pttKey: string;
  speakingIds: Set<string>;
  connectedIds: Set<string>;
  videoTracks: Record<string, MediaVideoTrack>;
  connectionQualities: Record<string, ParticipantConnectionQuality>;
  participants: RoomParticipantInfo[];
  participantVolumes: Record<string, number>;
  join: (roomId?: VoiceRoomId) => Promise<void>;
  leave: () => Promise<void>;
  switchRoom: (roomId: VoiceRoomId) => Promise<void>;
  prepareConnection: () => void;
  toggleMic: () => Promise<void>;
  toggleCam: () => Promise<void>;
  setAutoFrame: (enabled: boolean) => void;
  setBackgroundBlur: (enabled: boolean) => void;
  setPushToTalk: (enabled: boolean) => void;
  setPttKey: (code: string) => void;
  setParticipantVolume: (identity: string, volumePct: number) => void;
  resetParticipantVolumes: () => void;
  unlockAudio: () => Promise<void>;
}

interface Options {
  gameCode: string;
  identity: string;
  name: string;
  isSpectator?: boolean;
  voiceConfigured?: boolean;
  isNightPhase?: boolean;
  voiceProvider?: VoiceProvider;
  cfUpdateSignal?: { roomId: string; nonce: number } | null;
}

export function useMediaRoom({
  gameCode,
  identity,
  name,
  isSpectator = false,
  voiceConfigured = true,
  isNightPhase = false,
  voiceProvider = 'livekit',
  cfUpdateSignal = null,
}: Options): MediaRoomState {
  const roomRef = useRef<Room | null>(null);
  const cfClientRef = useRef<CloudflareMediaClient | null>(null);
  const activeProviderRef = useRef<VoiceProvider>(voiceProvider);
  const voiceProviderRef = useRef<VoiceProvider>(voiceProvider);
  voiceProviderRef.current = voiceProvider;
  const livekitUrlRef = useRef<string | null>(null);
  const audioElementsRef = useRef<Map<string, HTMLMediaElement>>(new Map());
  const pttActiveRef = useRef(false);

  const [activeRoom, setActiveRoom] = useState<VoiceRoomId>('town-square');
  const activeRoomRef = useRef<VoiceRoomId>(activeRoom);
  activeRoomRef.current = activeRoom;
  const [switchingProvider, setSwitchingProvider] = useState(false);
  const [joined, setJoined] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [hiddenSpectator, setHiddenSpectator] = useState(Boolean(isSpectator));
  const [configured, setConfigured] = useState(voiceConfigured);
  const configuredRef = useRef<boolean>(voiceConfigured);
  configuredRef.current = configured;
  const [error, setError] = useState<string | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [micEnabled, setMicEnabled] = useState(false);
  const [camEnabled, setCamEnabled] = useState(false);
  const [camPausedForNight, setCamPausedForNight] = useState(false);
  const camRestoreAfterNightRef = useRef<boolean>(false);
  const isNightPhaseRef = useRef<boolean>(isNightPhase);
  isNightPhaseRef.current = isNightPhase;
  const [autoFrame, setAutoFrameState] = useState<boolean>(() => {
    const stored = localStorage.getItem('wt_cam_auto_frame');
    return stored === null ? true : stored === 'true';
  });
  const [backgroundBlur, setBackgroundBlurState] = useState<boolean>(() => {
    return localStorage.getItem('wt_cam_bg_blur') === 'true';
  });
  const [effectsStatus, setEffectsStatus] = useState<VideoEffectsStatus>('idle');
  const [effectsError, setEffectsError] = useState<string | null>(null);
  const [pushToTalk, setPushToTalkState] = useState<boolean>(() => {
    const stored = localStorage.getItem('wt_push_to_talk');
    return stored === null ? true : stored === 'true';
  });
  const [pttKey, setPttKeyState] = useState<string>(() => {
    const stored = localStorage.getItem('wt_ptt_key');
    return stored && stored !== 'Space' ? stored : 'KeyV';
  });
  const [speakingIds, setSpeakingIds] = useState<Set<string>>(() => new Set());
  const [connectedIds, setConnectedIds] = useState<Set<string>>(() => new Set());
  const [videoTracks, setVideoTracks] = useState<Record<string, MediaVideoTrack>>({});
  const [connectionQualities, setConnectionQualities] = useState<Record<string, ParticipantConnectionQuality>>({});
  const [participants, setParticipants] = useState<RoomParticipantInfo[]>([]);
  const [participantVolumes, setParticipantVolumes] = useState<Record<string, number>>(() =>
    loadStoredParticipantVolumes()
  );

  const participantVolumesRef = useRef<Record<string, number>>(participantVolumes);
  participantVolumesRef.current = participantVolumes;

  const isSpectatorRef = useRef(Boolean(isSpectator));
  isSpectatorRef.current = Boolean(isSpectator);
  const hiddenSpectatorRef = useRef(hiddenSpectator);
  hiddenSpectatorRef.current = hiddenSpectator;
  const pushToTalkRef = useRef(pushToTalk);
  pushToTalkRef.current = pushToTalk;
  const desiredMicEnabledRef = useRef<boolean>(!pushToTalk);
  const autoFrameRef = useRef(autoFrame);
  autoFrameRef.current = autoFrame;
  const backgroundBlurRef = useRef(backgroundBlur);
  backgroundBlurRef.current = backgroundBlur;
  const processorRef = useRef<VideoEffectsProcessor | null>(null);
  const processorSyncPromiseRef = useRef<Promise<void>>(Promise.resolve());
  const autoRejoinTimerRef = useRef<number | null>(null);
  const dawnCamRestoreTimerRef = useRef<number | null>(null);
  const autoRejoinAttemptsRef = useRef<number>(0);
  const manualLeaveRef = useRef<boolean>(false);
  const joinRef = useRef<
    (
      roomId?: VoiceRoomId,
      opts?: { preserveMic?: boolean; preserveCam?: boolean; isAutoRejoin?: boolean }
    ) => Promise<void>
  >(async () => {});

  const clearAutoRejoinTimer = useCallback(() => {
    if (autoRejoinTimerRef.current !== null) {
      window.clearTimeout(autoRejoinTimerRef.current);
      autoRejoinTimerRef.current = null;
    }
  }, []);

  const clearDawnCamRestoreTimer = useCallback(() => {
    if (dawnCamRestoreTimerRef.current !== null) {
      window.clearTimeout(dawnCamRestoreTimerRef.current);
      dawnCamRestoreTimerRef.current = null;
    }
  }, []);

  // Real-time client-side Web Audio API speaking meter so speaking glows sync
  // directly with local & remote audio instead of waiting on SFU ActiveSpeakersChanged round-trips.
  interface AudioMeterEntry {
    trackId: string;
    track: MediaStreamTrack;
    source: MediaStreamAudioSourceNode;
    analyser: AnalyserNode;
    buffer: Float32Array<ArrayBuffer>;
    speaking: boolean;
    lastLoudAt: number;
  }
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioMetersRef = useRef<Map<string, AudioMeterEntry>>(new Map());
  const audioMeterIntervalRef = useRef<number | null>(null);
  const sfuSpeakingIdsRef = useRef<Set<string>>(new Set());
  const speakingIdsRef = useRef<Set<string>>(new Set());

  const syncVideoProcessor = useCallback((room: Room | null): Promise<void> => {
    const run = async () => {
      if (!room) {
        processorRef.current = null;
        return;
      }
      const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
      const track = camPub?.track;
      if (!(track instanceof LocalVideoTrack) || camPub?.isMuted) {
        return;
      }

      const config = {
        autoFrame: autoFrameRef.current,
        backgroundBlur: backgroundBlurRef.current,
      };
      const needsProcessor = config.autoFrame || config.backgroundBlur;

      try {
        const activeProcessor = track.getProcessor();
        if (needsProcessor) {
          if (activeProcessor instanceof VideoEffectsProcessor) {
            activeProcessor.updateConfig(config);
            processorRef.current = activeProcessor;
          } else {
            const processor = new VideoEffectsProcessor(config, (state) => {
              setEffectsStatus(state.status);
              setEffectsError(state.error);
            });
            processorRef.current = processor;
            await track.setProcessor(processor, true);
          }
        } else if (activeProcessor) {
          await track.stopProcessor();
          processorRef.current = null;
          setEffectsStatus('idle');
          setEffectsError(null);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to apply video processor';
        console.warn('[VideoEffects] Failed to apply video processor:', err);
        setEffectsStatus('error');
        setEffectsError(msg);
      }
    };

    const next = processorSyncPromiseRef.current.then(run, run);
    processorSyncPromiseRef.current = next;
    return next;
  }, []);

  const recomputeSpeakingIds = useCallback(() => {
    const ctx = audioCtxRef.current;
    const meterRunning = Boolean(ctx && ctx.state === 'running');
    const next = new Set<string>();

    if (meterRunning) {
      for (const [identity, entry] of audioMetersRef.current.entries()) {
        if (entry.speaking) {
          next.add(identity);
        }
      }
      // Fall back to SFU active speakers only for identities without a live local analyser.
      for (const id of sfuSpeakingIdsRef.current) {
        if (!audioMetersRef.current.has(id)) {
          next.add(id);
        }
      }
    } else {
      for (const id of sfuSpeakingIdsRef.current) {
        next.add(id);
      }
    }

    const prev = speakingIdsRef.current;
    let changed = next.size !== prev.size;
    if (!changed) {
      for (const id of next) {
        if (!prev.has(id)) {
          changed = true;
          break;
        }
      }
    }
    if (changed) {
      speakingIdsRef.current = next;
      setSpeakingIds(next);
    }
  }, []);

  const stopAudioMeters = useCallback(() => {
    if (audioMeterIntervalRef.current !== null) {
      window.clearInterval(audioMeterIntervalRef.current);
      audioMeterIntervalRef.current = null;
    }
    for (const entry of audioMetersRef.current.values()) {
      try {
        entry.source.disconnect();
        entry.analyser.disconnect();
      } catch {
        // ignore disconnect errors
      }
    }
    audioMetersRef.current.clear();
    sfuSpeakingIdsRef.current = new Set();
    if (speakingIdsRef.current.size > 0) {
      speakingIdsRef.current = new Set();
      setSpeakingIds(new Set());
    }
    const ctx = audioCtxRef.current;
    audioCtxRef.current = null;
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => {});
    }
  }, []);

  const syncAudioMetersFromMap = useCallback(
    (activeTracks: Map<string, MediaStreamTrack>) => {
      const AudioCtxCtor =
        typeof window !== 'undefined'
          ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
          : undefined;
      if (!AudioCtxCtor) return;

      // Remove meters for participants whose mic is muted, unpublished, or replaced.
      for (const [identity, entry] of Array.from(audioMetersRef.current.entries())) {
        const currentTrack = activeTracks.get(identity);
        if (!currentTrack || currentTrack.id !== entry.trackId) {
          try {
            entry.source.disconnect();
            entry.analyser.disconnect();
          } catch {
            // ignore
          }
          audioMetersRef.current.delete(identity);
        }
      }

      if (activeTracks.size === 0) {
        if (audioMeterIntervalRef.current !== null) {
          window.clearInterval(audioMeterIntervalRef.current);
          audioMeterIntervalRef.current = null;
        }
        recomputeSpeakingIds();
        return;
      }

      let ctx = audioCtxRef.current;
      if (!ctx || ctx.state === 'closed') {
        try {
          ctx = new AudioCtxCtor();
          audioCtxRef.current = ctx;
        } catch {
          return;
        }
      }
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      for (const [identity, mst] of activeTracks.entries()) {
        if (audioMetersRef.current.has(identity)) continue;
        try {
          const stream = new MediaStream([mst]);
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.2;
          source.connect(analyser);
          const buffer = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
          audioMetersRef.current.set(identity, {
            trackId: mst.id,
            track: mst,
            source,
            analyser,
            buffer,
            speaking: false,
            lastLoudAt: 0,
          });
        } catch {
          // If a browser declines analyser attachment for a track, SFU ActiveSpeakersChanged covers it.
        }
      }

      if (audioMeterIntervalRef.current === null && audioMetersRef.current.size > 0) {
        const ATTACK_RMS = 0.016;
        const RELEASE_RMS = 0.010;
        const HOLD_MS = 180;
        audioMeterIntervalRef.current = window.setInterval(() => {
          const curCtx = audioCtxRef.current;
          if (!curCtx) return;
          if (curCtx.state === 'suspended') {
            void curCtx.resume().catch(() => {});
            recomputeSpeakingIds();
            return;
          }
          if (curCtx.state !== 'running') return;

          const now = performance.now();
          for (const entry of audioMetersRef.current.values()) {
            if (!entry.track.enabled || entry.track.readyState !== 'live') {
              entry.speaking = false;
              continue;
            }
            entry.analyser.getFloatTimeDomainData(entry.buffer);
            let sumSq = 0;
            const len = entry.buffer.length;
            for (let i = 0; i < len; i++) {
              const s = entry.buffer[i];
              sumSq += s * s;
            }
            const rms = Math.sqrt(sumSq / len);
            if (rms >= ATTACK_RMS) {
              entry.speaking = true;
              entry.lastLoudAt = now;
            } else if (entry.speaking && rms < RELEASE_RMS && now - entry.lastLoudAt > HOLD_MS) {
              entry.speaking = false;
            }
          }
          recomputeSpeakingIds();
        }, 50);
      }
    },
    [recomputeSpeakingIds]
  );

  const syncAudioMeters = useCallback(
    (room: Room) => {
      const activeTracks = new Map<string, MediaStreamTrack>();
      const addParticipantTrack = (p: Participant) => {
        if (!p.identity) return;
        const micPub = p.getTrackPublication(Track.Source.Microphone);
        const mst = micPub?.track?.mediaStreamTrack;
        if (micPub && !micPub.isMuted && mst && mst.readyState === 'live') {
          activeTracks.set(p.identity, mst);
        }
      };

      if (!hiddenSpectatorRef.current) {
        addParticipantTrack(room.localParticipant);
      }
      for (const rp of room.remoteParticipants.values()) {
        addParticipantTrack(rp);
      }

      syncAudioMetersFromMap(activeTracks);
    },
    [syncAudioMetersFromMap]
  );

  const detachAllAudio = useCallback(() => {
    stopAudioMeters();
    for (const el of audioElementsRef.current.values()) {
      el.pause();
      el.srcObject = null;
      el.remove();
    }
    audioElementsRef.current.clear();
  }, [stopAudioMeters]);

  const syncParticipantsAndVideo = useCallback((room: Room) => {
    const ids = new Set<string>();
    const videos: Record<string, Track> = {};
    const qualities: Record<string, ParticipantConnectionQuality> = {};
    const list: RoomParticipantInfo[] = [];

    const collect = (p: Participant, isLocal: boolean) => {
      if (!p.identity) return;
      ids.add(p.identity);
      const quality = mapConnectionQuality(p.connectionQuality);
      qualities[p.identity] = quality;
      const camPub = p.getTrackPublication(Track.Source.Camera);
      const videoTrack = camPub?.track && !camPub.isMuted ? camPub.track : undefined;
      if (videoTrack) {
        videos[p.identity] = videoTrack;
      }
      const micPub = p.getTrackPublication(Track.Source.Microphone);
      const micEnabled = isLocal
        ? p.isMicrophoneEnabled
        : Boolean(micPub && !micPub.isMuted);
      list.push({
        identity: p.identity,
        name: p.name || p.identity,
        isLocal,
        videoTrack,
        micEnabled,
        connectionQuality: quality,
      });
    };

    // Hidden spectators stay invisible in active participant lists and video grids.
    if (!hiddenSpectatorRef.current) {
      collect(room.localParticipant, true);
    }
    for (const rp of room.remoteParticipants.values()) {
      collect(rp, false);
    }

    setConnectedIds(ids);
    setVideoTracks(videos);
    setConnectionQualities(qualities);
    setParticipants(list);
    setMicEnabled(room.localParticipant.isMicrophoneEnabled);
    setCamEnabled(room.localParticipant.isCameraEnabled);
    syncAudioMeters(room);
  }, [syncAudioMeters]);

  const leave = useCallback(async () => {
    manualLeaveRef.current = true;
    clearAutoRejoinTimer();
    clearDawnCamRestoreTimer();
    autoRejoinAttemptsRef.current = 0;
    const existing = roomRef.current;
    const existingCF = cfClientRef.current;
    if (!hiddenSpectatorRef.current) {
      if (existing) {
        desiredMicEnabledRef.current = Boolean(existing.localParticipant?.isMicrophoneEnabled);
      } else if (existingCF) {
        desiredMicEnabledRef.current = existingCF.isMicrophoneEnabled;
      }
    }
    roomRef.current = null;
    cfClientRef.current = null;
    processorRef.current = null;
    detachAllAudio();
    if (existing) {
      try {
        await existing.disconnect();
      } catch {
        // ignore disconnect errors
      }
    }
    if (existingCF) {
      try {
        await existingCF.disconnect();
      } catch {
        // ignore disconnect errors
      }
    }
    setJoined(false);
    setConnecting(false);
    setReconnecting(false);
    setSwitchingProvider(false);
    setMicEnabled(false);
    setCamEnabled(false);
    camRestoreAfterNightRef.current = false;
    setCamPausedForNight(false);
    setEffectsStatus('idle');
    setEffectsError(null);
    setAudioBlocked(false);
    setSpeakingIds(new Set());
    setConnectedIds(new Set());
    setVideoTracks({});
    setConnectionQualities({});
    setParticipants([]);
  }, [clearAutoRejoinTimer, clearDawnCamRestoreTimer, detachAllAudio]);

  const scheduleAutoRejoin = useCallback(
    (
      targetRoom: VoiceRoomId,
      preserveMic: boolean,
      preserveCam: boolean,
      providerLabel: string,
      lastErrMsg?: string
    ) => {
      if (manualLeaveRef.current) return;
      clearAutoRejoinTimer();
      const delays = [1500, 3000, 6000];
      const attemptIdx = autoRejoinAttemptsRef.current;
      if (attemptIdx >= delays.length) {
        autoRejoinAttemptsRef.current = 0;
        setJoined(false);
        setConnecting(false);
        setReconnecting(false);
        setSwitchingProvider(false);
        setMicEnabled(false);
        setCamEnabled(false);
        setSpeakingIds(new Set());
        setConnectedIds(new Set());
        setVideoTracks({});
        setConnectionQualities({});
        setParticipants([]);
        setError(lastErrMsg || `Lost connection to ${providerLabel} voice. Click Join Voice to reconnect.`);
        return;
      }
      autoRejoinAttemptsRef.current = attemptIdx + 1;
      const delayMs = delays[attemptIdx];
      console.warn(
        `[${providerLabel}] Scheduling auto-rejoin attempt ${attemptIdx + 1}/${delays.length} in ${delayMs}ms`
      );
      setReconnecting(true);
      setError(`Reconnecting to ${providerLabel} voice (${attemptIdx + 1}/${delays.length})...`);
      autoRejoinTimerRef.current = window.setTimeout(() => {
        autoRejoinTimerRef.current = null;
        if (manualLeaveRef.current) return;
        void joinRef.current(targetRoom, {
          preserveMic,
          preserveCam,
          isAutoRejoin: true,
        });
      }, delayMs);
    },
    [clearAutoRejoinTimer]
  );

  const join = useCallback(
    async (
      roomId?: VoiceRoomId,
      opts?: { preserveMic?: boolean; preserveCam?: boolean; isAutoRejoin?: boolean }
    ) => {
      const targetRoom = roomId ?? activeRoomRef.current;
      if (!gameCode || !identity) return;

      manualLeaveRef.current = false;
      clearAutoRejoinTimer();
      if (!opts?.isAutoRejoin) {
        autoRejoinAttemptsRef.current = 0;
      }

      const spectatorMode = isSpectatorRef.current;
      const targetProvider: VoiceProvider = voiceProviderRef.current === 'cloudflare' ? 'cloudflare' : 'livekit';

      // When no voice provider is configured on the server, rooms operate in text-chat & presence mode.
      if (!configuredRef.current) {
        setActiveRoom(targetRoom);
        setHiddenSpectator(spectatorMode);
        hiddenSpectatorRef.current = spectatorMode;
        setJoined(true);
        setConnecting(false);
        setReconnecting(false);
        setSwitchingProvider(false);
        setError(null);
        return;
      }

      // Preserve camera and microphone state when switching rooms, switching voice relays, or auto-rejoining.
      // During Night in Town Square, never publish camera so players cannot tell who is pulled.
      const prevRoom = roomRef.current;
      const prevCF = cfClientRef.current;
      const switchingRooms = Boolean(prevRoom || prevCF);
      const prevCamEnabled =
        opts?.preserveCam !== undefined
          ? opts.preserveCam
          : Boolean(prevRoom?.localParticipant?.isCameraEnabled || prevCF?.isCameraEnabled);
      const prevMicEnabled =
        opts?.preserveMic !== undefined
          ? opts.preserveMic
          : Boolean(prevRoom?.localParticipant?.isMicrophoneEnabled || prevCF?.isMicrophoneEnabled);
      const nightBlocksTargetCam = isNightPhaseRef.current && targetRoom === 'town-square';
      if (nightBlocksTargetCam && prevCamEnabled && !spectatorMode) {
        camRestoreAfterNightRef.current = true;
        setCamPausedForNight(true);
      }
      const shouldEnableCam = !spectatorMode && !nightBlocksTargetCam && prevCamEnabled;
      const shouldEnableMic =
        !spectatorMode &&
        (switchingRooms || opts?.preserveMic !== undefined ? prevMicEnabled : desiredMicEnabledRef.current);
      if ((switchingRooms || opts?.preserveMic !== undefined) && !spectatorMode) {
        desiredMicEnabledRef.current = shouldEnableMic;
      }

      const changingRoom = targetRoom !== activeRoomRef.current;
      if (changingRoom || switchingRooms) {
        setParticipants([]);
        setConnectedIds(new Set());
        setVideoTracks({});
        setSpeakingIds(new Set());
        setConnectionQualities({});
      }

      setActiveRoom(targetRoom);
      if (opts?.isAutoRejoin) {
        setReconnecting(true);
      } else {
        setConnecting(true);
        setReconnecting(false);
        setError(null);
      }

      // ---- Cloudveil (Cloudflare Realtime SFU) path ----
      if (targetProvider === 'cloudflare') {
        try {
          if (prevRoom) {
            roomRef.current = null;
            processorRef.current = null;
            detachAllAudio();
            try {
              await prevRoom.disconnect();
            } catch {
              // ignore
            }
          }
          if (prevCF) {
            cfClientRef.current = null;
            detachAllAudio();
            try {
              await prevCF.disconnect();
            } catch {
              // ignore
            }
          }

          const cfClient = new CloudflareMediaClient({
            gameCode,
            roomId: targetRoom,
            identity,
            displayName: name || 'Traveler',
            hidden: spectatorMode,
            effectsConfig: {
              autoFrame: autoFrameRef.current,
              backgroundBlur: backgroundBlurRef.current,
            },
            callbacks: {
              onSnapshot: (snap) => {
                if (cfClientRef.current !== cfClient) return;
                setConnectedIds(snap.connectedIds);
                setVideoTracks(snap.videoTracks);
                setConnectionQualities(snap.connectionQualities);
                setParticipants(snap.participants);
                setMicEnabled(snap.micEnabled);
                setCamEnabled(snap.camEnabled);
                setAudioBlocked(snap.audioBlocked);
                syncAudioMetersFromMap(snap.audioTracks);
              },
              onReconnecting: (isReconn) => {
                if (cfClientRef.current === cfClient) {
                  setReconnecting(isReconn);
                }
              },
              onDisconnected: (unexpected) => {
                if (cfClientRef.current !== cfClient) return;
                const wasMic = cfClient.isMicrophoneEnabled;
                const wasCam = cfClient.isCameraEnabled;
                const currentRoom = activeRoomRef.current;
                cfClientRef.current = null;
                detachAllAudio();
                void cfClient.disconnect();
                if (unexpected && !manualLeaveRef.current) {
                  scheduleAutoRejoin(currentRoom, wasMic, wasCam, 'Cloudveil');
                  return;
                }
                setJoined(false);
                setConnecting(false);
                setReconnecting(false);
                setSwitchingProvider(false);
                setMicEnabled(false);
                setCamEnabled(false);
                setSpeakingIds(new Set());
                setConnectedIds(new Set());
                setVideoTracks({});
                setConnectionQualities({});
                setParticipants([]);
              },
              onEffectsState: (st) => {
                if (cfClientRef.current === cfClient) {
                  setEffectsStatus(st.status);
                  setEffectsError(st.error);
                }
              },
              getParticipantVolume: (pid) => {
                const volPct =
                  participantVolumesRef.current[pid] !== undefined
                    ? participantVolumesRef.current[pid]
                    : DEFAULT_PARTICIPANT_VOLUME;
                return toMediaVolume(volPct);
              },
            },
          });

          cfClientRef.current = cfClient;
          activeProviderRef.current = 'cloudflare';

          const res = await cfClient.connect();
          if (cfClientRef.current !== cfClient) {
            void cfClient.disconnect();
            return;
          }
          if (!res.configured) {
            await leave();
            setError(res.error || 'Cloudveil relay is not configured on this server.');
            setConnecting(false);
            setSwitchingProvider(false);
            return;
          }
          if (res.error) {
            await leave();
            setError(res.error);
            setConnecting(false);
            setSwitchingProvider(false);
            return;
          }

          const isHidden = Boolean(res.hidden || spectatorMode);
          hiddenSpectatorRef.current = isHidden;
          setHiddenSpectator(isHidden);

          if (!isHidden && shouldEnableMic) {
            try {
              await cfClient.setMicrophoneEnabled(true);
            } catch (micErr) {
              const msg = micErr instanceof Error ? micErr.message : 'Microphone permission denied';
              setError(`Connected (listen-only): ${msg}`);
            }
          }
          if (!isHidden && shouldEnableCam) {
            try {
              await cfClient.setCameraEnabled(true);
            } catch (camErr) {
              const msg = camErr instanceof Error ? camErr.message : 'Could not restore camera';
              setError(msg);
            }
          }

          autoRejoinAttemptsRef.current = 0;
          setJoined(true);
          setConnecting(false);
          setReconnecting(false);
          setSwitchingProvider(false);
          setError(null);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to connect to Cloudveil relay';
          if (opts?.isAutoRejoin && !manualLeaveRef.current) {
            if (cfClientRef.current) {
              const stale = cfClientRef.current;
              cfClientRef.current = null;
              void stale.disconnect();
            }
            detachAllAudio();
            scheduleAutoRejoin(targetRoom, shouldEnableMic, shouldEnableCam, 'Cloudveil', msg);
            return;
          }
          await leave();
          setConnecting(false);
          setReconnecting(false);
          setSwitchingProvider(false);
          setError(msg);
        }
        return;
      }

      // ---- Lantern (LiveKit) path ----
      try {
        if (prevCF) {
          cfClientRef.current = null;
          detachAllAudio();
          try {
            await prevCF.disconnect();
          } catch {
            // ignore
          }
        }
        activeProviderRef.current = 'livekit';
        // Fetch the token before tearing down the previous room so room switches can overlap
        // disconnect with DNS/TLS/ICE pre-warming via prepareConnection.
        const tokenRes = await api.getVoiceToken({
          gameCode,
          room: targetRoom,
          identity,
          name: name || 'Traveler',
          spectator: spectatorMode,
        });

        if (!tokenRes.configured) {
          await leave();
          setConfigured(false);
          configuredRef.current = false;
          setActiveRoom(targetRoom);
          setHiddenSpectator(spectatorMode);
          hiddenSpectatorRef.current = spectatorMode;
          setJoined(true);
          setConnecting(false);
          setError(null);
          return;
        }
        if (!tokenRes.url || !tokenRes.token) {
          await leave();
          setError(tokenRes.error || 'Could not obtain voice connection token.');
          setConnecting(false);
          return;
        }
        setConfigured(true);
        configuredRef.current = true;
        livekitUrlRef.current = tokenRes.url;

        const isHidden = Boolean(tokenRes.hidden || spectatorMode);
        hiddenSpectatorRef.current = isHidden;
        setHiddenSpectator(isHidden);

        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
          audioCaptureDefaults: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          videoCaptureDefaults: {
            resolution: { width: 640, height: 480, frameRate: 20 },
          },
          publishDefaults: {
            audioPreset: AudioPresets.speech,
            dtx: true,
            red: true,
            stopMicTrackOnMute: false,
            videoEncoding: {
              maxBitrate: 300_000,
              maxFramerate: 20,
            },
            videoSimulcastLayers: [VideoPresets.h180],
          },
        });

        // Pre-warm DNS, TLS, and ICE while disconnecting the old room for faster room hops.
        const preparePromise = room.prepareConnection(tokenRes.url, tokenRes.token).catch(() => {});

        if (prevRoom) {
          roomRef.current = null;
          processorRef.current = null;
          detachAllAudio();
          try {
            await prevRoom.disconnect();
          } catch {
            // ignore disconnect errors
          }
        }

        roomRef.current = room;

        const attachAudioTrack = (
          track: RemoteTrack,
          pub: RemoteTrackPublication,
          participantIdentity?: string
        ) => {
          if (track.kind !== Track.Kind.Audio) return;
          const key = pub.trackSid || track.sid || `${Date.now()}`;
          if (audioElementsRef.current.has(key)) return;
          const el = track.attach();
          el.autoplay = true;
          el.style.display = 'none';
          const volPct =
            participantIdentity && participantVolumesRef.current[participantIdentity] !== undefined
              ? participantVolumesRef.current[participantIdentity]
              : DEFAULT_PARTICIPANT_VOLUME;
          const mediaVol = toMediaVolume(volPct);
          if ('setVolume' in track && typeof track.setVolume === 'function') {
            track.setVolume(mediaVol);
          }
          el.volume = mediaVol;
          document.body.appendChild(el);
          audioElementsRef.current.set(key, el);
        };

        const detachAudioTrack = (track: RemoteTrack, pub: RemoteTrackPublication) => {
          if (track.kind !== Track.Kind.Audio) return;
          track.detach();
          const key = pub.trackSid || track.sid || '';
          const el = audioElementsRef.current.get(key);
          if (el) {
            el.pause();
            el.srcObject = null;
            el.remove();
            audioElementsRef.current.delete(key);
          }
        };

        room.on(RoomEvent.TrackSubscribed, (track, pub, participant: RemoteParticipant) => {
          attachAudioTrack(track, pub, participant.identity);
          syncParticipantsAndVideo(room);
        });

        room.on(RoomEvent.TrackUnsubscribed, (track, pub) => {
          detachAudioTrack(track, pub);
          syncParticipantsAndVideo(room);
        });

        room.on(RoomEvent.TrackMuted, () => syncParticipantsAndVideo(room));
        room.on(RoomEvent.TrackUnmuted, () => syncParticipantsAndVideo(room));
        room.on(RoomEvent.LocalTrackPublished, (pub: LocalTrackPublication) => {
          if (pub.source === Track.Source.Camera) {
            void syncVideoProcessor(room);
          }
          syncParticipantsAndVideo(room);
        });
        room.on(RoomEvent.LocalTrackUnpublished, (pub: LocalTrackPublication) => {
          if (pub.source === Track.Source.Camera) {
            processorRef.current = null;
          }
          syncParticipantsAndVideo(room);
        });
        room.on(RoomEvent.ParticipantConnected, () => syncParticipantsAndVideo(room));
        room.on(RoomEvent.ParticipantDisconnected, () => syncParticipantsAndVideo(room));

        room.on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
          sfuSpeakingIdsRef.current = new Set(speakers.map((s) => s.identity).filter(Boolean));
          recomputeSpeakingIds();
        });

        room.on(RoomEvent.ConnectionQualityChanged, (quality: ConnectionQuality, participant: Participant) => {
          if (!participant.identity) return;
          if (hiddenSpectatorRef.current && participant === room.localParticipant) return;
          const mapped = mapConnectionQuality(quality);
          setConnectionQualities((prev) => {
            if (prev[participant.identity] === mapped) return prev;
            return { ...prev, [participant.identity]: mapped };
          });
          setParticipants((prev) =>
            prev.map((p) => (p.identity === participant.identity ? { ...p, connectionQuality: mapped } : p))
          );
        });

        room.on(RoomEvent.Reconnecting, () => {
          if (roomRef.current === room) {
            setReconnecting(true);
          }
        });

        room.on(RoomEvent.Reconnected, () => {
          if (roomRef.current === room) {
            setReconnecting(false);
            syncParticipantsAndVideo(room);
          }
        });

        room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
          setAudioBlocked(!room.canPlaybackAudio);
        });

        room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
          if (roomRef.current !== room) return;
          const wasMic = Boolean(room.localParticipant?.isMicrophoneEnabled);
          const wasCam = Boolean(room.localParticipant?.isCameraEnabled);
          const currentRoom = activeRoomRef.current;
          console.warn('[Lantern] Disconnected from voice:', reason ?? 'unknown');
          roomRef.current = null;
          detachAllAudio();

          const nonRecoverable =
            manualLeaveRef.current ||
            reason === DisconnectReason.CLIENT_INITIATED ||
            reason === DisconnectReason.DUPLICATE_IDENTITY ||
            reason === DisconnectReason.PARTICIPANT_REMOVED ||
            reason === DisconnectReason.ROOM_DELETED;

          if (!nonRecoverable) {
            scheduleAutoRejoin(currentRoom, wasMic, wasCam, 'Lantern');
            return;
          }

          setJoined(false);
          setConnecting(false);
          setReconnecting(false);
          setSwitchingProvider(false);
          setMicEnabled(false);
          setCamEnabled(false);
          setSpeakingIds(new Set());
          setConnectedIds(new Set());
          setVideoTracks({});
          setConnectionQualities({});
          setParticipants([]);
          if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
            setError('Voice connected in another tab or device.');
          } else if (reason === DisconnectReason.PARTICIPANT_REMOVED) {
            setError('You were removed from voice.');
          }
        });

        await preparePromise;
        await room.connect(tokenRes.url, tokenRes.token);

        // Attach any audio tracks already subscribed upon connect
        for (const rp of room.remoteParticipants.values()) {
          for (const pub of rp.audioTrackPublications.values()) {
            if (pub.track && pub.isSubscribed) {
              attachAudioTrack(pub.track as RemoteTrack, pub, rp.identity);
            }
          }
        }

        // Try starting audio playback right away (inside user click gesture)
        try {
          await room.startAudio();
        } catch {
          // Will be reflected by room.canPlaybackAudio
        }
        setAudioBlocked(!room.canPlaybackAudio);

        // Hidden spectators are listen-only and never publish mic or camera.
        // Restore open mic whenever the user had mic enabled (even if PTT is enabled).
        if (!isHidden && shouldEnableMic) {
          try {
            await room.localParticipant.setMicrophoneEnabled(true);
          } catch (micErr) {
            const msg = micErr instanceof Error ? micErr.message : 'Microphone permission denied';
            setError(`Connected (listen-only): ${msg}`);
          }
        }

        // Preserve active camera seamlessly when entering or leaving a breakout room
        if (!isHidden && shouldEnableCam) {
          try {
            await room.localParticipant.setCameraEnabled(true);
            await syncVideoProcessor(room);
          } catch (camErr) {
            const msg = camErr instanceof Error ? camErr.message : 'Could not restore camera';
            setError(msg);
          }
        }

        syncParticipantsAndVideo(room);
        autoRejoinAttemptsRef.current = 0;
        setJoined(true);
        setConnecting(false);
        setReconnecting(false);
        setSwitchingProvider(false);
        setError(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to connect to Lantern relay';
        if (opts?.isAutoRejoin && !manualLeaveRef.current) {
          if (roomRef.current) {
            const stale = roomRef.current;
            roomRef.current = null;
            void stale.disconnect().catch(() => {});
          }
          detachAllAudio();
          scheduleAutoRejoin(targetRoom, shouldEnableMic, shouldEnableCam, 'Lantern', msg);
          return;
        }
        const isSignalUnreachable =
          /signal connection|networkerror|failed to fetch|econnrefused|unreachable/i.test(msg);
        await leave();
        if (isSignalUnreachable) {
          setConfigured(false);
          configuredRef.current = false;
          setActiveRoom(targetRoom);
          setHiddenSpectator(spectatorMode);
          hiddenSpectatorRef.current = spectatorMode;
          setJoined(true);
          setConnecting(false);
          setReconnecting(false);
          setSwitchingProvider(false);
          setError('Voice server unreachable. Switched to room text chat.');
        } else {
          setConnecting(false);
          setReconnecting(false);
          setSwitchingProvider(false);
          setError(msg);
        }
      }
    },
    [clearAutoRejoinTimer, detachAllAudio, gameCode, identity, leave, name, scheduleAutoRejoin, syncAudioMetersFromMap, syncParticipantsAndVideo, syncVideoProcessor]
  );

  joinRef.current = join;

  const prepareConnection = useCallback(() => {
    const url = livekitUrlRef.current;
    const room = roomRef.current;
    if (room && url) {
      void room.prepareConnection(url).catch(() => {});
    }
  }, []);

  const switchRoom = useCallback(
    async (roomId: VoiceRoomId) => {
      if (roomId !== activeRoomRef.current) {
        setParticipants([]);
        setConnectedIds(new Set());
        setVideoTracks({});
        setSpeakingIds(new Set());
        setConnectionQualities({});
      }
      setActiveRoom(roomId);
      if (joined || connecting) {
        await join(roomId);
      }
    },
    [connecting, join, joined]
  );

  const toggleMic = useCallback(async () => {
    if (!configuredRef.current || isSpectatorRef.current || hiddenSpectatorRef.current) return;
    const cf = cfClientRef.current;
    if (cf) {
      try {
        setError(null);
        const nextEnabled = !cf.isMicrophoneEnabled;
        desiredMicEnabledRef.current = nextEnabled;
        await cf.setMicrophoneEnabled(nextEnabled);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not toggle microphone');
      }
      return;
    }
    const room = roomRef.current;
    if (!room) {
      desiredMicEnabledRef.current = true;
      await join(activeRoom);
      return;
    }
    try {
      setError(null);
      const nextEnabled = !room.localParticipant.isMicrophoneEnabled;
      desiredMicEnabledRef.current = nextEnabled;
      await room.localParticipant.setMicrophoneEnabled(nextEnabled);
      syncParticipantsAndVideo(room);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not toggle microphone');
    }
  }, [activeRoom, join, syncParticipantsAndVideo]);

  const toggleCam = useCallback(async () => {
    if (!configuredRef.current || isSpectatorRef.current || hiddenSpectatorRef.current) return;
    clearDawnCamRestoreTimer();
    // During Night in Town Square, keep camera off and toggle whether it resumes at dawn.
    if (isNightPhaseRef.current && activeRoom === 'town-square') {
      const nextRestore = !camRestoreAfterNightRef.current;
      camRestoreAfterNightRef.current = nextRestore;
      setCamPausedForNight(nextRestore);
      const cf = cfClientRef.current;
      if (cf && cf.isCameraEnabled) {
        try {
          await cf.setCameraEnabled(false);
        } catch {
          // ignore
        }
      }
      const room = roomRef.current;
      if (room && room.localParticipant.isCameraEnabled) {
        try {
          await room.localParticipant.setCameraEnabled(false);
          processorRef.current = null;
          setEffectsStatus('idle');
          setEffectsError(null);
          syncParticipantsAndVideo(room);
        } catch {
          // ignore
        }
      }
      return;
    }
    const cf = cfClientRef.current;
    if (cf) {
      try {
        setError(null);
        await cf.setCameraEnabled(!cf.isCameraEnabled);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not toggle camera');
      }
      return;
    }
    const room = roomRef.current;
    if (!room) {
      await join(activeRoom);
      const nextCF = cfClientRef.current as CloudflareMediaClient | null;
      if (nextCF && !hiddenSpectatorRef.current && !(isNightPhaseRef.current && activeRoom === 'town-square')) {
        try {
          await nextCF.setCameraEnabled(true);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not enable camera');
        }
        return;
      }
      const nextRoom = roomRef.current as Room | null;
      if (nextRoom && !hiddenSpectatorRef.current && !(isNightPhaseRef.current && activeRoom === 'town-square')) {
        try {
          await nextRoom.localParticipant.setCameraEnabled(true);
          await syncVideoProcessor(nextRoom);
          syncParticipantsAndVideo(nextRoom);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not enable camera');
        }
      }
      return;
    }
    try {
      setError(null);
      const nextEnabled = !room.localParticipant.isCameraEnabled;
      await room.localParticipant.setCameraEnabled(nextEnabled);
      if (nextEnabled) {
        await syncVideoProcessor(room);
      } else {
        processorRef.current = null;
        setEffectsStatus('idle');
        setEffectsError(null);
      }
      syncParticipantsAndVideo(room);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not toggle camera');
    }
  }, [activeRoom, clearDawnCamRestoreTimer, join, syncParticipantsAndVideo, syncVideoProcessor]);

  // Automatically disable camera during Night in Town Square and restore it at Day if it was enabled.
  useEffect(() => {
    const room = roomRef.current;
    const cf = cfClientRef.current;
    if (isNightPhase && activeRoom === 'town-square') {
      clearDawnCamRestoreTimer();
      if (cf && !isSpectatorRef.current && !hiddenSpectatorRef.current && cf.isCameraEnabled) {
        camRestoreAfterNightRef.current = true;
        setCamPausedForNight(true);
        void cf.setCameraEnabled(false).catch(() => {});
        return;
      }
      if (room && !isSpectatorRef.current && !hiddenSpectatorRef.current && room.localParticipant.isCameraEnabled) {
        camRestoreAfterNightRef.current = true;
        setCamPausedForNight(true);
        void room.localParticipant
          .setCameraEnabled(false)
          .then(() => {
            processorRef.current = null;
            setEffectsStatus('idle');
            setEffectsError(null);
            if (roomRef.current === room) {
              syncParticipantsAndVideo(room);
            }
          })
          .catch(() => {});
      }
      return;
    }
    if (!isNightPhase && camRestoreAfterNightRef.current) {
      camRestoreAfterNightRef.current = false;
      setCamPausedForNight(false);
      clearDawnCamRestoreTimer();
      if (!joined || isSpectatorRef.current || hiddenSpectatorRef.current) return;
      // Stagger Dawn camera re-publish across 0..1500ms so large tables don't trigger a
      // synchronized burst of WebRTC SDP renegotiations on the exact same millisecond.
      const staggerMs = Math.floor(Math.random() * 1500);
      dawnCamRestoreTimerRef.current = window.setTimeout(() => {
        dawnCamRestoreTimerRef.current = null;
        if (isNightPhaseRef.current && activeRoomRef.current === 'town-square') return;
        if (isSpectatorRef.current || hiddenSpectatorRef.current) return;
        const curCF = cfClientRef.current;
        if (curCF && !curCF.isCameraEnabled) {
          void curCF.setCameraEnabled(true).catch((err) => {
            setError(err instanceof Error ? err.message : 'Could not restore camera at dawn');
          });
          return;
        }
        const curRoom = roomRef.current;
        if (curRoom && !curRoom.localParticipant.isCameraEnabled) {
          void curRoom.localParticipant
            .setCameraEnabled(true)
            .then(() => syncVideoProcessor(curRoom))
            .then(() => {
              if (roomRef.current === curRoom) {
                syncParticipantsAndVideo(curRoom);
              }
            })
            .catch((err) => {
              setError(err instanceof Error ? err.message : 'Could not restore camera at dawn');
            });
        }
      }, staggerMs);
    }
  }, [isNightPhase, activeRoom, joined, clearDawnCamRestoreTimer, syncParticipantsAndVideo, syncVideoProcessor]);

  const setAutoFrame = useCallback(
    (enabled: boolean) => {
      setAutoFrameState(enabled);
      autoFrameRef.current = enabled;
      localStorage.setItem('wt_cam_auto_frame', enabled ? 'true' : 'false');
      if (cfClientRef.current) {
        void cfClientRef.current.updateEffectsConfig({
          autoFrame: enabled,
          backgroundBlur: backgroundBlurRef.current,
        });
      } else {
        void syncVideoProcessor(roomRef.current);
      }
    },
    [syncVideoProcessor]
  );

  const setBackgroundBlur = useCallback(
    (enabled: boolean) => {
      setBackgroundBlurState(enabled);
      backgroundBlurRef.current = enabled;
      localStorage.setItem('wt_cam_bg_blur', enabled ? 'true' : 'false');
      if (cfClientRef.current) {
        void cfClientRef.current.updateEffectsConfig({
          autoFrame: autoFrameRef.current,
          backgroundBlur: enabled,
        });
      } else {
        void syncVideoProcessor(roomRef.current);
      }
    },
    [syncVideoProcessor]
  );

  const setPttKey = useCallback((code: string) => {
    const clean = code && code !== 'Space' ? code : 'KeyV';
    setPttKeyState(clean);
    localStorage.setItem('wt_ptt_key', clean);
  }, []);

  const setPushToTalk = useCallback(
    (enabled: boolean) => {
      pushToTalkRef.current = enabled;
      desiredMicEnabledRef.current = !enabled;
      setPushToTalkState(enabled);
      localStorage.setItem('wt_push_to_talk', enabled ? 'true' : 'false');
      const cf = cfClientRef.current;
      if (cf) {
        if (enabled && cf.isMicrophoneEnabled) {
          void cf.setMicrophoneEnabled(false);
        } else if (!enabled && !hiddenSpectatorRef.current && !cf.isMicrophoneEnabled) {
          void cf.setMicrophoneEnabled(true);
        }
        return;
      }
      const room = roomRef.current;
      if (room && enabled && room.localParticipant.isMicrophoneEnabled) {
        void room.localParticipant.setMicrophoneEnabled(false).then(() => {
          syncParticipantsAndVideo(room);
        });
      } else if (
        room &&
        !enabled &&
        !hiddenSpectatorRef.current &&
        !room.localParticipant.isMicrophoneEnabled
      ) {
        void room.localParticipant.setMicrophoneEnabled(true).then(() => {
          syncParticipantsAndVideo(room);
        });
      }
    },
    [syncParticipantsAndVideo]
  );

  // Sync voiceConfigured flag from /api/config once loaded.
  useEffect(() => {
    if (!voiceConfigured && configuredRef.current) {
      configuredRef.current = false;
      setConfigured(false);
    }
  }, [voiceConfigured]);

  const setParticipantVolume = useCallback((targetIdentity: string, volumePct: number) => {
    if (!targetIdentity) return;
    const clamped = clampVolumePct(volumePct);
    const mediaVol = toMediaVolume(clamped);

    setParticipantVolumes((prev) => {
      const next = { ...prev };
      if (clamped === DEFAULT_PARTICIPANT_VOLUME) {
        delete next[targetIdentity];
      } else {
        next[targetIdentity] = clamped;
      }
      participantVolumesRef.current = next;
      try {
        if (Object.keys(next).length === 0) {
          localStorage.removeItem(PARTICIPANT_VOLUMES_STORAGE_KEY);
        } else {
          localStorage.setItem(PARTICIPANT_VOLUMES_STORAGE_KEY, JSON.stringify(next));
        }
      } catch {
        // ignore storage errors
      }
      return next;
    });

    const cf = cfClientRef.current;
    if (cf) {
      cf.setParticipantVolume(targetIdentity, mediaVol);
    }
    const room = roomRef.current;
    if (room) {
      for (const rp of room.remoteParticipants.values()) {
        if (rp.identity === targetIdentity) {
          rp.setVolume(mediaVol);
        }
      }
    }
  }, []);

  const resetParticipantVolumes = useCallback(() => {
    participantVolumesRef.current = {};
    setParticipantVolumes({});
    try {
      localStorage.removeItem(PARTICIPANT_VOLUMES_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    const defaultMediaVol = toMediaVolume(DEFAULT_PARTICIPANT_VOLUME);
    const cf = cfClientRef.current;
    if (cf) {
      cf.setAllParticipantVolumes(defaultMediaVol);
    }
    const room = roomRef.current;
    if (room) {
      for (const rp of room.remoteParticipants.values()) {
        rp.setVolume(defaultMediaVol);
      }
    }
  }, []);

  const unlockAudio = useCallback(async () => {
    const cf = cfClientRef.current;
    if (cf) {
      const ok = await cf.unlockAudio();
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume().catch(() => {});
      }
      setAudioBlocked(!ok);
      return;
    }
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.startAudio();
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume().catch(() => {});
      }
      setAudioBlocked(!room.canPlaybackAudio);
    } catch {
      setAudioBlocked(true);
    }
  }, []);

  // Automatically switch voice relays when the Storyteller toggles Lantern <-> Cloudveil mid-game.
  useEffect(() => {
    if (!joined) {
      activeProviderRef.current = voiceProvider;
      return;
    }
    if (activeProviderRef.current === voiceProvider) return;
    setSwitchingProvider(true);
    void join(activeRoomRef.current);
  }, [voiceProvider, joined, join]);

  // Re-sync Cloudveil peer tracks whenever the backend broadcasts a cf_voice_update for our subroom.
  useEffect(() => {
    if (!cfUpdateSignal) return;
    const cf = cfClientRef.current;
    if (!cf || cfUpdateSignal.roomId !== activeRoomRef.current) return;
    void cf.syncPeers();
  }, [cfUpdateSignal]);

  // Rejoin automatically if spectator status changes while connected (e.g. claiming a seat or stepping down)
  useEffect(() => {
    if (!joined || connecting) return;
    if (Boolean(isSpectator) !== hiddenSpectatorRef.current) {
      void join(activeRoom);
    }
  }, [isSpectator, joined, connecting, activeRoom, join]);

  // Push-to-Talk configurable key listener (Space is reserved for Raise Hand)
  useEffect(() => {
    if (!joined || !pushToTalk || hiddenSpectator) return;

    const isEditable = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== pttKey || e.code === 'Space' || e.repeat || isEditable(e.target)) return;
      e.preventDefault();
      if (pttActiveRef.current) return;
      pttActiveRef.current = true;
      const cf = cfClientRef.current;
      if (cf) {
        void cf.setMicrophoneEnabled(true);
        return;
      }
      const room = roomRef.current;
      if (room) {
        void room.localParticipant.setMicrophoneEnabled(true).then(() => {
          syncParticipantsAndVideo(room);
        });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== pttKey || !pttActiveRef.current) return;
      pttActiveRef.current = false;
      const cf = cfClientRef.current;
      if (cf) {
        void cf.setMicrophoneEnabled(false);
        return;
      }
      const room = roomRef.current;
      if (room) {
        void room.localParticipant.setMicrophoneEnabled(false).then(() => {
          syncParticipantsAndVideo(room);
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      pttActiveRef.current = false;
    };
  }, [joined, pushToTalk, pttKey, syncParticipantsAndVideo]);

  // Disconnect on unmount
  useEffect(() => {
    return () => {
      manualLeaveRef.current = true;
      clearAutoRejoinTimer();
      clearDawnCamRestoreTimer();
      const existing = roomRef.current;
      const existingCF = cfClientRef.current;
      roomRef.current = null;
      cfClientRef.current = null;
      detachAllAudio();
      if (existing) {
        void existing.disconnect();
      }
      if (existingCF) {
        void existingCF.disconnect();
      }
    };
  }, [clearAutoRejoinTimer, clearDawnCamRestoreTimer, detachAllAudio]);

  return {
    activeRoom,
    voiceProvider,
    switchingProvider,
    joined,
    connecting,
    reconnecting,
    hiddenSpectator,
    configured,
    error,
    audioBlocked,
    micEnabled,
    camEnabled,
    camPausedForNight,
    autoFrame,
    backgroundBlur,
    effectsStatus,
    effectsError,
    pushToTalk,
    pttKey,
    speakingIds,
    connectedIds,
    videoTracks,
    connectionQualities,
    participants,
    participantVolumes,
    join,
    leave,
    switchRoom,
    prepareConnection,
    toggleMic,
    toggleCam,
    setAutoFrame,
    setBackgroundBlur,
    setPushToTalk,
    setPttKey,
    setParticipantVolume,
    resetParticipantVolumes,
    unlockAudio,
  };
}
