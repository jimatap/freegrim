import { useCallback, useEffect, useRef, useState } from 'react';

const STORAGE_KEY = 'wt_table_ambience_v2';

export interface AmbienceSettings {
  hearthEnabled: boolean;
  hearthVolume: number;
  rainEnabled: boolean;
  rainVolume: number;
  bellEnabled: boolean;
  bellVolume: number;
  phaseChimeEnabled: boolean;
}

const DEFAULT_SETTINGS: AmbienceSettings = {
  hearthEnabled: false,
  hearthVolume: 0.65,
  rainEnabled: false,
  rainVolume: 0.6,
  bellEnabled: true,
  bellVolume: 0.8,
  phaseChimeEnabled: false,
};

function clampVolume(v: unknown, fallback: number): number {
  if (typeof v !== 'number' || Number.isNaN(v)) return fallback;
  return Math.max(0, Math.min(1, v));
}

function loadSettings(): AmbienceSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AmbienceSettings>;
    return {
      hearthEnabled: Boolean(parsed.hearthEnabled),
      hearthVolume: clampVolume(parsed.hearthVolume, DEFAULT_SETTINGS.hearthVolume),
      rainEnabled: Boolean(parsed.rainEnabled),
      rainVolume: clampVolume(parsed.rainVolume, DEFAULT_SETTINGS.rainVolume),
      bellEnabled: parsed.bellEnabled === undefined ? DEFAULT_SETTINGS.bellEnabled : Boolean(parsed.bellEnabled),
      bellVolume: clampVolume(parsed.bellVolume, DEFAULT_SETTINGS.bellVolume),
      phaseChimeEnabled: Boolean(parsed.phaseChimeEnabled),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function saveSettings(settings: AmbienceSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export interface TableAmbienceController {
  settings: AmbienceSettings;
  anyLoopActive: boolean;
  autoplayBlocked: boolean;
  playbackError: string | null;
  setHearthEnabled: (enabled: boolean) => void;
  setHearthVolume: (volume: number) => void;
  setRainEnabled: (enabled: boolean) => void;
  setRainVolume: (volume: number) => void;
  setBellEnabled: (enabled: boolean) => void;
  setBellVolume: (volume: number) => void;
  setPhaseChimeEnabled: (enabled: boolean) => void;
  playClocktowerChime: (volumeScale?: number) => void;
}

export function useTableAmbience(hasPro: boolean): TableAmbienceController {
  const [settings, setSettings] = useState<AmbienceSettings>(() => loadSettings());
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const hearthAudioRef = useRef<HTMLAudioElement | null>(null);
  const rainAudioRef = useRef<HTMLAudioElement | null>(null);
  const bellAudioRef = useRef<HTMLAudioElement | null>(null);
  const settingsRef = useRef<AmbienceSettings>(settings);
  settingsRef.current = settings;

  const updateSettings = useCallback((updater: (prev: AmbienceSettings) => AmbienceSettings) => {
    setSettings((prev) => {
      const next = updater(prev);
      saveSettings(next);
      return next;
    });
  }, []);

  const ensureLoopAudio = useCallback(
    (ref: React.MutableRefObject<HTMLAudioElement | null>, src: string) => {
      if (!ref.current) {
        const audio = new Audio(src);
        audio.loop = true;
        audio.preload = 'auto';
        audio.addEventListener('error', () => {
          ref.current = null;
          setPlaybackError(`Could not load audio file (${src}).`);
        });
        ref.current = audio;
      }
      return ref.current;
    },
    []
  );

  const startLoopTrack = useCallback(
    (ref: React.MutableRefObject<HTMLAudioElement | null>, src: string, volume: number) => {
      const audio = ensureLoopAudio(ref, src);
      audio.volume = clampVolume(volume, 0.6);
      setPlaybackError(null);
      const p = audio.play();
      if (p) {
        p.then(() => {
          setAutoplayBlocked(false);
          setPlaybackError(null);
        }).catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'NotAllowedError') {
            setAutoplayBlocked(true);
          } else {
            setPlaybackError(err instanceof Error ? err.message : 'Audio playback failed.');
          }
        });
      }
    },
    [ensureLoopAudio]
  );

  const stopLoopTrack = useCallback((ref: React.MutableRefObject<HTMLAudioElement | null>) => {
    if (ref.current) {
      ref.current.pause();
    }
  }, []);

  const hearthShouldPlay = hasPro && settings.hearthEnabled;
  const rainShouldPlay = hasPro && settings.rainEnabled;

  // Sync saved state & volume updates (e.g. on initial mount or when hasPro changes).
  useEffect(() => {
    if (hearthShouldPlay) {
      if (hearthAudioRef.current) {
        hearthAudioRef.current.volume = clampVolume(settings.hearthVolume, 0.65);
        if (hearthAudioRef.current.paused) {
          startLoopTrack(hearthAudioRef, '/audio/hearth-fire.mp3', settings.hearthVolume);
        }
      } else {
        startLoopTrack(hearthAudioRef, '/audio/hearth-fire.mp3', settings.hearthVolume);
      }
    } else {
      stopLoopTrack(hearthAudioRef);
    }
  }, [hearthShouldPlay, settings.hearthVolume, startLoopTrack, stopLoopTrack]);

  useEffect(() => {
    if (rainShouldPlay) {
      if (rainAudioRef.current) {
        rainAudioRef.current.volume = clampVolume(settings.rainVolume, 0.6);
        if (rainAudioRef.current.paused) {
          startLoopTrack(rainAudioRef, '/audio/rain.mp3', settings.rainVolume);
        }
      } else {
        startLoopTrack(rainAudioRef, '/audio/rain.mp3', settings.rainVolume);
      }
    } else {
      stopLoopTrack(rainAudioRef);
    }
  }, [rainShouldPlay, settings.rainVolume, startLoopTrack, stopLoopTrack]);

  // If browser autoplay policy blocked resuming a saved loop on mount, resume on first user interaction.
  useEffect(() => {
    if (!autoplayBlocked || (!hearthShouldPlay && !rainShouldPlay)) return;
    const resume = () => {
      if (hearthShouldPlay) {
        startLoopTrack(hearthAudioRef, '/audio/hearth-fire.mp3', settingsRef.current.hearthVolume);
      }
      if (rainShouldPlay) {
        startLoopTrack(rainAudioRef, '/audio/rain.mp3', settingsRef.current.rainVolume);
      }
    };
    window.addEventListener('pointerdown', resume, { once: true });
    window.addEventListener('keydown', resume, { once: true });
    return () => {
      window.removeEventListener('pointerdown', resume);
      window.removeEventListener('keydown', resume);
    };
  }, [autoplayBlocked, hearthShouldPlay, rainShouldPlay, startLoopTrack]);

  // Clean up audio elements when leaving the table.
  useEffect(() => {
    return () => {
      for (const ref of [hearthAudioRef, rainAudioRef, bellAudioRef]) {
        if (ref.current) {
          ref.current.pause();
          ref.current.src = '';
          ref.current = null;
        }
      }
    };
  }, []);

  const setHearthEnabled = useCallback(
    (enabled: boolean) => {
      // Trigger play/pause synchronously inside the user gesture so Safari and Chrome allow playback.
      if (enabled && hasPro) {
        startLoopTrack(hearthAudioRef, '/audio/hearth-fire.mp3', settingsRef.current.hearthVolume);
      } else {
        stopLoopTrack(hearthAudioRef);
      }
      updateSettings((s) => ({ ...s, hearthEnabled: enabled }));
    },
    [hasPro, startLoopTrack, stopLoopTrack, updateSettings]
  );

  const setRainEnabled = useCallback(
    (enabled: boolean) => {
      if (enabled && hasPro) {
        startLoopTrack(rainAudioRef, '/audio/rain.mp3', settingsRef.current.rainVolume);
      } else {
        stopLoopTrack(rainAudioRef);
      }
      updateSettings((s) => ({ ...s, rainEnabled: enabled }));
    },
    [hasPro, startLoopTrack, stopLoopTrack, updateSettings]
  );

  const setHearthVolume = useCallback(
    (volume: number) => {
      const clamped = clampVolume(volume, settingsRef.current.hearthVolume);
      if (hearthAudioRef.current) hearthAudioRef.current.volume = clamped;
      updateSettings((s) => ({ ...s, hearthVolume: clamped }));
    },
    [updateSettings]
  );

  const setRainVolume = useCallback(
    (volume: number) => {
      const clamped = clampVolume(volume, settingsRef.current.rainVolume);
      if (rainAudioRef.current) rainAudioRef.current.volume = clamped;
      updateSettings((s) => ({ ...s, rainVolume: clamped }));
    },
    [updateSettings]
  );

  const playClocktowerChime = useCallback(
    (volumeScale = 1) => {
      if (!settingsRef.current.bellEnabled) return;
      try {
        if (!bellAudioRef.current) {
          const audio = new Audio('/audio/clocktower-chime.mp3');
          audio.preload = 'auto';
          audio.addEventListener('error', () => {
            bellAudioRef.current = null;
            setPlaybackError('Could not load audio file (/audio/clocktower-chime.mp3).');
          });
          bellAudioRef.current = audio;
        }
        const bell = bellAudioRef.current;
        bell.volume = clampVolume(settingsRef.current.bellVolume * volumeScale, 0.8);
        bell.currentTime = 0;
        setPlaybackError(null);
        const p = bell.play();
        if (p) {
          p.catch((err: unknown) => {
            if (err instanceof DOMException && err.name === 'NotAllowedError') {
              // Ignore autoplay restriction if user has not interacted yet.
              return;
            }
            setPlaybackError(err instanceof Error ? err.message : 'Clocktower bell playback failed.');
          });
        }
      } catch {
        // Ignore audio playback errors.
      }
    },
    []
  );

  return {
    settings,
    anyLoopActive: hearthShouldPlay || rainShouldPlay,
    autoplayBlocked,
    playbackError,
    setHearthEnabled,
    setHearthVolume,
    setRainEnabled,
    setRainVolume,
    setBellEnabled: (enabled) => updateSettings((s) => ({ ...s, bellEnabled: enabled })),
    setBellVolume: (volume) => updateSettings((s) => ({ ...s, bellVolume: clampVolume(volume, s.bellVolume) })),
    setPhaseChimeEnabled: (enabled) => updateSettings((s) => ({ ...s, phaseChimeEnabled: enabled })),
    playClocktowerChime,
  };
}
