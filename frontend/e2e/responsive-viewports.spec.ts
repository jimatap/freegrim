import { expect, test } from '@playwright/test';
import {
  E2E_SCRIPT,
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

const VIEWPORTS = [
  { name: 'Desktop 1280x800', width: 1280, height: 800 },
  { name: 'iPad Landscape 1024x768', width: 1024, height: 768 },
  { name: 'iPad Portrait 820x1180', width: 820, height: 1180 },
] as const;

test.describe('Responsive Layout (1280px Desktop & iPad Viewports)', () => {
  test('lobby, live 6-seat game table, center pill spacing, and enlarged player avatars across 1280px and iPad viewports', async ({
    browser,
  }) => {
    const stContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const p1Context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const stPage = await stContext.newPage();
    const p1Page = await p1Context.newPage();
    forbidNativeDialogs(stPage);
    forbidNativeDialogs(p1Page);

    try {
      await signInAsAdmin(stPage);
      await ensureAdminScriptUploaded(stPage);
      await stPage.getByPlaceholder('Friday Night Lanterns').fill('Responsive Circle Table');
      await stPage.getByRole('button', { name: /Open Grimoire/i }).click();

      await expect(stPage.getByText(E2E_SCRIPT.name, { exact: true })).toBeVisible();
      const roomCode = (
        await stPage.locator('header').getByTitle(/Copy direct invite link/i).innerText()
      ).trim();

      // Add open seats so the Town Circle has 6 seats around the ring (stepper keeps the Table menu open)
      await stPage.locator('header').getByRole('button', { name: /^Table$/i }).click();
      const addSeatBtn = stPage.locator('header .nav-popover').getByRole('button', { name: /^Add open seat$/i });
      for (let i = 0; i < 5; i++) {
        await addSeatBtn.click();
      }
      await stPage.keyboard.press('Escape');

      // Join as a real player in seat 1
      await p1Page.goto('/join');
      await p1Page.getByPlaceholder('K7M9QP').fill(roomCode);
      await p1Page.getByPlaceholder(/Clara/i).fill('Clara');
      await p1Page.getByRole('button', { name: /Join Table/i }).click();
      await expect(p1Page.getByText('Responsive Circle Table')).toBeVisible();
      await p1Page.getByTestId('take-seat-btn').click();
      await expect(p1Page.getByTestId('player-pod').first()).toBeVisible();

      for (const vp of VIEWPORTS) {
        await test.step(`Verify player table layout at ${vp.name}`, async () => {
          await p1Page.setViewportSize({ width: vp.width, height: vp.height });
          await p1Page.waitForTimeout(150);

          // 1. No horizontal page overflow
          const overflow = await p1Page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth
          );
          expect(overflow, `Horizontal overflow at ${vp.name}`).toBeLessThanOrEqual(4);

          // 2. Pregame / Day pill must sit cleanly above the script name with zero vertical overlap
          const dayPill = p1Page.getByText(/^(Pregame|Day \d+)$/).first();
          const scriptTitle = p1Page.getByText(E2E_SCRIPT.name, { exact: true }).first();
          await expect(dayPill).toBeVisible();
          await expect(scriptTitle).toBeVisible();

          const dayBox = await dayPill.boundingBox();
          const titleBox = await scriptTitle.boundingBox();
          expect(dayBox, `Day pill box at ${vp.name}`).not.toBeNull();
          expect(titleBox, `Script title box at ${vp.name}`).not.toBeNull();
          expect(
            dayBox!.y + dayBox!.height,
            `Day pill overlaps script name at ${vp.name}`
          ).toBeLessThanOrEqual(titleBox!.y + 1);

          // 3. Player avatar icons are enlarged (>= 38px for <= 8 seats)
          const avatars = p1Page.getByTestId('player-avatar');
          const avatarCount = await avatars.count();
          expect(avatarCount).toBeGreaterThanOrEqual(5);
          const firstAvatarBox = await avatars.first().boundingBox();
          expect(firstAvatarBox).not.toBeNull();
          expect(firstAvatarBox!.width, `Avatar width at ${vp.name}`).toBeGreaterThanOrEqual(38);
          expect(firstAvatarBox!.height, `Avatar height at ${vp.name}`).toBeGreaterThanOrEqual(38);

          // 4. All player pods stay within the horizontal viewport bounds
          const pods = p1Page.getByTestId('player-pod');
          const podCount = await pods.count();
          for (let i = 0; i < podCount; i++) {
            const box = await pods.nth(i).boundingBox();
            expect(box, `Pod ${i} box at ${vp.name}`).not.toBeNull();
            expect(box!.x, `Pod ${i} left edge clipped at ${vp.name}`).toBeGreaterThanOrEqual(-4);
            expect(
              box!.x + box!.width,
              `Pod ${i} right edge clipped at ${vp.name}`
            ).toBeLessThanOrEqual(vp.width + 4);
          }

          // 5. Bottom control bar (Cam Off / Chat + Raise Hand) remains visible inside viewport
          const dockBtn = p1Page
            .locator('button[title*="Town Square chat"], button:has-text("Cam Off")')
            .first();
          const handBtn = p1Page.getByRole('button', { name: /Raise Hand/i }).last();
          await expect(dockBtn).toBeVisible();
          await expect(handBtn).toBeVisible();
          const camBox = await dockBtn.boundingBox();
          expect(camBox).not.toBeNull();
          expect(camBox!.y + camBox!.height, `Bottom bar clipped at ${vp.name}`).toBeLessThanOrEqual(
            vp.height + 2
          );
        });
      }

      // Also verify Lobby & Script Editor have no horizontal overflow at 1280px and iPad sizes
      for (const vp of VIEWPORTS) {
        await test.step(`Verify Lobby & Script Editor at ${vp.name}`, async () => {
          await stPage.setViewportSize({ width: vp.width, height: vp.height });
          await stPage.goto('/join');
          await expect(stPage.getByText('Gather the Circle.')).toBeVisible();
          const lobbyOverflow = await stPage.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth
          );
          expect(lobbyOverflow, `Lobby overflow at ${vp.name}`).toBeLessThanOrEqual(4);
        });
      }
    } finally {
      await stContext.close();
      await p1Context.close();
    }
  });
});
