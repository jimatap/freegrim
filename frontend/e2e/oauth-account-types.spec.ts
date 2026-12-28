import { expect, test, type Page } from '@playwright/test';
import { E2E_SCRIPT, forbidNativeDialogs } from './helpers';
import {
  E2E_PATREON_PRO_TIER_ID,
  E2E_PATREON_STORYTELLER_TIER_ID,
  MockOAuthServer,
  signPatreonWebhook,
} from './mock-oauth-server';

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
}

async function openSignInAndClickProvider(page: Page, providerLabel: string): Promise<void> {
  await page.locator('header').getByRole('button', { name: /^Sign In$/i }).click();
  const modal = page.locator('.modal-panel');
  await expect(modal).toBeVisible();
  await modal.getByRole('button', { name: new RegExp(`Continue with ${providerLabel}`, 'i') }).click();
}

async function signOut(page: Page): Promise<void> {
  await page.locator('header').getByRole('button', { name: /Menu/i }).click();
  await page.locator('header').getByRole('menuitem', { name: /Sign Out/i }).click();
  await expect(page.locator('header').getByRole('button', { name: /^Sign In$/i })).toBeVisible();
}

test.describe('OAuth Sign-In & Account Types (Apple, Patreon, Google, Discord, Twitch)', () => {
  const mockOAuth = new MockOAuthServer();

  test.beforeAll(async () => {
    await mockOAuth.start();
  });

  test.afterAll(async () => {
    await mockOAuth.stop();
  });

  test('Apple Sign-In (form_post): new Free Player onboarding, persistence, and returning login', async ({
    page,
  }) => {
    forbidNativeDialogs(page);
    const sub = uid('apple_sub');
    const relayEmail = `${sub}@privaterelay.appleid.com`;

    mockOAuth.setNextAuth({
      apple: { sub, email: relayEmail, emailVerified: true },
    });

    await page.goto('/join');
    await openSignInAndClickProvider(page, 'Apple');

    // Onboarding modal appears with Apple Private Relay email and intentionally blank display name
    const onboarding = page.locator('.modal-panel');
    await expect(onboarding.getByRole('heading', { name: /Choose Your Table Name/i })).toBeVisible();
    await expect(onboarding.getByText(/Signed in via Apple/i)).toBeVisible();
    await expect(onboarding.locator('input[readonly]')).toHaveValue(relayEmail);
    await expect(onboarding.locator('#oauth-display-name')).toHaveValue('');

    // Verify Apple authorize used form_post and backend generated an ES256 client_secret JWT
    expect(mockOAuth.lastAuthorizeQueries.apple?.response_mode).toBe('form_post');
    expect(mockOAuth.lastAppleClientSecret.split('.')).toHaveLength(3);

    await onboarding.locator('#oauth-display-name').fill('AppleArchivist');
    await onboarding.getByRole('button', { name: 'they/them', exact: true }).click();
    await onboarding.getByRole('button', { name: /Create Account & Sign In/i }).click();

    // Signed in as Free Player: Player badge, Connect Patreon CTA in Host card, no Open Grimoire
    await expect(page.locator('header').getByText('Player', { exact: true })).toBeVisible();
    await expect(page.locator('header').getByRole('button', { name: /AppleArchivist/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Connect Patreon/i })).toBeVisible();
    await expect(page.getByText(/Free Player/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Open Grimoire/i })).toHaveCount(0);

    // Reload preserves session
    await page.reload();
    await expect(page.locator('header').getByRole('button', { name: /AppleArchivist/i })).toBeVisible();

    // Sign out and sign back in with Apple (skips onboarding completely)
    await signOut(page);
    mockOAuth.setNextAuth({
      apple: { sub, email: relayEmail, emailVerified: true },
    });
    await openSignInAndClickProvider(page, 'Apple');

    await expect(page.getByText(/Welcome back, AppleArchivist!/i)).toBeVisible();
    await expect(page.locator('header').getByRole('button', { name: /AppleArchivist/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Choose Your Table Name/i })).toHaveCount(0);
  });

  test('Patreon Sign-In (Storyteller $10 tier): unlocks hosting, script saving, and table creation', async ({
    page,
  }) => {
    forbidNativeDialogs(page);
    const pid = uid('patreon_st');
    const email = `${pid}@grimcircle.test`;

    mockOAuth.setNextAuth({
      patreon: {
        id: pid,
        email,
        isEmailVerified: true,
        vanity: 'LanternKeeper',
        patronStatus: 'active_patron',
        tierIds: [E2E_PATREON_STORYTELLER_TIER_ID],
        amountCents: 1000,
      },
    });

    await page.goto('/join');
    await openSignInAndClickProvider(page, 'Patreon');

    const onboarding = page.locator('.modal-panel');
    await expect(onboarding.getByRole('heading', { name: /Choose Your Table Name/i })).toBeVisible();
    await expect(onboarding.getByText(/Signed in via Patreon/i)).toBeVisible();

    // Click suggested Patreon vanity handle chip
    await onboarding.getByRole('button', { name: 'LanternKeeper', exact: true }).click();
    await expect(onboarding.locator('#oauth-display-name')).toHaveValue('LanternKeeper');
    await onboarding.getByRole('button', { name: /Create Account & Sign In/i }).click();

    // Storyteller badge + Open Grimoire button unlocked + no Connect Patreon prompt
    await expect(page.locator('header').getByText('Storyteller', { exact: true })).toBeVisible();
    await expect(page.locator('header').getByRole('button', { name: /LanternKeeper/i })).toBeVisible();
    await expect(page.locator('header').getByRole('button', { name: /Connect Patreon/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Open Grimoire/i })).toBeVisible();

    // Upload a custom script and verify Storyteller can actually host a live table
    const fileInput = page.locator('input[type="file"][accept*=".json"]');
    await fileInput.setInputFiles({
      name: 'lanterns_e2e.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(E2E_SCRIPT), 'utf-8'),
    });
    await expect(page.getByRole('button', { name: new RegExp(E2E_SCRIPT.name) })).toBeVisible();
    await page.getByRole('button', { name: /Open Grimoire/i }).click();
    await expect(page.getByText(/Lanterns of E2E/i).first()).toBeVisible();
  });

  test('Patreon Sign-In (Inner Circle $3 tier): grants Pro perks without Storyteller hosting', async ({
    page,
  }) => {
    forbidNativeDialogs(page);
    const pid = uid('patreon_pro');
    const email = `${pid}@grimcircle.test`;

    mockOAuth.setNextAuth({
      patreon: {
        id: pid,
        email,
        isEmailVerified: true,
        vanity: 'VelvetSeer',
        patronStatus: 'active_patron',
        tierIds: [E2E_PATREON_PRO_TIER_ID],
        amountCents: 300,
      },
    });

    await page.goto('/join');
    await openSignInAndClickProvider(page, 'Patreon');

    const onboarding = page.locator('.modal-panel');
    await expect(onboarding.getByRole('heading', { name: /Choose Your Table Name/i })).toBeVisible();
    await onboarding.locator('#oauth-display-name').fill('VelvetSeer');
    await onboarding.getByRole('button', { name: /Create Account & Sign In/i }).click();

    // Legacy $3 PATREON_PRO_TIER_ID is grandfathered into the single Supporter tier (full hosting + cosmetics)
    await expect(page.locator('header').getByText('Storyteller', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Open Grimoire/i })).toBeVisible();

    // Edit Profile unlocks Inner Circle cosmetic themes (e.g. Tarnished Brass & Slate)
    await page.locator('header').getByRole('button', { name: /VelvetSeer/i }).click();
    const profileModal = page.locator('.modal-panel');
    await expect(profileModal.getByRole('heading', { name: /Preferences/i })).toBeVisible();
    await profileModal.getByRole('tab', { name: /Appearance/i }).click();
    const brassThemeBtn = profileModal.getByRole('button', { name: /Tarnished Brass & Slate/i });
    await expect(brassThemeBtn).toBeEnabled();
    await brassThemeBtn.click();
    await profileModal.getByRole('button', { name: /Save Changes/i }).click();
    await expect(profileModal).toBeHidden();
  });

  test('Patreon Free account upgrades via Refresh Patreon and downgrades via signed webhook', async ({
    page,
    request,
  }) => {
    forbidNativeDialogs(page);
    const pid = uid('patreon_free');
    const email = `${pid}@grimcircle.test`;

    mockOAuth.setNextAuth({
      patreon: {
        id: pid,
        email,
        isEmailVerified: true,
        patronStatus: 'none',
        tierIds: [],
        amountCents: 0,
      },
    });

    await page.goto('/join');
    await openSignInAndClickProvider(page, 'Patreon');

    const onboarding = page.locator('.modal-panel');
    await onboarding.locator('#oauth-display-name').fill('UpgradingPatron');
    await onboarding.getByRole('button', { name: /Create Account & Sign In/i }).click();

    // Starts as Free Player with Patreon linked
    await expect(page.locator('header').getByText('Player', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Refresh Patreon Status/i })).toBeVisible();

    // User pledges to Storyteller on Patreon, then clicks Refresh Patreon Status
    mockOAuth.updatePatreonProfile(pid, {
      patronStatus: 'active_patron',
      tierIds: [E2E_PATREON_STORYTELLER_TIER_ID],
      amountCents: 1000,
    });
    await page.getByRole('button', { name: /Refresh Patreon Status/i }).click();

    await expect(page.locator('header').getByText('Storyteller', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Open Grimoire/i })).toBeVisible();

    // Patreon fires a signed members:pledge:delete webhook -> downgrades back to Player
    const webhookBody = JSON.stringify({
      data: {
        attributes: {
          patron_status: 'former_patron',
          currently_entitled_amount_cents: 0,
        },
        relationships: {
          user: { data: { id: pid } },
          currently_entitled_tiers: { data: [] },
        },
      },
    });
    const webhookRes = await request.post('/api/webhooks/patreon', {
      data: webhookBody,
      headers: {
        'Content-Type': 'application/json',
        'X-Patreon-Event': 'members:pledge:delete',
        'X-Patreon-Signature': signPatreonWebhook(webhookBody),
      },
    });
    expect(webhookRes.status()).toBe(200);
    expect(await webhookRes.json()).toMatchObject({ ok: true, tier: 'none' });

    await page.reload();
    await expect(page.locator('header').getByText('Player', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Open Grimoire/i })).toHaveCount(0);
  });

  test('Apple Free Player links Patreon from header and upgrades to Storyteller', async ({ page }) => {
    forbidNativeDialogs(page);
    const appleSub = uid('apple_link');
    const patreonId = uid('patreon_link');

    mockOAuth.setNextAuth({
      apple: { sub: appleSub, email: `${appleSub}@privaterelay.appleid.com`, emailVerified: true },
    });

    await page.goto('/join');
    await openSignInAndClickProvider(page, 'Apple');
    const onboarding = page.locator('.modal-panel');
    await onboarding.locator('#oauth-display-name').fill('AppleToPatreon');
    await onboarding.getByRole('button', { name: /Create Account & Sign In/i }).click();

    await expect(page.locator('header').getByText('Player', { exact: true })).toBeVisible();

    // Now configure mock Patreon with Storyteller tier and click Connect Patreon
    mockOAuth.setNextAuth({
      patreon: {
        id: patreonId,
        email: `${patreonId}@grimcircle.test`,
        isEmailVerified: true,
        patronStatus: 'active_patron',
        tierIds: [E2E_PATREON_STORYTELLER_TIER_ID],
        amountCents: 1000,
      },
    });

    await page.getByRole('button', { name: /Connect Patreon/i }).click();
    await expect(page.getByText(/Patreon account linked!/i)).toBeVisible();
    await expect(page.locator('header').getByText('Storyteller', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Open Grimoire/i })).toBeVisible();
  });

  test('Google account auto-links with Patreon on matching verified email and syncs tier', async ({
    page,
  }) => {
    forbidNativeDialogs(page);
    const sharedEmail = `${uid('shared_email')}@grimcircle.test`;
    const googleSub = uid('google_sub');
    const patreonId = uid('patreon_shared');

    // 1. Create account via Google (intentionally blank display name; no real name prefilled)
    mockOAuth.setNextAuth({
      google: { sub: googleSub, email: sharedEmail, emailVerified: true },
    });

    await page.goto('/join');
    await openSignInAndClickProvider(page, 'Google');

    const onboarding = page.locator('.modal-panel');
    await expect(onboarding.getByText(/Signed in via Google/i)).toBeVisible();
    await expect(onboarding.locator('#oauth-display-name')).toHaveValue('');
    await onboarding.locator('#oauth-display-name').fill('GoogleMystic');
    await onboarding.getByRole('button', { name: /Create Account & Sign In/i }).click();
    await expect(page.locator('header').getByText('Player', { exact: true })).toBeVisible();

    // 2. Sign out and sign in via Patreon using the SAME verified email -> auto-links & upgrades tier
    await signOut(page);
    mockOAuth.setNextAuth({
      patreon: {
        id: patreonId,
        email: sharedEmail,
        isEmailVerified: true,
        patronStatus: 'active_patron',
        tierIds: [E2E_PATREON_PRO_TIER_ID],
        amountCents: 300,
      },
    });

    await openSignInAndClickProvider(page, 'Patreon');
    await expect(page.getByText(/Welcome back, GoogleMystic!/i)).toBeVisible();
    await expect(page.locator('header').getByText('Storyteller', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Choose Your Table Name/i })).toHaveCount(0);
  });

  test('Discord and Twitch sign-in with suggested handle chips, plus cancelled OAuth handling', async ({
    page,
  }) => {
    forbidNativeDialogs(page);

    // 1. Discord with global_name suggested handle
    const discordId = uid('discord');
    mockOAuth.setNextAuth({
      discord: {
        id: discordId,
        username: 'clocktower_fan',
        globalName: 'ClocktowerFan',
        email: `${discordId}@grimcircle.test`,
        verified: true,
      },
    });

    await page.goto('/join');
    await openSignInAndClickProvider(page, 'Discord');
    let onboarding = page.locator('.modal-panel');
    await expect(onboarding.getByText(/Signed in via Discord/i)).toBeVisible();
    await onboarding.getByRole('button', { name: 'ClocktowerFan', exact: true }).click();
    await onboarding.getByRole('button', { name: /Create Account & Sign In/i }).click();
    await expect(page.locator('header').getByRole('button', { name: /ClocktowerFan/i })).toBeVisible();

    // 2. Sign out and test Twitch with display_name suggested handle
    await signOut(page);
    const twitchId = uid('twitch');
    mockOAuth.setNextAuth({
      twitch: {
        id: twitchId,
        login: 'nightwatch_tv',
        displayName: 'NightwatchTV',
        email: `${twitchId}@grimcircle.test`,
      },
    });

    await openSignInAndClickProvider(page, 'Twitch');
    onboarding = page.locator('.modal-panel');
    await expect(onboarding.getByText(/Signed in via Twitch/i)).toBeVisible();
    await onboarding.getByRole('button', { name: 'NightwatchTV', exact: true }).click();
    await onboarding.getByRole('button', { name: /Create Account & Sign In/i }).click();
    await expect(page.locator('header').getByRole('button', { name: /NightwatchTV/i })).toBeVisible();

    // 3. Sign out and test cancelled OAuth (access_denied) -> graceful error banner, no native alert
    await signOut(page);
    mockOAuth.setNextAuth({ error: 'access_denied' });
    await openSignInAndClickProvider(page, 'Apple');
    await expect(page.getByText(/sign-in was cancelled/i)).toBeVisible();
  });
});
