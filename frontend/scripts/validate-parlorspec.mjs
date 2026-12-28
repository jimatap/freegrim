import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(frontendDir, '..');

const schemaV02Path = path.join(frontendDir, 'node_modules/parlorspec/schemas/v0.2/script.schema.json');
const schemaV03Path = path.join(frontendDir, 'node_modules/parlorspec/schemas/v0.3/script.schema.json');
const schemaV02 = JSON.parse(fs.readFileSync(schemaV02Path, 'utf8'));
const schemaV03 = JSON.parse(fs.readFileSync(schemaV03Path, 'utf8'));

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const validateV02 = ajv.compile(schemaV02);
const validateV03 = ajv.compile(schemaV03);

const VALID_DIFFICULTIES = new Set(['beginner', 'intermediate', 'advanced', 'expert']);
const VALID_VOTING_RULES = new Set(['on_the_block', 'strict_majority', 'half_up', 'plurality']);
const VALID_ACTION_KINDS = new Set([
  'pick_players',
  'pick_roles',
  'show_number',
  'yes_no',
  'show_info',
  'grimoire_peek',
  'board_peek',
]);
const VALID_REPLIES = new Set(['yes_no', 'number', 'role', 'players']);

function toKebabSlug(raw, fallback) {
  const s = (raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) ? s : fallback;
}

function toIdSlug(raw, fallback) {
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

function sanitizeAction(action) {
  if (!action || !VALID_ACTION_KINDS.has(action.kind)) return undefined;
  const kind = action.kind === 'grimoire_peek' ? 'board_peek' : action.kind;
  const out = { kind };
  if (typeof action.prompt === 'string' && action.prompt.trim()) out.prompt = action.prompt.trim();
  if (kind === 'pick_players' || kind === 'pick_roles') {
    const hasRange = action.minCount != null || action.maxCount != null;
    if (hasRange) {
      if (action.minCount != null) out.minCount = Math.max(0, Math.floor(Number(action.minCount)));
      if (action.maxCount != null) out.maxCount = Math.max(1, Math.floor(Number(action.maxCount)));
    } else {
      out.count = Math.max(1, Math.floor(Number(action.count) || 1));
    }
    if (action.reply && VALID_REPLIES.has(action.reply)) out.reply = action.reply;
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

// Mirrors frontend/src/utils/parlorspec.ts toParlorSpec() so legacy scripts can be validated
// against the official parlorspec v0.2 JSON Schema without a TypeScript build step.
function legacyToParlorSpec(script) {
  const name = (script.name || '').trim() || 'Untitled Script';
  const meta = {
    id: toKebabSlug(script.id, toKebabSlug(name, 'custom-script')),
    name,
  };
  if (script.author?.trim()) meta.author = script.author.trim();
  if (script.description?.trim()) meta.description = script.description.trim();
  if (script.storytellerTitle?.trim()) meta.storytellerTitle = script.storytellerTitle.trim();

  const extras = {};
  if (script.accentColor?.trim()) extras.accentColor = script.accentColor.trim();
  if (script.difficulty?.trim()) {
    const lower = script.difficulty.trim().toLowerCase();
    if (VALID_DIFFICULTIES.has(lower)) {
      meta.difficulty = lower;
    } else {
      extras.difficulty = script.difficulty.trim();
    }
  }

  const roleIdMap = new Map();
  const usedRoleIds = new Set();
  const roles = (script.roles || []).map((r, i) => {
    const rawId = (r.id || '').trim();
    let id = toIdSlug(rawId, `role_${i + 1}`);
    if (usedRoleIds.has(id)) id = `${id}_${i + 1}`;
    usedRoleIds.add(id);
    if (rawId) roleIdMap.set(rawId, id);

    const roleName = (r.name || '').trim() || `Role ${i + 1}`;
    const out = {
      id,
      name: roleName,
      team: toIdSlug(r.team, 'citizen'),
      ability: (r.ability || '').trim() || roleName,
    };
    if (r.subtype === 'rule' || r.subtype === 'variant') out.subtype = r.subtype;
    if (r.setup) out.setup = true;
    const reminders = (r.reminders || []).map((s) => s.trim()).filter(Boolean);
    if (reminders.length > 0) out.reminders = reminders;
    if (r.imageUrl && /^https?:\/\//i.test(r.imageUrl.trim())) out.imageUrl = r.imageUrl.trim();

    const firstAction = sanitizeAction(r.firstNightAction);
    const otherAction = sanitizeAction(r.otherNightAction);
    const hasFirst = (Number(r.firstNight) || 0) > 0 || Boolean(r.firstNightReminder?.trim()) || Boolean(firstAction);
    const hasOther = (Number(r.otherNight) || 0) > 0 || Boolean(r.otherNightReminder?.trim()) || Boolean(otherAction);
    if (hasFirst || hasOther) {
      out.night = {};
      if (hasFirst) {
        const step = {};
        if ((Number(r.firstNight) || 0) > 0) step.order = Math.floor(Number(r.firstNight));
        if (r.firstNightReminder?.trim()) step.reminder = r.firstNightReminder.trim();
        if (firstAction) step.action = firstAction;
        out.night.first = step;
      }
      if (hasOther) {
        const step = {};
        if ((Number(r.otherNight) || 0) > 0) step.order = Math.floor(Number(r.otherNight));
        if (r.otherNightReminder?.trim()) step.reminder = r.otherNightReminder.trim();
        if (otherAction) step.action = otherAction;
        out.night.other = step;
      }
    }
    if (r.iconKey?.trim()) out['x-grimcircle'] = { iconKey: r.iconKey.trim() };
    return out;
  });

  const out = {
    $schema: 'https://parlorspec.org/schemas/v0.3/script.schema.json',
    parlorspec: '0.3.0',
    meta,
    roles,
  };
  if (script.votingRule && VALID_VOTING_RULES.has(script.votingRule)) {
    out.rules = { votingRule: script.votingRule };
  }
  if (Array.isArray(script.statuses) && script.statuses.length > 0) {
    const usedStatusIds = new Set();
    const statuses = [];
    script.statuses.forEach((st, i) => {
      const label = st.label?.trim();
      if (!label) return;
      let id = toIdSlug(label, `status_${i + 1}`);
      if (usedStatusIds.has(id)) id = `${id}_${i + 1}`;
      usedStatusIds.add(id);
      const item = { id, label };
      if (st.color?.trim()) item.color = st.color.trim();
      if (st.iconKey?.trim()) item.icon = st.iconKey.trim();
      statuses.push(item);
    });
    if (statuses.length > 0) out.statuses = statuses;
  }
  if (Array.isArray(script.jinxes) && script.jinxes.length > 0) {
    const jinxes = [];
    for (const j of script.jinxes) {
      const r1 = roleIdMap.get((j.role1 || '').trim());
      const r2 = roleIdMap.get((j.role2 || '').trim());
      const reason = (j.reason || '').trim();
      if (r1 && r2 && r1 !== r2 && reason) {
        jinxes.push({ roles: [r1, r2], reason });
      }
    }
    if (jinxes.length > 0) out.jinxes = jinxes;
  }
  if (Object.keys(extras).length > 0) out['x-grimcircle'] = extras;
  return out;
}

const dirs = [
  path.join(repoRoot, 'scripts'),
  path.join(frontendDir, 'e2e/fixtures'),
  path.join(frontendDir, 'e2e/fixtures/game-types'),
];

let checked = 0;
let failed = 0;

for (const dir of dirs) {
  if (!fs.existsSync(dir)) continue;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const relPath = path.relative(repoRoot, fullPath);
    const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    const isNative = typeof raw.parlorspec === 'string';
    const doc = isNative ? raw : legacyToParlorSpec(raw);

    const isV02 = isNative && raw.parlorspec.startsWith('0.2.');
    const validator = isV02 ? validateV02 : validateV03;
    const versionLabel = isV02 ? 'v0.2' : 'v0.3';
    const ok = validator(doc);
    checked += 1;
    if (!ok) {
      failed += 1;
      console.error(`FAIL ${relPath} (${isNative ? `parlorspec ${versionLabel}` : `legacy->parlorspec ${versionLabel}`}):`);
      for (const err of validator.errors || []) {
        console.error(`  - ${err.instancePath || '/'} ${err.message}`);
      }
      continue;
    }

    // Semantic check: jinx role IDs must exist in roles.
    const roleIds = new Set((doc.roles || []).map((r) => r.id));
    for (const j of doc.jinxes || []) {
      for (const rid of j.roles || []) {
        if (!roleIds.has(rid)) {
          failed += 1;
          console.error(`FAIL ${relPath}: jinx references unknown role id "${rid}"`);
        }
      }
    }
    // Semantic check: distribution row sums must equal player count key.
    if (doc.rules?.distributions) {
      for (const [k, row] of Object.entries(doc.rules.distributions)) {
        const expected = Number(k);
        const sum = Object.values(row).reduce((a, b) => a + Number(b || 0), 0);
        if (sum !== expected) {
          failed += 1;
          console.error(`FAIL ${relPath}: rules.distributions["${k}"] sums to ${sum}, expected ${expected}`);
        }
      }
    }
    console.log(`PASS ${relPath} (${isNative ? `parlorspec ${versionLabel}` : `legacy shim -> parlorspec ${versionLabel}`})`);
  }
}

if (failed > 0) {
  console.error(`\nParlorSpec validation failed: ${failed} of ${checked} scripts had errors.`);
  process.exit(1);
}
console.log(`\nValidated ${checked} script(s) against parlorspec v0.3.0 schema.`);
