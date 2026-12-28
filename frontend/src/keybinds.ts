export type KeybindAction =
  | 'raiseHand'
  | 'pushToTalk'
  | 'toggleCamera'
  | 'leaveVoiceRoom'
  | 'focusChat'
  | 'toggleScript'
  | 'toggleNightOrder'
  | 'toggleVoteHistory'
  | 'openPreferences'
  | 'toggleFullscreen'
  | 'toggleNightPhase'
  | 'callToTown'
  | 'revealGrimoire'
  | 'openScriptLoader'
  | 'openCustomBag';

export type KeybindsMap = Record<KeybindAction, string>;

export interface KeybindMeta {
  id: KeybindAction;
  label: string;
  group: 'general' | 'storyteller';
  defaultCode: string;
}

export const KEYBIND_DEFINITIONS: KeybindMeta[] = [
  // General & Voice
  { id: 'raiseHand', label: 'Raise Hand / Cast Vote', group: 'general', defaultCode: 'Space' },
  { id: 'pushToTalk', label: 'Push-to-Talk / Mic', group: 'general', defaultCode: 'KeyV' },
  { id: 'toggleCamera', label: 'Toggle Camera', group: 'general', defaultCode: 'Comma' },
  { id: 'focusChat', label: 'Open & Focus Chat', group: 'general', defaultCode: 'Enter' },
  { id: 'leaveVoiceRoom', label: 'Leave Whisper / Town Square', group: 'general', defaultCode: 'Backspace' },
  { id: 'toggleScript', label: 'Script & Role Reference', group: 'general', defaultCode: 'KeyC' },
  { id: 'toggleNightOrder', label: 'Night Order Sheet', group: 'general', defaultCode: 'KeyO' },
  { id: 'toggleVoteHistory', label: 'Vote History', group: 'general', defaultCode: 'KeyH' },
  { id: 'openPreferences', label: 'Preferences & Shortcuts', group: 'general', defaultCode: 'KeyQ' },
  { id: 'toggleFullscreen', label: 'Toggle Fullscreen', group: 'general', defaultCode: 'F11' },

  // Storyteller
  { id: 'toggleNightPhase', label: 'Toggle Day / Night Phase', group: 'storyteller', defaultCode: 'KeyN' },
  { id: 'callToTown', label: 'Call to Town / Recall Gong', group: 'storyteller', defaultCode: 'KeyR' },
  { id: 'revealGrimoire', label: 'Reveal / Hide Grimoire', group: 'storyteller', defaultCode: 'KeyG' },
  { id: 'openScriptLoader', label: 'Change Script', group: 'storyteller', defaultCode: 'KeyE' },
  { id: 'openCustomBag', label: 'Build Custom Bag', group: 'storyteller', defaultCode: 'KeyB' },
];

export const DEFAULT_KEYBINDS: KeybindsMap = KEYBIND_DEFINITIONS.reduce((acc, item) => {
  acc[item.id] = item.defaultCode;
  return acc;
}, {} as KeybindsMap);

const LOCAL_KEYBINDS_STORAGE_KEY = 'wt_keybinds';

export function resolveKeybinds(
  saved?: Partial<Record<string, string>> | null,
  pttKeyFallback?: string
): KeybindsMap {
  const result: KeybindsMap = { ...DEFAULT_KEYBINDS };
  if (pttKeyFallback && pttKeyFallback !== 'Space') {
    result.pushToTalk = pttKeyFallback;
  }
  if (saved) {
    for (const def of KEYBIND_DEFINITIONS) {
      const val = saved[def.id];
      if (typeof val === 'string') {
        result[def.id] = def.id === 'pushToTalk' && val === 'Space' ? 'KeyV' : val;
      }
    }
  }
  return result;
}

export function loadLocalKeybinds(pttKeyFallback?: string): KeybindsMap {
  try {
    const raw = localStorage.getItem(LOCAL_KEYBINDS_STORAGE_KEY);
    if (!raw) return resolveKeybinds(null, pttKeyFallback);
    return resolveKeybinds(JSON.parse(raw) as Partial<Record<string, string>>, pttKeyFallback);
  } catch {
    return resolveKeybinds(null, pttKeyFallback);
  }
}

export function saveLocalKeybinds(keybinds: KeybindsMap): void {
  try {
    localStorage.setItem(LOCAL_KEYBINDS_STORAGE_KEY, JSON.stringify(keybinds));
  } catch {
    // ignore storage quota errors
  }
}

export function formatKeybindCode(code: string): string {
  if (!code) return 'Unbound';
  if (code === 'Space') return 'SPACE';
  if (code === 'Enter') return 'ENTER';
  if (code === 'Backspace') return 'BACKSPACE';
  if (code === 'Comma') return ',';
  if (code === 'Period') return '.';
  if (code === 'Slash') return '/';
  if (code === 'Backquote') return '`';
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  if (code === 'Minus') return '-';
  if (code === 'Equal') return '=';
  if (code === 'Semicolon') return ';';
  if (code === 'Quote') return "'";
  if (code === 'Tab') return 'TAB';
  if (code === 'CapsLock') return 'CAPS';
  if (code === 'ShiftLeft') return 'L-SHIFT';
  if (code === 'ShiftRight') return 'R-SHIFT';
  if (code === 'ControlLeft') return 'L-CTRL';
  if (code === 'ControlRight') return 'R-CTRL';
  if (code === 'AltLeft') return 'L-ALT';
  if (code === 'AltRight') return 'R-ALT';
  if (code.startsWith('Key')) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit')) return code.slice(5);
  return code.toUpperCase();
}
