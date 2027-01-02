import { expect, test } from '@playwright/test';
import {
  addEmptySeats,
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

test.describe('Self-assigned speculation token overwrite', () => {
  test('real role replaces pre-deal self-speculation token while preserving post-deal self-overrides until role changes', async ({
    browser,
  }) => {
    const stContext = await browser.newContext();
    const p1Context = await browser.newContext();

    const stPage = await stContext.newPage();
    const p1Page = await p1Context.newPage();

    forbidNativeDialogs(stPage);
    forbidNativeDialogs(p1Page);

    try {
      await signInAsAdmin(stPage);
      await ensureAdminScriptUploaded(stPage);
      await stPage.getByPlaceholder('Friday Night Lanterns').fill('E2E Self Token Table');
      await stPage.getByRole('button', { name: /Open Grimoire/i }).click();

      await expect(stPage.getByText('E2E Self Token Table')).toBeVisible();
      const copyCodeBtn = stPage.locator('header').getByTitle(/Copy direct invite link/i);
      const roomCode = (await copyCodeBtn.innerText()).trim();
      expect(roomCode).toMatch(/^[A-Z0-9]{4,8}$/);
      await addEmptySeats(stPage, 1);

      // Player joins and sits down before any role is dealt
      await p1Page.goto('/join');
      await p1Page.getByPlaceholder('K7M9QP').fill(roomCode);
      await p1Page.getByPlaceholder(/Clara/i).fill('Alice');
      await p1Page.getByRole('button', { name: /Join Table/i }).click();
      await expect(p1Page.getByText('E2E Self Token Table')).toBeVisible();
      await p1Page.getByTestId('take-seat-btn').click();

      const aliceOwnToken = p1Page.getByTestId('role-token').first();
      await expect(aliceOwnToken).toBeVisible();
      await expect(aliceOwnToken).toHaveAttribute('data-display-role-id', '');

      // 1. Player assigns themselves a speculation token (Watchman) BEFORE receiving a real token
      await aliceOwnToken.click();
      await p1Page.locator('.modal-panel').getByRole('button', { name: /Change My Token/i }).click();
      await p1Page.locator('.modal-panel').getByRole('button', { name: /Watchman/i }).click();

      await expect(aliceOwnToken).toHaveAttribute('data-display-role-id', 'e2e_watchman');
      await expect(aliceOwnToken).toHaveAttribute('data-is-guess', 'true');

      // 2. Storyteller assigns Alice her real token (Archivist)
      await stPage.getByTestId('role-token').first().click();
      const seatModal = stPage.getByTestId('st-seat-modal');
      await expect(seatModal).toBeVisible();
      await seatModal.getByRole('button', { name: /^Role$/i }).click();
      await seatModal.getByRole('button', { name: /Archivist/i }).click();
      await seatModal.getByRole('button', { name: /^Close$/i }).click();
      await expect(seatModal).toBeHidden();

      // Real token must immediately replace the pre-deal speculation token
      await expect(aliceOwnToken).toHaveAttribute('data-display-role-id', 'e2e_archivist');
      await expect(aliceOwnToken).toHaveAttribute('data-is-guess', 'false');

      // 3. After receiving her real token, Alice intentionally overrides her displayed token (Lost Soul)
      await aliceOwnToken.click();
      await p1Page.locator('.modal-panel').getByRole('button', { name: /Change My Token/i }).click();
      await p1Page.locator('.modal-panel').getByRole('button', { name: /Lost Soul/i }).click();

      await expect(aliceOwnToken).toHaveAttribute('data-display-role-id', 'e2e_wanderer_soul');
      await expect(aliceOwnToken).toHaveAttribute('data-is-guess', 'true');

      // Reloading the page should preserve the intentional post-deal self-override
      await p1Page.reload();
      await expect(p1Page.getByText('E2E Self Token Table')).toBeVisible();
      const reloadedToken = p1Page.getByTestId('role-token').first();
      await expect(reloadedToken).toHaveAttribute('data-display-role-id', 'e2e_wanderer_soul');
      await expect(reloadedToken).toHaveAttribute('data-is-guess', 'true');

      // 4. Storyteller changes Alice's real role to Healer -> new real role replaces the stale self-override
      await stPage.getByTestId('role-token').first().click();
      await expect(seatModal).toBeVisible();
      await seatModal.getByRole('button', { name: /^Role$/i }).click();
      await seatModal.getByRole('button', { name: /Healer/i }).click();

      await expect(reloadedToken).toHaveAttribute('data-display-role-id', 'e2e_healer');
      await expect(reloadedToken).toHaveAttribute('data-is-guess', 'false');
    } finally {
      await stContext.close();
      await p1Context.close();
    }
  });
});
