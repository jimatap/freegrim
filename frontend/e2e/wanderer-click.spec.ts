import { expect, test } from '@playwright/test';
import {
  addEmptySeats,
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

test.describe('Wanderer seat click behavior', () => {
  test('clicking a Wanderer does not open the character picker for players, while Storytellers can still inspect the seat', async ({
    browser,
  }) => {
    const stContext = await browser.newContext();
    const p1Context = await browser.newContext();
    const p2Context = await browser.newContext();

    const stPage = await stContext.newPage();
    const p1Page = await p1Context.newPage();
    const p2Page = await p2Context.newPage();

    forbidNativeDialogs(stPage);
    forbidNativeDialogs(p1Page);
    forbidNativeDialogs(p2Page);

    try {
      await signInAsAdmin(stPage);
      await ensureAdminScriptUploaded(stPage);
      await stPage.getByPlaceholder('Friday Night Lanterns').fill('E2E Wanderer Click Table');
      await stPage.getByRole('button', { name: /Open Grimoire/i }).click();

      await expect(stPage.getByText('E2E Wanderer Click Table')).toBeVisible();
      const copyCodeBtn = stPage.locator('header').getByTitle(/Copy direct invite link/i);
      const roomCode = (await copyCodeBtn.innerText()).trim();
      expect(roomCode).toMatch(/^[A-Z0-9]{4,8}$/);
      await addEmptySeats(stPage, 2);

      // Player 1 (Alice) joins and sits in Seat 1
      await p1Page.goto('/join');
      await p1Page.getByPlaceholder('K7M9QP').fill(roomCode);
      await p1Page.getByPlaceholder(/Clara/i).fill('Alice');
      await p1Page.getByRole('button', { name: /Join Table/i }).click();
      await expect(p1Page.getByText('E2E Wanderer Click Table')).toBeVisible();
      await p1Page.getByTestId('take-seat-btn').click();

      // Player 2 (Bob) joins and sits in Seat 2
      await p2Page.goto('/join');
      await p2Page.getByPlaceholder('K7M9QP').fill(roomCode);
      await p2Page.getByPlaceholder(/Clara/i).fill('Bob');
      await p2Page.getByRole('button', { name: /Join Table/i }).click();
      await expect(p2Page.getByText('E2E Wanderer Click Table')).toBeVisible();
      await p2Page.getByTestId('take-seat-btn').click();

      // Storyteller assigns Bob a Wanderer role (Bellringer)
      await stPage.getByTestId('role-token').nth(1).click();
      const seatModal = stPage.getByTestId('st-seat-modal');
      await expect(seatModal).toBeVisible();
      await seatModal.getByRole('button', { name: /^Role$/i }).click();
      await seatModal.getByRole('button', { name: /Bellringer/i }).click();
      await seatModal.getByRole('button', { name: /^Close$/i }).click();
      await expect(seatModal).toBeHidden();

      // Both Alice and Bob see Bob's publicly revealed Wanderer token
      const bobTokenOnAlice = p1Page.getByTestId('role-token').nth(1);
      const bobPodOnAlice = p1Page.getByTestId('player-pod').nth(1);
      await expect(bobTokenOnAlice).toHaveAttribute('data-display-role-id', 'grim_wanderer_bellringer');

      const bobOwnToken = p2Page.getByTestId('role-token').nth(1);
      await expect(bobOwnToken).toHaveAttribute('data-display-role-id', 'grim_wanderer_bellringer');

      // 1. Alice clicking Bob's Wanderer token or portrait does NOT open the character picker modal
      await bobTokenOnAlice.click();
      await expect(p1Page.locator('.modal-panel')).toHaveCount(0);
      await bobPodOnAlice.click();
      await expect(p1Page.locator('.modal-panel')).toHaveCount(0);

      // 2. Bob (the Wanderer himself) clicking his own Wanderer token does NOT open the character picker modal
      await bobOwnToken.click();
      await expect(p2Page.locator('.modal-panel')).toHaveCount(0);

      // 3. Regular (non-Wanderer) seat still opens the character picker modal for Bob
      await p2Page.getByTestId('role-token').nth(0).click();
      await expect(p2Page.locator('.modal-panel')).toBeVisible();
      await expect(p2Page.getByText(/What do you think Alice is\?/i)).toBeVisible();

      // 4. Storyteller clicking Bob's Wanderer seat still opens Storyteller seat controls
      await stPage.getByTestId('role-token').nth(1).click();
      await expect(seatModal).toBeVisible();
    } finally {
      await stContext.close();
      await p1Context.close();
      await p2Context.close();
    }
  });
});
