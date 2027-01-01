import { useEffect, useState } from 'react';

const STORAGE_KEY = 'gc_disable_gif_animations';
const NAMEPLATE_MOTION_KEY = 'gc_disable_nameplate_animations';
const REDUCE_UI_MOTION_KEY = 'gc_reduce_ui_animations';
const CHANGE_EVENT = 'gc-avatar-motion-change';

export function getDisableGifAnimations(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true' || localStorage.getItem(REDUCE_UI_MOTION_KEY) === 'true';
  } catch {
    return false;
  }
}

export function getRawDisableGifAnimations(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function getDisableNameplateAnimations(): boolean {
  try {
    return localStorage.getItem(NAMEPLATE_MOTION_KEY) === 'true';
  } catch {
    return false;
  }
}

export function getReduceUiAnimations(): boolean {
  try {
    return localStorage.getItem(REDUCE_UI_MOTION_KEY) === 'true';
  } catch {
    return false;
  }
}

export function applyMotionPreferences(): void {
  if (typeof document === 'undefined') return;
  const disableNameplate = getDisableNameplateAnimations();
  const reduceUi = getReduceUiAnimations();
  document.documentElement.dataset.disableNameplateMotion = disableNameplate || reduceUi ? 'true' : 'false';
  document.documentElement.dataset.reduceMotion = reduceUi ? 'true' : 'false';
}

export function saveDisableGifAnimations(disabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, disabled ? 'true' : 'false');
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent<boolean>(CHANGE_EVENT, { detail: getDisableGifAnimations() }));
}

export function saveDisableNameplateAnimations(disabled: boolean): void {
  try {
    localStorage.setItem(NAMEPLATE_MOTION_KEY, disabled ? 'true' : 'false');
  } catch {
    // ignore storage quota errors
  }
  applyMotionPreferences();
}

export function saveReduceUiAnimations(disabled: boolean): void {
  try {
    localStorage.setItem(REDUCE_UI_MOTION_KEY, disabled ? 'true' : 'false');
  } catch {
    // ignore storage quota errors
  }
  applyMotionPreferences();
  window.dispatchEvent(new CustomEvent<boolean>(CHANGE_EVENT, { detail: getDisableGifAnimations() }));
}

export function useDisableGifAnimations(): boolean {
  const [disabled, setDisabled] = useState<boolean>(() => getDisableGifAnimations());

  useEffect(() => {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      setDisabled(typeof detail === 'boolean' ? detail : getDisableGifAnimations());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || e.key === REDUCE_UI_MOTION_KEY) {
        setDisabled(getDisableGifAnimations());
      }
      if (e.key === NAMEPLATE_MOTION_KEY || e.key === REDUCE_UI_MOTION_KEY) {
        applyMotionPreferences();
      }
    };
    window.addEventListener(CHANGE_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return disabled;
}
