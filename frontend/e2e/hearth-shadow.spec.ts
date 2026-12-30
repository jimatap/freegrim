import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  clickStorytellerMenu,
  ensureAdminScriptUploaded,
  signInAsAdmin,
} from './helpers';

const HEARTH_SCRIPT = {
  id: 'e2e_hearth_lanterns_15',
  name: 'Hearth Lanterns',
  author: 'GrimCircle Test Suite',
  difficulty: 'Test',
  accentColor: '#e5a93c',
  roles: [
    { id: 'hr_watchman', name: 'Watchman', team: 'citizen', ability: 'Each night, learn if a neighbor is evil.', firstNight: 10, otherNight: 10, reminders: ['Checked'], iconKey: 'lantern' },
    { id: 'hr_archivist', name: 'Archivist', team: 'citizen', ability: 'You start knowing one out-of-play role.', firstNight: 20, otherNight: 0, reminders: ['Seen'], iconKey: 'book' },
    { id: 'hr_healer', name: 'Healer', team: 'citizen', ability: 'Each night, choose a player to protect from the Fiend.', firstNight: 0, otherNight: 15, reminders: ['Protected'], iconKey: 'rose' },
    { id: 'hr_baker', name: 'Village Baker', team: 'citizen', ability: 'You start knowing how many pairs of evil players sit adjacent.', firstNight: 14, otherNight: 0, reminders: ['Counted'], iconKey: 'bread' },
    { id: 'hr_bellkeeper', name: 'Bellkeeper', team: 'citizen', ability: 'Each night*, learn if a Citizen was executed today.', firstNight: 0, otherNight: 22, reminders: ['Rung'], iconKey: 'bell' },
    { id: 'hr_scholar', name: 'Candle Scholar', team: 'citizen', ability: 'Once per game, ask the Storyteller a Yes or No question.', firstNight: 0, otherNight: 0, reminders: ['Asked'], iconKey: 'spectacles' },
    { id: 'hr_herbalist', name: 'Herbalist', team: 'citizen', ability: 'Each night*, choose a player: they cannot be poisoned tonight.', firstNight: 0, otherNight: 12, reminders: ['Cured'], iconKey: 'leaf' },
    { id: 'hr_bard', name: 'Hearth Bard', team: 'citizen', ability: 'You start knowing 2 players, 1 of whom is a specific Citizen.', firstNight: 11, otherNight: 0, reminders: ['Sung'], iconKey: 'music' },
    { id: 'hr_warden', name: 'Oak Warden', team: 'citizen', ability: 'The first time you would die at night, you survive.', firstNight: 0, otherNight: 0, reminders: ['Spared'], iconKey: 'oak' },
    { id: 'hr_soul', name: 'Lost Soul', team: 'stranger', ability: 'You think you are a Citizen, but your info may be wrong.', firstNight: 0, otherNight: 0, reminders: ['Drunk'], iconKey: 'candle' },
    { id: 'hr_tinker', name: 'Weary Peddler', team: 'stranger', ability: 'You might register as Evil to Citizen abilities.', firstNight: 0, otherNight: 0, reminders: ['Suspect'], iconKey: 'mug' },
    { id: 'hr_whisperer', name: 'Whisperer', team: 'accomplice', ability: 'Each night, choose a player; they are poisoned tonight.', firstNight: 5, otherNight: 5, reminders: ['Poisoned'], iconKey: 'raven' },
    { id: 'hr_forger', name: 'Seal Forger', team: 'accomplice', ability: 'Each night, view the Grimoire.', firstNight: 6, otherNight: 6, reminders: ['Spied'], iconKey: 'quill' },
    { id: 'hr_harbinger', name: 'Torch Harbinger', team: 'accomplice', ability: 'If the Fiend dies with 5 or more alive, you become the Fiend.', firstNight: 0, otherNight: 0, reminders: ['Heir'], iconKey: 'torch' },
    { id: 'hr_fiend', name: 'Night Fiend', team: 'fiend', ability: 'Each night*, choose a player: they die.', firstNight: 0, otherNight: 25, reminders: ['Dead'], iconKey: 'wolf' },
  ],
};

const SHADOW_SCRIPT = {
  id: 'e2e_shadow_court_15',
  name: 'Shadow Court',
  author: 'GrimCircle Test Suite',
  difficulty: 'Test',
  accentColor: '#82a9ec',
  roles: [
    { id: 'sh_dreamer', name: 'Moon Dreamer', team: 'citizen', ability: 'Each night, choose a player: learn 1 good and 1 evil role, 1 of which is true.', firstNight: 12, otherNight: 14, reminders: ['Dreamt'], iconKey: 'moon' },
    { id: 'sh_oracle', name: 'Night Oracle', team: 'citizen', ability: 'Each night*, learn how many dead players are evil.', firstNight: 0, otherNight: 18, reminders: ['Foreseen'], iconKey: 'crystal_orb' },
    { id: 'sh_scribe', name: 'Crypt Scribe', team: 'citizen', ability: 'Each night*, learn if a Fiend voted today.', firstNight: 0, otherNight: 20, reminders: ['Voted'], iconKey: 'scroll' },
    { id: 'sh_seeker', name: 'Glass Seeker', team: 'citizen', ability: 'Each night, choose 2 players: learn if either is a Fiend.', firstNight: 13, otherNight: 16, reminders: ['Herring'], iconKey: 'magnifier' },
    { id: 'sh_alchemist', name: 'Mist Alchemist', team: 'citizen', ability: 'You start knowing the distance to the nearest Evil pair.', firstNight: 15, otherNight: 0, reminders: ['Measured'], iconKey: 'flask' },
    { id: 'sh_keeper', name: 'Hourglass Keeper', team: 'citizen', ability: 'Each night*, learn if an Accomplice nominated today.', firstNight: 0, otherNight: 19, reminders: ['Timed'], iconKey: 'hourglass' },
    { id: 'sh_mirror', name: 'Mirror Walker', team: 'citizen', ability: 'Once per game at night, learn 2 statements, 1 true and 1 false.', firstNight: 0, otherNight: 21, reminders: ['Reflected'], iconKey: 'mirror' },
    { id: 'sh_owl', name: 'Watchful Owl', team: 'citizen', ability: 'Each night, learn if either neighbor woke tonight.', firstNight: 16, otherNight: 17, reminders: ['Watched'], iconKey: 'owl' },
    { id: 'sh_stag', name: 'Pale Stag', team: 'citizen', ability: 'If you die at night, choose a player: learn their role.', firstNight: 0, otherNight: 23, reminders: ['Revealed'], iconKey: 'stag' },
    { id: 'sh_outcast', name: 'Veiled Outcast', team: 'stranger', ability: 'If you claim to be a Stranger, you might be executed.', firstNight: 0, otherNight: 0, reminders: ['Mad'], iconKey: 'moth' },
    { id: 'sh_vial', name: 'Bitter Vial', team: 'stranger', ability: 'When you die, choose a living player: if evil, your team loses.', firstNight: 0, otherNight: 0, reminders: ['Chosen'], iconKey: 'vial' },
    { id: 'sh_hexer', name: 'Hex Weaver', team: 'accomplice', ability: 'Each night, choose a player and a good role: they are mad they are that role.', firstNight: 8, otherNight: 8, reminders: ['Hexed'], iconKey: 'eye' },
    { id: 'sh_serpent', name: 'Ash Serpent', team: 'accomplice', ability: 'Each night, choose a player: their vote counts negatively tomorrow.', firstNight: 9, otherNight: 9, reminders: ['Bitten'], iconKey: 'serpent' },
    { id: 'sh_spider', name: 'Crypt Spider', team: 'accomplice', ability: 'Each night, choose a player: they are silenced tomorrow.', firstNight: 7, otherNight: 7, reminders: ['Webbed'], iconKey: 'spider' },
    { id: 'sh_wraith', name: 'Hollow Wraith', team: 'fiend', ability: 'Each night*, choose a player: they die.', firstNight: 0, otherNight: 24, reminders: ['Slain'], iconKey: 'bat' },
  ],
};

test('Hearth & Shadow mode: switcher, companion tokens, reminders, tooltips, and End & Clear', async ({
  page,
}) => {
  const screenshotDir = process.env.HEARTH_SHADOW_SCREENSHOT_DIR || '';

  await signInAsAdmin(page);
  const fileInput = page.locator('input[type="file"][accept*=".json"]');
  await fileInput.setInputFiles({
    name: 'hearth_lanterns_15.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(HEARTH_SCRIPT), 'utf-8'),
  });
  await expect(page.getByRole('button', { name: /Hearth Lanterns/i }).first()).toBeVisible();

  await page.getByPlaceholder('Friday Night Lanterns').fill('Hearth & Shadow E2E');
  await page.getByRole('button', { name: /Open Grimoire/i }).click();
  await expect(page.getByText('Hearth & Shadow E2E')).toBeVisible();

  // Seed 15 demo players and deal Hearth roles.
  await clickStorytellerMenu(page, 'Table', /Add \+15 Demo Players/i);
  await expect(page.locator('[data-testid="role-token"]')).toHaveCount(15);
  await clickStorytellerMenu(page, 'Game', /Deal Random Roles/i);

  // Open ST Preferences and enable Hearth & Shadow Mode.
  await clickStorytellerMenu(page, 'Table', /ST Preferences/i);
  const hsCheckbox = page.locator('.modal-panel input[type="checkbox"]').first();
  await hsCheckbox.click();
  await expect(hsCheckbox).toBeChecked();

  // Load the Shadow script via the Load Shadow Script button inside ST Preferences.
  await page.locator('.modal-panel').getByRole('button', { name: /Load Shadow Script/i }).click();
  const scriptFileInput = page.locator('.modal-panel input[type="file"][accept*=".json"]');
  await scriptFileInput.setInputFiles({
    name: 'shadow_court.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(SHADOW_SCRIPT), 'utf-8'),
  });
  // ScriptLoaderModal auto-loads and closes once the uploaded script is parsed.
  await expect(page.locator('.modal-panel')).toHaveCount(0);

  // Verify the centered top Hearth | Shadow switcher is visible.
  const switcher = page.locator('[data-testid="hearth-shadow-switcher"]');
  await expect(switcher).toBeVisible();
  const headerBox = await page.locator('header').boundingBox();
  const switcherBox = await switcher.boundingBox();
  expect(headerBox).not.toBeNull();
  expect(switcherBox).not.toBeNull();
  if (headerBox && switcherBox) {
    const switcherCenter = switcherBox.x + switcherBox.width / 2;
    const headerCenter = headerBox.x + headerBox.width / 2;
    expect(Math.abs(switcherCenter - headerCenter)).toBeLessThan(8);
  }

  // Flip to Shadow and deal Shadow roles.
  await switcher.getByRole('button', { name: /Shadow/i }).click();
  await clickStorytellerMenu(page, 'Game', /Deal Random \(Shadow\)/i);

  // Click Seat 0 and add 2 reminder tokens in Shadow.
  await page.locator('[data-testid="role-token"]').first().click();
  const seatModal = page.locator('[data-testid="st-seat-modal"]');
  await expect(seatModal).toBeVisible();
  await seatModal.getByRole('button', { name: /Reminders/i }).click();
  // Click first two script reminder chips to add reminders to Seat 0.
  const addButtons = seatModal.locator('button').filter({ hasText: /Dreamt|Hexed|Slain|Foreseen|Voted|Mad/i });
  const addCount = await addButtons.count();
  expect(addCount).toBeGreaterThan(0);
  await addButtons.nth(0).click();
  if (addCount > 1) {
    await addButtons.nth(1).click();
  }
  await seatModal.getByRole('button', { name: /Close/i }).first().click();

  // Verify companion mini-tokens exist on all 15 seats and sit in the bottom-right corner.
  const companions = page.locator('[data-testid="hearth-shadow-companion-badge"]');
  await expect(companions).toHaveCount(15);
  const firstTokenBox = await page.locator('[data-testid="role-token"]').first().boundingBox();
  const firstCompBox = await companions.first().boundingBox();
  expect(firstTokenBox).not.toBeNull();
  expect(firstCompBox).not.toBeNull();
  if (firstTokenBox && firstCompBox) {
    // Companion badge center should be in the lower-right quadrant of the token.
    expect(firstCompBox.y + firstCompBox.height / 2).toBeGreaterThan(
      firstTokenBox.y + firstTokenBox.height * 0.5
    );
    expect(firstCompBox.x + firstCompBox.width / 2).toBeGreaterThan(
      firstTokenBox.x + firstTokenBox.width * 0.5
    );
  }

  // Hover Seat 3's companion mini-token so its rich RoleTooltip displays cleanly alongside Seat 0's reminders.
  await companions.nth(3).hover();
  await page.waitForTimeout(300);
  await expect(page.getByText(/Hearth \(Alive\)/i)).toBeVisible();

  if (screenshotDir) {
    await page.screenshot({
      path: path.join(screenshotDir, 'hearth-shadow-circle.png'),
      fullPage: false,
    });
    // Also capture Hearth view so Shadow's distinct illustrated companion icons are visible on the mini-tokens.
    await switcher.getByRole('button', { name: /Hearth/i }).click();
    await companions.nth(3).hover();
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(screenshotDir, 'hearth-view-with-shadow-companions.png'),
      fullPage: false,
    });
    await switcher.getByRole('button', { name: /Shadow/i }).click();
  }

  // Pin the Script drawer to verify Hearth/Shadow script tabs and the on-theme Tokens button.
  await clickStorytellerMenu(page, 'Table', /Pin Script/i);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^Tokens$/i })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hearth Script', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Shadow Script', exact: true })).toBeVisible();

  if (screenshotDir) {
    await page.screenshot({
      path: path.join(screenshotDir, 'hearth-shadow-drawer.png'),
      fullPage: false,
    });
  }

  // Turn off Hearth & Shadow Mode and confirm End & Clear.
  await clickStorytellerMenu(page, 'Table', /ST Preferences/i);
  await page.locator('.modal-panel input[type="checkbox"]').first().click();
  await expect(page.getByText(/Turn Off Hearth & Shadow Mode\?/i)).toBeVisible();
  await page.getByRole('button', { name: /End & Clear Shadow/i }).click();
  await expect(switcher).toHaveCount(0);
});
