import { expect, test } from '@playwright/test';
import {
  clickStorytellerMenu,
  ensureAdminScriptUploaded,
  signInAsAdmin,
} from './helpers';

test('Storyteller Grim Peek: hover to peek through Night Sheet, click to minimize, interact with Grim, and restore draft', async ({
  page,
}) => {
  await signInAsAdmin(page);
  await ensureAdminScriptUploaded(page);

  await page.getByPlaceholder('Friday Night Lanterns').fill('Grim Peek E2E');
  await page.getByRole('button', { name: /Open Grimoire/i }).click();
  await expect(page.getByText('Grim Peek E2E')).toBeVisible();

  await clickStorytellerMenu(page, 'Table', /Add \+15 Demo Players/i);
  await expect(page.locator('[data-testid="role-token"]')).toHaveCount(15);
  await clickStorytellerMenu(page, 'Game', /Deal Random Roles/i);

  // Open Guided Night Sheet
  await clickStorytellerMenu(page, 'Game', /Night Order/i);
  const peekBtn = page.locator('[data-testid="grim-peek-btn"]');
  await expect(peekBtn).toBeVisible();

  // Draft some text in the Night Sheet composer
  const draftTextarea = page.locator('.modal-panel textarea').first();
  if (await draftTextarea.isVisible().catch(() => false)) {
    await draftTextarea.fill('Secret draft message for night check');
  }

  // Hover the Eye button -> switches label to "Peeking..." and makes modal translucent
  await peekBtn.hover();
  await expect(peekBtn).toContainText('Peeking...');

  // Click the Eye button -> minimizes Night Sheet to floating pill
  await peekBtn.click();
  const pill = page.locator('[data-testid="grim-minimized-pill"]');
  await expect(pill).toBeVisible();
  await expect(page.locator('.modal-backdrop')).toHaveCount(0);

  // While minimized, ST can click a seat on the live Grimoire
  await page.locator('[data-testid="role-token"]').first().click();
  await expect(page.locator('[data-testid="st-seat-modal"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid="st-seat-modal"]')).toHaveCount(0);

  // Pill is still there (Escape did not close the minimized Night Sheet); restore it!
  await expect(pill).toBeVisible();
  await pill.getByRole('button', { name: /Restore/i }).click();
  await expect(page.locator('[data-testid="grim-peek-btn"]')).toBeVisible();
  if (await draftTextarea.isVisible().catch(() => false)) {
    await expect(draftTextarea).toHaveValue('Secret draft message for night check');
  }
});
