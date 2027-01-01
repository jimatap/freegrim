import { expect, test } from '@playwright/test';
import { forbidNativeDialogs, signInAsAdmin } from './helpers';

test.describe('Admin User Management & Tier Gating', () => {
  test('free Player account cannot host tables or access admin API', async ({ page, request }) => {
    forbidNativeDialogs(page);
    const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const email = `e2e_free_${unique}@grimcircle.test`;

    await page.goto('/join');
    await page.locator('header').getByRole('button', { name: /Create Free Account/i }).click();
    const modal = page.locator('.modal-panel');
    await modal.getByPlaceholder('e.g. Archivist').fill('FreePlayer');
    await modal.locator('input[type="email"]').fill(email);
    await modal.locator('input[type="password"]').fill('StrongPass123!');
    await modal.getByRole('button', { name: /Create Account/i }).click();

    await expect(page.locator('header').getByRole('button', { name: /FreePlayer/i })).toBeVisible();

    // Host card displays Patreon upgrade prompt instead of Open Grimoire
    await expect(page.getByText(/\(\$4\/mo\) Patreon membership/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Open Grimoire/i })).toHaveCount(0);

    // Admin Users menu item is hidden for non-admins
    await page.locator('header').getByRole('button', { name: /Menu/i }).click();
    await expect(page.locator('header').getByRole('menuitem', { name: /^Users$/i })).toHaveCount(0);
    await page.keyboard.press('Escape');

    // Backend rejects /api/admin/users for regular player token with 403
    const token = await page.evaluate(() => localStorage.getItem('wt_auth_token'));
    expect(token).toBeTruthy();
    const adminRes = await request.get('/api/admin/users', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(adminRes.status()).toBe(403);
  });

  test('Admin can invite a user, search, rename inline, and delete via themed ConfirmModal', async ({
    page,
  }) => {
    await signInAsAdmin(page);

    const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const inviteEmail = `e2e_invited_${unique}@grimcircle.test`;

    // Open Admin User Management modal from Lobby Menu
    await page.locator('header').getByRole('button', { name: /Menu/i }).click();
    await page.locator('header').getByRole('menuitem', { name: /Users/i }).click();
    const modal = page.locator('.modal-panel').first();
    await expect(modal.getByRole('heading', { name: /User Management/i })).toBeVisible();

    // Invite a new user with Gratis Storyteller tier
    await modal.getByRole('button', { name: /Invite User/i }).click();
    await modal.getByPlaceholder('elena@example.com').fill(inviteEmail);
    await modal.getByPlaceholder('They can change this').fill('Tester Mira');
    await modal.getByRole('button', { name: 'Send Invite', exact: true }).click();

    await expect(modal.getByText(new RegExp(`Invited ${inviteEmail}`))).toBeVisible();

    // Filter the user list using search
    await modal.getByPlaceholder(/Search users by name, email, or role/i).fill(inviteEmail);
    await expect(modal.getByText('Tester Mira')).toBeVisible();
    await expect(modal.getByText(inviteEmail).first()).toBeVisible();

    // Inline rename the invited user
    await modal.getByTitle('Edit display name').first().click();
    const renameInput = modal.locator('input[minlength="2"][maxlength="40"]');
    await renameInput.fill('Mira Renamed');
    await modal.getByRole('button', { name: /^Save Name$/i }).click();
    await expect(modal.getByText(/Renamed user to Mira Renamed/i)).toBeVisible();
    await expect(modal.getByText('Mira Renamed', { exact: true })).toBeVisible();

    // Delete the invited user via themed ConfirmModal (no native dialog)
    await modal.getByTitle('Delete user').first().click();
    const confirmModal = page.locator('.modal-panel').last();
    await expect(confirmModal.getByRole('heading', { name: /Delete Mira Renamed\?/i })).toBeVisible();
    await confirmModal.getByRole('button', { name: /Delete Account/i }).click();

    await expect(modal.getByText(new RegExp(`Deleted ${inviteEmail}`))).toBeVisible();
    await expect(modal.getByText(/No matching accounts found/i)).toBeVisible();
  });
});
