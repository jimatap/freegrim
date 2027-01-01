import { api } from '../api/client';
import type { Role, UserSession } from '../types/game';

const STORAGE_KEY = 'wt_custom_characters_v1';

export function readLocalCustomCharacters(): Role[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((r): r is Role => Boolean(r && typeof r === 'object' && typeof r.name === 'string'));
  } catch {
    return [];
  }
}

export function writeLocalCustomCharacters(list: Role[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

export function normalizeCustomRole(role: Role): Role {
  return {
    id: (role.id || '').trim() || `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: role.name.trim(),
    team: role.team || 'citizen',
    subtype: role.subtype,
    ability: (role.ability || '').trim(),
    firstNight: Math.max(0, Math.min(999, Number(role.firstNight) || 0)),
    firstNightReminder: (role.firstNightReminder || '').trim(),
    firstNightAction: role.firstNightAction,
    otherNight: Math.max(0, Math.min(999, Number(role.otherNight) || 0)),
    otherNightReminder: (role.otherNightReminder || '').trim(),
    otherNightAction: role.otherNightAction,
    reminders: Array.isArray(role.reminders)
      ? role.reminders.map((r) => String(r).trim()).filter(Boolean)
      : [],
    reminderDescriptions: role.reminderDescriptions,
    setup: Boolean(role.setup),
    setupModifiers: role.setupModifiers,
    disguiseTeams: role.disguiseTeams,
    iconKey: (role.iconKey || '').trim() || 'eye',
    imageUrl: role.imageUrl?.trim() || undefined,
  };
}

/** Find an existing character in the user's custom library matching by ID or by (name + team). */
export function findLibraryMatch(library: Role[], candidate: Role): Role | undefined {
  const byId = library.find((c) => c.id === candidate.id);
  if (byId) return byId;
  const cleanName = (candidate.name || '').trim().toLowerCase();
  if (!cleanName) return undefined;
  return library.find(
    (c) => c.name.trim().toLowerCase() === cleanName && c.team === candidate.team
  );
}

export async function loadCustomCharacters(user: UserSession | null | undefined): Promise<Role[]> {
  const local = readLocalCustomCharacters();
  if (!user || user.isGuest) {
    return local;
  }
  try {
    const res = await api.listCustomCharacters();
    const remote = Array.isArray(res.characters) ? res.characters : [];
    writeLocalCustomCharacters(remote);
    return remote;
  } catch {
    return local;
  }
}

export async function saveCustomCharacterToLibrary(
  role: Role,
  user: UserSession | null | undefined,
  options: { overwrite: boolean; targetId?: string }
): Promise<{ saved: Role; library: Role[] }> {
  const normalized = normalizeCustomRole({
    ...role,
    id:
      options.overwrite && options.targetId
        ? options.targetId
        : options.overwrite
        ? role.id
        : `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  });

  if (user && !user.isGuest) {
    const res = await api.saveCustomCharacter(normalized, options.overwrite);
    const saved = res.character;
    const current = readLocalCustomCharacters();
    const next = [saved, ...current.filter((c) => c.id !== saved.id)];
    writeLocalCustomCharacters(next);
    return { saved, library: next };
  }

  const current = readLocalCustomCharacters();
  const next = [normalized, ...current.filter((c) => c.id !== normalized.id)];
  writeLocalCustomCharacters(next);
  return { saved: normalized, library: next };
}

export async function deleteCustomCharacterFromLibrary(
  id: string,
  user: UserSession | null | undefined
): Promise<Role[]> {
  if (user && !user.isGuest) {
    await api.deleteCustomCharacter(id);
  }
  const current = readLocalCustomCharacters();
  const next = current.filter((c) => c.id !== id);
  writeLocalCustomCharacters(next);
  return next;
}
