import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import { forbidNativeDialogs, signInAsAdmin } from './helpers';

const AI_FORGED_SCRIPT = {
  id: 'e2e_ai_forged_wolves',
  name: 'Howl of the Lantern',
  author: 'AI Script Forge',
  difficulty: 'Intermediate',
  description: 'A moonlit hunt beneath flickering brass lanterns.',
  accentColor: '#8a2323',
  roles: [
    {
      id: 'orb_seer',
      name: 'Orb Seer',
      team: 'citizen',
      ability: 'Each night, choose a player: learn if they are a Fiend.',
      firstNight: 10,
      firstNightReminder: 'Show thumbs up or down.',
      otherNight: 10,
      otherNightReminder: 'Show thumbs up or down.',
      reminders: ['Checked'],
      setup: false,
      iconKey: 'crystal_orb',
    },
    {
      id: 'silver_hunter',
      name: 'Silver Hunter',
      team: 'citizen',
      ability: 'If you die at night, choose one player to die with you.',
      firstNight: 0,
      firstNightReminder: '',
      otherNight: 0,
      otherNightReminder: '',
      reminders: ['Marked'],
      setup: false,
      iconKey: 'crossbow',
    },
    {
      id: 'alpha_pack',
      name: 'Moon Alpha',
      team: 'fiend',
      ability: 'Each night*, choose a player: they die.',
      firstNight: 0,
      firstNightReminder: '',
      otherNight: 25,
      otherNightReminder: 'Mark the chosen player as Slain.',
      reminders: ['Slain'],
      setup: false,
      iconKey: 'wolf',
    },
  ],
};

test.describe('Script Editor, Engraved Icons & AI Script Forge', () => {
  test('builds a script with custom engraved icons, downloads valid JSON, and saves to library', async ({
    page,
  }) => {
    await signInAsAdmin(page);

    // Open Script Editor from the Lobby Menu
    await page.locator('header').getByRole('button', { name: /Menu/i }).click();
    await page.locator('header').getByRole('menuitem', { name: /Script Editor/i }).click();
    await expect(page).toHaveURL(/\/editor$/);
    await expect(page.getByRole('heading', { name: /Script Editor/i })).toBeVisible();

    // Update Script Name and Description
    const scriptName = `Ashes of the Pack ${Date.now().toString().slice(-4)}`;
    await page.getByPlaceholder('Midnight Vigil').fill(scriptName);
    await page.getByPlaceholder(/One or two sentences/i).fill('A custom E2E tale.');

    // Add a new Fiend role via the Fiends section "+" button
    await page.getByTitle('Add Fiend').click();
    await page.getByPlaceholder('e.g. Lantern Keeper').fill('Silverfang');
    await page.getByPlaceholder('Each night, choose a player…').fill('Each night*, choose a player to haunt.');

    // Browse engraved icons under Beasts & Moon (verify no third-party game branding appears)
    await page.getByRole('button', { name: 'Beasts & Moon', exact: true }).click();
    await expect(page.getByText(/Clocktower|BotC|Werewolf/i)).toHaveCount(0);

    // Search for "wolf" and assign the Howling Wolf icon
    await page.getByPlaceholder(/Search icons/i).fill('wolf');
    await page.getByRole('button', { name: 'Select icon Howling Wolf' }).click();
    await expect(page.getByRole('button', { name: 'Select icon Howling Wolf' })).toHaveAttribute('aria-pressed', 'true');

    // Add a reminder token
    await page.getByPlaceholder(/Add reminder label/i).fill('Hunted');
    await page.getByRole('button', { name: /^Add$/i }).click();
    await expect(page.getByText('Hunted', { exact: true })).toBeVisible();

    // Download script as JSON and verify exported file structure
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download \.json/i }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.json$/);
    const downloadedPath = await download.path();
    expect(downloadedPath).toBeTruthy();
    const exported = JSON.parse(await fs.readFile(downloadedPath!, 'utf-8'));
    expect(exported.meta?.name ?? exported.name).toBe(scriptName);
    const silverfang = exported.roles.find((r: { name: string }) => r.name === 'Silverfang');
    expect(silverfang).toBeTruthy();
    expect(silverfang.team).toBe('fiend');
    expect(silverfang['x-grimcircle']?.iconKey ?? silverfang.iconKey).toBe('wolf');
    expect(silverfang.reminders).toContain('Hunted');

    // Save to Account Library and confirm it appears in Lobby Saved Scripts
    await page.getByTitle('Save to your account library').click();
    await expect(page.getByText(new RegExp(`Saved "${scriptName}"`))).toBeVisible();

    await page.getByRole('button', { name: /^Lobby$/i }).click();
    const savedBtn = page.getByRole('button', { name: new RegExp(scriptName) });
    await expect(savedBtn).toBeVisible();

    // Clean up saved script from library
    await savedBtn.locator('..').getByTitle('Remove from your account').click();
    await expect(page.getByRole('button', { name: new RegExp(scriptName) })).toHaveCount(0);
  });

  test('gates AI Script Forge behind paying subscription on both UI and backend', async ({
    page,
    request,
  }) => {
    forbidNativeDialogs(page);
    const unique = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const email = `e2e_editor_free_${unique}@grimcircle.test`;

    await page.goto('/join');
    await page.locator('header').getByRole('button', { name: /Create Free Account/i }).click();
    const modal = page.locator('.modal-panel');
    await modal.getByPlaceholder('e.g. Archivist').fill('FreeScribe');
    await modal.locator('input[type="email"]').fill(email);
    await modal.locator('input[type="password"]').fill('StrongPass123!');
    await modal.getByRole('button', { name: /Create Account/i }).click();
    await expect(page.locator('header').getByRole('button', { name: /FreeScribe/i })).toBeVisible();

    // Backend strictly enforces 403 Forbidden for free-tier account on /api/scripts/forge-chat
    const token = await page.evaluate(() => localStorage.getItem('wt_auth_token'));
    expect(token).toBeTruthy();
    const forgeRes = await request.post('/api/scripts/forge-chat', {
      headers: { Authorization: `Bearer ${token}` },
      data: { messages: [{ role: 'user', content: 'Generate a script' }] },
    });
    expect(forgeRes.status()).toBe(403);

    // Open Script Editor and confirm AI Script Forge shows subscriber upgrade notice
    await page.locator('header').getByRole('button', { name: /Menu/i }).click();
    await page.locator('header').getByRole('menuitem', { name: /Script Editor/i }).click();
    await expect(page.getByText('Subscriber Feature')).toBeVisible();
    await expect(page.getByText(/\(\$4\/mo\) Patreon membership/i)).toBeVisible();
    await expect(page.getByPlaceholder(/Ask Script Forge/i)).toHaveCount(0);
  });

  test('paying subscriber can chat with AI Script Forge, apply generated script, and undo', async ({
    page,
  }) => {
    await signInAsAdmin(page);

    let capturedPayload: { messages?: { role: string; content: string }[]; script?: { name: string } } = {};
    await page.route('**/api/scripts/forge-status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          configured: true,
          model: 'anthropic/claude-haiku-5.5',
          allowed: true,
        }),
      });
    });
    await page.route('**/api/scripts/forge-chat', async (route) => {
      capturedPayload = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          reply: 'I forged Howl of the Lantern with an Orb Seer, Silver Hunter, and Moon Alpha.',
          script: AI_FORGED_SCRIPT,
          model: 'anthropic/claude-haiku-5.5',
        }),
      });
    });

    await page.locator('header').getByRole('button', { name: /Menu/i }).click();
    await page.locator('header').getByRole('menuitem', { name: /Script Editor/i }).click();
    await expect(page.getByRole('heading', { name: /Script Forge/i })).toBeVisible();

    // Send a prompt in the chat composer
    const composer = page.getByPlaceholder(/Ask Script Forge/i);
    await expect(composer).toBeVisible();
    await composer.fill('Build a moonlit pack-hunt script with 3 core roles');
    await page.getByRole('button', { name: 'Send message to Script Forge' }).click();

    // Verify AI reply and proposed script card appear
    await expect(page.getByText(/I forged Howl of the Lantern/i)).toBeVisible();
    await expect(page.getByText('Howl of the Lantern', { exact: true })).toBeVisible();
    expect(capturedPayload.messages?.[0]?.content).toContain('moonlit pack-hunt');
    expect(capturedPayload.script?.name).toBe('Midnight Vigil');

    // Apply proposed script to the editor
    await page.getByRole('button', { name: /Apply to Editor/i }).click();
    await expect(page.getByPlaceholder('Midnight Vigil')).toHaveValue('Howl of the Lantern');
    await expect(page.getByRole('button', { name: /Orb Seer/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Moon Alpha/i })).toBeVisible();

    // Undo restores previous draft cleanly
    await page.getByRole('button', { name: /Undo Apply/i }).click();
    await expect(page.getByPlaceholder('Midnight Vigil')).toHaveValue('Midnight Vigil');
  });
});
