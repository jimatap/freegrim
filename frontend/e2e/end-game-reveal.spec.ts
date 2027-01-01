import { expect, test } from '@playwright/test';
import {
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

test('End-of-game reveal flow: Blank Canvas 1-by-1 click reveal without confirmation, Reveal All, and Blank Canvas reset', async ({
  browser,
}) => {
  const stCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p1Ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p2Ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });

  const stPage = await stCtx.newPage();
  const p1Page = await p1Ctx.newPage();
  const p2Page = await p2Ctx.newPage();

  for (const p of [stPage, p1Page, p2Page]) {
    forbidNativeDialogs(p);
  }

  try {
    // 1. Storyteller opens table and adds 2 open seats
    await signInAsAdmin(stPage);
    await ensureAdminScriptUploaded(stPage);
    await stPage.getByPlaceholder('Friday Night Lanterns').fill('Reveal Flow E2E');
    await stPage.getByRole('button', { name: /Open Grimoire/i }).click();
    await expect(stPage.getByText('Reveal Flow E2E')).toBeVisible();

    const roomCode = (
      await stPage.locator('header').getByTitle(/Copy direct invite link/i).innerText()
    ).trim();

    await stPage.locator('header').getByRole('button', { name: /^Table$/i }).click();
    const addSeatBtn = stPage.locator('header .nav-popover').getByRole('button', { name: /^Add open seat$/i });
    await addSeatBtn.click();
    await addSeatBtn.click();
    await stPage.keyboard.press('Escape');

    // 2. Two players join and take seats
    for (const [page, name] of [
      [p1Page, 'Alice'],
      [p2Page, 'Bram'],
    ] as const) {
      await page.goto('/join');
      await page.getByPlaceholder('K7M9QP').fill(roomCode);
      await page.getByPlaceholder(/Clara/i).fill(name);
      await page.getByRole('button', { name: /Join Table/i }).click();
      await expect(page.getByText('Reveal Flow E2E')).toBeVisible();
      await page.getByTestId('take-seat-btn').click();
      await expect(page.getByText(name).first()).toBeVisible();
    }

    // 3. Assign distinct roles to Alice (seat 0) and Bram (seat 1)
    await stPage.locator('[data-testid="role-token"][data-seat-index="0"]').click();
    const seatModal = stPage.getByTestId('st-seat-modal');
    await expect(seatModal).toBeVisible();
    await seatModal.getByRole('button', { name: /^Role$/i }).click();
    await seatModal.getByRole('button', { name: /Whisperer/i }).first().click();
    await stPage.keyboard.press('Escape');
    await expect(seatModal).toBeHidden();

    await stPage.locator('[data-testid="role-token"][data-seat-index="1"]').click();
    await expect(seatModal).toBeVisible();
    await seatModal.getByRole('button', { name: /^Role$/i }).click();
    await seatModal.getByRole('button', { name: /Watchman/i }).first().click();
    await stPage.keyboard.press('Escape');
    await expect(seatModal).toBeHidden();

    // Before winner is declared, Bram must NOT see Alice's role
    await expect(
      p2Page.locator('[data-testid="role-token"][data-seat-index="0"]')
    ).toHaveAttribute('data-role-revealed', 'false');

    // 4. Storyteller opens Declare Winner modal -> Blank Canvas (1-by-1) is selected by default -> clicks Good Wins
    await stPage.locator('header').getByRole('button', { name: /^Game$/i }).click();
    await stPage.locator('header .nav-popover').getByRole('button', { name: /Declare Winner/i }).click();
    await expect(stPage.getByRole('radio', { name: /Blank Canvas/i })).toHaveAttribute('aria-checked', 'true');
    await stPage.getByRole('button', { name: /Good Wins/i }).click();

    // 5. ST Reveal Prompt Bar appears, and both tokens are greyed out on the blank canvas
    const revealBar = stPage.getByTestId('st-reveal-mode-bar');
    await expect(revealBar).toBeVisible();
    await expect(revealBar).toContainText('Click any token to reveal (0/2)');

    const stSeat0 = stPage.locator('[data-testid="role-token"][data-seat-index="0"]');
    const stSeat1 = stPage.locator('[data-testid="role-token"][data-seat-index="1"]');
    await expect(stSeat0).toHaveAttribute('data-reveal-hidden', 'true');
    await expect(stSeat1).toHaveAttribute('data-reveal-hidden', 'true');

    // 6. ST clicks seat 0 -> reveals IMMEDIATELY without opening Seat Inspector or any confirmation modal!
    await stSeat0.click();
    await expect(seatModal).toHaveCount(0);
    await expect(stSeat0).toHaveAttribute('data-reveal-hidden', 'false');
    await expect(stSeat0).toHaveAttribute('data-role-revealed', 'true');
    await expect(stSeat1).toHaveAttribute('data-reveal-hidden', 'true');
    await expect(revealBar).toContainText('Click any token to reveal (1/2)');

    // Bram now sees Alice's role (Whisperer), while Bram's own token is not yet publicly revealed
    await expect(
      p2Page.locator('[data-testid="role-token"][data-seat-index="0"]')
    ).toHaveAttribute('data-role-revealed', 'true');
    await expect(
      p2Page.locator('[data-testid="role-token"][data-seat-index="0"]')
    ).toContainText(/Whisperer/i);
    await expect(
      p1Page.locator('[data-testid="role-token"][data-seat-index="1"]')
    ).toHaveAttribute('data-role-revealed', 'false');

    // 7. ST clicks "Reveal All" -> all seats reveal immediately
    await revealBar.getByTestId('reveal-all-btn').click();
    await expect(revealBar).toContainText('All 2 roles revealed');
    await expect(
      p1Page.locator('[data-testid="role-token"][data-seat-index="1"]')
    ).toHaveAttribute('data-role-revealed', 'true');

    // 8. ST clicks "Blank Canvas" -> greys all roles back out for 1-by-1 reveal
    await revealBar.getByTestId('blank-canvas-btn').click();
    await expect(revealBar).toContainText('Click any token to reveal (0/2)');
    await expect(stSeat0).toHaveAttribute('data-reveal-hidden', 'true');
    await expect(stSeat1).toHaveAttribute('data-reveal-hidden', 'true');
  } finally {
    await stCtx.close();
    await p1Ctx.close();
    await p2Ctx.close();
  }
});
