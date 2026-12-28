import { expect, test } from '@playwright/test';
import {
  clickStorytellerMenu,
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

test.describe('Nomination & Self-Nomination Flows', () => {
  test('supports standard nominations, swap, and self-nomination across all UI paths', async ({ browser }) => {
    const stContext = await browser.newContext();
    const p1Context = await browser.newContext();
    const p2Context = await browser.newContext();

    const stPage = await stContext.newPage();
    const p1Page = await p1Context.newPage();
    const p2Page = await p2Context.newPage();

    for (const p of [stPage, p1Page, p2Page]) {
      forbidNativeDialogs(p);
    }

    try {
      // 1. Storyteller opens a table and two players (Alice, Bram) join
      await signInAsAdmin(stPage);
      await ensureAdminScriptUploaded(stPage);
      await stPage.getByPlaceholder('Friday Night Lanterns').fill('E2E Nomination Table');
      await stPage.getByRole('button', { name: /Open Grimoire/i }).click();
      await expect(stPage.getByText('E2E Nomination Table')).toBeVisible();

      const copyCodeBtn = stPage.locator('header').getByTitle(/Copy direct invite link/i);
      const roomCode = (await copyCodeBtn.innerText()).trim();

      for (const [page, name] of [
        [p1Page, 'Alice'],
        [p2Page, 'Bram'],
      ] as const) {
        await page.goto('/join');
        await page.getByPlaceholder('K7M9QP').fill(roomCode);
        await page.getByPlaceholder('e.g. Clara').fill(name);
        await page.getByRole('button', { name: /Join Table/i }).click();
        await expect(page.getByText('E2E Nomination Table')).toBeVisible();
      }

      const aliceSeatBtn = stPage.getByRole('button', { name: /\bAlice\b/ }).first();
      const bramSeatBtn = stPage.getByRole('button', { name: /\bBram\b/ }).first();
      await expect(aliceSeatBtn).toBeVisible();
      await expect(bramSeatBtn).toBeVisible();

      const voteClock = stPage.locator('.wt-vote-clock');
      const seatModal = stPage.getByTestId('st-seat-modal');

      const expectSelfNominationOnAlice = async () => {
        await expect(voteClock).toBeVisible();
        await expect(voteClock.getByText('Alice')).toHaveCount(2);
        await expect(voteClock.getByTitle('Swap nominator and nominee')).toHaveCount(0);
        await expect(stPage.getByTestId('nomination-role-badge')).toHaveText('Self-Nominated');
        await expect(p1Page.getByTestId('nomination-role-badge')).toHaveText('Self-Nominated');
      };

      const closeNomination = async () => {
        await voteClock.getByRole('button', { name: /Close/i }).click();
        await expect(voteClock).toBeHidden();
      };

      // 2. Seat Modal Direction 1 ("Alice nominates...") -> select Self -> Start Nomination
      await aliceSeatBtn.click();
      await expect(seatModal).toBeVisible();
      await expect(seatModal.getByText(/Alice\s+nominates/i)).toBeVisible();

      const nominatesSelect = seatModal.locator('select.input').nth(0);
      const selfOptionValue = await nominatesSelect
        .locator('option', { hasText: /Alice.*Self/i })
        .getAttribute('value');
      expect(selfOptionValue).toBeTruthy();

      await nominatesSelect.selectOption(selfOptionValue!);
      await expect(nominatesSelect).toHaveValue(selfOptionValue!);
      await seatModal.getByRole('button', { name: /Start Nomination/i }).click();
      await expectSelfNominationOnAlice();
      await closeNomination();

      // 3. Seat Modal Direction 2 ("Alice nominated by...") -> select Self -> Nominate Alice
      await aliceSeatBtn.click();
      await expect(seatModal).toBeVisible();
      const nominatedBySelect = seatModal.locator('select.input').nth(1);
      await nominatedBySelect.selectOption(selfOptionValue!);
      await expect(nominatedBySelect).toHaveValue(selfOptionValue!);
      await seatModal.getByRole('button', { name: /Nominate Alice/i }).click();
      await expectSelfNominationOnAlice();
      await closeNomination();

      // 4. "Click on Circle" nomination pick mode -> clicking Alice starts self-nomination
      await aliceSeatBtn.click();
      await expect(seatModal).toBeVisible();
      await seatModal.getByRole('button', { name: /Click on Circle/i }).first().click();
      await expect(stPage.getByText(/to self-nominate/i)).toBeVisible();
      await aliceSeatBtn.click();
      await expectSelfNominationOnAlice();
      await closeNomination();

      // 5. "Start Nomination..." modal -> Self-nomination disables Swap and starts cleanly
      await clickStorytellerMenu(stPage, 'Game', /Start Nomination/i);
      const modal = stPage.locator('.modal-panel');
      await expect(modal.getByRole('heading', { name: /Start Nomination/i })).toBeVisible();
      await modal.locator('#st-nominator-select').selectOption(selfOptionValue!);
      await modal.locator('#st-nominee-select').selectOption(selfOptionValue!);
      await expect(modal.getByRole('button', { name: /Swap Nominator/i })).toBeDisabled();
      await modal.getByRole('button', { name: /Start Nomination/i }).click();
      await expectSelfNominationOnAlice();
      await closeNomination();

      // 6. Standard nomination (Alice -> Bram) shows Nominator/Nominee badges and allows Swap
      await clickStorytellerMenu(stPage, 'Game', /Start Nomination/i);
      const bramOptionValue = await modal
        .locator('#st-nominee-select option', { hasText: /Bram/i })
        .getAttribute('value');
      expect(bramOptionValue).toBeTruthy();
      await modal.locator('#st-nominator-select').selectOption(selfOptionValue!);
      await modal.locator('#st-nominee-select').selectOption(bramOptionValue!);
      await expect(modal.getByRole('button', { name: /Swap Nominator/i })).toBeEnabled();
      await modal.getByRole('button', { name: /Start Nomination/i }).click();

      await expect(voteClock).toBeVisible();
      const swapBtn = voteClock.getByTitle('Swap nominator and nominee');
      await expect(swapBtn).toBeVisible();
      await expect(stPage.getByTestId('nomination-role-badge')).toHaveCount(2);

      await swapBtn.click();
      await expect(voteClock.getByText('Bram')).toBeVisible();
      await expect(voteClock.getByText('Alice')).toBeVisible();
      await closeNomination();
    } finally {
      await Promise.all([stContext.close(), p1Context.close(), p2Context.close()]);
    }
  });
});
