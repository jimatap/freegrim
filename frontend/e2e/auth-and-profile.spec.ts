import { expect, test } from '@playwright/test';
import { forbidNativeDialogs, signInAsAdmin } from './helpers';

test.describe('Auth, Profile & Legal Pages', () => {
  test('renders lobby hero and navigates to legal pages', async ({ page }) => {
    forbidNativeDialogs(page);
    await page.goto('/join');

    await expect(page.getByRole('heading', { name: /Gather the Circle/i })).toBeVisible();
    await expect(page.getByText('Keep Your Secrets.')).toBeVisible();

    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: /Privacy Policy/i })).toBeVisible();

    await page.goto('/terms');
    await expect(page.getByRole('heading', { name: /Terms of Service/i })).toBeVisible();
  });

  test('registers a new player with configurable PTT key (Space forbidden) and persists profile edits', async ({ page }) => {
    forbidNativeDialogs(page);
    const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const email = `e2e_player_${unique}@grimcircle.test`;

    await page.goto('/join');
    await page.locator('header').getByRole('button', { name: /Create Free Account/i }).click();

    const modal = page.locator('.modal-panel');
    await expect(modal).toBeVisible();
    await modal.getByPlaceholder('e.g. Archivist').fill('Rowan');
    await modal.locator('input[type="email"]').fill(email);
    await modal.locator('input[type="password"]').fill('StrongPass123!');

    // Spacebar is explicitly reserved for Raise Hand; verify custom capture ignores Space and accepts KeyG
    await modal.getByRole('button', { name: /Custom \(V\)/i }).click();
    await expect(modal.getByRole('button', { name: /Press any key/i })).toBeVisible();
    await page.keyboard.press('Space');
    // Still waiting for a non-Space key
    await expect(modal.getByRole('button', { name: /Press any key/i })).toBeVisible();
    await page.keyboard.press('KeyG');
    await expect(modal.getByRole('button', { name: /Custom \(G\)/i })).toBeVisible();

    await modal.getByRole('button', { name: /Create Account/i }).click();
    await expect(page.locator('header').getByRole('button', { name: /Rowan/i })).toBeVisible();

    // Reload and verify session + PTT key persisted
    await page.reload();
    await expect(page.locator('header').getByRole('button', { name: /Rowan/i })).toBeVisible();

    // Open Edit Profile modal and update display name + pronouns + PTT preset
    await page.locator('header').getByRole('button', { name: /Rowan/i }).click();
    const profileModal = page.locator('.modal-panel');
    await expect(profileModal.getByRole('heading', { name: /Preferences/i })).toBeVisible();
    await expect(profileModal.getByRole('button', { name: /Custom \(G\)/i })).toBeVisible();

    await profileModal.locator('input.input').first().fill('Rowan Updated');
    await profileModal.getByPlaceholder('e.g. she/her, he/him, they/them').fill('they/them');
    await profileModal.getByRole('button', { name: /^T$/ }).click();
    await profileModal.getByRole('button', { name: /Save Changes/i }).click();

    await expect(page.locator('header').getByRole('button', { name: /Rowan Updated/i })).toBeVisible();
    await page.reload();
    await expect(page.locator('header').getByRole('button', { name: /Rowan Updated/i })).toBeVisible();
  });

  test('Storyteller can configure Nomination Pointer style and Shortcuts in Edit Profile and they persist', async ({ page }) => {
    await signInAsAdmin(page);

    await page.locator('header').getByTitle(/Edit your display name and pronouns/i).click();
    const profileModal = page.locator('.modal-panel');
    await profileModal.getByRole('tab', { name: /Appearance/i }).click();
    await expect(profileModal.getByText(/Nomination Pointer/i).first()).toBeVisible();

    await profileModal.getByRole('button', { name: /My Personal Style/i }).click();
    await profileModal.getByRole('button', { name: /Axe & Mace/i }).click();
    await profileModal.getByRole('button', { name: /Etched Woodcut/i }).click();
    await expect(profileModal.locator('[data-token-art="woodcut"]').first()).toBeVisible();

    // Also switch to Shortcuts tab, ensure defaults, and rebind Recall Gong from R -> Z
    await profileModal.getByRole('tab', { name: /Shortcuts/i }).click();
    await profileModal.getByRole('button', { name: /Reset All Shortcuts/i }).click();
    const recallBtn = profileModal.getByRole('button', { name: /Rebind Call to Town/i });
    await expect(recallBtn).toHaveText('R');
    await recallBtn.click();
    await page.keyboard.press('KeyZ');
    await expect(recallBtn).toHaveText('Z');

    await profileModal.getByRole('button', { name: /Save Changes/i }).click();
    await expect(profileModal).toBeHidden();

    // Reload and reopen Edit Profile to confirm persistence from PostgreSQL
    await page.reload();
    await expect(page.locator('header').getByText('Admin')).toBeVisible();
    await page.locator('header').getByTitle(/Edit your display name and pronouns/i).click();
    await page.locator('.modal-panel').getByRole('tab', { name: /Appearance/i }).click();
    await expect(page.locator('.modal-panel').getByText(/Nomination Pointer/i).first()).toBeVisible();

    // Verify My Personal Style and Axe & Mace are selected (aria-pressed="true")
    const personalBtn = page.locator('.modal-panel').getByRole('button', { name: /My Personal Style/i });
    await expect(personalBtn).toHaveAttribute('aria-pressed', 'true');
    const axeBtn = page.locator('.modal-panel').getByRole('button', { name: /Axe & Mace/i });
    await expect(axeBtn).toHaveAttribute('aria-pressed', 'true');
    const woodcutBtn = page.locator('.modal-panel').getByRole('button', { name: /Etched Woodcut/i });
    await expect(woodcutBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.modal-panel').locator('[data-token-art="woodcut"]').first()).toBeVisible();

    // Verify Painted Emblem live preview also renders cleanly, then restore Engraved Line for other tests
    await page.locator('.modal-panel').getByRole('button', { name: /Painted Emblem/i }).click();
    await expect(page.locator('.modal-panel').locator('[data-token-art="painted"]').first()).toBeVisible();
    await page.locator('.modal-panel').getByRole('button', { name: /Engraved Line/i }).click();
    await expect(page.locator('.modal-panel').locator('[data-token-art="engraved_svg"]').first()).toBeVisible();

    // Verify custom Recall Gong shortcut persisted as Z
    await page.locator('.modal-panel').getByRole('tab', { name: /Shortcuts/i }).click();
    await expect(page.locator('.modal-panel').getByRole('button', { name: /Rebind Call to Town/i })).toHaveText('Z');
    await page.locator('.modal-panel').getByRole('button', { name: /Save Changes/i }).click();
    await expect(page.locator('.modal-panel')).toBeHidden();
  });

  test('Lobby Menu and Preferences work for signed-out guests and persist locally', async ({ page }) => {
    forbidNativeDialogs(page);
    await page.goto('/join');

    // Open Lobby Menu and verify navigation & Preferences items
    await page.locator('header').getByRole('button', { name: /Menu/i }).click();
    await expect(page.locator('header').getByRole('menuitem', { name: /Features/i })).toBeVisible();
    await expect(page.locator('header').getByRole('menuitem', { name: /Script Editor/i })).toBeVisible();
    await expect(page.locator('header').getByRole('menuitem', { name: /Preferences/i })).toBeVisible();

    // Open Preferences from the Lobby Menu
    await page.locator('header').getByRole('menuitem', { name: /Preferences/i }).click();
    const prefsModal = page.locator('.modal-panel');
    await expect(prefsModal.getByRole('heading', { name: /Preferences/i })).toBeVisible();

    await prefsModal.locator('input.input').first().fill('Guest Clara');
    await prefsModal.getByPlaceholder('e.g. she/her, he/him, they/them').fill('she/her');
    await prefsModal.getByRole('radio', { name: 'Lantern Fox' }).click();
    await expect(prefsModal.getByRole('radio', { name: 'Lantern Fox' })).toHaveAttribute('aria-checked', 'true');
    await prefsModal.getByRole('button', { name: /Save Changes/i }).click();
    await expect(prefsModal).toBeHidden();

    // Verify guest display name, pronouns, and free base avatar persist on reload
    await expect(page.getByPlaceholder(/Clara/i)).toHaveValue('Guest Clara');
    await expect(page.getByPlaceholder('e.g. she/her, he/him, they/them')).toHaveValue('she/her');
    await page.reload();
    await expect(page.getByPlaceholder(/Clara/i)).toHaveValue('Guest Clara');
    await expect(page.getByPlaceholder('e.g. she/her, he/him, they/them')).toHaveValue('she/her');
    expect(await page.evaluate(() => localStorage.getItem('wt_avatar_url'))).toBe('/images/avatars/fox_lantern.webp');
  });

  test('email magic-link, invite-link, and #oauth root URLs open onboarding instead of marketing page', async ({
    browser,
    request,
  }) => {
    // 1. Magic-link email signup (/?magic=...) must route to Lobby and open "Choose Your Table Name"
    const magicContext = await browser.newContext();
    const magicPage = await magicContext.newPage();
    forbidNativeDialogs(magicPage);
    try {
      await magicPage.route('**/api/auth/magic-link/verify', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            mode: 'needs_onboarding',
            pendingToken: 'e2e_magic_pending_token',
            provider: 'email',
            email: 'newplayer_magic@grimcircle.test',
          }),
        });
      });

      await magicPage.goto('/?magic=e2e_magic_token_123');
      const onboardingModal = magicPage.locator('.modal-panel');
      await expect(onboardingModal.getByRole('heading', { name: /Choose Your Table Name/i })).toBeVisible();
      await expect(onboardingModal.locator('input[readonly]')).toHaveValue('newplayer_magic@grimcircle.test');
      await expect(onboardingModal.locator('#oauth-display-name')).toBeVisible();
    } finally {
      await magicContext.close();
    }

    // 2. Real admin email invite link (/?invite=...) must route to Lobby and open the Invite modal
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    forbidNativeDialogs(adminPage);
    let inviteToken = '';
    const inviteEmail = `e2e_invite_root_${Date.now()}_${Math.floor(Math.random() * 10000)}@grimcircle.test`;
    try {
      await signInAsAdmin(adminPage);
      const token = await adminPage.evaluate(() => localStorage.getItem('wt_auth_token'));
      expect(token).toBeTruthy();

      const inviteRes = await request.post('/api/admin/users', {
        headers: { Authorization: `Bearer ${token}` },
        data: {
          email: inviteEmail,
          displayName: 'Invited Traveler',
          gratisTier: 'none',
        },
      });
      expect(inviteRes.status()).toBe(201);
      const inviteBody = (await inviteRes.json()) as { inviteUrl?: string };
      expect(inviteBody.inviteUrl).toBeTruthy();
      const parsed = new URL(inviteBody.inviteUrl!);
      inviteToken = parsed.searchParams.get('invite') || '';
      expect(inviteToken).toBeTruthy();
    } finally {
      await adminContext.close();
    }

    const inviteContext = await browser.newContext();
    const invitePage = await inviteContext.newPage();
    forbidNativeDialogs(invitePage);
    try {
      await invitePage.goto(`/?invite=${encodeURIComponent(inviteToken)}`);
      const inviteModal = invitePage.locator('.modal-panel');
      await expect(inviteModal.getByRole('heading', { name: /Complete Your Account/i })).toBeVisible();
      await expect(inviteModal.locator('input[readonly]')).toHaveValue(inviteEmail);
    } finally {
      await inviteContext.close();
    }

    // 3. Redirect-fallback OAuth hash (/#oauth=...) must route to Lobby and open onboarding
    const oauthContext = await browser.newContext();
    const oauthPage = await oauthContext.newPage();
    forbidNativeDialogs(oauthPage);
    try {
      const payload = {
        mode: 'needs_onboarding',
        pendingToken: 'e2e_oauth_hash_pending',
        provider: 'google',
        email: 'oauth_fallback@grimcircle.test',
      };
      const encoded = Buffer.from(JSON.stringify(payload), 'utf-8')
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
      await oauthPage.goto(`/#oauth=${encoded}`);
      const onboardingModal = oauthPage.locator('.modal-panel');
      await expect(onboardingModal.getByRole('heading', { name: /Choose Your Table Name/i })).toBeVisible();
      await expect(onboardingModal.locator('input[readonly]')).toHaveValue('oauth_fallback@grimcircle.test');
    } finally {
      await oauthContext.close();
    }
  });

  test('hosted avatar endpoint supports animated GIF uploads for Supporters and blocks free uploads', async ({
    page,
    request,
  }) => {
    // 1x1 valid GIF89a binary
    const tinyGif = Buffer.from(
      'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
      'base64'
    );

    // 1. Free account cannot upload custom hosted avatars (403)
    const freeEmail = `e2e_free_av_${Date.now()}_${Math.floor(Math.random() * 10000)}@grimcircle.test`;
    const regRes = await request.post('/api/auth/register', {
      data: {
        email: freeEmail,
        password: 'FreePassword123!',
        displayName: 'Free Av Player',
        pttKey: 'KeyV',
      },
    });
    expect(regRes.ok()).toBeTruthy();
    const freeToken = ((await regRes.json()) as { token: string }).token;

    const freeUpload = await request.post('/api/auth/me/avatar', {
      headers: { Authorization: `Bearer ${freeToken}` },
      multipart: {
        file: { name: 'anim.gif', mimeType: 'image/gif', buffer: tinyGif },
      },
    });
    expect(freeUpload.status()).toBe(403);

    // Free account CAN save one of the 16 built-in base avatars
    const freeBaseRes = await request.patch('/api/auth/me', {
      headers: { Authorization: `Bearer ${freeToken}` },
      data: { avatarUrl: '/images/avatars/crow_magnifier.webp' },
    });
    expect(freeBaseRes.ok()).toBeTruthy();
    const freeBaseBody = (await freeBaseRes.json()) as { user: { avatarUrl?: string } };
    expect(freeBaseBody.user.avatarUrl).toBe('/images/avatars/crow_magnifier.webp');

    // 2. Supporter / Admin account can upload an animated GIF and serve it with immutable cache headers
    await signInAsAdmin(page);
    const adminToken = await page.evaluate(() => localStorage.getItem('wt_auth_token') || '');
    expect(adminToken.length).toBeGreaterThan(10);

    const proUpload = await request.post('/api/auth/me/avatar', {
      headers: { Authorization: `Bearer ${adminToken}` },
      multipart: {
        file: { name: 'lantern.gif', mimeType: 'image/gif', buffer: tinyGif },
      },
    });
    expect(proUpload.ok()).toBeTruthy();
    const { avatarUrl } = (await proUpload.json()) as { avatarUrl: string };
    expect(avatarUrl).toMatch(/^\/api\/avatars\/[a-f0-9]{16}$/);

    // Verify public GET /api/avatars/:id serves image/gif with immutable Cache-Control
    const serveRes = await request.get(avatarUrl);
    expect(serveRes.ok()).toBeTruthy();
    expect(serveRes.headers()['content-type']).toBe('image/gif');
    expect(serveRes.headers()['cache-control']).toContain('immutable');
    expect(await serveRes.body()).toEqual(tinyGif);

    // Verify Supporter can persist the hosted URL to their profile, then clear it back to ''
    const saveRes = await request.patch('/api/auth/me', {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { avatarUrl },
    });
    expect(saveRes.ok()).toBeTruthy();
    const saveBody = (await saveRes.json()) as { user: { avatarUrl?: string } };
    expect(saveBody.user.avatarUrl).toBe(avatarUrl);

    await request.patch('/api/auth/me', {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { avatarUrl: '' },
    });
  });
});
