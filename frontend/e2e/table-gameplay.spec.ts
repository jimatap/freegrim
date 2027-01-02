import { expect, test } from '@playwright/test';
import {
  E2E_SCRIPT,
  addEmptySeats,
  clickStorytellerMenu,
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

test.describe('Live Multiplayer Table, Hands, Pointer, Voting & Reveals', () => {
  test('full Storyteller + 2 Players + Spectator session end-to-end', async ({ browser }) => {
    const stContext = await browser.newContext();
    const p1Context = await browser.newContext();
    const p2Context = await browser.newContext();
    const specContext = await browser.newContext();

    const stPage = await stContext.newPage();
    const p1Page = await p1Context.newPage();
    const p2Page = await p2Context.newPage();
    const specPage = await specContext.newPage();

    for (const p of [stPage, p1Page, p2Page, specPage]) {
      forbidNativeDialogs(p);
    }

    try {
      // 1. Storyteller signs in, sets Executioner Axe pointer, uploads script, and opens a table
      await signInAsAdmin(stPage);

      await stPage.locator('header').getByTitle(/Edit your display name and pronouns/i).click();
      await stPage.locator('.modal-panel').getByRole('tab', { name: /Appearance/i }).click();
      await stPage.locator('.modal-panel').getByRole('button', { name: /Axe & Mace/i }).click();
      await stPage.locator('.modal-panel').getByRole('button', { name: /Save Changes/i }).click();

      await ensureAdminScriptUploaded(stPage);
      await stPage.getByPlaceholder('Friday Night Lanterns').fill('E2E Candlelight Table');
      await stPage.getByRole('button', { name: /Open Grimoire/i }).click();

      await expect(stPage.getByText('E2E Candlelight Table')).toBeVisible();
      await expect(stPage.locator('header').getByText('Storyteller')).toBeVisible();
      await expect(stPage.getByText(E2E_SCRIPT.name, { exact: true })).toBeVisible();

      // Extract the 6-character room code from the invite-copy button
      const copyCodeBtn = stPage.locator('header').getByTitle(/Copy direct invite link/i);
      const roomCode = (await copyCodeBtn.innerText()).trim();
      expect(roomCode).toMatch(/^[A-Z0-9]{4,8}$/);
      await addEmptySeats(stPage, 2);

      // 2. Player 1 (Alice) and Player 2 (Bram) join with pronouns; Spectator (Iris) joins to watch
      const joinAs = async (
        page: typeof p1Page,
        name: string,
        pronouns: string,
        asSpectator = false
      ) => {
        await page.goto('/join');
        await page.getByPlaceholder('K7M9QP').fill(roomCode);
        await page.getByPlaceholder(/Clara/i).fill(name);
        if (pronouns) {
          await page.getByPlaceholder('e.g. she/her, he/him, they/them').fill(pronouns);
        }
        await page.getByRole('button', { name: /Join Table/i }).click();
        await expect(page.getByText('E2E Candlelight Table')).toBeVisible();
        if (!asSpectator) {
          await page.getByTestId('take-seat-btn').click();
        }
      };

      await joinAs(p1Page, 'Alice', 'she/her');
      await joinAs(p2Page, 'Bram', 'he/him');
      await joinAs(specPage, 'Iris', '', true);

      // Verify seats & pronouns are visible in the Town Circle across clients
      await expect(stPage.getByRole('button', { name: /\bAlice\b/ }).first()).toBeVisible();
      await expect(stPage.getByText('she/her')).toBeVisible();
      await expect(stPage.getByRole('button', { name: /\bBram\b/ }).first()).toBeVisible();
      await expect(stPage.getByText('he/him')).toBeVisible();
      await expect(stPage.getByText('1 watching')).toBeVisible();
      await expect(specPage.locator('header').getByText('Spectator')).toBeVisible();

      // 3. Always-visible bottom control bar shows Voice/Chat and Raise Hand (Space) without opening any drawer
      await expect(
        p1Page.locator('button[title*="Town Square chat"], button:has-text("Cam Off"), button:has-text("Mic Off"), button:has-text("PTT (")').first()
      ).toBeVisible();
      await expect(p1Page.getByRole('button', { name: /Raise Hand/i }).last()).toBeVisible();

      // 4. Spacebar raises and lowers Player 1's hand in real time across the table
      await p1Page.locator('body').click({ position: { x: 10, y: 10 } });
      await p1Page.keyboard.press('Space');
      await expect(p1Page.getByRole('button', { name: /Lower Hand/i }).last()).toBeVisible();
      await expect(stPage.getByTitle('Hand raised').first()).toBeVisible();
      await expect(p2Page.getByTitle('Hand raised').first()).toBeVisible();

      // Press Space again to lower hand
      await p1Page.keyboard.press('Space');
      await expect(p1Page.getByRole('button', { name: /Raise Hand/i }).last()).toBeVisible();
      await expect(stPage.getByTitle('Hand raised')).toHaveCount(0);

      // 5. Storyteller deals roles and adds a secret reminder token on Bram
      await clickStorytellerMenu(stPage, 'Game', /Deal Random Roles/i);

      // Inspect Bram's seat in the Storyteller Seat Modal
      await stPage.getByRole('button', { name: /\bBram\b/ }).first().click();
      const seatModal = stPage.getByTestId('st-seat-modal');
      await expect(seatModal).toBeVisible();

      // Capture Bram's actual assigned role from the seat modal
      const bramRoleId = (await seatModal.getAttribute('data-assigned-role-id')) || '';
      expect(bramRoleId).not.toBe('');
      const bramRoleName =
        (await seatModal.getAttribute('data-assigned-role-name')) ||
        E2E_SCRIPT.roles.find((r) => r.id === bramRoleId)?.name ||
        '';
      expect(bramRoleName).not.toBe('');

      // Add a Storyteller reminder token ("Secret ST Note") to Bram
      await seatModal.getByRole('button', { name: /Reminders/i }).click();
      const customTab = seatModal.getByRole('button', { name: /^Custom$/i });
      if (await customTab.isVisible().catch(() => false)) {
        await customTab.click();
      }
      const customRemInput = seatModal.getByPlaceholder(/Custom note|Label/i);
      if (await customRemInput.isVisible().catch(() => false)) {
        await customRemInput.fill('Secret ST Note');
        await customRemInput.press('Enter');
      }

      // 6. ST-Only Nomination, Rotating Executioner Axe Pointer & Voting via Spacebar
      await expect(p1Page.getByRole('button', { name: /^Nominate/i })).toHaveCount(0);
      await seatModal.getByRole('button', { name: /^Nominate$/i }).click();
      await seatModal.getByRole('button', { name: /Nominate Bram/i }).click();

      // VoteClock appears on all clients with clear Nominator -> Nominee direction
      await expect(stPage.locator('.wt-vote-clock')).toBeVisible();
      await expect(p1Page.locator('.wt-vote-clock')).toBeVisible();
      await expect(p1Page.locator('.wt-vote-clock').getByText('Alice')).toBeVisible();
      await expect(p1Page.locator('.wt-vote-clock').getByText('Bram')).toBeVisible();

      // Nomination Pointer (Axe & Mace dual-hand) fades in dead-center while center emblem text fades out
      await expect(stPage.locator('[data-pointer-visible="true"][data-pointer-style="axe"]')).toHaveCSS('opacity', '1');
      await expect(stPage.locator('[data-pointer-visible="true"] [data-pointer-hand="nominator"]')).toBeVisible();
      await expect(p1Page.locator('[data-pointer-visible="true"][data-pointer-style="axe"]')).toBeVisible();

      // Player 1 switches to My Personal Style -> Twin Daggers and sees dagger locally without changing Storyteller's axe
      await p1Page.locator('header').getByRole('button', { name: /Preferences/i }).click();
      await p1Page.locator('.modal-panel').getByRole('tab', { name: /Appearance/i }).click();
      await p1Page.locator('.modal-panel').getByRole('button', { name: /My Personal Style/i }).click();
      await p1Page.locator('.modal-panel').getByRole('button', { name: /Twin Daggers/i }).click();
      await p1Page.locator('.modal-panel').getByRole('button', { name: /Save Changes/i }).click();
      await expect(p1Page.locator('[data-pointer-visible="true"][data-pointer-style="dagger"]')).toBeVisible();
      await expect(stPage.locator('[data-pointer-visible="true"][data-pointer-style="axe"]')).toBeVisible();

      // Player 1 presses Spacebar to vote -> VoteClock count updates to 1 and Vote badge appears
      await p1Page.locator('body').click({ position: { x: 10, y: 10 } });
      await p1Page.keyboard.press('Space');
      await expect(stPage.locator('.wt-vote-clock').getByText(/1 \/ \d+ needed/)).toBeVisible();
      await expect(stPage.getByTitle('Vote cast').first()).toBeVisible();

      // Storyteller locks and closes the nomination
      await stPage.locator('.wt-vote-clock').getByRole('button', { name: /Lock Vote/i }).click();
      await expect(stPage.locator('.wt-vote-clock').getByText(/Vote Locked/i)).toBeVisible();
      await stPage.locator('.wt-vote-clock').getByRole('button', { name: /Close/i }).click();
      await expect(stPage.locator('.wt-vote-clock')).toBeHidden();
      await expect(stPage.locator('[data-pointer-visible="false"]')).toHaveCSS('opacity', '0');

      // 7. Single-seat Reveal Token (in Seat tab) uses themed ConfirmModal (no native dialog) and reveals Bram's role to Alice
      await stPage.getByRole('button', { name: /\bBram\b/ }).first().click();
      await expect(seatModal).toBeVisible();
      await seatModal.getByRole('button', { name: /^Seat$/i }).click();
      await seatModal.getByRole('button', { name: /Reveal Token/i }).click();
      const seatConfirm = stPage.locator('.modal-panel', { hasText: /Reveal Bram/i });
      await expect(seatConfirm).toBeVisible();
      await seatConfirm.getByRole('button', { name: /^Reveal Token$/i }).click();
      await expect(seatConfirm).toBeHidden();
      await stPage.keyboard.press('Escape');
      await expect(seatModal).toBeHidden();

      // Alice now sees Bram's revealed role name on the table
      await expect(p1Page.getByText(bramRoleName).first()).toBeVisible();

      // 8. Full Reveal Grim uses themed ConfirmModal and never exposes Storyteller reminder notes to players
      await clickStorytellerMenu(stPage, 'Game', /Reveal Grimoire/i);
      const grimConfirm = stPage.locator('.modal-panel');
      await expect(grimConfirm.getByRole('heading', { name: /Reveal All Roles\?/i })).toBeVisible();
      await grimConfirm.getByRole('button', { name: /^Reveal Roles$/i }).click();
      await expect(stPage.locator('header').getByText('Grimoire Revealed')).toBeVisible();
      await expect(p1Page.locator('header').getByText('Grimoire Revealed')).toBeVisible();
      await expect(p1Page.getByText('Secret ST Note')).toHaveCount(0);

      // 9. Spectator Chat separates Unspoiled vs Spoiled chat; Grimoire approval unlocks Spoiled chat
      await specPage.getByTitle('Spectator Box').click();
      await specPage.getByTestId('spec-channel-spoiled').click();
      await specPage.locator('aside').last().getByRole('button', { name: /Request to See Grimoire/i }).click();

      const grimBanner = stPage.getByTestId('st-grim-request-banner');
      await expect(grimBanner).toBeVisible();
      await grimBanner.getByRole('button', { name: /^Approve$/i }).click();
      await expect(grimBanner).toBeHidden();

      const specInput = specPage.getByPlaceholder(/Message (spoiled|unspoiled) gallery/i);
      await expect(specInput).toBeVisible();
      await specInput.fill('Great plot twist from the gallery!');
      await specInput.press('Enter');
      await expect(specPage.getByText('Great plot twist from the gallery!')).toBeVisible();

      // Storyteller opens Spec tab and sees the message
      await stPage.getByTitle('Spectator Box').click();
      await expect(stPage.getByText('Great plot twist from the gallery!')).toBeVisible();

      // Seated Player 1 does NOT see Spectator Chat
      await expect(p1Page.getByText('Great plot twist from the gallery!')).toHaveCount(0);
    } finally {
      await Promise.all([
        stContext.close(),
        p1Context.close(),
        p2Context.close(),
        specContext.close(),
      ]);
    }
  });
});
