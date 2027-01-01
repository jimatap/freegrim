import { expect, test } from '@playwright/test';
import {
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

test('On-grim ghost reminder fan: quick-add, singleton move, Shift+Click duplicate, in-place custom edit, and per-user custom privacy', async ({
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

  const openFanForSeat = async (page: typeof stPage, seatIdx: number) => {
    const token = page.locator(`[data-testid="role-token"][data-seat-index="${seatIdx}"]`);
    await token.hover();
    const ghost = page.locator(`[data-testid="ghost-reminder-add"][data-seat-index="${seatIdx}"]`);
    await expect(ghost).toBeVisible();
    await ghost.hover();
    const fan = page.locator('[data-testid="reminder-fan"]');
    await expect(fan.getByTestId('reminder-fan-custom')).toBeVisible();
    return fan;
  };

  try {
    // 1. Storyteller signs in, loads E2E script, opens table, and adds 3 open seats
    await signInAsAdmin(stPage);
    await ensureAdminScriptUploaded(stPage);
    await stPage.getByPlaceholder('Friday Night Lanterns').fill('Reminder Fan E2E');
    await stPage.getByRole('button', { name: /Open Grimoire/i }).click();
    await expect(stPage.getByText('Reminder Fan E2E')).toBeVisible();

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
      await expect(page.getByText('Reminder Fan E2E')).toBeVisible();
      await page.getByTestId('take-seat-btn').click();
      await expect(page.getByText(name).first()).toBeVisible();
    }

    // 3. Assign Whisperer (which has 1x "Poisoned" reminder) to Alice (seat 0) via ST Seat Modal
    await stPage.locator('[data-testid="role-token"][data-seat-index="0"]').click();
    const seatModal = stPage.getByTestId('st-seat-modal');
    await expect(seatModal).toBeVisible();
    await seatModal.getByRole('button', { name: /^Role$/i }).click();
    await seatModal.getByRole('button', { name: /Whisperer/i }).first().click();
    await stPage.keyboard.press('Escape');
    await expect(seatModal).toBeHidden();

    // 4. ST hovers seat 0 -> opens Radial Fan -> clicks "Poisoned" -> placed on seat 0
    const fan0 = await openFanForSeat(stPage, 0);
    await fan0.locator('[data-testid="reminder-fan-item"][data-reminder-label="Poisoned"]').click();
    await expect(
      stPage.locator('[data-testid="grim-reminder-token"][data-seat-index="0"][data-reminder-label="Poisoned"]')
    ).toBeVisible();

    // 5. ST hovers seat 1 -> opens Radial Fan -> sees move badge ("⇄ Alice") -> normal click MOVES Poisoned to seat 1
    const fan1 = await openFanForSeat(stPage, 1);
    const poisonBtn1 = fan1.locator('[data-testid="reminder-fan-item"][data-reminder-label="Poisoned"]');
    await expect(poisonBtn1.getByTestId('reminder-fan-move-badge')).toContainText('Alice');
    await poisonBtn1.click();

    await expect(
      stPage.locator('[data-testid="grim-reminder-token"][data-seat-index="1"][data-reminder-label="Poisoned"]')
    ).toBeVisible();
    await expect(
      stPage.locator('[data-testid="grim-reminder-token"][data-seat-index="0"][data-reminder-label="Poisoned"]')
    ).toHaveCount(0);

    // 6. ST hovers seat 0 -> opens Radial Fan -> Shift+Click on "Poisoned" adds a SECOND copy without removing seat 1's!
    const fan0Again = await openFanForSeat(stPage, 0);
    const poisonBtn0 = fan0Again.locator('[data-testid="reminder-fan-item"][data-reminder-label="Poisoned"]');
    await expect(poisonBtn0.getByTestId('reminder-fan-move-badge')).toContainText('Bram');
    await poisonBtn0.click({ modifiers: ['Shift'] });

    await expect(
      stPage.locator('[data-testid="grim-reminder-token"][data-seat-index="0"][data-reminder-label="Poisoned"]')
    ).toBeVisible();
    await expect(
      stPage.locator('[data-testid="grim-reminder-token"][data-seat-index="1"][data-reminder-label="Poisoned"]')
    ).toBeVisible();

    // 7. ST creates a custom reminder token from the fan -> appears on seat 0 AND in ST's quick-add fan
    const fanForCustom = await openFanForSeat(stPage, 0);
    await fanForCustom.getByTestId('reminder-fan-custom').click();
    await expect(stPage.getByTestId('grim-reminder-editor')).toBeVisible();
    await stPage.getByTestId('grim-custom-reminder-input').fill('ST Secret');
    await stPage.getByTestId('grim-custom-reminder-save').click();

    const stCustomToken = stPage.locator(
      '[data-testid="grim-reminder-token"][data-seat-index="0"][data-reminder-label="ST Secret"]'
    );
    await expect(stCustomToken).toBeVisible();

    // Re-opening fan on seat 1 shows "ST Secret" in ST's quick-add pool!
    const fan1CustomCheck = await openFanForSeat(stPage, 1);
    await expect(
      fan1CustomCheck.locator('[data-testid="reminder-fan-item"][data-reminder-label="ST Secret"]')
    ).toBeVisible();

    // 8. ST hovers the placed custom reminder and clicks its hover-only pencil button to edit in place ("ST Secret" -> "ST Edited")
    await stCustomToken.hover();
    await stCustomToken.getByTestId('grim-reminder-edit').click();
    await expect(stPage.getByTestId('grim-reminder-editor')).toBeVisible();
    await stPage.getByTestId('grim-custom-reminder-input').fill('ST Edited');
    await stPage.getByTestId('grim-custom-reminder-save').click();
    const stEditedToken = stPage.locator(
      '[data-testid="grim-reminder-token"][data-seat-index="0"][data-reminder-label="ST Edited"]'
    );
    await expect(stEditedToken).toBeVisible();

    // Privacy check: Alice must NOT see ST's reminders or "ST Secret" in her fan
    await expect(p1Page.locator('[data-testid="grim-reminder-token"]')).toHaveCount(0);

    // 9. Player 1 (Alice) creates her own private custom reminder token -> shows in HER quick-add fan ONLY
    const p1Fan0 = await openFanForSeat(p1Page, 0);
    await expect(
      p1Fan0.locator('[data-testid="reminder-fan-item"][data-reminder-label="ST Secret"]')
    ).toHaveCount(0);
    await p1Fan0.getByTestId('reminder-fan-custom').click();
    await p1Page.getByTestId('grim-custom-reminder-input').fill('Alice Note');
    await p1Page.getByTestId('grim-custom-reminder-save').click();

    await expect(
      p1Page.locator('[data-testid="grim-reminder-token"][data-seat-index="0"][data-reminder-label="Alice Note"]')
    ).toBeVisible();

    // Re-opening fan on seat 1 for Alice shows "Alice Note" in Alice's quick-add pool
    const p1Fan1 = await openFanForSeat(p1Page, 1);
    await expect(
      p1Fan1.locator('[data-testid="reminder-fan-item"][data-reminder-label="Alice Note"]')
    ).toBeVisible();

    // Privacy check: neither ST nor Player 2 (Bram) sees Alice's private custom token!
    await expect(
      stPage.locator('[data-testid="grim-reminder-token"][data-reminder-label="Alice Note"]')
    ).toHaveCount(0);
    await expect(
      p2Page.locator('[data-testid="grim-reminder-token"][data-reminder-label="Alice Note"]')
    ).toHaveCount(0);
    const p2Fan0 = await openFanForSeat(p2Page, 0);
    await expect(
      p2Fan0.locator('[data-testid="reminder-fan-item"][data-reminder-label="Alice Note"]')
    ).toHaveCount(0);

    // 10. ST removes "ST Edited" directly by clicking the placed token disc
    await stEditedToken.getByTestId('reminder-token-disc').click();
    await expect(stEditedToken).toHaveCount(0);

    // 11. ST removes the saved "ST Secret" custom preset from the quick-add fan via its hover × button
    const fanForCustomDelete = await openFanForSeat(stPage, 1);
    const savedCustomItem = fanForCustomDelete.locator(
      '[data-testid="reminder-fan-item"][data-reminder-label="ST Secret"]'
    );
    await expect(savedCustomItem).toBeVisible();
    await savedCustomItem.hover();
    await fanForCustomDelete
      .locator('[data-testid="reminder-fan-remove-custom"][data-reminder-label="ST Secret"]')
      .click();
    await expect(savedCustomItem).toHaveCount(0);
  } finally {
    await stCtx.close();
    await p1Ctx.close();
    await p2Ctx.close();
  }
});
