import { expect, test } from '@playwright/test';
import {
  addEmptySeats,
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

test('Spectator in a Players-Only Secret Knock room cannot claim a seat without the code or ST approval', async ({
  browser,
}) => {
  const stCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const spec1Ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const spec2Ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const stPage = await stCtx.newPage();
  const spec1Page = await spec1Ctx.newPage();
  const spec2Page = await spec2Ctx.newPage();
  forbidNativeDialogs(stPage);
  forbidNativeDialogs(spec1Page);
  forbidNativeDialogs(spec2Page);

  const secretCode = 'ash-crow-bell-mist';

  try {
    // 1. Storyteller creates a table with a Players-Only Secret Knock and adds 2 open seats.
    await signInAsAdmin(stPage);
    await ensureAdminScriptUploaded(stPage);

    await stPage.getByPlaceholder('Friday Night Lanterns').fill('Secret Knock E2E');
    await stPage.getByTestId('create-secret-knock-input').fill(secretCode);
    await stPage.getByTestId('create-secret-knock-scope-players').click();
    await stPage.getByRole('button', { name: /Open Grimoire/i }).click();
    await expect(stPage.getByText('Secret Knock E2E')).toBeVisible();

    const roomCode = stPage.url().match(/\/game\/([A-Z0-9]+)/i)?.[1];
    expect(roomCode).toBeTruthy();

    await addEmptySeats(stPage, 2);

    // 2. Spectator 1 joins via /join without entering the Secret Knock (Watch as Spectator).
    await spec1Page.goto('/join');
    await spec1Page.getByPlaceholder('K7M9QP').fill(roomCode!);
    await spec1Page.getByPlaceholder(/Clara/i).fill('Evelyn');
    const watchBtn1 = spec1Page.getByTestId('join-as-spectator-btn');
    await expect(watchBtn1).toBeVisible();
    await watchBtn1.click();
    await expect(spec1Page.getByText('Secret Knock E2E')).toBeVisible();
    await expect(spec1Page.getByTestId('take-seat-btn')).toBeVisible();

    // 3. Clicking an empty seat directly on the Town Circle (claim_seat) must prompt for the Secret Knock,
    //    NOT seat the spectator immediately.
    const openSeat1 = spec1Page.getByRole('button', { name: 'Seat 1', exact: true });
    await expect(openSeat1).toBeVisible();
    await openSeat1.click();

    const knockModal = spec1Page.getByTestId('seat-secret-knock-modal');
    await expect(knockModal).toBeVisible();
    await expect(spec1Page.getByTestId('take-seat-btn')).toBeVisible();

    // 4. Submitting a wrong Secret Knock shows an inline error and keeps them unseated.
    await spec1Page.getByTestId('seat-secret-knock-input').fill('wrong-knock-guess');
    await spec1Page.getByTestId('seat-secret-knock-submit').click();
    await expect(spec1Page.getByTestId('seat-secret-knock-error')).toContainText(/Incorrect Secret Knock/i);
    await expect(knockModal).toBeVisible();
    await expect(spec1Page.getByTestId('take-seat-btn')).toBeVisible();

    // 5. Submitting the correct Secret Knock (case-insensitive) seats Evelyn in Seat 1.
    await spec1Page.getByTestId('seat-secret-knock-input').fill(secretCode.toUpperCase());
    await spec1Page.getByTestId('seat-secret-knock-submit').click();
    await expect(knockModal).toBeHidden();
    await expect(spec1Page.getByTestId('take-seat-btn')).toBeHidden();
    await expect(stPage.locator('.wt-seat-pod', { hasText: 'Evelyn' })).toBeVisible();

    // 6. Spectator 2 joins without the Secret Knock, clicks "Take a Seat" (take_seat),
    //    and chooses "Request ST Approval" instead of entering the code.
    await spec2Page.goto('/join');
    await spec2Page.getByPlaceholder('K7M9QP').fill(roomCode!);
    await spec2Page.getByPlaceholder(/Clara/i).fill('Bram');
    const watchBtn2 = spec2Page.getByTestId('join-as-spectator-btn');
    await expect(watchBtn2).toBeVisible();
    await watchBtn2.click();
    await expect(spec2Page.getByText('Secret Knock E2E')).toBeVisible();

    await spec2Page.getByTestId('take-seat-btn').click();
    await expect(spec2Page.getByTestId('seat-secret-knock-modal')).toBeVisible();
    await spec2Page.getByTestId('seat-secret-knock-request-st').click();
    await expect(spec2Page.getByTestId('seat-secret-knock-modal')).toBeHidden();

    // Spectator 2 remains unseated with "Seat Request Pending" until Storyteller approves.
    await expect(spec2Page.getByText('Seat Request Pending').first()).toBeVisible();
    await expect(stPage.locator('.wt-seat-pod', { hasText: 'Bram' })).toHaveCount(0);

    // Storyteller approves Bram's seat request, seating Bram in Seat 2.
    const approveBtn = stPage.getByRole('button', { name: /^Approve$/i }).first();
    await expect(approveBtn).toBeVisible();
    await approveBtn.click();
    await expect(stPage.locator('.wt-seat-pod', { hasText: 'Bram' })).toBeVisible();
  } finally {
    await stCtx.close();
    await spec1Ctx.close();
    await spec2Ctx.close();
  }
});
