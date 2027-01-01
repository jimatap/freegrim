import { expect, type Page } from '@playwright/test';

export const E2E_ADMIN_EMAIL = 'e2e-admin@grimcircle.test';
export const E2E_ADMIN_PASSWORD = 'E2eAdminPass123!';

/**
 * Minimal self-contained GrimCircle script fixture so E2E tests
 * never depend on gitignored local /scripts/ files.
 */
export const E2E_SCRIPT = {
  id: 'e2e_lantern_test',
  name: 'Lanterns of E2E',
  author: 'GrimCircle Test Suite',
  difficulty: 'Test',
  accentColor: '#c49852',
  roles: [
    {
      id: 'e2e_watchman',
      name: 'Watchman',
      team: 'citizen',
      ability: 'Each night, learn if a neighbor is evil.',
      firstNight: 10,
      otherNight: 10,
      reminders: ['Checked'],
      iconKey: 'lantern',
    },
    {
      id: 'e2e_archivist',
      name: 'Archivist',
      team: 'citizen',
      ability: 'You start knowing one out-of-play role.',
      firstNight: 20,
      otherNight: 0,
      reminders: ['Seen'],
      iconKey: 'book',
    },
    {
      id: 'e2e_healer',
      name: 'Healer',
      team: 'citizen',
      ability: 'Each night, choose a player to protect from the Fiend.',
      firstNight: 0,
      otherNight: 15,
      reminders: ['Protected'],
      iconKey: 'rose',
    },
    {
      id: 'e2e_wanderer_soul',
      name: 'Lost Soul',
      team: 'stranger',
      ability: 'You think you are a Citizen, but your info may be wrong.',
      firstNight: 0,
      otherNight: 0,
      reminders: ['Drunk'],
      iconKey: 'candle',
    },
    {
      id: 'e2e_whisperer',
      name: 'Whisperer',
      team: 'accomplice',
      ability: 'Each night, choose a player; they are poisoned tonight.',
      firstNight: 5,
      otherNight: 5,
      reminders: ['Poisoned'],
      iconKey: 'raven',
    },
    {
      id: 'e2e_fiend',
      name: 'Night Fiend',
      team: 'fiend',
      ability: 'Each night*, choose a player: they die.',
      firstNight: 0,
      otherNight: 25,
      reminders: ['Dead'],
      iconKey: 'wolf',
    },
  ],
};

/**
 * Enforces the GrimCircle workspace rule: no native window.alert/confirm/prompt
 * dialogs may ever appear. Attaches a listener that fails the test immediately.
 */
export function forbidNativeDialogs(page: Page): void {
  page.on('dialog', async (dialog) => {
    const msg = `Unexpected native browser ${dialog.type()} dialog: "${dialog.message()}"`;
    await dialog.dismiss().catch(() => {});
    throw new Error(msg);
  });
}

export async function signInAsAdmin(page: Page): Promise<void> {
  forbidNativeDialogs(page);
  await page.goto('/join');
  await expect(page.getByText('Gather the Circle.')).toBeVisible();

  await page.locator('header').getByRole('button', { name: /Sign In/i }).click();
  await page.locator('input[type="email"]').fill(E2E_ADMIN_EMAIL);
  await page.locator('input[type="password"]').fill(E2E_ADMIN_PASSWORD);
  await page.locator('.modal-panel').getByRole('button', { name: /^Sign In$/i }).click();

  await expect(page.locator('header').getByText('Admin')).toBeVisible();
}

export async function ensureAdminScriptUploaded(page: Page): Promise<void> {
  // Check if our fixture script is already listed in Saved Scripts
  const existing = page.getByRole('button', { name: new RegExp(E2E_SCRIPT.name) });
  if (await existing.isVisible().catch(() => false)) {
    await existing.click();
    return;
  }

  const fileInput = page.locator('input[type="file"][accept*=".json"]');
  await fileInput.setInputFiles({
    name: 'lanterns_e2e.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(E2E_SCRIPT), 'utf-8'),
  });

  await expect(page.getByRole('button', { name: new RegExp(E2E_SCRIPT.name) })).toBeVisible();
}

export async function clickStorytellerMenu(
  page: Page,
  menu: 'Table' | 'Game',
  itemPattern: RegExp
): Promise<void> {
  await page.locator('header').getByRole('button', { name: new RegExp(`^${menu}$`, 'i') }).click();
  await page.locator('header .nav-popover').getByRole('button', { name: itemPattern }).click();
}

/**
 * Storyteller adds `count` open seats via Table -> Add open seat so joining
 * players can sit down (only Storytellers may add seats).
 */
export async function addEmptySeats(stPage: Page, count: number): Promise<void> {
  if (count <= 0) return;
  await stPage.locator('header').getByRole('button', { name: /^Table$/i }).click();
  const addSeatBtn = stPage
    .locator('header .nav-popover')
    .getByRole('button', { name: /^Add open seat$/i });
  await expect(addSeatBtn).toBeVisible();
  for (let i = 0; i < count; i += 1) {
    await addSeatBtn.click();
  }
  await stPage.keyboard.press('Escape');
}

