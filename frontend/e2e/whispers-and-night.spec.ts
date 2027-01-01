import { expect, test } from '@playwright/test';
import {
  addEmptySeats,
  clickStorytellerMenu,
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

test.describe('Night Cycle, Private Notices, Whispers & Moderation', () => {
  test('Day/Night cycle, private night cards, Grimoire Peek, neighbor whisper privacy, death toggle & Kick/Ban', async ({
    browser,
  }) => {
    const stContext = await browser.newContext();
    const p1Context = await browser.newContext();
    const p2Context = await browser.newContext();
    const p3Context = await browser.newContext();

    const stPage = await stContext.newPage();
    const p1Page = await p1Context.newPage();
    const p2Page = await p2Context.newPage();
    const p3Page = await p3Context.newPage();

    for (const p of [stPage, p1Page, p2Page, p3Page]) {
      forbidNativeDialogs(p);
    }

    try {
      // 1. Storyteller opens a table
      await signInAsAdmin(stPage);
      await ensureAdminScriptUploaded(stPage);
      await stPage.getByPlaceholder('Friday Night Lanterns').fill('E2E Night Watch Table');
      await stPage.getByRole('button', { name: /Open Grimoire/i }).click();
      await expect(stPage.getByText('E2E Night Watch Table')).toBeVisible();

      const roomCode = (
        await stPage.locator('header').getByTitle(/Copy direct invite link/i).innerText()
      ).trim();
      await addEmptySeats(stPage, 3);

      // 2. Three players join: Alice, Bram, Cora
      const joinPlayer = async (page: typeof p1Page, name: string) => {
        await page.goto('/join');
        await page.getByPlaceholder('K7M9QP').fill(roomCode);
        await page.getByPlaceholder(/Clara/i).fill(name);
        await page.getByRole('button', { name: /Join Table/i }).click();
        await expect(page.getByText('E2E Night Watch Table')).toBeVisible();
        await page.getByTestId('take-seat-btn').click();
      };

      await joinPlayer(p1Page, 'Alice');
      await joinPlayer(p2Page, 'Bram');
      await joinPlayer(p3Page, 'Cora');

      await expect(stPage.getByRole('button', { name: /\bAlice\b/ }).first()).toBeVisible();
      await expect(stPage.getByRole('button', { name: /\bBram\b/ }).first()).toBeVisible();
      await expect(stPage.getByRole('button', { name: /\bCora\b/ }).first()).toBeVisible();

      // 3. Deal roles and transition Day 1 -> Night 1 -> Dawn (Day 2)
      await clickStorytellerMenu(stPage, 'Game', /Deal Random Roles/i);

      await stPage.locator('header').getByRole('button', { name: /Go to Night/i }).click();
      await expect(stPage.getByText('Night 1', { exact: true })).toBeVisible();
      await expect(p1Page.getByText('Night 1', { exact: true })).toBeVisible();
      await expect(p1Page.locator('.wt-workspace.is-night')).toBeVisible();

      // 4. Storyteller opens Guided Night Sheet and sends a private Night Card ONLY to Alice
      await clickStorytellerMenu(stPage, 'Game', /Night Order/i);
      const nightModal = stPage.locator('.modal-panel');
      await expect(nightModal.getByText(/Guided Night Sheet/i)).toBeVisible();

      // Ensure at least one role is shown (toggle All Script Roles if none in-play wake Night 1)
      const toggleInPlay = nightModal.getByRole('button', { name: /In Play Only/i });
      if (await toggleInPlay.isVisible().catch(() => false)) {
        await toggleInPlay.click();
      }

      // Select Alice as recipient and send a private night message
      const recipientSelect = nightModal.locator('select.input');
      const aliceOptionValue = await recipientSelect
        .locator('option', { hasText: /To: Alice/i })
        .getAttribute('value');
      expect(aliceOptionValue).toBeTruthy();
      await recipientSelect.selectOption(aliceOptionValue!);

      const secretCardText = 'You learn 1 neighbor is evil tonight.';
      await nightModal.getByRole('button', { name: /Info Card/i }).click();
      await nightModal.getByPlaceholder(/Message or number/i).fill(secretCardText);
      await nightModal.getByRole('button', { name: /Send Night Card to Alice/i }).click();
      await expect(nightModal.getByText(/Sent night info card to Alice/i)).toBeVisible();

      // Close Night Sheet modal
      await stPage.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });
      await expect(nightModal).toBeHidden();

      // Alice receives the Private Storyteller Card; Bram & Cora do NOT
      await expect(p1Page.locator('.modal-panel').getByText(secretCardText)).toBeVisible();
      await expect(p2Page.getByText(secretCardText)).toHaveCount(0);
      await expect(p3Page.getByText(secretCardText)).toHaveCount(0);

      // Alice dismisses her notice
      await p1Page.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });
      await expect(p1Page.locator('.modal-panel')).toBeHidden();

      // 5. Transition Night 1 -> Dawn (Day 1)
      await stPage.locator('header').getByRole('button', { name: /Dawn/i }).click();
      await expect(stPage.getByText('Day 1', { exact: true })).toBeVisible();
      await expect(p1Page.getByText('Day 1', { exact: true })).toBeVisible();

      // 6. Public Chat & Neighbor Whisper privacy
      // Open drawer & Chat tab on Alice, Bram, Cora, and Storyteller
      const openChatTab = async (page: typeof p1Page) => {
        const pinBtn = page.locator('header').getByRole('button', { name: /Pin Script/i });
        if (await pinBtn.isVisible().catch(() => false)) {
          await pinBtn.click();
        } else {
          const tableMenuBtn = page.locator('header').getByRole('button', { name: /^Table$/i });
          if (await tableMenuBtn.isVisible().catch(() => false)) {
            await clickStorytellerMenu(page, 'Table', /Pin Script/i);
            await page.keyboard.press('Escape');
          }
        }
        await page.getByTitle('Whispers & Table Chat').click();
      };

      await openChatTab(p1Page);
      await openChatTab(p2Page);
      await openChatTab(p3Page);
      await openChatTab(stPage);

      // Alice sends a public message -> everyone sees it
      const pubMsg = 'Good morning town, ready to discuss?';
      await p1Page.getByPlaceholder(/Typing to Everyone/i).fill(pubMsg);
      await p1Page.getByPlaceholder(/Typing to Everyone/i).press('Enter');

      await expect(p1Page.getByText(pubMsg)).toBeVisible();
      await expect(p2Page.getByText(pubMsg)).toBeVisible();
      await expect(p3Page.getByText(pubMsg)).toBeVisible();
      await expect(stPage.getByText(pubMsg)).toBeVisible();

      // Alice whispers privately to her neighbor Bram (on the Whispers sub-tab)
      await p1Page.getByTestId('chat-tab-private').click();
      await p1Page.locator('aside').last().locator('button[title^="Whisper"][title*="Bram"]').click();
      const whisperMsg = 'Psst Bram, I trust you completely.';
      const whisperInput = p1Page.getByPlaceholder(/Whisper privately to Bram/i);
      await expect(whisperInput).toBeVisible();
      await whisperInput.fill(whisperMsg);
      await whisperInput.press('Enter');

      // Cora sees the animated whisper trail between Alice and Bram, while NEVER seeing the message text
      await expect(p3Page.getByTestId('whisper-trail-flight').first()).toBeVisible();

      // Alice sees it in her whisper channel
      await expect(p1Page.getByText(whisperMsg)).toBeVisible();

      // Bram opens Alice's neighbor whisper channel and sees the private whisper
      await p2Page.getByTestId('chat-tab-private').click();
      await p2Page.locator('aside').last().locator('button[title^="Whisper"][title*="Alice"]').click();
      await expect(p2Page.getByText(whisperMsg)).toBeVisible();

      // Storyteller sees the private thread preview under Private DMs & Whispers
      await stPage.getByTestId('chat-tab-private').click();
      await expect(stPage.getByText(whisperMsg).first()).toBeVisible();

      // Cora MUST NOT see Alice <-> Bram's private whisper anywhere
      await p3Page.getByTestId('chat-tab-private').click();
      await expect(p3Page.getByText(whisperMsg)).toHaveCount(0);

      // 7. Storyteller Seat Modal: Grimoire Peek, Mark Dead / Revive, and Kick & Ban
      await stPage.getByRole('button', { name: /\bAlice\b/ }).first().click();
      const seatModal = stPage.getByTestId('st-seat-modal');
      await expect(seatModal).toBeVisible();

      // Grimoire Peek sends private Grimoire snapshot to Alice
      await seatModal.getByRole('button', { name: /Grimoire Peek/i }).click();
      await expect(p1Page.locator('.modal-panel').getByText(/Grimoire Peek/i)).toBeVisible();
      await p1Page.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });

      // Whisper shortcut from StorytellerSeatModal closes the modal and opens Alice's DM thread
      await seatModal.getByTestId('st-seat-whisper-btn').click();
      await expect(seatModal).toBeHidden();
      const stDmInput = stPage.getByPlaceholder(/Direct message Alice/i);
      await expect(stDmInput).toBeVisible();
      const stDmMsg = 'Quick private note from the Storyteller.';
      await stDmInput.fill(stDmMsg);
      await stDmInput.press('Enter');
      await expect(stPage.getByText(stDmMsg, { exact: true })).toBeVisible();
      await p1Page.getByRole('button', { name: /DM Storyteller/i }).click();
      await expect(p1Page.getByText(stDmMsg)).toBeVisible();
      await expect(p2Page.getByText(stDmMsg)).toHaveCount(0);
      await expect(p3Page.getByText(stDmMsg)).toHaveCount(0);

      // Storyteller clears the whisper message immediately via the upper-right X button (no confirmation)
      await expect(p1Page.getByTestId('delete-whisper-btn')).toHaveCount(0);
      await stPage.getByTestId('delete-whisper-btn').first().click();
      await expect(stPage.getByText(stDmMsg)).toHaveCount(0);
      await expect(p1Page.getByText(stDmMsg)).toHaveCount(0);

      // Inspect Cora -> Mark Dead -> Revive
      await stPage.getByRole('button', { name: /\bCora\b/ }).first().click();
      await expect(seatModal).toBeVisible();
      await seatModal.getByRole('button', { name: /Mark Dead/i }).click();
      await expect(seatModal.getByRole('button', { name: /Revive/i })).toBeVisible();
      await seatModal.getByRole('button', { name: /Revive/i }).click();
      await expect(seatModal.getByRole('button', { name: /Mark Dead/i })).toBeVisible();

      // Kick & Ban Cora via Seat tab + themed ConfirmModal (no native dialog)
      await seatModal.getByRole('button', { name: /^Seat$/i }).click();
      await seatModal.getByRole('button', { name: /Kick & Ban/i }).click();
      const banConfirm = stPage.locator('.modal-panel', { hasText: /Kick & Ban Cora\?/i });
      await expect(banConfirm).toBeVisible();
      await banConfirm.getByRole('button', { name: /^Kick & Ban$/i }).click();
      await expect(banConfirm).toBeHidden();

      // Cora sees the removed/banned notice and is removed from the table
      await expect(p3Page.getByText(/banned|removed/i).first()).toBeVisible();
      await expect(stPage.getByRole('button', { name: /\bCora\b/ })).toHaveCount(0);
    } finally {
      await Promise.all([
        stContext.close(),
        p1Context.close(),
        p2Context.close(),
        p3Context.close(),
      ]);
    }
  });
});
