import { expect, test } from '@playwright/test';
import {
  clickStorytellerMenu,
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

test('Text-chat rooms (no LiveKit), in-universe room names, private invite dropdown, ST kick from room, and emoji initials', async ({
  browser,
}) => {
  const stCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const playerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const stPage = await stCtx.newPage();
  const playerPage = await playerCtx.newPage();
  forbidNativeDialogs(playerPage);

  try {
    await signInAsAdmin(stPage);
    await ensureAdminScriptUploaded(stPage);

    await stPage.getByPlaceholder('Friday Night Lanterns').fill('Tavern Chat E2E');
    await stPage.getByRole('button', { name: /Open Grimoire/i }).click();
    await expect(stPage.getByText('Tavern Chat E2E')).toBeVisible();

    const roomCode = (
      await stPage.locator('header').getByTitle(/Copy direct invite link/i).innerText()
    ).trim();
    expect(roomCode).toBeTruthy();

    // Add 2 open seats so the guest player can sit down
    await stPage.locator('header').getByRole('button', { name: /^Table$/i }).click();
    const addSeatBtn = stPage.locator('header .nav-popover').getByRole('button', { name: /^Add open seat$/i });
    await addSeatBtn.click();
    await addSeatBtn.click();
    await stPage.keyboard.press('Escape');

    // Player joins with an emoji in their name
    await playerPage.goto('/join');
    await playerPage.getByPlaceholder('K7M9QP').fill(roomCode);
    await playerPage.getByPlaceholder(/Clara/i).fill('🦊 Fox');
    await playerPage.getByRole('button', { name: /Join Table/i }).click();
    await expect(playerPage.getByText('Tavern Chat E2E')).toBeVisible();

    // Player takes a seat
    await playerPage.getByTestId('take-seat-btn').click();
    await expect(playerPage.getByText('🦊 Fox').first()).toBeVisible();
    // Verify emoji initials never produce a broken replacement character
    await expect(playerPage.locator('body')).not.toContainText('\uFFFD');

    // Left rail tab is named "Chat" (not "Voice") when LiveKit is not configured
    const stChatTab = stPage.locator('.wt-binder-tab-left', { hasText: 'Chat' });
    await expect(stChatTab).toBeVisible();
    await stChatTab.click();
    await expect(stPage.getByRole('button', { name: /The Tavern/i })).toBeVisible();
    await expect(stPage.getByRole('button', { name: /The Library/i })).toBeVisible();
    await expect(stPage.getByRole('button', { name: /The Courtyard/i })).toBeVisible();

    // Player opens Chat drawer and enters The Tavern
    await playerPage.locator('.wt-binder-tab-left', { hasText: 'Chat' }).click();
    await playerPage.getByRole('button', { name: /The Tavern/i }).click();
    await expect(playerPage.getByPlaceholder(/Message The Tavern/i).first()).toBeVisible();

    // ST enters The Tavern too and sees player's text message
    await stPage.locator('button.wt-voice-room-btn', { hasText: 'The Tavern' }).click();
    const playerInput = playerPage.locator('section[aria-label="Room Video Grid"] input');
    await playerInput.fill('Secret tavern clue!');
    await playerInput.press('Enter');
    await expect(
      stPage.locator('section[aria-label="Room Video Grid"]').getByText('Secret tavern clue!')
    ).toBeVisible();

    // ST removes player from The Tavern back to Town Square
    await stPage
      .locator('section[aria-label="Room Video Grid"]')
      .getByRole('button', { name: /Remove 🦊 Fox from The Tavern/i })
      .click();
    await expect(playerPage.locator('section[aria-label="Room Video Grid"]')).toHaveCount(0);

    // Player uses inline dropdown in Chat drawer to invite ST to a private chat room
    await playerPage.locator('.wt-binder-tab-left', { hasText: 'Chat' }).click();
    const inviteSelect = playerPage.getByLabel('Choose a player to invite to a private room');
    await expect(inviteSelect).toBeVisible();
    const firstOptionVal = await inviteSelect.locator('option').nth(1).getAttribute('value');
    expect(firstOptionVal).toBeTruthy();
    await inviteSelect.selectOption(firstOptionVal!);
    await playerPage
      .locator('aside')
      .first()
      .getByRole('button', { name: /^Invite$/i })
      .click();
    // Sender stays in Town Square until the invitee accepts
    await expect(playerPage.locator('section[aria-label="Room Video Grid"]')).toHaveCount(0);
    const acceptInviteBtn = stPage.getByRole('button', { name: /^(Join|Accept)/i }).first();
    await expect(acceptInviteBtn).toBeVisible();
    await acceptInviteBtn.click();
    await expect(
      playerPage
        .locator('section[aria-label="Room Video Grid"]')
        .getByText('Private Room', { exact: true })
    ).toBeVisible();
  } finally {
    await stCtx.close();
    await playerCtx.close();
  }
});

test('Storyteller vacate seat, player claim Storyteller, and Preferences tab persistence with GIF toggle', async ({
  browser,
}) => {
  const stCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const playerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const stPage = await stCtx.newPage();
  const playerPage = await playerCtx.newPage();
  forbidNativeDialogs(playerPage);

  try {
    await signInAsAdmin(stPage);
    await ensureAdminScriptUploaded(stPage);

    await stPage.getByPlaceholder('Friday Night Lanterns').fill('Vacate Claim E2E');
    await stPage.getByRole('button', { name: /Open Grimoire/i }).click();
    await expect(stPage.getByText('Vacate Claim E2E')).toBeVisible();

    const roomCode = (
      await stPage.locator('header').getByTitle(/Copy direct invite link/i).innerText()
    ).trim();
    expect(roomCode).toBeTruthy();

    // Test Preferences tab persistence & First Frame Only GIF toggle
    await stPage.locator('header').getByRole('button', { name: /Preferences/i }).click();
    const prefsModal = stPage.locator('.modal-panel');
    await expect(prefsModal.getByText('Animate GIFs')).toBeVisible();
    await prefsModal.getByRole('button', { name: /First Frame Only/i }).click();
    await prefsModal.getByRole('tab', { name: /^Appearance$/i }).click();
    await expect(prefsModal.getByText(/Table & Token Theme/i)).toBeVisible();

    // While ST has Appearance tab open, player joins (triggering live state update)
    await playerPage.goto('/join');
    await playerPage.getByPlaceholder('K7M9QP').fill(roomCode);
    await playerPage.getByPlaceholder(/Clara/i).fill('NextST');
    await playerPage.getByRole('button', { name: /Join Table/i }).click();
    await expect(playerPage.getByText('Vacate Claim E2E')).toBeVisible();

    // ST Preferences modal must still be on Appearance tab (not snapped back to Profile)
    await expect(prefsModal.getByText(/Table & Token Theme/i)).toBeVisible();
    await prefsModal.getByRole('button', { name: /^Cancel$/i }).click();

    // ST vacates Storyteller seat via Table menu
    await clickStorytellerMenu(stPage, 'Table', /Vacate Storyteller Seat/i);
    await stPage.locator('.modal-panel').getByRole('button', { name: /Vacate Storyteller Seat/i }).click();

    // Player sees Claim Storyteller button, confirms in modal, and becomes Storyteller
    const claimBtn = playerPage.getByTestId('st-corner-overlay').getByTestId('claim-storyteller-btn');
    await expect(claimBtn).toBeVisible();
    await claimBtn.click();
    await playerPage.locator('.modal-panel').getByRole('button', { name: /Claim Storyteller/i }).click();

    // Player is now Storyteller and sees Game menu
    await expect(playerPage.locator('header').getByRole('button', { name: /^Game$/i })).toBeVisible();
  } finally {
    await stCtx.close();
    await playerCtx.close();
  }
});
