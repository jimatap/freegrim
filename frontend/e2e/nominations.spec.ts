import { expect, test } from '@playwright/test';
import {
  addEmptySeats,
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
      await addEmptySeats(stPage, 2);

      for (const [page, name] of [
        [p1Page, 'Alice'],
        [p2Page, 'Bram'],
      ] as const) {
        await page.goto('/join');
        await page.getByPlaceholder('K7M9QP').fill(roomCode);
        await page.getByPlaceholder(/Clara/i).fill(name);
        await page.getByRole('button', { name: /Join Table/i }).click();
        await expect(page.getByText('E2E Nomination Table')).toBeVisible();
        await page.getByTestId('take-seat-btn').click();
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

  test('clock hands, axe, and dagger clear all role tokens and spin a fade-in copy during vote sweep', async ({
    browser,
  }) => {
    test.setTimeout(90_000);

    const stContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const stPage = await stContext.newPage();
    forbidNativeDialogs(stPage);

    const playerContexts: Array<Awaited<ReturnType<typeof browser.newContext>>> = [];
    const roster = ['Alice', 'Bram', 'Clara', 'Dorian', 'Elena', 'Felix', 'Greta', 'Hugo'];

    try {
      await signInAsAdmin(stPage);
      await ensureAdminScriptUploaded(stPage);
      await stPage.getByPlaceholder('Friday Night Lanterns').fill('Pointer Clearance Table');
      await stPage.getByRole('button', { name: /Open Grimoire/i }).click();
      await expect(stPage.getByText('Pointer Clearance Table')).toBeVisible();

      const roomCode = (
        await stPage.locator('header').getByTitle(/Copy direct invite link/i).innerText()
      ).trim();
      await addEmptySeats(stPage, roster.length);

      for (const name of roster) {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage();
        forbidNativeDialogs(page);
        playerContexts.push(ctx);
        await page.goto('/join');
        await page.getByPlaceholder('K7M9QP').fill(roomCode);
        await page.getByPlaceholder(/Clara/i).fill(name);
        await page.getByRole('button', { name: /Join Table/i }).click();
        await expect(page.getByText('Pointer Clearance Table')).toBeVisible();
        await page.getByTestId('take-seat-btn').click();
      }
      await expect(stPage.getByTestId('role-token')).toHaveCount(8);

      // Start nomination: Alice nominates Dorian
      await clickStorytellerMenu(stPage, 'Game', /Start Nomination/i);
      const modal = stPage.locator('.modal-panel');
      await expect(modal.getByRole('heading', { name: /Start Nomination/i })).toBeVisible();
      const aliceVal = await modal.locator('#st-nominator-select option', { hasText: /Alice/i }).getAttribute('value');
      const dorianVal = await modal.locator('#st-nominee-select option', { hasText: /Dorian/i }).getAttribute('value');
      expect(aliceVal).toBeTruthy();
      expect(dorianVal).toBeTruthy();
      await modal.locator('#st-nominator-select').selectOption(aliceVal!);
      await modal.locator('#st-nominee-select').selectOption(dorianVal!);
      await modal.getByRole('button', { name: /Start Nomination/i }).click();

      const stage = stPage.getByTestId('nomination-pointer-stage');
      await expect(stage).toHaveAttribute('data-pointer-visible', 'true');

      const pointerStyles = [
        { id: 'clock_hand', tipFactor: 0.84 },
        { id: 'axe', tipFactor: 0.88 },
        { id: 'dagger', tipFactor: 0.9 },
      ] as const;

      const viewports = [
        { width: 1920, height: 1080 },
        { width: 1440, height: 900 },
        { width: 1280, height: 800 },
        { width: 1024, height: 768 },
      ] as const;

      for (const ptr of pointerStyles) {
        // Update Storyteller's pointer style via API so the table updates immediately
        await stPage.evaluate(async (styleId) => {
          const token = localStorage.getItem('wt_auth_token');
          const res = await fetch('/api/auth/me', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ nominationPointer: styleId }),
          });
          if (!res.ok) throw new Error(`Failed to set pointer style: ${res.status}`);
        }, ptr.id);

        await expect(stage).toHaveAttribute('data-pointer-style', ptr.id);

        for (const vp of viewports) {
          await stPage.setViewportSize(vp);
          await stPage.waitForTimeout(120);

          const metrics = await stPage.evaluate((tipFactor) => {
            const stageEl = document.querySelector('[data-testid="nomination-pointer-stage"]') as HTMLElement | null;
            if (!stageEl) throw new Error('missing nomination-pointer-stage');
            const sr = stageEl.getBoundingClientRect();
            const cx = sr.left + sr.width / 2;
            const cy = sr.top + sr.height / 2;
            const pointerTipRadius = (sr.width / 2) * tipFactor;

            const tokens = Array.from(document.querySelectorAll('[data-testid="role-token"]'));
            let minTokenInnerEdge = Infinity;
            for (const el of tokens) {
              const r = el.getBoundingClientRect();
              const tx = r.left + r.width / 2;
              const ty = r.top + r.height / 2;
              const innerEdge = Math.hypot(tx - cx, ty - cy) - r.width / 2;
              if (innerEdge < minTokenInnerEdge) minTokenInnerEdge = innerEdge;
            }
            return { pointerTipRadius, minTokenInnerEdge, stageWidth: sr.width };
          }, ptr.tipFactor);

          expect(
            metrics.pointerTipRadius,
            `${ptr.id} at ${vp.width}x${vp.height} should clear role tokens (tip=${metrics.pointerTipRadius.toFixed(1)}px, tokenInner=${metrics.minTokenInnerEdge.toFixed(1)}px)`
          ).toBeLessThanOrEqual(metrics.minTokenInnerEdge - 2);
        }
      }

      // Verify stationary nominee/nominator pointers + fade-in/merge spinning sweep copy
      await stPage.setViewportSize({ width: 1440, height: 900 });
      const nomineeHand = stage.locator('[data-pointer-hand="nominee"]');
      const nominatorHand = stage.locator('[data-pointer-hand="nominator"]');
      const sweepHand = stage.locator('[data-pointer-hand="sweep"]');

      await expect(nomineeHand).toBeVisible();
      await expect(nominatorHand).toBeVisible();
      await expect(sweepHand).toHaveCount(0);

      const initialNomineeTransform = await nomineeHand.evaluate((el) => (el as SVGGElement).style.transform);
      const initialNominatorTransform = await nominatorHand.evaluate((el) => (el as SVGGElement).style.transform);

      const voteClock = stPage.locator('.wt-vote-clock');
      await voteClock.getByRole('button', { name: '0.25s', exact: true }).click();
      await voteClock.getByRole('button', { name: /Spin & Vote/i }).click();

      // Mid-sweep: sweep copy is visible and rotating while nominee & nominator remain anchored
      await expect(sweepHand).toBeVisible();
      await stPage.waitForTimeout(450);

      const midState = await stage.evaluate(() => {
        const nom = document.querySelector('[data-pointer-hand="nominee"]') as SVGGElement | null;
        const ntr = document.querySelector('[data-pointer-hand="nominator"]') as SVGGElement | null;
        const swp = document.querySelector('[data-pointer-hand="sweep"]') as SVGGElement | null;
        return {
          nomTransform: nom?.style.transform || '',
          ntrTransform: ntr?.style.transform || '',
          swpTransform: swp?.style.transform || '',
          swpOpacity: swp ? parseFloat(swp.style.opacity || '0') : 0,
          swpProgress: swp ? parseFloat(swp.getAttribute('data-sweep-progress') || '0') : 0,
        };
      });

      expect(midState.nomTransform).toBe(initialNomineeTransform);
      expect(midState.ntrTransform).toBe(initialNominatorTransform);
      expect(midState.swpOpacity).toBeGreaterThan(0.1);
      expect(midState.swpProgress).toBeGreaterThan(0.05);
      expect(midState.swpTransform).not.toBe(initialNomineeTransform);

      // Once the sweep finishes (8 seats * 0.25s = 2s), the sweep copy merges back and disappears
      await expect(sweepHand).toHaveCount(0, { timeout: 6000 });
      await expect(nomineeHand).toBeVisible();
      await expect(nominatorHand).toBeVisible();
      expect(await nomineeHand.evaluate((el) => (el as SVGGElement).style.transform)).toBe(initialNomineeTransform);
      expect(await nominatorHand.evaluate((el) => (el as SVGGElement).style.transform)).toBe(initialNominatorTransform);
    } finally {
      await Promise.all([stContext.close(), ...playerContexts.map((c) => c.close())]);
    }
  });
});
