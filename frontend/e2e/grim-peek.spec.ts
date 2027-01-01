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

test('Undocked floating panels keep z-index below modals, allow selecting whispers, and never hijack modals or docked drawers', async ({
  page,
}) => {
  await signInAsAdmin(page);
  await ensureAdminScriptUploaded(page);

  await page.getByPlaceholder('Friday Night Lanterns').fill('Undocked Panels E2E');
  await page.getByRole('button', { name: /Open Grimoire/i }).click();
  await expect(page.getByText('Undocked Panels E2E')).toBeVisible();

  await clickStorytellerMenu(page, 'Table', /Add \+15 Demo Players/i);
  await expect(page.locator('[data-testid="role-token"]')).toHaveCount(15);

  // Undock Whispers panel from the right drawer
  await page.locator('.wt-binder-tab-right', { hasText: 'Chat' }).click();
  await page.getByTestId('undock-right-whispers').click();

  const floatingWhispers = page.getByTestId('floating-panel-right:whispers');
  await expect(floatingWhispers).toBeVisible();

  // Move pointer away from the right drawer so it collapses, then hover over the undocked floating window:
  // hovering a portaled floating panel must NOT pop out its parent drawer.
  const rightDrawer = page.getByTestId('right-drawer');
  await page.mouse.move(200, 200);
  await expect(rightDrawer).toHaveAttribute('data-open', 'false');
  await floatingWhispers.hover({ position: { x: 40, y: 12 } });
  await expect(rightDrawer).toHaveAttribute('data-open', 'false');
  await expect(rightDrawer).toHaveAttribute('data-pinned', 'false');

  // Click repeatedly inside the floating panel and verify z-index stays bounded <= 49
  const whispersTabBtn = floatingWhispers.getByRole('tab', { name: /Whispers/i });
  await whispersTabBtn.click();
  for (let i = 0; i < 15; i += 1) {
    await floatingWhispers.click({ position: { x: 40, y: 12 } });
  }

  const floatingZ = await floatingWhispers.evaluate((el) => Number(getComputedStyle(el).zIndex));
  expect(floatingZ).toBeGreaterThanOrEqual(41);
  expect(floatingZ).toBeLessThanOrEqual(49);

  // Choose a player to DM from the <select> inside the undocked Whispers panel
  const dmSelect = floatingWhispers.locator('select');
  await expect(dmSelect).toBeVisible();
  const secondOptionValue = await dmSelect.locator('option').nth(1).getAttribute('value');
  expect(secondOptionValue).toBeTruthy();
  await dmSelect.selectOption(secondOptionValue!);
  await expect(dmSelect).toHaveValue(secondOptionValue!);

  // Open a seat modal on the table while Whispers is undocked and verify the modal stacks above it
  await page.locator('[data-testid="role-token"]').first().click();
  const seatModal = page.locator('[data-testid="st-seat-modal"]');
  await expect(seatModal).toBeVisible();
  const modalBackdropZ = await page
    .locator('.modal-backdrop')
    .first()
    .evaluate((el) => Number(getComputedStyle(el).zIndex));
  expect(modalBackdropZ).toBeGreaterThan(floatingZ);
  await page.keyboard.press('Escape');
  await expect(seatModal).toHaveCount(0);

  // Collapse floating panel in place to just its title bar, then expand back
  const beforeRect = await floatingWhispers.boundingBox();
  expect(beforeRect).not.toBeNull();
  const collapseBtn = page.getByTestId('floating-panel-collapse-right:whispers');
  await expect(collapseBtn).toBeVisible();
  // Default 320px floating panel uses compact icon-only controls
  expect((await collapseBtn.innerText()).trim()).toBe('');
  await collapseBtn.click();
  await expect(floatingWhispers).toHaveAttribute('data-collapsed', 'true');
  const collapsedRect = await floatingWhispers.boundingBox();
  expect(collapsedRect).not.toBeNull();
  expect(collapsedRect!.x).toBeCloseTo(beforeRect!.x, 1);
  expect(collapsedRect!.y).toBeCloseTo(beforeRect!.y, 1);
  expect(collapsedRect!.height).toBeLessThan(60);
  await expect(dmSelect).toHaveCount(0);

  // Expand back in place
  await collapseBtn.click();
  await expect(floatingWhispers).toHaveAttribute('data-collapsed', 'false');
  await expect(dmSelect).toBeVisible();

  // Dock back cleanly without pinning the drawer open
  await page.getByTestId('floating-panel-dock-right:whispers').click();
  await expect(floatingWhispers).toHaveCount(0);
  await expect(rightDrawer).toHaveAttribute('data-pinned', 'false');

  // Opening whispers from a player portrait opens the right drawer temporarily (unpinned)
  // and clicking on the game table hides it again.
  const firstPod = page.locator('.wt-seat-pod').first();
  await firstPod.hover();
  const podWhisperBtn = firstPod.getByTestId('pod-whisper-btn');
  await expect(podWhisperBtn).toBeVisible();
  await podWhisperBtn.click();
  await expect(rightDrawer).toHaveAttribute('data-open', 'true');
  await expect(rightDrawer).toHaveAttribute('data-pinned', 'false');

  // Clicking outside the drawer on the game table dismisses it cleanly
  await page.mouse.click(200, 200);
  await expect(rightDrawer).toHaveAttribute('data-open', 'false');
  await expect(rightDrawer).toHaveAttribute('data-pinned', 'false');
});
