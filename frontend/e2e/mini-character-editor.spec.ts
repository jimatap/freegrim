import { expect, test } from '@playwright/test';
import {
  clickStorytellerMenu,
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

test('In-game Mini Character Editor renders as a styled modal and supports edit, create, library save, revert, and delete', async ({
  page,
}) => {
  forbidNativeDialogs(page);
  await signInAsAdmin(page);
  await ensureAdminScriptUploaded(page);

  await page.getByPlaceholder('Friday Night Lanterns').fill('Character Editor E2E');
  await page.getByRole('button', { name: /Open Grimoire/i }).click();
  await expect(page.getByText('Character Editor E2E')).toBeVisible();

  // Open Mini Character Editor from the Table menu
  await clickStorytellerMenu(page, 'Table', /Edit Characters/i);

  const backdrop = page.locator('.mce-backdrop');
  const dialog = page.getByRole('dialog', { name: 'Mini Character Editor' });
  await expect(backdrop).toBeVisible();
  await expect(dialog).toBeVisible();

  // Verify fixed full-viewport overlay & centered modal geometry (regression check against unstyled HTML)
  const layoutMetrics = await page.evaluate(() => {
    const bd = document.querySelector('.mce-backdrop') as HTMLElement | null;
    const modal = document.querySelector('.mce-modal') as HTMLElement | null;
    const sidebar = document.querySelector('.mce-sidebar') as HTMLElement | null;
    const form = document.querySelector('.mce-form') as HTMLElement | null;
    const iconGrid = document.querySelector('.mce-icon-grid') as HTMLElement | null;
    if (!bd || !modal || !sidebar || !form || !iconGrid) return null;

    const bdStyle = getComputedStyle(bd);
    const bodyStyle = getComputedStyle(document.querySelector('.mce-body') as HTMLElement);
    const iconStyle = getComputedStyle(iconGrid);

    return {
      viewportW: window.innerWidth,
      viewportH: window.innerHeight,
      docScrollW: document.documentElement.scrollWidth,
      backdropPos: bdStyle.position,
      backdropRect: bd.getBoundingClientRect().toJSON(),
      modalRect: modal.getBoundingClientRect().toJSON(),
      bodyDisplay: bodyStyle.display,
      sidebarRect: sidebar.getBoundingClientRect().toJSON(),
      formRect: form.getBoundingClientRect().toJSON(),
      iconGridRect: iconGrid.getBoundingClientRect().toJSON(),
      iconGridOverflowY: iconStyle.overflowY,
    };
  });

  expect(layoutMetrics).not.toBeNull();
  expect(layoutMetrics!.backdropPos).toBe('fixed');
  expect(layoutMetrics!.backdropRect.top).toBe(0);
  expect(layoutMetrics!.backdropRect.left).toBe(0);
  expect(layoutMetrics!.backdropRect.width).toBe(layoutMetrics!.viewportW);
  expect(layoutMetrics!.backdropRect.height).toBe(layoutMetrics!.viewportH);
  expect(layoutMetrics!.docScrollW).toBeLessThanOrEqual(layoutMetrics!.viewportW);

  // Modal fits cleanly inside the viewport
  expect(layoutMetrics!.modalRect.width).toBeGreaterThan(600);
  expect(layoutMetrics!.modalRect.width).toBeLessThanOrEqual(layoutMetrics!.viewportW);
  expect(layoutMetrics!.modalRect.height).toBeLessThanOrEqual(layoutMetrics!.viewportH);

  // Desktop 2-column split: sidebar on the left, editor form on the right
  expect(layoutMetrics!.bodyDisplay).toBe('grid');
  expect(layoutMetrics!.sidebarRect.right).toBeLessThanOrEqual(layoutMetrics!.formRect.left + 2);
  expect(Math.abs(layoutMetrics!.sidebarRect.top - layoutMetrics!.formRect.top)).toBeLessThan(4);

  // Glyph grid stays compact and scrollable
  expect(layoutMetrics!.iconGridRect.height).toBeLessThanOrEqual(140);
  expect(layoutMetrics!.iconGridOverflowY).toBe('auto');

  // 1. Edit an existing base role (Watchman)
  await dialog.locator('.mce-role-row', { hasText: 'Watchman' }).click();
  const abilityTextarea = dialog.locator('textarea[placeholder*="Each night, choose a player"]');
  await expect(abilityTextarea).toHaveValue('Each night, learn if a neighbor is evil.');
  await abilityTextarea.fill('Each night, learn how many neighbors are evil.');

  // Add a reminder token
  await dialog.locator('input[placeholder*="Add reminder"]').fill('Spotted');
  await dialog.getByRole('button', { name: /^Add$/ }).click();
  await expect(dialog.locator('.mce-reminder-chip', { hasText: 'Spotted' })).toBeVisible();

  await dialog.getByRole('button', { name: /Save to Game/i }).click();
  await expect(dialog.getByText('1 edited, 0 custom')).toBeVisible();
  await expect(dialog.locator('.mce-role-row', { hasText: 'Watchman' }).getByText('Edited')).toBeVisible();

  // 2. Create a new custom character
  await dialog.getByRole('button', { name: /^New$/ }).click();
  await dialog.locator('input[placeholder="e.g. Watchmaker"]').fill('Clockmaker');
  await dialog.locator('.mce-team-btn', { hasText: 'Stranger' }).click();
  await abilityTextarea.fill('You start knowing how many steps from the Fiend to its nearest Accomplice.');

  await dialog.getByRole('button', { name: /Add to Game/i }).click();
  await expect(dialog.getByText('1 edited, 1 custom')).toBeVisible();
  await expect(dialog.locator('.mce-role-row', { hasText: 'Clockmaker' }).getByText('Custom')).toBeVisible();

  // 3. Save custom character to Custom Library & inspect Library drawer
  await dialog.getByRole('button', { name: /Save to Library/i }).click();
  await expect(dialog.getByText('In Custom Library')).toBeVisible();

  await dialog.getByRole('button', { name: /Library \(/i }).click();
  await expect(dialog.locator('.mce-lib-drawer').getByText('Clockmaker')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close library drawer' }).click();

  // 4. Revert edited base role
  await dialog.locator('.mce-role-row', { hasText: 'Watchman' }).click();
  await dialog.getByRole('button', { name: /^Revert$/ }).click();
  await expect(abilityTextarea).toHaveValue('Each night, learn if a neighbor is evil.');
  await expect(dialog.getByText('0 edited, 1 custom')).toBeVisible();

  // 5. Remove custom character via inline confirmation bar (no native confirm)
  await dialog.locator('.mce-role-row', { hasText: 'Clockmaker' }).click();
  await dialog.getByRole('button', { name: /^Remove$/ }).click();
  await expect(dialog.getByText(/Remove this custom character from the current game/i)).toBeVisible();
  await dialog.getByRole('button', { name: /Remove from Game/i }).click();

  await expect(dialog.getByText('0 edited, 0 custom')).toBeVisible();
  await expect(dialog.locator('.mce-role-row', { hasText: 'Clockmaker' })).toHaveCount(0);

  // 6. Escape closes the modal cleanly
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
