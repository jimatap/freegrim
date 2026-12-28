import type {
  Jinx,
  NightAction,
  NightActionKind,
  NightActionReply,
  Role,
  Script,
  SetupModifier,
  StatusEffect,
  TeamType,
  VotingRule,
} from '../types/game';

export const PARLORSPEC_VERSION = '0.3.0';
export const PARLORSPEC_SCHEMA_URI = 'https://parlorspec.org/schemas/v0.3/script.schema.json';

const BUILT_IN_TEAMS: TeamType[] = [
  'citizen',
  'stranger',
  'accomplice',
  'fiend',
  'wanderer',
  'myth',
];

const VALID_VOTING_RULES = new Set<VotingRule>([
  'on_the_block',
  'strict_majority',
  'half_up',
  'plurality',
]);

const VALID_DIFFICULTIES = new Set(['beginner', 'intermediate', 'advanced', 'expert']);

const VALID_ACTION_KINDS = new Set<string>([
  'pick_players',
  'pick_roles',
  'show_number',
  'yes_no',
  'show_info',
  'grimoire_peek',
  'board_peek',
]);

const VALID_REPLIES = new Set<NightActionReply>(['yes_no', 'number', 'role', 'players']);

export interface ParlorSpecNightAction {
  kind: Exclude<NightActionKind, 'grimoire_peek'> | 'board_peek';
  count?: number;
  minCount?: number;
  maxCount?: number;
  prompt?: string;
  reply?: NightActionReply;
}

export interface ParlorSpecNightStep {
  order?: number;
  reminder?: string;
  action?: ParlorSpecNightAction;
}

export type ParlorSpecReminder =
  | string
  | {
      label: string;
      description?: string;
    };

export interface ParlorSpecRole {
  id: string;
  name: string;
  team: string;
  subtype?: 'rule' | 'variant';
  ability: string;
  setup?: boolean;
  setupModifiers?: SetupModifier[];
  reminders?: ParlorSpecReminder[];
  imageUrl?: string;
  night?: {
    first?: ParlorSpecNightStep;
    other?: ParlorSpecNightStep;
  };
  'x-grimcircle'?: {
    iconKey?: string;
    disguiseTeams?: TeamType[];
  };
  'x-iconKey'?: string;
}

export interface ParlorSpecStatus {
  id: string;
  label: string;
  description?: string;
  color?: string;
  icon?: string;
}

export interface ParlorSpecJinx {
  roles: [string, string];
  reason: string;
}

export interface ParlorSpecScript {
  $schema?: string;
  parlorspec: string;
  meta: {
    id: string;
    name: string;
    author?: string;
    version?: string;
    difficulty?: 'beginner' | 'intermediate' | 'advanced' | 'expert';
    description?: string;
    storytellerTitle?: string;
  };
  rules?: {
    votingRule?: VotingRule;
    distributions?: Record<string, Record<string, number>>;
    overflowTeam?: string;
  };
  roles: ParlorSpecRole[];
  statuses?: ParlorSpecStatus[];
  jinxes?: ParlorSpecJinx[];
  'x-grimcircle'?: {
    accentColor?: string;
    difficulty?: string;
  };
  'x-accentColor'?: string;
}

function toKebabSlug(raw: string, fallback: string): string {
  const s = (raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) ? s : fallback;
}

function toIdSlug(raw: string, fallback: string): string {
  const s = (raw || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 64)
    .replace(/[-_]+$/g, '');
  return /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(s) ? s : fallback;
}

function sanitizeActionForSpec(action?: NightAction): ParlorSpecNightAction | undefined {
  if (!action || !VALID_ACTION_KINDS.has(action.kind)) return undefined;
  const kind = (action.kind === 'grimoire_peek' ? 'board_peek' : action.kind) as ParlorSpecNightAction['kind'];
  const out: ParlorSpecNightAction = { kind };
  const prompt = action.prompt?.trim();
  if (prompt) out.prompt = prompt;

  if (kind === 'pick_players' || kind === 'pick_roles') {
    const hasRange = action.minCount != null || action.maxCount != null;
    if (hasRange) {
      if (action.minCount != null) out.minCount = Math.max(0, Math.floor(Number(action.minCount)));
      if (action.maxCount != null) out.maxCount = Math.max(1, Math.floor(Number(action.maxCount)));
    } else {
      out.count = Math.max(1, Math.floor(Number(action.count) || 1));
    }
    if (action.reply && VALID_REPLIES.has(action.reply)) {
      out.reply = action.reply;
    }
  } else if (kind === 'show_info') {
    const hasRange = action.minCount != null || action.maxCount != null;
    if (hasRange) {
      if (action.minCount != null) out.minCount = Math.max(0, Math.floor(Number(action.minCount)));
      if (action.maxCount != null) out.maxCount = Math.max(1, Math.floor(Number(action.maxCount)));
    } else {
      const count = Math.floor(Number(action.count) || 0);
      if (count >= 1) out.count = count;
    }
  }
  return out;
}

function actionFromSpec(action?: ParlorSpecNightAction): NightAction | undefined {
  if (!action || !action.kind) return undefined;
  const kind: NightActionKind = action.kind === 'board_peek' ? 'grimoire_peek' : action.kind;
  return {
    ...action,
    kind,
  };
}

/**
 * Converts an internal GrimCircle Script into a schema-valid ParlorSpec v0.2.0 object.
 */
export function toParlorSpec(script: Script): ParlorSpecScript {
  const name = script.name.trim() || 'Untitled Script';
  const metaId = toKebabSlug(script.id, toKebabSlug(name, 'custom-script'));

  const meta: ParlorSpecScript['meta'] = {
    id: metaId,
    name,
  };
  if (script.author?.trim()) meta.author = script.author.trim();
  if (script.description?.trim()) meta.description = script.description.trim();
  if (script.storytellerTitle?.trim()) meta.storytellerTitle = script.storytellerTitle.trim();

  const extras: NonNullable<ParlorSpecScript['x-grimcircle']> = {};
  if (script.accentColor?.trim()) extras.accentColor = script.accentColor.trim();

  if (script.difficulty?.trim()) {
    const lower = script.difficulty.trim().toLowerCase();
    if (VALID_DIFFICULTIES.has(lower)) {
      meta.difficulty = lower as ParlorSpecScript['meta']['difficulty'];
    } else {
      extras.difficulty = script.difficulty.trim();
    }
  }

  const roleIdMap = new Map<string, string>();
  const usedRoleIds = new Set<string>();
  const roles: ParlorSpecRole[] = script.roles.map((r, i) => {
    const rawId = r.id?.trim() || '';
    let id = toIdSlug(rawId, `role_${i + 1}`);
    if (usedRoleIds.has(id)) {
      id = `${id}_${i + 1}`;
    }
    usedRoleIds.add(id);
    if (rawId) roleIdMap.set(rawId, id);

    const roleName = r.name?.trim() || `Role ${i + 1}`;
    const out: ParlorSpecRole = {
      id,
      name: roleName,
      team: toIdSlug(r.team, 'citizen'),
      ability: r.ability?.trim() || roleName,
    };

    if (r.subtype === 'rule' || r.subtype === 'variant') out.subtype = r.subtype;
    if (r.setup) out.setup = true;
    if (Array.isArray(r.setupModifiers) && r.setupModifiers.length > 0) {
      out.setupModifiers = r.setupModifiers;
    }

    const reminders: ParlorSpecReminder[] = (r.reminders || [])
      .map((s) => s.trim())
      .filter(Boolean)
      .map((label) => {
        const desc = r.reminderDescriptions?.[label]?.trim();
        return desc ? { label, description: desc } : label;
      });
    if (reminders.length > 0) out.reminders = reminders;

    if (r.imageUrl && /^https?:\/\//i.test(r.imageUrl.trim())) {
      out.imageUrl = r.imageUrl.trim();
    }

    const firstAction = sanitizeActionForSpec(r.firstNightAction);
    const otherAction = sanitizeActionForSpec(r.otherNightAction);
    const hasFirst = (Number(r.firstNight) || 0) > 0 || Boolean(r.firstNightReminder?.trim()) || Boolean(firstAction);
    const hasOther = (Number(r.otherNight) || 0) > 0 || Boolean(r.otherNightReminder?.trim()) || Boolean(otherAction);

    if (hasFirst || hasOther) {
      out.night = {};
      if (hasFirst) {
        const step: ParlorSpecNightStep = {};
        if ((Number(r.firstNight) || 0) > 0) step.order = Math.floor(Number(r.firstNight));
        if (r.firstNightReminder?.trim()) step.reminder = r.firstNightReminder.trim();
        if (firstAction) step.action = firstAction;
        out.night.first = step;
      }
      if (hasOther) {
        const step: ParlorSpecNightStep = {};
        if ((Number(r.otherNight) || 0) > 0) step.order = Math.floor(Number(r.otherNight));
        if (r.otherNightReminder?.trim()) step.reminder = r.otherNightReminder.trim();
        if (otherAction) step.action = otherAction;
        out.night.other = step;
      }
    }

    const roleExtras: NonNullable<ParlorSpecRole['x-grimcircle']> = {};
    if (r.iconKey?.trim()) roleExtras.iconKey = r.iconKey.trim();
    if (Array.isArray(r.disguiseTeams) && r.disguiseTeams.length > 0) {
      roleExtras.disguiseTeams = r.disguiseTeams;
    }
    if (Object.keys(roleExtras).length > 0) {
      out['x-grimcircle'] = roleExtras;
    }
    return out;
  });

  const out: ParlorSpecScript = {
    $schema: PARLORSPEC_SCHEMA_URI,
    parlorspec: PARLORSPEC_VERSION,
    meta,
    roles,
  };

  const rulesObj: NonNullable<ParlorSpecScript['rules']> = {};
  if (script.votingRule && VALID_VOTING_RULES.has(script.votingRule)) {
    rulesObj.votingRule = script.votingRule;
  }
  if (script.distributions && Object.keys(script.distributions).length > 0) {
    rulesObj.distributions = script.distributions;
  }
  if (script.overflowTeam?.trim()) {
    rulesObj.overflowTeam = script.overflowTeam.trim();
  }
  if (Object.keys(rulesObj).length > 0) {
    out.rules = rulesObj;
  }

  if (Array.isArray(script.statuses) && script.statuses.length > 0) {
    const usedStatusIds = new Set<string>();
    const statuses: ParlorSpecStatus[] = [];
    script.statuses.forEach((st, i) => {
      const label = st.label?.trim();
      if (!label) return;
      let id = toIdSlug(label, `status_${i + 1}`);
      if (usedStatusIds.has(id)) id = `${id}_${i + 1}`;
      usedStatusIds.add(id);
      const item: ParlorSpecStatus = { id, label };
      if (st.color?.trim()) item.color = st.color.trim();
      if (st.iconKey?.trim()) item.icon = st.iconKey.trim();
      statuses.push(item);
    });
    if (statuses.length > 0) out.statuses = statuses;
  }

  if (Array.isArray(script.jinxes) && script.jinxes.length > 0) {
    const jinxes: ParlorSpecJinx[] = [];
    for (const j of script.jinxes) {
      const r1 = roleIdMap.get(j.role1?.trim() || '');
      const r2 = roleIdMap.get(j.role2?.trim() || '');
      const reason = j.reason?.trim();
      if (r1 && r2 && r1 !== r2 && reason) {
        jinxes.push({ roles: [r1, r2], reason });
      }
    }
    if (jinxes.length > 0) out.jinxes = jinxes;
  }

  if (Object.keys(extras).length > 0) {
    out['x-grimcircle'] = extras;
  }

  return out;
}

export function isParlorSpecPayload(raw: unknown): raw is ParlorSpecScript {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return typeof obj.parlorspec === 'string' || (typeof obj.meta === 'object' && obj.meta !== null);
}

function normalizeTeam(team: unknown): TeamType {
  return BUILT_IN_TEAMS.includes(team as TeamType) ? (team as TeamType) : 'citizen';
}

function normalizeIconKey(iconKey: unknown, validIcons?: Set<string>): string {
  const key = typeof iconKey === 'string' ? iconKey.trim() : '';
  if (!key) return 'star';
  if (validIcons && !validIcons.has(key)) return 'star';
  return key;
}

/**
 * Parses a ParlorSpec v0.2 JSON payload into GrimCircle's internal Script shape.
 */
export function fromParlorSpec(ps: ParlorSpecScript, validIcons?: Set<string>): Script | null {
  const name = ps.meta?.name?.trim();
  if (!name || !Array.isArray(ps.roles) || ps.roles.length === 0) return null;

  const extras = ps['x-grimcircle'];
  const accentColor = extras?.accentColor?.trim() || ps['x-accentColor']?.trim() || '#8a2323';
  const difficulty = ps.meta.difficulty || extras?.difficulty || 'Custom';
  const votingRule =
    ps.rules?.votingRule && VALID_VOTING_RULES.has(ps.rules.votingRule)
      ? ps.rules.votingRule
      : undefined;

  const roles: Role[] = ps.roles.map((r, i) => {
    const reminders: string[] = [];
    const reminderDescriptions: Record<string, string> = {};
    if (Array.isArray(r.reminders)) {
      for (const item of r.reminders) {
        if (typeof item === 'string') {
          const label = item.trim();
          if (label) reminders.push(label);
        } else if (item && typeof item === 'object' && typeof item.label === 'string') {
          const label = item.label.trim();
          if (label) {
            reminders.push(label);
            if (typeof item.description === 'string' && item.description.trim()) {
              reminderDescriptions[label] = item.description.trim();
            }
          }
        }
      }
    }
    return {
      id: r.id?.trim() || `role_${i + 1}`,
      name: r.name?.trim() || `Role ${i + 1}`,
      team: normalizeTeam(r.team),
      subtype: r.subtype === 'rule' || r.subtype === 'variant' ? r.subtype : undefined,
      ability: r.ability || '',
      firstNight: Number(r.night?.first?.order) || 0,
      firstNightReminder: r.night?.first?.reminder || '',
      firstNightAction: actionFromSpec(r.night?.first?.action),
      otherNight: Number(r.night?.other?.order) || 0,
      otherNightReminder: r.night?.other?.reminder || '',
      otherNightAction: actionFromSpec(r.night?.other?.action),
      reminders,
      reminderDescriptions: Object.keys(reminderDescriptions).length > 0 ? reminderDescriptions : undefined,
      setup: Boolean(r.setup),
      setupModifiers: Array.isArray(r.setupModifiers) && r.setupModifiers.length > 0 ? r.setupModifiers : undefined,
      disguiseTeams: r['x-grimcircle']?.disguiseTeams,
      iconKey: normalizeIconKey(r['x-grimcircle']?.iconKey ?? r['x-iconKey'], validIcons),
      imageUrl: r.imageUrl || undefined,
    };
  });

  const statuses: StatusEffect[] | undefined = Array.isArray(ps.statuses)
    ? ps.statuses
        .filter((s) => Boolean(s?.label?.trim()))
        .map((s) => ({
          label: s.label.trim(),
          iconKey: s.icon?.trim() || undefined,
          color: s.color?.trim() || undefined,
        }))
    : undefined;

  const jinxes: Jinx[] | undefined = Array.isArray(ps.jinxes)
    ? ps.jinxes
        .filter((j) => Array.isArray(j?.roles) && j.roles.length === 2 && Boolean(j.reason?.trim()))
        .map((j) => ({
          role1: j.roles[0],
          role2: j.roles[1],
          reason: j.reason.trim(),
        }))
    : undefined;

  return {
    id: ps.meta.id?.trim() || toKebabSlug(name, 'imported-script'),
    name,
    author: ps.meta.author?.trim() || '',
    difficulty,
    description: ps.meta.description || '',
    accentColor,
    storytellerTitle: ps.meta.storytellerTitle?.trim() || undefined,
    votingRule,
    distributions: ps.rules?.distributions,
    overflowTeam: ps.rules?.overflowTeam?.trim() || undefined,
    roles,
    statuses: statuses && statuses.length > 0 ? statuses : undefined,
    jinxes: jinxes && jinxes.length > 0 ? jinxes : undefined,
  };
}

/**
 * LEGACY SHIM: parses the pre-ParlorSpec flat GrimCircle script JSON format.
 * Safe to delete once all user-imported scripts use ParlorSpec v0.2+.
 */
function fromLegacyScript(raw: Partial<Script>, validIcons?: Set<string>): Script | null {
  if (!raw || typeof raw !== 'object' || !raw.name || !Array.isArray(raw.roles) || raw.roles.length === 0) {
    return null;
  }
  return {
    id: raw.id || toIdSlug(raw.name, 'imported_script'),
    name: raw.name,
    author: raw.author || '',
    difficulty: raw.difficulty || 'Custom',
    description: raw.description || '',
    accentColor: raw.accentColor || '#8a2323',
    storytellerTitle:
      typeof raw.storytellerTitle === 'string' && raw.storytellerTitle.trim()
        ? raw.storytellerTitle.trim()
        : undefined,
    votingRule:
      raw.votingRule && VALID_VOTING_RULES.has(raw.votingRule) ? raw.votingRule : undefined,
    roles: raw.roles.map((r, i) => ({
      id: r.id || `role_${i + 1}`,
      name: r.name || `Role ${i + 1}`,
      team: normalizeTeam(r.team),
      subtype: r.subtype === 'rule' || r.subtype === 'variant' ? r.subtype : undefined,
      ability: r.ability || '',
      firstNight: Number(r.firstNight) || 0,
      firstNightReminder: r.firstNightReminder || '',
      firstNightAction: r.firstNightAction && r.firstNightAction.kind ? r.firstNightAction : undefined,
      otherNight: Number(r.otherNight) || 0,
      otherNightReminder: r.otherNightReminder || '',
      otherNightAction: r.otherNightAction && r.otherNightAction.kind ? r.otherNightAction : undefined,
      reminders: Array.isArray(r.reminders) ? r.reminders : [],
      setup: Boolean(r.setup),
      iconKey: normalizeIconKey(r.iconKey, validIcons),
      imageUrl: r.imageUrl || undefined,
    })),
    jinxes: Array.isArray(raw.jinxes) ? raw.jinxes : undefined,
    statuses: Array.isArray(raw.statuses) ? raw.statuses : undefined,
  };
}

/**
 * Parses either a ParlorSpec v0.2 JSON payload or a legacy flat GrimCircle script JSON payload.
 */
export function parseScriptJson(raw: unknown, validIcons?: Set<string>): Script | null {
  if (isParlorSpecPayload(raw)) {
    return fromParlorSpec(raw, validIcons);
  }
  return fromLegacyScript(raw as Partial<Script>, validIcons);
}
