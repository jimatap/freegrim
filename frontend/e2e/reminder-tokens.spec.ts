import { expect, test } from '@playwright/test';
import {
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

test('On-grim ghost reminder fan: quick-add, hide placed tokens until removed, in-place custom edit, and per-user custom privacy', async ({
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
    await page.mouse.move(10, 10);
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
    const poisonedOnSeat0 = stPage.locator(
      '[data-testid="grim-reminder-token"][data-seat-index="0"][data-reminder-label="Poisoned"]'
    );
    await expect(poisonedOnSeat0).toBeVisible();

    // Hovering the placed role reminder shows the role name once (not duplicated in the badge)
    await poisonedOnSeat0.getByTestId('reminder-token-disc').hover();
    const reminderTooltip = stPage.getByRole('tooltip');
    await expect(reminderTooltip).toBeVisible();
    const tooltipText = (await reminderTooltip.textContent()) || '';
    expect(tooltipText).toContain('Whisperer reminder');
    expect(tooltipText).toContain('Accomplice');
    expect(tooltipText.match(/Whisperer/gi)?.length).toBe(1);

    // 5. Once "Poisoned" is placed on seat 0, it no longer appears in the quick-add circle on seat 1
    const fan1 = await openFanForSeat(stPage, 1);
    await expect(
      fan1.locator('[data-testid="reminder-fan-item"][data-reminder-label="Poisoned"]')
    ).toHaveCount(0);

    // 6. Removing "Poisoned" from seat 0 makes it available in the quick-add circle again, so it can be placed on seat 1
    await stPage
      .locator('[data-testid="grim-reminder-token"][data-seat-index="0"][data-reminder-label="Poisoned"]')
      .getByTestId('reminder-token-disc')
      .click();
    await expect(
      stPage.locator('[data-testid="grim-reminder-token"][data-seat-index="0"][data-reminder-label="Poisoned"]')
    ).toHaveCount(0);

    const fan1Again = await openFanForSeat(stPage, 1);
    await fan1Again.locator('[data-testid="reminder-fan-item"][data-reminder-label="Poisoned"]').click();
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

    // 12. Player quick alignment from the reminder fan: Unset -> Good/Evil -> Evil -> Good/Clear -> Clear
    const p1AlignFan0 = await openFanForSeat(p1Page, 1);
    const p1AlignBtn0 = p1AlignFan0.getByTestId('reminder-fan-alignment');
    await expect(p1AlignBtn0).toHaveAttribute('data-current-alignment', 'none');
    await p1AlignBtn0.click();
    const p1AlignSub0 = p1Page.locator('[data-testid="reminder-fan"][data-fan-level="alignment"]');
    await expect(p1AlignSub0.locator('[data-alignment-action="good"]')).toBeVisible();
    await expect(p1AlignSub0.locator('[data-alignment-action="evil"]')).toBeVisible();
    await expect(p1AlignSub0.locator('[data-alignment-action="clear"]')).toHaveCount(0);
    await p1AlignSub0.locator('[data-alignment-action="evil"]').click();

    // Seat 1 is now marked Evil for Player 1; reopening Alignment shows Good & Clear (not Evil)
    const p1AlignFan1 = await openFanForSeat(p1Page, 1);
    const p1AlignBtn1 = p1AlignFan1.getByTestId('reminder-fan-alignment');
    await expect(p1AlignBtn1).toHaveAttribute('data-current-alignment', 'evil');
    await p1AlignBtn1.click();
    const p1AlignSub1 = p1Page.locator('[data-testid="reminder-fan"][data-fan-level="alignment"]');
    await expect(p1AlignSub1.locator('[data-alignment-action="good"]')).toBeVisible();
    await expect(p1AlignSub1.locator('[data-alignment-action="clear"]')).toBeVisible();
    await expect(p1AlignSub1.locator('[data-alignment-action="evil"]')).toHaveCount(0);
    await p1AlignSub1.locator('[data-alignment-action="good"]').click();

    // Seat 1 is now marked Good for Player 1; reopening Alignment shows Evil & Clear
    const p1AlignFan2 = await openFanForSeat(p1Page, 1);
    const p1AlignBtn2 = p1AlignFan2.getByTestId('reminder-fan-alignment');
    await expect(p1AlignBtn2).toHaveAttribute('data-current-alignment', 'good');
    await p1AlignBtn2.click();
    const p1AlignSub2 = p1Page.locator('[data-testid="reminder-fan"][data-fan-level="alignment"]');
    await expect(p1AlignSub2.locator('[data-alignment-action="evil"]')).toBeVisible();
    await expect(p1AlignSub2.locator('[data-alignment-action="clear"]')).toBeVisible();
    await expect(p1AlignSub2.locator('[data-alignment-action="good"]')).toHaveCount(0);
    await p1AlignSub2.locator('[data-alignment-action="clear"]').click();

    // Seat 1 alignment is cleared back to none
    const p1AlignFan3 = await openFanForSeat(p1Page, 1);
    await expect(p1AlignFan3.getByTestId('reminder-fan-alignment')).toHaveAttribute(
      'data-current-alignment',
      'none'
    );

    // 13. Storyteller 1-click alignment flip on a dealt role (Whisperer, default Evil -> To Good -> To Evil)
    const stAlignFan0 = await openFanForSeat(stPage, 0);
    const stAlignBtn0 = stAlignFan0.getByTestId('reminder-fan-alignment');
    await expect(stAlignBtn0).toHaveAttribute('data-alignment-mode', 'flip');
    await expect(stAlignBtn0).toHaveAttribute('data-current-alignment', 'evil');
    await expect(stAlignBtn0).toHaveAttribute('data-alignment-action', 'good');
    await stAlignBtn0.click();

    // Seat 0 is now flipped Good (with alignment pill) and the fan button offers 1-click To Evil
    await expect(
      stPage.locator('[data-testid="role-token"][data-seat-index="0"] [data-testid="token-attr"][data-attr-kind="alignment"]')
    ).toHaveText(/good/i);
    const stAlignFan1 = await openFanForSeat(stPage, 0);
    const stAlignBtn1 = stAlignFan1.getByTestId('reminder-fan-alignment');
    await expect(stAlignBtn1).toHaveAttribute('data-current-alignment', 'good');
    await expect(stAlignBtn1).toHaveAttribute('data-alignment-action', 'evil');
    await stAlignBtn1.click();

    // Back to Whisperer's default Evil (alignment pill cleared)
    await expect(
      stPage.locator('[data-testid="role-token"][data-seat-index="0"] [data-testid="token-attr"][data-attr-kind="alignment"]')
    ).toHaveCount(0);
    const stAlignFan2 = await openFanForSeat(stPage, 0);
    await expect(stAlignFan2.getByTestId('reminder-fan-alignment')).toHaveAttribute(
      'data-current-alignment',
      'evil'
    );

    // 14. Player 1 1-click alignment flip on their own dealt role (seat 0 Whisperer -> To Good -> To Evil)
    const p1SelfFan0 = await openFanForSeat(p1Page, 0);
    const p1SelfAlign0 = p1SelfFan0.getByTestId('reminder-fan-alignment');
    await expect(p1SelfAlign0).toHaveAttribute('data-alignment-mode', 'flip');
    await expect(p1SelfAlign0).toHaveAttribute('data-current-alignment', 'evil');
    await expect(p1SelfAlign0).toHaveAttribute('data-alignment-action', 'good');
    await p1SelfAlign0.click();
    await expect(
      p1Page.locator('[data-testid="role-token"][data-seat-index="0"] [data-testid="token-attr"][data-attr-kind="alignment"]')
    ).toHaveText(/good/i);

    const p1SelfFan1 = await openFanForSeat(p1Page, 0);
    const p1SelfAlign1 = p1SelfFan1.getByTestId('reminder-fan-alignment');
    await expect(p1SelfAlign1).toHaveAttribute('data-current-alignment', 'good');
    await expect(p1SelfAlign1).toHaveAttribute('data-alignment-action', 'evil');
    await p1SelfAlign1.click();
    await expect(
      p1Page.locator('[data-testid="role-token"][data-seat-index="0"] [data-testid="token-attr"][data-attr-kind="alignment"]')
    ).toHaveCount(0);

    // 15. Storyteller sends a Grimoire Peek directly from the reminder fan (and players do not see Grim Peek)
    await expect(p1SelfFan1.getByTestId('reminder-fan-grim-peek')).toHaveCount(0);
    const stPeekFan = await openFanForSeat(stPage, 0);
    const stPeekBtn = stPeekFan.getByTestId('reminder-fan-grim-peek');
    await expect(stPeekBtn).toBeVisible();
    await stPeekBtn.click();
    await expect(p1Page.locator('.modal-panel').getByText(/Grimoire Peek/i)).toBeVisible();
  } finally {
    await stCtx.close();
    await p1Ctx.close();
    await p2Ctx.close();
  }
});
