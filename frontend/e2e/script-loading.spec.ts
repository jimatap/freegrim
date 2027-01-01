import { expect, test } from '@playwright/test';
import {
  E2E_SCRIPT,
  addEmptySeats,
  clickStorytellerMenu,
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

const HTTPS_SCRIPT = {
  id: 'e2e_https_script',
  name: 'Moonlit HTTPS Script',
  author: 'E2E Suite',
  difficulty: 'Custom',
  description: 'Loaded from an HTTPS JSON endpoint.',
  accentColor: '#6d9bc3',
  roles: [
    {
      id: 'https_seer',
      name: 'Lantern Seer',
      team: 'citizen',
      ability: 'Each night, learn if an evil player sits near you.',
      firstNight: 12,
      otherNight: 12,
      reminders: ['Seen'],
    },
    {
      id: 'https_fiend',
      name: 'Shadow Fiend',
      team: 'fiend',
      ability: 'Each night*, choose a player: they die.',
      firstNight: 0,
      otherNight: 25,
      reminders: ['Slain'],
    },
  ],
};

const PASTED_SCRIPT = {
  id: 'e2e_pasted_script',
  name: 'Cinder & Wax',
  author: 'E2E Suite',
  difficulty: 'Intermediate',
  description: 'Loaded by pasting JSON in the in-game modal.',
  accentColor: '#b83b48',
  roles: [
    {
      id: 'paste_guard',
      name: 'Bell Keeper',
      team: 'citizen',
      ability: 'Protect one neighbor each night.',
      firstNight: 10,
      otherNight: 10,
      reminders: ['Safe'],
    },
    {
      id: 'paste_fiend',
      name: 'Ash Fiend',
      team: 'fiend',
      ability: 'Each night*, choose a player: they die.',
      firstNight: 0,
      otherNight: 20,
      reminders: ['Marked'],
    },
  ],
};

test.describe('Script Library & HTTPS JSON Loading', () => {
  test('enforces auth, HTTPS-only, SSRF blocking, and 512 KB size limits against the real backend', async ({
    page,
    request,
  }) => {
    // 1. Unauthenticated callers cannot invoke /api/scripts/from-url
    const unauthRes = await request.post('/api/scripts/from-url', {
      data: { url: 'https://example.com/script.json' },
    });
    expect(unauthRes.status()).toBe(401);

    // 2. Direct upload over 512 KB is rejected by the backend with 413
    const oversizedPayload = JSON.stringify({
      name: 'Too Big',
      description: 'x'.repeat(520 * 1024),
      roles: [{ id: 'a', name: 'A', team: 'citizen', ability: 'Test' }],
    });
    const tooLargeRes = await request.post('/api/scripts/upload', {
      headers: { 'Content-Type': 'application/json' },
      data: oversizedPayload,
    });
    expect(tooLargeRes.status()).toBe(413);

    // 3. Sign in as Storyteller and exercise lobby From URL + Upload validations
    await signInAsAdmin(page);

    await page.getByRole('button', { name: /From URL/i }).click();
    const urlInput = page.getByPlaceholder('https://example.com/script.json');
    await expect(urlInput).toBeVisible();

    // Rejects plain http:// (client-side validation, no native dialog)
    await urlInput.fill('http://example.com/script.json');
    await page.getByRole('button', { name: /^Load$/i }).click();
    await expect(page.getByText(/Script URL must use https:\/\//i)).toBeVisible();

    // Rejects loopback / private SSRF targets via real backend
    await urlInput.fill('https://127.0.0.1/script.json');
    await page.getByRole('button', { name: /^Load$/i }).click();
    await expect(page.getByText(/host is not allowed/i)).toBeVisible();

    await urlInput.fill('https://localhost/script.json');
    await page.getByRole('button', { name: /^Load$/i }).click();
    await expect(page.getByText(/host is not allowed/i)).toBeVisible();

    // Rejects oversized .json file upload (> 512 KB) cleanly inline
    const fileInput = page.locator('input[type="file"][accept*=".json"]');
    await fileInput.setInputFiles({
      name: 'giant.json',
      mimeType: 'application/json',
      buffer: Buffer.from(oversizedPayload, 'utf-8'),
    });
    await expect(page.getByText(/exceeds maximum allowed size of 512 KB/i)).toBeVisible();

    // Rejects malformed JSON file upload cleanly inline
    await fileInput.setInputFiles({
      name: 'broken.json',
      mimeType: 'application/json',
      buffer: Buffer.from('not-valid-json{', 'utf-8'),
    });
    await expect(page.getByText(/valid JSON object|invalid script JSON/i)).toBeVisible();
  });

  test('loads an HTTPS JSON script in the lobby, persists it, and deletes it cleanly', async ({
    page,
    request,
  }) => {
    await signInAsAdmin(page);

    const targetUrl = 'https://scripts.example.com/moonlit-https.json';
    let receivedUrl = '';

    // Intercept /api/scripts/from-url so the test stays deterministic and offline-safe,
    // while forwarding the fixture to the real /api/scripts/upload endpoint so persistence is real.
    await page.route('**/api/scripts/from-url', async (route) => {
      const req = route.request();
      const body = req.postDataJSON() as { url?: string };
      receivedUrl = body?.url || '';
      const authHeader = req.headers()['authorization'];
      const saveRes = await request.post('/api/scripts/upload', {
        headers: {
          'Content-Type': 'application/json',
          ...(authHeader ? { Authorization: authHeader } : {}),
        },
        data: JSON.stringify(HTTPS_SCRIPT),
      });
      await route.fulfill({
        status: saveRes.status(),
        contentType: 'application/json',
        body: await saveRes.text(),
      });
    });

    await page.getByRole('button', { name: /From URL/i }).click();
    await page.getByPlaceholder('https://example.com/script.json').fill(targetUrl);
    await page.getByRole('button', { name: /^Load$/i }).click();

    await expect(page.getByText(`Loaded "${HTTPS_SCRIPT.name}" from HTTPS URL.`)).toBeVisible();
    expect(receivedUrl).toBe(targetUrl);
    const scriptBtn = page.getByRole('button', { name: new RegExp(HTTPS_SCRIPT.name) });
    await expect(scriptBtn).toBeVisible();

    // Persists across reload from backend storage
    await page.reload();
    const persistedScriptBtn = page.getByRole('button', { name: new RegExp(HTTPS_SCRIPT.name) });
    await expect(persistedScriptBtn).toBeVisible();

    // Clean up by deleting the saved script from the account
    await persistedScriptBtn.locator('..').getByTitle('Remove from your account').click();
    await expect(page.getByRole('button', { name: new RegExp(HTTPS_SCRIPT.name) })).toHaveCount(0);
  });

  test('in-game ScriptLoaderModal validates HTTPS URLs and swaps live table script for all players', async ({
    browser,
    request,
  }) => {
    const stContext = await browser.newContext();
    const p1Context = await browser.newContext();
    const stPage = await stContext.newPage();
    const p1Page = await p1Context.newPage();
    forbidNativeDialogs(stPage);
    forbidNativeDialogs(p1Page);

    try {
      await signInAsAdmin(stPage);
      await ensureAdminScriptUploaded(stPage);
      await stPage.getByPlaceholder('Friday Night Lanterns').fill('E2E Script Swap Table');
      await stPage.getByRole('button', { name: /Open Grimoire/i }).click();
      await expect(stPage.getByText('E2E Script Swap Table')).toBeVisible();

      const roomCode = (
        await stPage.locator('header').getByTitle(/Copy direct invite link/i).innerText()
      ).trim();
      await addEmptySeats(stPage, 1);

      // Player joins the live table
      await p1Page.goto('/join');
      await p1Page.getByPlaceholder('K7M9QP').fill(roomCode);
      await p1Page.getByPlaceholder(/Clara/i).fill('Nadia');
      await p1Page.getByRole('button', { name: /Join Table/i }).click();
      await expect(p1Page.getByText(E2E_SCRIPT.name, { exact: true })).toBeVisible();
      await p1Page.getByTestId('take-seat-btn').click();

      // Storyteller opens ScriptLoaderModal
      await clickStorytellerMenu(stPage, 'Table', /Change Script/i);
      const modal = stPage.locator('.modal-panel');
      await expect(modal.getByRole('heading', { name: /Your Script Library/i })).toBeVisible();

      // Verify HTTPS-only and real backend SSRF block inside the modal
      const modalUrlInput = modal.getByPlaceholder('https://example.com/script.json');
      await modalUrlInput.fill('http://insecure.example.com/script.json');
      await modal.getByRole('button', { name: /Load URL/i }).click();
      await expect(modal.getByText(/Script URL must use https:\/\//i)).toBeVisible();

      await modalUrlInput.fill('https://127.0.0.1/internal.json');
      await modal.getByRole('button', { name: /Load URL/i }).click();
      await expect(modal.getByText(/host is not allowed/i)).toBeVisible();

      // Load a new script by pasting JSON and verify live sync to both clients
      await modal.locator('textarea').fill(JSON.stringify(PASTED_SCRIPT));
      await modal.getByRole('button', { name: /Upload & Load Script/i }).click();
      await expect(modal).toBeHidden();

      await expect(stPage.getByText(PASTED_SCRIPT.name, { exact: true })).toBeVisible();
      await expect(p1Page.getByText(PASTED_SCRIPT.name, { exact: true })).toBeVisible();

      // Now swap via HTTPS URL inside ScriptLoaderModal and verify live sync
      await stPage.route('**/api/scripts/from-url', async (route) => {
        const req = route.request();
        const authHeader = req.headers()['authorization'];
        const saveRes = await request.post('/api/scripts/upload', {
          headers: {
            'Content-Type': 'application/json',
            ...(authHeader ? { Authorization: authHeader } : {}),
          },
          data: JSON.stringify(HTTPS_SCRIPT),
        });
        await route.fulfill({
          status: saveRes.status(),
          contentType: 'application/json',
          body: await saveRes.text(),
        });
      });

      await clickStorytellerMenu(stPage, 'Table', /Change Script/i);
      await expect(modal).toBeVisible();
      await modal.getByPlaceholder('https://example.com/script.json').fill('https://scripts.example.com/live-swap.json');
      await modal.getByRole('button', { name: /Load URL/i }).click();
      await expect(modal).toBeHidden();

      await expect(stPage.getByText(HTTPS_SCRIPT.name, { exact: true })).toBeVisible();
      await expect(p1Page.getByText(HTTPS_SCRIPT.name, { exact: true })).toBeVisible();
    } finally {
      await Promise.all([stContext.close(), p1Context.close()]);
    }
  });
});
