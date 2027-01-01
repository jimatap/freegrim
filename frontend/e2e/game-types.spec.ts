import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addEmptySeats, clickStorytellerMenu, forbidNativeDialogs, signInAsAdmin } from './helpers';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(__dirname, 'fixtures', 'game-types');

interface ScriptFixture {
  id: string;
  name: string;
  storytellerTitle?: string;
  roles: Array<{ id: string; name: string; team: string }>;
}

async function loadFixture(filename: string): Promise<{ raw: string; parsed: ScriptFixture }> {
  const raw = await fs.readFile(path.join(FIXTURES_DIR, filename), 'utf-8');
  const doc = JSON.parse(raw) as {
    id?: string;
    name?: string;
    storytellerTitle?: string;
    meta?: { id: string; name: string; storytellerTitle?: string };
    roles: Array<{ id: string; name: string; team: string }>;
  };
  const parsed: ScriptFixture = {
    id: doc.meta?.id ?? doc.id ?? '',
    name: doc.meta?.name ?? doc.name ?? '',
    storytellerTitle: doc.meta?.storytellerTitle ?? doc.storytellerTitle,
    roles: doc.roles,
  };
  return { raw, parsed };
}

async function uploadFixtureAndOpenTable(
  stPage: Page,
  fixtureFile: string,
  tableName: string,
  seatCount = 5
): Promise<{ roomCode: string; script: ScriptFixture }> {
  const { raw, parsed } = await loadFixture(fixtureFile);

  const existing = stPage
    .getByRole('button', { name: new RegExp(parsed.name.replace(/[()]/g, '\\$&')) })
    .first();
  if (await existing.isVisible().catch(() => false)) {
    await existing.click();
  } else {
    const fileInput = stPage.locator('input[type="file"][accept*=".json"]');
    await fileInput.setInputFiles({
      name: fixtureFile,
      mimeType: 'application/json',
      buffer: Buffer.from(raw, 'utf-8'),
    });
    await expect(existing).toBeVisible();
  }

  await stPage.getByPlaceholder('Friday Night Lanterns').fill(tableName);
  await stPage.getByRole('button', { name: /Open Grimoire/i }).click();
  await expect(stPage.getByText(tableName)).toBeVisible();
  await expect(stPage.getByText(parsed.name, { exact: true })).toBeVisible();

  const roomCode = (
    await stPage.locator('header').getByTitle(/Copy direct invite link/i).innerText()
  ).trim();
  expect(roomCode).toMatch(/^[A-Z0-9]{4,8}$/);
  await addEmptySeats(stPage, seatCount);
  return { roomCode, script: parsed };
}

async function joinPlayer(page: Page, roomCode: string, tableName: string, playerName: string): Promise<void> {
  await page.goto('/join');
  await page.getByPlaceholder('K7M9QP').fill(roomCode);
  await page.getByPlaceholder(/Clara/i).fill(playerName);
  await page.getByRole('button', { name: /Join Table/i }).click();
  await expect(page.getByText(tableName)).toBeVisible();
  await page.getByTestId('take-seat-btn').click();
}

async function closeSeatModal(stPage: Page): Promise<void> {
  const seatModal = stPage.getByTestId('st-seat-modal');
  if (await seatModal.isVisible().catch(() => false)) {
    await stPage.keyboard.press('Escape');
    await expect(seatModal).toBeHidden();
  }
}

async function assignSeatRole(
  stPage: Page,
  playerName: string,
  roleId: string,
  keepOpen = false
): Promise<void> {
  await closeSeatModal(stPage);
  await stPage.getByRole('button', { name: new RegExp(`\\b${playerName}\\b`) }).first().click();
  const seatModal = stPage.getByTestId('st-seat-modal');
  await expect(seatModal).toBeVisible();
  await seatModal.getByRole('button', { name: /^Role$/i }).click();
  await seatModal.locator(`button[data-role-id="${roleId}"]`).click();
  await expect(seatModal).toHaveAttribute('data-assigned-role-id', roleId);
  if (!keepOpen) {
    await closeSeatModal(stPage);
  }
}

async function addStatusTokenToSelectedSeat(stPage: Page, statusLabel: string): Promise<void> {
  const seatModal = stPage.getByTestId('st-seat-modal');
  await expect(seatModal).toBeVisible();
  await seatModal.getByRole('button', { name: /Reminders/i }).click();
  await seatModal.getByRole('button', { name: /^Generic$/i }).click();
  await seatModal.getByRole('button', { name: new RegExp(`^${statusLabel}$`, 'i') }).click();
}

async function openScriptDrawer(page: Page, _isStoryteller: boolean): Promise<void> {
  const rightAside = page.locator('aside').last();
  const pinBtn = rightAside.getByRole('button', { name: /Pin drawer/i });
  if (await pinBtn.isVisible().catch(() => false)) {
    await pinBtn.click();
  }
  await rightAside.getByRole('button', { name: 'Script', exact: true }).click();
}

async function closeScriptDrawer(page: Page): Promise<void> {
  const rightAside = page.locator('aside').last();
  const unpinBtn = rightAside.getByRole('button', { name: /Unpin drawer/i });
  if (await unpinBtn.isVisible().catch(() => false)) {
    await unpinBtn.click();
  }
}

async function openBluffsDrawer(stPage: Page): Promise<void> {
  const leftAside = stPage.locator('aside').first();
  const pinBtn = leftAside.getByRole('button', { name: /Pin left drawer/i });
  if (await pinBtn.isVisible().catch(() => false)) {
    await pinBtn.click();
  }
  await leftAside.getByRole('button', { name: 'Bluffs', exact: true }).click();
}

async function activateTableModifier(stPage: Page, modifierName: string): Promise<void> {
  const leftAside = stPage.locator('aside').first();
  const pinBtn = leftAside.getByRole('button', { name: /Pin left drawer/i });
  const wasUnpinned = await pinBtn.isVisible().catch(() => false);
  if (wasUnpinned) {
    await pinBtn.click();
  }
  await leftAside.getByRole('button', { name: 'Rules', exact: true }).click();
  const manageBtn = leftAside.getByRole('button', { name: /^Manage$/i });
  if (await manageBtn.isVisible().catch(() => false)) {
    await manageBtn.click();
  }
  const card = leftAside
    .locator('div')
    .filter({ has: stPage.getByText(modifierName, { exact: true }) })
    .filter({ has: stPage.getByRole('button', { name: /^Add$/i }) })
    .last();
  await card.getByRole('button', { name: /^Add$/i }).click();
  if (wasUnpinned) {
    const unpinBtn = leftAside.getByRole('button', { name: /Unpin left drawer/i });
    if (await unpinBtn.isVisible().catch(() => false)) {
      await unpinBtn.click();
    }
  }
}

async function deleteUploadedScript(stPage: Page, scriptName: string): Promise<void> {
  try {
    await stPage.goto('/join');
    const escaped = scriptName.replace(/[()]/g, '\\$&');
    const savedBtn = stPage.getByRole('button', { name: new RegExp(escaped) });
    if (await savedBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await savedBtn.locator('..').getByTitle('Remove from your account').click();
    }
  } catch {
    // Best-effort cleanup
  }
}

test.describe('Multi-Game-Type Mechanics Coverage (IP-Clean Fixtures)', () => {
  test.describe.configure({ timeout: 90_000 });

  test('1. Classic Hidden-Role Deduction: Custom Bag, Bluffs, Jinxes, Night Masking, Grimoire Peek, Ghost Vote & Instant End-of-Game Reveal', async ({
    browser,
  }) => {
    const stCtx = await browser.newContext();
    const p1Ctx = await browser.newContext();
    const p2Ctx = await browser.newContext();
    const p3Ctx = await browser.newContext();
    const p4Ctx = await browser.newContext();

    const stPage = await stCtx.newPage();
    const p1Page = await p1Ctx.newPage();
    const p2Page = await p2Ctx.newPage();
    const p3Page = await p3Ctx.newPage();
    const p4Page = await p4Ctx.newPage();
    for (const p of [stPage, p1Page, p2Page, p3Page, p4Page]) forbidNativeDialogs(p);

    let scriptName = '';
    try {
      await signInAsAdmin(stPage);
      const tableName = 'E2E Classic Deduction Table';
      const { roomCode, script } = await uploadFixtureAndOpenTable(
        stPage,
        'classic_deduction.json',
        tableName,
        4
      );
      scriptName = script.name;

      await joinPlayer(p1Page, roomCode, tableName, 'Alice');
      await joinPlayer(p2Page, roomCode, tableName, 'Bram');
      await joinPlayer(p3Page, roomCode, tableName, 'Cora');
      await joinPlayer(p4Page, roomCode, tableName, 'Dorian');

      // 1. Verify Script Jinxes and Script Myth Rule
      await openScriptDrawer(stPage, true);
      await expect(stPage.getByText(/Script Jinxes \(1\)/i)).toBeVisible();
      await closeScriptDrawer(stPage);
      await closeScriptDrawer(stPage);

      // Activate script myth rule ("Observatory Charter")
      await activateTableModifier(stPage, 'Observatory Charter');
      await expect(p1Page.getByText('Observatory Charter').first()).toBeVisible();

      // 2. Build Custom Bag with specific roles and proceed to Pick Bluffs
      await clickStorytellerMenu(stPage, 'Game', /Build Custom Bag/i);
      const bagModal = stPage.locator('.modal-panel');
      await expect(bagModal.getByText('Custom Bag Builder')).toBeVisible();

      await bagModal.getByRole('button', { name: /Bell Counter/i }).first().click();
      await bagModal.getByRole('button', { name: /Vault Guard/i }).first().click();
      await bagModal.getByRole('button', { name: /Map Peeker/i }).first().click();
      await bagModal.getByRole('button', { name: /Night Spark/i }).first().click();

      await bagModal.getByRole('button', { name: /Assign to Specific Seats/i }).click();
      const seatSelects = bagModal.locator('select.input');
      await seatSelects.nth(0).selectOption('obs_bell_counter');
      await seatSelects.nth(1).selectOption('obs_vault_guard');
      await seatSelects.nth(2).selectOption('obs_map_peeker');
      await seatSelects.nth(3).selectOption('obs_night_spark');

      await bagModal.getByRole('button', { name: /Deal to Table & Pick Bluffs/i }).click();

      // 3. Bluff Picker opens automatically with Fiend (Dorian) pre-selected as recipient
      const bluffModal = stPage.locator('.modal-panel');
      await expect(bluffModal.getByText(/Choose Fiend Bluffs|Fiend Bluffs/i).first()).toBeVisible();
      await bluffModal.getByRole('button', { name: /Prism Tender/i }).first().click();
      await bluffModal.getByRole('button', { name: /Slate Keeper/i }).first().click();
      await bluffModal.getByRole('button', { name: /Kite Flyer/i }).first().click();
      await bluffModal.getByRole('button', { name: /Save & Send Bluffs/i }).click();
      await expect(bluffModal).toBeHidden();

      // Dorian (Fiend) receives private bluff card; Alice (Citizen) does NOT
      await expect(p4Page.locator('.modal-panel').getByText(/Prism Tender/i).first()).toBeVisible();
      await expect(p4Page.locator('.modal-panel').getByText(/Slate Keeper/i).first()).toBeVisible();
      await expect(p4Page.locator('.modal-panel').getByText(/Kite Flyer/i).first()).toBeVisible();
      await expect(p1Page.locator('.modal-panel')).toHaveCount(0);
      await p4Page.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });

      // 4. Transition to Night 1 -> Guided Night Order -> Interactive Pick-2 Prompt + Grimoire Peek
      await stPage.locator('header').getByRole('button', { name: /Go to Night/i }).click();
      await expect(stPage.getByText('Night 1', { exact: true })).toBeVisible();

      await clickStorytellerMenu(stPage, 'Game', /Night Order/i);
      const nightModal = stPage.locator('.modal-panel');
      await expect(nightModal.getByText(/Guided Night Sheet/i)).toBeVisible();

      // Prompt Alice (Bell Counter) to Pick 2 Players and verify live response back to Storyteller
      await nightModal.getByRole('button', { name: /Bell Counter/i }).first().click();
      await nightModal.getByRole('button', { name: /Ask Player/i }).click();
      await nightModal.getByRole('button', { name: /^Pick 2 Players$/i }).click();
      await nightModal.getByRole('button', { name: /Send Prompt to Alice/i }).click();
      await expect(nightModal.getByText(/Waiting for Alice to respond/i)).toBeVisible();

      // Alice receives the interactive Pick 2 prompt; Bram does NOT
      const alicePrompt = p1Page.locator('.modal-panel');
      await expect(alicePrompt.getByText(/Select up to 2 Players/i)).toBeVisible();
      await expect(p2Page.locator('.modal-panel')).toHaveCount(0);
      await alicePrompt.getByRole('button', { name: /Bram/i }).click();
      await alicePrompt.getByRole('button', { name: /Cora/i }).click();
      await alicePrompt.getByRole('button', { name: /Send Selection/i }).click();
      await expect(alicePrompt.getByText(/Response Sent to Storyteller/i)).toBeVisible();
      await p1Page.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });

      // Storyteller immediately sees Alice's structured choice inside the Night Sheet
      await expect(nightModal.getByText(/Alice responded:/i)).toBeVisible();
      await expect(nightModal.getByText(/Bram, Cora/i)).toBeVisible();

      // Step to Map Peeker in the Night 1 list and use guided grimoire_peek action
      await nightModal.getByRole('button', { name: /Map Peeker/i }).first().click();
      await nightModal.getByRole('button', { name: /Grimoire Peek/i }).first().click();
      await nightModal.getByRole('button', { name: /Send Grimoire Peek to Cora/i }).click();
      await expect(nightModal.getByText(/Sent Grimoire Peek to Cora/i)).toBeVisible();
      await stPage.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });

      // Cora receives exact Grimoire Peek
      await expect(p3Page.locator('.modal-panel').getByText(/Grimoire Peek/i)).toBeVisible();
      await p3Page.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });

      // 5. Night Death Hidden Until Dawn: ST marks Alice dead during Night
      await stPage.getByRole('button', { name: /\bAlice\b/ }).first().click();
      await addStatusTokenToSelectedSeat(stPage, 'Scrambled');
      const seatModal1 = stPage.getByTestId('st-seat-modal');
      await seatModal1.getByRole('button', { name: /Mark Dead/i }).click();
      await expect(seatModal1.getByRole('button', { name: /Revive/i })).toBeVisible();
      await closeSeatModal(stPage);

      // While still Night 1, Bram does NOT see Alice as dead (masked until Dawn)
      await expect(p2Page.getByText('4 living · 4 seated')).toBeVisible();

      // 6. Dawn (Day 1): Alice's death is now revealed to players with Ghost Vote available
      await stPage.locator('header').getByRole('button', { name: /Dawn/i }).click();
      await expect(p2Page.getByText('Day 1', { exact: true })).toBeVisible();
      await expect(p2Page.getByText('3 living · 4 seated')).toBeVisible();

      // 7. Nomination & Dead/Ghost Vote by Alice
      await stPage.getByRole('button', { name: /\bDorian\b/ }).first().click();
      await expect(seatModal1).toBeVisible();
      await seatModal1.getByRole('button', { name: /Nominate Dorian/i }).click();
      await expect(p1Page.locator('.wt-vote-clock')).toBeVisible();

      await p1Page.locator('body').click({ position: { x: 10, y: 10 } });
      await p1Page.keyboard.press('Space');
      await expect(stPage.locator('.wt-vote-clock').getByText(/1 \/ \d+ needed/)).toBeVisible();
      await stPage.locator('.wt-vote-clock').getByRole('button', { name: /Lock Vote/i }).click();
      await stPage.locator('.wt-vote-clock').getByRole('button', { name: /Close/i }).click();

      // 8. Declare Winner (Blank Canvas mode) -> Instant 1-Click Single-Seat Token Reveal (no ConfirmModal)
      await clickStorytellerMenu(stPage, 'Game', /Declare Winner/i);
      const winModal = stPage.locator('.modal-panel');
      await winModal.getByRole('radio', { name: /Blank Canvas/i }).click();
      await winModal.getByRole('button', { name: /Good Wins/i }).click();
      await expect(winModal).toBeHidden();

      // In Blank Canvas click-to-reveal mode, clicking Dorian's role token immediately reveals it with zero modals
      await stPage.locator('[data-testid="role-token"][data-seat-index="3"]').click();
      await expect(stPage.locator('.modal-panel')).toHaveCount(0);
      await expect(p1Page.getByText('Night Spark').first()).toBeVisible();

      // 9. Clear Whole Grimoire resets cleanly back to Day 0
      await clickStorytellerMenu(stPage, 'Game', /Clear Whole Grimoire/i);
      await stPage.locator('.modal-panel').getByRole('button', { name: /^Clear Grimoire$/i }).click();
      await expect(stPage.getByText('Pregame', { exact: true })).toBeVisible();
      await expect(p2Page.getByText('4 living · 4 seated')).toBeVisible();
    } finally {
      if (scriptName) await deleteUploadedScript(stPage, scriptName);
      await Promise.all([stCtx.close(), p1Ctx.close(), p2Ctx.close(), p3Ctx.close(), p4Ctx.close()]);
    }
  });

  test('2. Village vs. Pack Hunt (Werewolf/Mafia): Custom Moderator Title, Multi-Fiend Pack, Silent Nights, Medic Save & No Ghost Votes', async ({
    browser,
  }) => {
    const stCtx = await browser.newContext();
    const p1Ctx = await browser.newContext();
    const p2Ctx = await browser.newContext();
    const p3Ctx = await browser.newContext();
    const p4Ctx = await browser.newContext();

    const stPage = await stCtx.newPage();
    const p1Page = await p1Ctx.newPage();
    const p2Page = await p2Ctx.newPage();
    const p3Page = await p3Ctx.newPage();
    const p4Page = await p4Ctx.newPage();
    for (const p of [stPage, p1Page, p2Page, p3Page, p4Page]) forbidNativeDialogs(p);

    let scriptName = '';
    try {
      await signInAsAdmin(stPage);
      const tableName = 'E2E Pack Hunt Clearing';
      const { roomCode, script } = await uploadFixtureAndOpenTable(
        stPage,
        'pack_hunt.json',
        tableName,
        4
      );
      scriptName = script.name;

      // Verify custom storytellerTitle ("Moderator") renders in the UI
      await expect(stPage.locator('header').getByText('Moderator')).toBeVisible();

      await joinPlayer(p1Page, roomCode, tableName, 'Alice');
      await joinPlayer(p2Page, roomCode, tableName, 'Bram');
      await joinPlayer(p3Page, roomCode, tableName, 'Cora');
      await joinPlayer(p4Page, roomCode, tableName, 'Dorian');

      // Assign multi-Fiend Pack (2 Fiends!) + Tide Gauge + Net Mender
      await assignSeatRole(stPage, 'Alice', 'tm_tide_gauge');
      await assignSeatRole(stPage, 'Bram', 'tm_net_mender');
      await assignSeatRole(stPage, 'Cora', 'tm_reef_lead');
      await assignSeatRole(stPage, 'Dorian', 'tm_reef_runner');

      // Disable night whispers via ST Preferences modal (silent night rule)
      await clickStorytellerMenu(stPage, 'Table', /ST Preferences|Player Visibility/i);
      const visModal = stPage.locator('.modal-panel');
      await expect(visModal.getByText(/Night Time Information/i)).toBeVisible();
      const nightWhisperToggle = visModal.getByLabel(/Allow Private Whispers at Night/i);
      if (await nightWhisperToggle.isChecked()) {
        await nightWhisperToggle.click();
        await expect(nightWhisperToggle).not.toBeChecked();
      }
      await stPage.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });

      // Transition to Night 1
      await stPage.locator('header').getByRole('button', { name: /Go to Night/i }).click();
      await expect(p1Page.getByText('Night 1', { exact: true })).toBeVisible();

      // Verify player neighbor whispers are paused during Night
      await openScriptDrawer(p1Page, false);
      await p1Page.locator('.wt-binder-tab-right', { hasText: 'Chat' }).click();
      await p1Page.getByTestId('chat-tab-private').click();
      await p1Page.locator('button[title^="Whisper"][title*="Bram"]').click();
      await expect(p1Page.getByText(/paused during Night|whispers are paused/i)).toBeVisible();

      // Moderator places script-defined "Sheltered" status on Alice and sends Yes/No result
      await stPage.getByRole('button', { name: /\bAlice\b/ }).first().click();
      await addStatusTokenToSelectedSeat(stPage, 'Sheltered');
      await closeSeatModal(stPage);

      await clickStorytellerMenu(stPage, 'Game', /Night Order/i);
      const nightModal = stPage.locator('.modal-panel');
      await nightModal.getByRole('button', { name: /Tide Gauge/i }).first().click();
      await nightModal.getByRole('button', { name: /Info Card/i }).click();
      await nightModal.getByPlaceholder(/Message or number/i).fill('Yes - Cora woke earlier tonight.');
      await nightModal.getByRole('button', { name: /Send Night Card to Alice/i }).click();
      await stPage.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });

      await expect(p1Page.locator('.modal-panel').getByText('Yes - Cora woke earlier tonight.')).toBeVisible();
      await p1Page.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });

      // Dawn (Day 2): No one died because Alice was Saved
      await stPage.locator('header').getByRole('button', { name: /Dawn/i }).click();
      await expect(p1Page.getByText('4 living · 4 seated')).toBeVisible();

      // Day elimination vote against Cora -> Moderator marks Cora Dead and removes ghost vote (Werewolf rule)
      const seatModal2 = stPage.getByTestId('st-seat-modal');
      await stPage.getByRole('button', { name: /\bCora\b/ }).first().click();
      await expect(seatModal2).toBeVisible();
      await seatModal2.getByRole('button', { name: /Nominate Cora/i }).click();
      await p1Page.locator('body').click({ position: { x: 10, y: 10 } });
      await p1Page.keyboard.press('Space');
      await p2Page.locator('body').click({ position: { x: 10, y: 10 } });
      await p2Page.keyboard.press('Space');
      await stPage.locator('.wt-vote-clock').getByRole('button', { name: /Lock Vote/i }).click();
      await stPage.locator('.wt-vote-clock').getByRole('button', { name: /Close/i }).click();

      await stPage.getByRole('button', { name: /\bCora\b/ }).first().click();
      await expect(seatModal2).toBeVisible();
      await seatModal2.getByRole('button', { name: /Mark Dead/i }).click();
      await seatModal2.getByRole('button', { name: /Spend Ghost Vote/i }).click();
      await expect(seatModal2.getByRole('button', { name: /Restore Vote/i })).toBeVisible();
      await closeSeatModal(stPage);

      // Verify Vote History records the elimination vote
      await openScriptDrawer(stPage, true);
      const rightAside = stPage.locator('aside').last();
      await rightAside.getByRole('button', { name: /^Votes/i }).click();
      await expect(rightAside.getByText(/Cora/i).first()).toBeVisible();

      // Re-enable night whispers so admin profile preference stays clean for other tests
      await clickStorytellerMenu(stPage, 'Table', /ST Preferences|Player Visibility/i);
      const visModal2 = stPage.locator('.modal-panel');
      const nightWhisperToggle2 = visModal2.getByLabel(/Allow Private Whispers at Night/i);
      if (!(await nightWhisperToggle2.isChecked())) {
        await nightWhisperToggle2.click();
        await expect(nightWhisperToggle2).toBeChecked();
      }
      await stPage.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });
    } finally {
      if (scriptName) await deleteUploadedScript(stPage, scriptName);
      await Promise.all([stCtx.close(), p1Ctx.close(), p2Ctx.close(), p3Ctx.close(), p4Ctx.close()]);
    }
  });

  test('3. One-Night Role-Swap Deduction: Custom Host Title, First-Night-Only Order, Center Cards & Mid-Night Role Swapping', async ({
    browser,
  }) => {
    const stCtx = await browser.newContext();
    const p1Ctx = await browser.newContext();
    const p2Ctx = await browser.newContext();
    const p3Ctx = await browser.newContext();

    const stPage = await stCtx.newPage();
    const p1Page = await p1Ctx.newPage();
    const p2Page = await p2Ctx.newPage();
    const p3Page = await p3Ctx.newPage();
    for (const p of [stPage, p1Page, p2Page, p3Page]) forbidNativeDialogs(p);

    let scriptName = '';
    try {
      await signInAsAdmin(stPage);
      const tableName = 'E2E One-Night Table';
      const { roomCode, script } = await uploadFixtureAndOpenTable(
        stPage,
        'one_night_swap.json',
        tableName,
        3
      );
      scriptName = script.name;

      await expect(stPage.locator('header').getByText('Host')).toBeVisible();

      await joinPlayer(p1Page, roomCode, tableName, 'Alice');
      await joinPlayer(p2Page, roomCode, tableName, 'Bram');
      await joinPlayer(p3Page, roomCode, tableName, 'Cora');

      await assignSeatRole(stPage, 'Alice', 'gc_glass_eye');
      await assignSeatRole(stPage, 'Bram', 'gc_tray_shifter');
      await assignSeatRole(stPage, 'Cora', 'gc_pruner');

      // Track unused bench cards using the Bluffs picker
      await clickStorytellerMenu(stPage, 'Game', /Choose Fiend Bluffs/i);
      const bluffModal = stPage.locator('.modal-panel');
      await bluffModal.getByRole('button', { name: /Dew Meter/i }).first().click();
      await bluffModal.getByRole('button', { name: /Wild Bulb/i }).first().click();
      await bluffModal.getByRole('button', { name: /Save/i }).first().click();
      await expect(bluffModal).toBeHidden();

      // Night 1: verify First Night has wake steps and Other Nights is empty
      await stPage.locator('header').getByRole('button', { name: /Go to Night/i }).click();
      await clickStorytellerMenu(stPage, 'Game', /Night Order/i);
      const nightModal = stPage.locator('.modal-panel');
      await expect(nightModal.getByRole('button', { name: /Tray Shifter/i }).first()).toBeVisible();
      await nightModal.getByRole('button', { name: /Other Nights/i }).click();
      await expect(nightModal.getByText(/No roles wake/i)).toBeVisible();
      await stPage.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });

      // Live mid-night role swap: Bram (Tray Shifter) swaps Alice and Cora's roles
      await assignSeatRole(stPage, 'Alice', 'gc_pruner', true);
      await addStatusTokenToSelectedSeat(stPage, 'Shifted');
      await closeSeatModal(stPage);
      await assignSeatRole(stPage, 'Cora', 'gc_glass_eye', true);
      await addStatusTokenToSelectedSeat(stPage, 'Shifted');
      await closeSeatModal(stPage);

      // Dawn: single day vote + Declare Winner (Reveal All Now so all players see the post-swap truth)
      await stPage.locator('header').getByRole('button', { name: /Dawn/i }).click();
      await clickStorytellerMenu(stPage, 'Game', /Declare Winner/i);
      const swapWinModal = stPage.locator('.modal-panel');
      await swapWinModal.getByRole('radio', { name: /Reveal All Now/i }).click();
      await swapWinModal.getByRole('button', { name: /Good Wins/i }).click();
      await expect(stPage.locator('header').getByText('Grimoire Revealed')).toBeVisible();

      await expect(p1Page.getByText('Night Pruner').first()).toBeVisible();
      await expect(p3Page.getByText('Glass Eye').first()).toBeVisible();
    } finally {
      if (scriptName) await deleteUploadedScript(stPage, scriptName);
      await Promise.all([stCtx.close(), p1Ctx.close(), p2Ctx.close(), p3Ctx.close()]);
    }
  });

  test('4. Secret Council / Mission Deduction: Custom Director Title, Zero Night Kills, Multi-Proposal Votes, Mission Status Tokens & Endgame Guess', async ({
    browser,
  }) => {
    const stCtx = await browser.newContext();
    const p1Ctx = await browser.newContext();
    const p2Ctx = await browser.newContext();
    const p3Ctx = await browser.newContext();

    const stPage = await stCtx.newPage();
    const p1Page = await p1Ctx.newPage();
    const p2Page = await p2Ctx.newPage();
    const p3Page = await p3Ctx.newPage();
    for (const p of [stPage, p1Page, p2Page, p3Page]) forbidNativeDialogs(p);

    let scriptName = '';
    try {
      await signInAsAdmin(stPage);
      const tableName = 'E2E Iron Council Table';
      const { roomCode, script } = await uploadFixtureAndOpenTable(
        stPage,
        'council_missions.json',
        tableName
      );
      scriptName = script.name;

      await expect(stPage.locator('header').getByText('Director')).toBeVisible();

      await joinPlayer(p1Page, roomCode, tableName, 'Alice');
      await joinPlayer(p2Page, roomCode, tableName, 'Bram');
      await joinPlayer(p3Page, roomCode, tableName, 'Cora');

      await assignSeatRole(stPage, 'Alice', 'pa_chart_reader');
      await assignSeatRole(stPage, 'Bram', 'pa_signal_lamp');
      await assignSeatRole(stPage, 'Cora', 'pa_saboteur');

      // Activate Expedition Ledger global rule modifier
      await activateTableModifier(stPage, 'Expedition Ledger');
      await expect(p1Page.getByText('Expedition Ledger').first()).toBeVisible();

      // Place custom tracking status tokens ("Captain", "On Crew")
      await stPage.getByRole('button', { name: /\bAlice\b/ }).first().click();
      await addStatusTokenToSelectedSeat(stPage, 'Captain');
      await addStatusTokenToSelectedSeat(stPage, 'On Crew');
      await closeSeatModal(stPage);

      // Run two consecutive daytime proposal votes on Day 1 (no night phase needed)
      const seatModal4 = stPage.getByTestId('st-seat-modal');
      for (const nominee of ['Alice', 'Bram']) {
        await stPage.getByRole('button', { name: new RegExp(`\\b${nominee}\\b`) }).first().click();
        await expect(seatModal4).toBeVisible();
        await seatModal4.getByRole('button', { name: new RegExp(`Nominate ${nominee}`, 'i') }).click();
        await p1Page.locator('body').click({ position: { x: 10, y: 10 } });
        await p1Page.keyboard.press('Space');
        await stPage.locator('.wt-vote-clock').getByRole('button', { name: /Lock Vote/i }).click();
        await stPage.locator('.wt-vote-clock').getByRole('button', { name: /Close/i }).click();
      }

      // Verify Vote History logged both proposals on Day 1
      await openScriptDrawer(stPage, true);
      const rightAside = stPage.locator('aside').last();
      await rightAside.getByRole('button', { name: /^Votes/i }).click();
      await expect(rightAside.getByText(/Bram → Alice/)).toBeVisible();
      await expect(rightAside.getByText(/Alice → Bram/)).toBeVisible();
      await closeScriptDrawer(stPage);

      // Endgame guess: Director reveals Alice (Chart Reader) and declares Evil Wins
      await stPage.getByRole('button', { name: /\bAlice\b/ }).first().click();
      await expect(seatModal4).toBeVisible();
      await seatModal4.getByRole('button', { name: /Reveal Token/i }).click();
      await stPage.locator('.modal-panel', { hasText: /Reveal Alice/i }).getByRole('button', { name: /^Reveal Token$/i }).click();
      await closeSeatModal(stPage);
      await expect(p3Page.getByText('Chart Reader').first()).toBeVisible();

      await clickStorytellerMenu(stPage, 'Game', /Declare Winner/i);
      await stPage.locator('.modal-panel').getByRole('button', { name: /Evil Wins/i }).click();
      await expect(stPage.locator('.modal-panel')).toBeHidden();
    } finally {
      if (scriptName) await deleteUploadedScript(stPage, scriptName);
      await Promise.all([stCtx.close(), p1Ctx.close(), p2Ctx.close(), p3Ctx.close()]);
    }
  });

  test('5. Multi-Faction Conversion & Late-Joining Wanderer: Custom Overseer Title, Variant Myth, Jinx, Mid-Game Wanderer & Conversion Notice', async ({
    browser,
  }) => {
    const stCtx = await browser.newContext();
    const p1Ctx = await browser.newContext();
    const p2Ctx = await browser.newContext();
    const p3Ctx = await browser.newContext();
    const lateCtx = await browser.newContext();

    const stPage = await stCtx.newPage();
    const p1Page = await p1Ctx.newPage();
    const p2Page = await p2Ctx.newPage();
    const p3Page = await p3Ctx.newPage();
    const latePage = await lateCtx.newPage();
    for (const p of [stPage, p1Page, p2Page, p3Page, latePage]) forbidNativeDialogs(p);

    let scriptName = '';
    try {
      await signInAsAdmin(stPage);
      const tableName = 'E2E Lantern Schism Table';
      const { roomCode, script } = await uploadFixtureAndOpenTable(
        stPage,
        'cult_and_factions.json',
        tableName,
        4
      );
      scriptName = script.name;

      await expect(stPage.locator('header').getByText('Overseer')).toBeVisible();

      await joinPlayer(p1Page, roomCode, tableName, 'Alice');
      await joinPlayer(p2Page, roomCode, tableName, 'Bram');
      await joinPlayer(p3Page, roomCode, tableName, 'Cora');

      await assignSeatRole(stPage, 'Alice', 'cf_lock_smith');
      await assignSeatRole(stPage, 'Bram', 'cf_guild_agent');
      await assignSeatRole(stPage, 'Cora', 'cf_foundry_boss');

      // Verify Script Jinx & activate Variant Myth ("Open Floor")
      await openScriptDrawer(stPage, true);
      await expect(stPage.getByText(/Script Jinxes \(1\)/i)).toBeVisible();
      await closeScriptDrawer(stPage);
      await activateTableModifier(stPage, 'Open Floor');
      await expect(p1Page.getByText('Open Floor').first()).toBeVisible();

      // Mid-game late joiner ("Dorian") requests the open seat -> Overseer approves -> assigned Wanderer role
      await joinPlayer(latePage, roomCode, tableName, 'Dorian');
      await expect(stPage.getByRole('button', { name: /^Approve$/i })).toBeVisible();
      await stPage.getByRole('button', { name: /^Approve$/i }).click();
      await assignSeatRole(stPage, 'Dorian', 'cf_courier');
      await expect(latePage.getByText('Traveling Courier').first()).toBeVisible();

      // Night 1: Overseer places "Recruited" status token on Alice + private notice
      await stPage.locator('header').getByRole('button', { name: /Go to Night/i }).click();
      await stPage.getByRole('button', { name: /\bAlice\b/ }).first().click();
      await addStatusTokenToSelectedSeat(stPage, 'Recruited');
      await closeSeatModal(stPage);

      await clickStorytellerMenu(stPage, 'Game', /Night Order/i);
      const nightModal = stPage.locator('.modal-panel');
      const recipientSelect = nightModal.locator('select.input');
      const aliceOpt = await recipientSelect
        .locator('option', { hasText: /To: Alice/i })
        .getAttribute('value');
      expect(aliceOpt).toBeTruthy();
      await recipientSelect.selectOption(aliceOpt!);
      const convMsg = 'You have been converted to the Cult tonight.';
      await nightModal.getByRole('button', { name: /Info Card/i }).click();
      await nightModal.getByPlaceholder(/Message or number/i).fill(convMsg);
      await nightModal.getByRole('button', { name: /Send Night Card to Alice/i }).click();
      await stPage.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });

      // Alice receives the conversion notice; Dorian does NOT
      await expect(p1Page.locator('.modal-panel').getByText(convMsg)).toBeVisible();
      await expect(latePage.getByText(convMsg)).toHaveCount(0);
    } finally {
      if (scriptName) await deleteUploadedScript(stPage, scriptName);
      await Promise.all([
        stCtx.close(),
        p1Ctx.close(),
        p2Ctx.close(),
        p3Ctx.close(),
        lateCtx.close(),
      ]);
    }
  });
});
