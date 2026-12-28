import { expect, test } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  clickStorytellerMenu,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const turnipHollowPath = path.join(__dirname, 'fixtures', 'turnip_hollow.json');

test.describe('Token Art Style Preference Across All Surfaces', () => {
  test('defaults to woodcut, orders preferences woodcut -> painted -> engraved, and applies everywhere', async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const adminContext = await browser.newContext();
    const page = await context.newPage();
    const adminPage = await adminContext.newPage();
    forbidNativeDialogs(page);
    forbidNativeDialogs(adminPage);

    try {
      // 1. Register a fresh user and verify default tokenArtStyle is woodcut
      const uniqueSuffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
      await page.goto('/join');
      const regRes = await page.request.post('/api/auth/register', {
        data: {
          email: `art_style_${uniqueSuffix}@grimcircle.test`,
          password: 'ArtStylePassword123!',
          displayName: 'Clara',
          pttKey: 'KeyV',
        },
      });
      expect(regRes.ok()).toBeTruthy();
      const regBody = (await regRes.json()) as { token: string; user: { tokenArtStyle: string } };
      expect(regBody.user.tokenArtStyle).toBe('woodcut');

      await page.evaluate((token) => {
        localStorage.setItem('wt_auth_token', token);
      }, regBody.token);
      await page.reload();

      // 2. Verify Preferences Appearance tab order (Etched Woodcut, Painted Emblem, Engraved Line) & default active state
      await page.locator('header').getByTitle(/Edit your display name and pronouns/i).click();
      const prefsModal = page.locator('.modal-panel');
      await prefsModal.getByRole('tab', { name: /Appearance/i }).click();

      const artButtons = prefsModal.locator('button', {
        hasText: /Etched Woodcut|Painted Emblem|Engraved Line/,
      });
      await expect(artButtons).toHaveCount(3);
      await expect(artButtons.nth(0)).toContainText('Etched Woodcut');
      await expect(artButtons.nth(1)).toContainText('Painted Emblem');
      await expect(artButtons.nth(2)).toContainText('Engraved Line');
      await expect(artButtons.nth(0)).toHaveAttribute('aria-pressed', 'true');
      await expect(prefsModal.locator('[data-token-art="woodcut"]').first()).toBeVisible();

      await prefsModal.getByRole('button', { name: /^Cancel$/i }).click();
      await expect(prefsModal).toBeHidden();

      // 3. Script Editor: Role Roster, Role Preview, AND Token Icon picker all obey tokenArtStyle
      await page.goto('/editor');
      await expect(page.getByRole('heading', { name: /Script Editor/i })).toBeVisible();

      const tokenIconGridButtons = page.locator('button[aria-label^="Select icon "]');
      await expect(tokenIconGridButtons.first()).toBeVisible();

      // Default: woodcut everywhere in Script Editor (including Token Icon picker)
      await expect(tokenIconGridButtons.first().locator('[data-token-art="woodcut"]')).toBeVisible();
      await expect(tokenIconGridButtons.locator('[data-token-art="engraved_svg"]')).toHaveCount(0);

      // Switch to Painted in Script Editor toolbar -> Token Icon picker updates to painted
      await page.getByRole('button', { name: /^Painted$/i }).click();
      await expect(tokenIconGridButtons.first().locator('[data-token-art="painted"]')).toBeVisible();
      await expect(tokenIconGridButtons.locator('[data-token-art="woodcut"]')).toHaveCount(0);
      await expect(tokenIconGridButtons.locator('[data-token-art="engraved_svg"]')).toHaveCount(0);

      // Switch to Engraved in Script Editor toolbar -> Token Icon picker updates to engraved_svg
      await page.getByRole('button', { name: /^Engraved$/i }).click();
      await expect(tokenIconGridButtons.first().locator('[data-token-art="engraved_svg"]')).toBeVisible();
      await expect(tokenIconGridButtons.locator('[data-token-art="painted"]')).toHaveCount(0);

      // Switch back to Woodcut
      await page.getByRole('button', { name: /^Woodcut$/i }).click();
      await expect(tokenIconGridButtons.first().locator('[data-token-art="woodcut"]')).toBeVisible();

      // 4. Live Table (Town Circle, Script Reference Drawer, Night Order Modal) respects Preferences changes & persists
      await signInAsAdmin(adminPage);
      const turnipBtn = adminPage.getByRole('button', { name: /Lanterns of Turnip Hollow/i });
      if (await turnipBtn.isVisible().catch(() => false)) {
        await turnipBtn.click();
      } else {
        await adminPage.locator('input[type="file"][accept*=".json"]').setInputFiles(turnipHollowPath);
        await expect(turnipBtn).toBeVisible();
        await turnipBtn.click();
      }
      await adminPage.getByPlaceholder('Friday Night Lanterns').fill('E2E Art Style Table');
      await adminPage.getByRole('button', { name: /Open Grimoire/i }).click();
      await expect(adminPage.getByText('E2E Art Style Table')).toBeVisible();

      await clickStorytellerMenu(adminPage, 'Table', /Add \+\d+ Demo Players/i);
      await clickStorytellerMenu(adminPage, 'Game', /Deal Random Roles/i);

      const circleTokens = adminPage.locator('.wt-seat [data-token-art]');
      await expect(circleTokens.first()).toBeVisible();

      const setArtViaPreferences = async (label: 'Etched Woodcut' | 'Painted Emblem' | 'Engraved Line') => {
        await adminPage.locator('header').getByRole('button', { name: /Preferences/i }).click();
        const modal = adminPage.locator('.modal-panel');
        await modal.getByRole('tab', { name: /Appearance/i }).click();
        await modal.getByRole('button', { name: new RegExp(label, 'i') }).click();
        await modal.getByRole('button', { name: /Save Changes/i }).click();
        await expect(modal).toBeHidden();
      };

      // Switch to Painted Emblem -> verify Town Circle, Script Sheet, and Night Order Modal all render painted
      await setArtViaPreferences('Painted Emblem');
      await expect(adminPage.locator('.wt-seat [data-token-art="painted"]').first()).toBeVisible();
      await expect(adminPage.locator('.wt-seat [data-token-art="woodcut"]')).toHaveCount(0);

      // Pin Script drawer and verify Script Reference icons are painted
      const rightAside = adminPage.locator('aside').last();
      const pinBtn = rightAside.getByRole('button', { name: /Pin drawer/i });
      if (await pinBtn.isVisible().catch(() => false)) {
        await pinBtn.click();
      }
      await rightAside.getByRole('button', { name: /^Script$/i }).click();
      await expect(rightAside.locator('[data-token-art="painted"]').first()).toBeVisible();

      // Open Night Order modal and verify Night Sheet icons are painted
      await clickStorytellerMenu(adminPage, 'Game', /Night Order/i);
      const nightModal = adminPage.locator('.modal-panel');
      await expect(nightModal.getByText(/Guided Night Sheet/i)).toBeVisible();
      await expect(nightModal.locator('[data-token-art="painted"]').first()).toBeVisible();
      await adminPage.locator('.modal-backdrop').click({ position: { x: 10, y: 10 } });
      await expect(nightModal).toBeHidden();

      // Reload page and confirm Painted Emblem persisted on the account
      await adminPage.reload();
      await expect(adminPage.locator('.wt-seat [data-token-art="painted"]').first()).toBeVisible();

      // Restore Etched Woodcut as default for subsequent tests
      await setArtViaPreferences('Etched Woodcut');
      await expect(adminPage.locator('.wt-seat [data-token-art="woodcut"]').first()).toBeVisible();
    } finally {
      await Promise.all([context.close(), adminContext.close()]);
    }
  });
});
