import { useEffect, useState } from 'react';

const STORAGE_KEY = 'gc_disable_gif_animations';
const CHANGE_EVENT = 'gc-avatar-motion-change';

export function getDisableGifAnimations(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveDisableGifAnimations(disabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, disabled ? 'true' : 'false');
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent<boolean>(CHANGE_EVENT, { detail: disabled }));
}

export function useDisableGifAnimations(): boolean {
  const [disabled, setDisabled] = useState<boolean>(() => getDisableGifAnimations());

  useEffect(() => {
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail;
      setDisabled(typeof detail === 'boolean' ? detail : getDisableGifAnimations());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setDisabled(e.newValue === 'true');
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
