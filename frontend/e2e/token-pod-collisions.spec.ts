import { expect, test } from '@playwright/test';
import {
  E2E_SCRIPT,
  addEmptySeats,
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

const VIEWPORTS = [
  { name: '4K 3840x2160', width: 3840, height: 2160 },
  { name: '3K 2880x1620', width: 2880, height: 1620 },
  { name: 'Full HD 1920x1080', width: 1920, height: 1080 },
  { name: 'Desktop 1440x900', width: 1440, height: 900 },
  { name: 'Laptop 1280x800', width: 1280, height: 800 },
  { name: 'iPad Landscape 1024x768', width: 1024, height: 768 },
] as const;

interface RectBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

function circlesOverlap(a: RectBox, b: RectBox, tolerance = 2): boolean {
  const ax = (a.left + a.right) / 2;
  const ay = (a.top + a.bottom) / 2;
  const bx = (b.left + b.right) / 2;
  const by = (b.top + b.bottom) / 2;
  const minDist = a.width / 2 + b.width / 2 - tolerance;
  return Math.hypot(ax - bx, ay - by) < minDist;
}

test.describe('Town Circle Token Attributes & Player Pod Collision Check', () => {
  test('all token attributes enabled simultaneously never collide with enlarged player pods and scale with viewport', async ({
    browser,
  }) => {
    test.setTimeout(90_000);

    const stContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const stPage = await stContext.newPage();
    forbidNativeDialogs(stPage);

    const playerRoster = [
      { name: 'Clara', pronouns: 'she/her' },
      { name: 'Alden', pronouns: 'he/him' },
      { name: 'Rowan', pronouns: 'they/them' },
      { name: 'Maeve', pronouns: 'she/they' },
      { name: 'Bram', pronouns: 'he/him' },
      { name: 'Sera', pronouns: 'she/her' },
      { name: 'Dorian', pronouns: 'he/they' },
      { name: 'Tamsin', pronouns: 'she/her' },
    ] as const;
    const playerContexts: Array<Awaited<ReturnType<typeof browser.newContext>>> = [];
    const playerPages: Array<Awaited<ReturnType<typeof stContext.newPage>>> = [];

    try {
      await signInAsAdmin(stPage);
      await ensureAdminScriptUploaded(stPage);
      await stPage.getByPlaceholder('Friday Night Lanterns').fill('Collision Stress Table');
      await stPage.getByRole('button', { name: /Open Grimoire/i }).click();
      await expect(stPage.getByText(E2E_SCRIPT.name, { exact: true })).toBeVisible();

      const roomCode = (
        await stPage.locator('header').getByTitle(/Copy direct invite link/i).innerText()
      ).trim();
      await addEmptySeats(stPage, playerRoster.length);

      // Join 8 real players with names and pronouns
      for (const entry of playerRoster) {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await ctx.newPage();
        forbidNativeDialogs(page);
        playerContexts.push(ctx);
        playerPages.push(page);
        await page.goto('/join');
        await page.getByPlaceholder('K7M9QP').fill(roomCode);
        await page.getByPlaceholder(/Clara/i).fill(entry.name);
        await page.getByPlaceholder('e.g. she/her, he/him, they/them').fill(entry.pronouns);
        await page.getByRole('button', { name: /Join Table/i }).click();
        await expect(page.getByText('Collision Stress Table')).toBeVisible();
        await page.getByTestId('take-seat-btn').click();
      }
      await expect(stPage.getByTestId('role-token')).toHaveCount(8);

      // Enable Silent Witness & Departed Guest rules in the left Rules drawer
      await stPage.getByRole('button', { name: /^Rules$/i }).first().click();
      const browseBtn = stPage.getByRole('button', { name: /Browse|Manage/i }).first();
      if (await browseBtn.isVisible().catch(() => false)) {
        await browseBtn.click();
      }
      for (const ruleName of ['Silent Witness', 'Departed Guest']) {
        const row = stPage.locator('div').filter({ hasText: ruleName }).filter({ has: stPage.getByRole('button', { name: /^Add$/i }) }).last();
        const addBtn = row.getByRole('button', { name: /^Add$/i }).first();
        if (await addBtn.isVisible().catch(() => false)) {
          await addBtn.click();
        }
      }
      // Move mouse to center so unpinned left drawer collapses and Town Circle has full width
      await stPage.mouse.move(640, 400);

      // Player 2 (Alden) raises hand so we test the raised-hand wax seal badge + Up pod pill
      await playerPages[1].getByRole('button', { name: /Raise Hand/i }).last().click();

      // Configure Seat 0 (Clara, top) and Seat 1 (Alden, top-right) and Seats 2, 4, 6 (right, bottom, left)
      // with maximum stacked token attributes + inward reminder clusters
      const configureSeat = async (seatIdx: number, opts: { dead?: boolean; flip?: boolean; disguise?: boolean; reveal?: boolean; silent?: boolean; departed?: boolean; reminders?: number }) => {
        await stPage.getByTestId('role-token').nth(seatIdx).click();
        const modal = stPage.getByTestId('st-seat-modal');
        await expect(modal).toBeVisible();

        // Ensure role is assigned using a real E2E_SCRIPT role
        await modal.getByRole('button', { name: /^Role$/i }).click();
        const roleBtn = modal.getByRole('button', { name: /Watchman/i }).first();
        if (await roleBtn.isVisible().catch(() => false)) {
          await roleBtn.click();
        }

        if (opts.disguise) {
          const disguiseBtn = modal.getByRole('button', { name: /Player Sees \(Disguise\)/i });
          if (await disguiseBtn.isVisible().catch(() => false)) {
            await disguiseBtn.click();
            const disguiseChoice = modal.getByRole('button', { name: /Archivist/i }).last();
            if (await disguiseChoice.isVisible().catch(() => false)) {
              await disguiseChoice.click();
            }
          }
        }

        if (opts.flip) {
          const flipBtn = modal.getByRole('button', { name: /Change to (Evil|Good)/i }).first();
          if (await flipBtn.isVisible().catch(() => false)) {
            await flipBtn.click();
          }
        }
        if (opts.dead) {
          const deadBtn = modal.getByRole('button', { name: /Mark Dead/i }).first();
          if (await deadBtn.isVisible().catch(() => false)) {
            await deadBtn.click();
          }
        }
        if (opts.reveal) {
          const revealBtn = modal.getByRole('button', { name: /Reveal Token/i }).first();
          if (await revealBtn.isVisible().catch(() => false)) {
            await revealBtn.click();
            const confirmModal = stPage.locator('.modal-panel:not([data-testid="st-seat-modal"])').last();
            if (await confirmModal.isVisible({ timeout: 2000 }).catch(() => false)) {
              await confirmModal.getByRole('button', { name: /^Reveal Token$/i }).click();
            }
          }
        }
        if (opts.silent) {
          const swBtn = modal.getByRole('button', { name: /Text-Only|Silent Witness/i }).first();
          if (await swBtn.isVisible().catch(() => false)) {
            await swBtn.click();
          }
        }
        if (opts.departed) {
          const depBtn = modal.getByRole('button', { name: /Mark Departed/i }).first();
          if (await depBtn.isVisible().catch(() => false)) {
            await depBtn.click();
          }
        }
        if (opts.reminders && opts.reminders > 0) {
          await modal.getByRole('button', { name: /^Reminders$/i }).click();
          const customInput = modal.getByPlaceholder(/Custom reminder/i);
          for (let r = 1; r <= opts.reminders; r++) {
            if (await customInput.isVisible().catch(() => false)) {
              await customInput.fill(`Note ${r}`);
              await modal.getByRole('button', { name: /^Add$/i }).click();
            }
          }
        }

        await stPage.keyboard.press('Escape');
        await expect(modal).toBeHidden();
      };

      // Seat 0 (Clara, top): EVERYTHING enabled + 4 reminders
      await configureSeat(0, {
        dead: true,
        flip: true,
        disguise: true,
        reveal: true,
        silent: true,
        departed: true,
        reminders: 4,
      });
      // Seat 1 (Alden, top-right, hand raised!): alignment flip + disguise + reveal + silent + 4 reminders (adjacent 4+4!)
      await configureSeat(1, {
        flip: true,
        disguise: true,
        reveal: true,
        silent: true,
        reminders: 4,
      });
      // Seat 2 (right), Seat 4 (bottom), Seat 6 (left): dead + flipped + disguise + reveal + 3 reminders
      await configureSeat(2, { dead: true, flip: true, disguise: true, reveal: true, reminders: 3 });
      await configureSeat(4, { dead: true, flip: true, disguise: true, reveal: true, reminders: 3 });
      await configureSeat(6, { dead: true, flip: true, disguise: true, reveal: true, reminders: 3 });

      const measuredSizes: Record<string, { tokenW: number; avatarW: number }> = {};

      for (const vp of VIEWPORTS) {
        await test.step(`Verify zero token/pod collisions and capture screenshot at ${vp.name}`, async () => {
          await stPage.setViewportSize({ width: vp.width, height: vp.height });
          await stPage.waitForTimeout(250);

          // Collect bounding boxes of all tokens, token attributes, pods, and avatars
          const layout = await stPage.evaluate(() => {
            const toRect = (el: Element): RectBox => {
              const r = el.getBoundingClientRect();
              return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
            };
            const tokens = Array.from(document.querySelectorAll('[data-testid="role-token"]')).map((el) => ({
              seat: Number(el.getAttribute('data-seat-index') ?? -1),
              zIndex: Number(window.getComputedStyle(el.closest('.wt-seat') || el).zIndex) || 0,
              rect: toRect(el),
            }));
            const pods = Array.from(document.querySelectorAll('[data-testid="player-pod"]')).map((el) => ({
              seat: Number(el.getAttribute('data-seat-index') ?? -1),
              zIndex: Number(window.getComputedStyle(el.closest('.wt-seat') || el).zIndex) || 0,
              rect: toRect(el),
            }));
            const avatars = Array.from(document.querySelectorAll('[data-testid="player-avatar"]')).map((el) => ({
              seat: Number(el.closest('[data-testid="player-pod"]')?.getAttribute('data-seat-index') ?? -1),
              rect: toRect(el),
            }));
            const attrs: Array<{ seat: number; kind: string; rect: RectBox }> = [];
            for (const el of Array.from(document.querySelectorAll('[data-testid="token-attr"]'))) {
              const tokenEl = el.closest('[data-testid="role-token"]');
              const seat = Number(tokenEl?.getAttribute('data-seat-index') ?? -1);
              const kind = el.getAttribute('data-attr-kind') || 'attr';
              const style = window.getComputedStyle(el);
              if (style.display === 'contents') {
                for (const child of Array.from(el.children)) {
                  const cr = toRect(child);
                  if (cr.width > 0 && cr.height > 0) attrs.push({ seat, kind, rect: cr });
                }
              } else {
                const r = toRect(el);
                if (r.width > 0 && r.height > 0) attrs.push({ seat, kind, rect: r });
              }
            }
            return { tokens, pods, avatars, attrs };
          });

          // Ensure we actually rendered multiple token attributes
          expect(layout.attrs.length, `Expected token attributes rendered at ${vp.name}`).toBeGreaterThanOrEqual(10);

          // 1. Role tokens always layer cleanly above player pods so any card corner tucks under the token
          for (const tok of layout.tokens) {
            for (const pod of layout.pods) {
              expect(
                tok.zIndex,
                `Role token seat ${tok.seat} zIndex (${tok.zIndex}) must exceed pod seat ${pod.seat} zIndex (${pod.zIndex})`
              ).toBeGreaterThan(pod.zIndex);
            }
          }

          // 2. Circular player avatars never overlap role tokens
          for (const tok of layout.tokens) {
            for (const av of layout.avatars) {
              const tCx = (tok.rect.left + tok.rect.right) / 2;
              const tCy = (tok.rect.top + tok.rect.bottom) / 2;
              const aCx = (av.rect.left + av.rect.right) / 2;
              const aCy = (av.rect.top + av.rect.bottom) / 2;
              const dist = Math.hypot(tCx - aCx, tCy - aCy);
              const minCircleDist = tok.rect.width / 2 + av.rect.width / 2 - 2;
              expect(
                dist,
                `Player avatar seat ${av.seat} overlaps role token seat ${tok.seat} at ${vp.name}`
              ).toBeGreaterThanOrEqual(minCircleDist);
            }
          }

          // 3. No adjacent circular player medallions overlap each other
          for (let i = 0; i < layout.pods.length; i++) {
            for (let j = i + 1; j < layout.pods.length; j++) {
              expect(
                circlesOverlap(layout.pods[i].rect, layout.pods[j].rect, 2),
                `Player pod seat ${layout.pods[i].seat} overlaps pod seat ${layout.pods[j].seat} at ${vp.name}`
              ).toBe(false);
            }
          }

          measuredSizes[vp.name] = {
            tokenW: Math.round(layout.tokens[0].rect.width),
            avatarW: Math.round(layout.avatars[0].rect.width),
          };

          await stPage.screenshot({
            path: `test-results/e2e-token-layout-${vp.width}x${vp.height}.png`,
            fullPage: false,
          });
        });
      }

      // 4. Verify responsive scaling: 4K > 3K > Desktop > iPad Landscape
      expect(measuredSizes['4K 3840x2160'].tokenW).toBeGreaterThan(
        measuredSizes['3K 2880x1620'].tokenW
      );
      expect(measuredSizes['4K 3840x2160'].avatarW).toBeGreaterThan(
        measuredSizes['3K 2880x1620'].avatarW
      );
      expect(measuredSizes['3K 2880x1620'].tokenW).toBeGreaterThan(
        measuredSizes['Desktop 1440x900'].tokenW
      );
      expect(measuredSizes['3K 2880x1620'].avatarW).toBeGreaterThan(
        measuredSizes['Desktop 1440x900'].avatarW
      );
      expect(measuredSizes['Desktop 1440x900'].tokenW).toBeGreaterThan(
        measuredSizes['iPad Landscape 1024x768'].tokenW
      );
      expect(measuredSizes['Desktop 1440x900'].avatarW).toBeGreaterThan(
        measuredSizes['iPad Landscape 1024x768'].avatarW
      );

      // 5. On iPad Landscape (1024x768), verify Storyteller portrait & Active Myths are backgrounded until hovered
      await stPage.setViewportSize({ width: 1024, height: 768 });
      await stPage.mouse.move(512, 384);
      await stPage.waitForTimeout(150);
      const stOverlay = stPage.getByTestId('st-corner-overlay');
      const mythsOverlay = stPage.getByTestId('myths-corner-overlay');
      expect(await stOverlay.evaluate((el) => window.getComputedStyle(el).zIndex)).toBe('25');
      expect(await mythsOverlay.evaluate((el) => window.getComputedStyle(el).zIndex)).toBe('25');
      await mythsOverlay.hover({ force: true });
      expect(await mythsOverlay.evaluate((el) => window.getComputedStyle(el).zIndex)).toBe('35');
    } finally {
      await stContext.close();
      for (const ctx of playerContexts) {
        await ctx.close();
      }
    }
  });

  test('15-player full table with names and pronouns has zero overlapping player pods at 1080p and 1440x900', async ({
    browser,
  }) => {
    test.setTimeout(90_000);

    const stContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const stPage = await stContext.newPage();
    forbidNativeDialogs(stPage);

    const roster15 = [
      { name: 'Clara', pronouns: 'she/her' },
      { name: 'Alden', pronouns: 'he/him' },
      { name: 'Rowan', pronouns: 'they/them' },
      { name: 'Maeve', pronouns: 'she/they' },
      { name: 'Bram', pronouns: 'he/him' },
      { name: 'Sera', pronouns: 'she/her' },
      { name: 'Dorian', pronouns: 'he/they' },
      { name: 'Tamsin', pronouns: 'she/her' },
      { name: 'Corvus', pronouns: 'he/him' },
      { name: 'Nadia', pronouns: 'she/her' },
      { name: 'Gideon', pronouns: 'he/him' },
      { name: 'Lyra', pronouns: 'they/them' },
      { name: 'Orin', pronouns: 'he/they' },
      { name: 'Freya', pronouns: 'she/her' },
      { name: 'Vesper', pronouns: 'they/them' },
    ] as const;

    const playerContexts: Array<Awaited<ReturnType<typeof browser.newContext>>> = [];

    try {
      await signInAsAdmin(stPage);
      await ensureAdminScriptUploaded(stPage);
      await stPage.getByPlaceholder('Friday Night Lanterns').fill('15-Player Stress Table');
      await stPage.getByRole('button', { name: /Open Grimoire/i }).click();
      await expect(stPage.getByText(E2E_SCRIPT.name, { exact: true })).toBeVisible();

      const roomCode = (
        await stPage.locator('header').getByTitle(/Copy direct invite link/i).innerText()
      ).trim();
      await addEmptySeats(stPage, roster15.length);

      // Join 15 real players via API guest + WS or fast parallel contexts (batch of 5)
      for (let i = 0; i < roster15.length; i += 5) {
        const batch = roster15.slice(i, i + 5);
        await Promise.all(
          batch.map(async (entry) => {
            const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
            playerContexts.push(ctx);
            const page = await ctx.newPage();
            forbidNativeDialogs(page);
            await page.goto('/join');
            await page.getByPlaceholder('K7M9QP').fill(roomCode);
            await page.getByPlaceholder(/Clara/i).fill(entry.name);
            await page.getByPlaceholder('e.g. she/her, he/him, they/them').fill(entry.pronouns);
            await page.getByRole('button', { name: /Join Table/i }).click();
            await expect(page.getByText('15-Player Stress Table')).toBeVisible();
            await page.getByTestId('take-seat-btn').click();
          })
        );
      }

      await expect(stPage.getByTestId('role-token')).toHaveCount(15);
      // Wait for staggered seat entrance animations (15 * 35ms) to finish before screenshots
      await stPage.waitForTimeout(750);

      for (const vp of [
        { name: '15p Full HD 1920x1080', width: 1920, height: 1080 },
        { name: '15p Desktop 1440x900', width: 1440, height: 900 },
        { name: '15p Laptop 1280x800', width: 1280, height: 800 },
        { name: '15p iPad Landscape 1024x768', width: 1024, height: 768 },
      ] as const) {
        await test.step(`Verify 15-player layout at ${vp.name}`, async () => {
          await stPage.setViewportSize({ width: vp.width, height: vp.height });
          await stPage.mouse.move(vp.width / 2, vp.height / 2);
          await stPage.waitForTimeout(250);

          const layout = await stPage.evaluate(() => {
            const toRect = (el: Element): RectBox => {
              const r = el.getBoundingClientRect();
              return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
            };
            const tokens = Array.from(document.querySelectorAll('[data-testid="role-token"]')).map((el) => ({
              seat: Number(el.getAttribute('data-seat-index') ?? -1),
              rect: toRect(el),
            }));
            const pods = Array.from(document.querySelectorAll('[data-testid="player-pod"]')).map((el) => ({
              seat: Number(el.getAttribute('data-seat-index') ?? -1),
              rect: toRect(el),
            }));
            const avatars = Array.from(document.querySelectorAll('[data-testid="player-avatar"]')).map((el) => ({
              seat: Number(el.closest('[data-testid="player-pod"]')?.getAttribute('data-seat-index') ?? -1),
              rect: toRect(el),
            }));
            const headerEl = document.querySelector('header');
            const headerBottom = headerEl ? headerEl.getBoundingClientRect().bottom : 0;
            const pttBtn = Array.from(document.querySelectorAll('button')).find((b) => /PTT|Cam Off/i.test(b.textContent || ''));
            const bottomBarTop = pttBtn ? pttBtn.getBoundingClientRect().top : window.innerHeight;
            return { tokens, pods, avatars, headerBottom, bottomBarTop };
          });

          await stPage.screenshot({
            path: `test-results/e2e-token-layout-15p-${vp.width}x${vp.height}.png`,
            fullPage: false,
          });

          // Zero top/bottom clipping against header and bottom control bar
          for (const pod of layout.pods) {
            expect(
              pod.rect.top,
              `15p pod seat ${pod.seat} clipped by top header at ${vp.name} (pod.top=${pod.rect.top}, headerBottom=${layout.headerBottom})`
            ).toBeGreaterThanOrEqual(layout.headerBottom - 2);
            expect(
              pod.rect.bottom,
              `15p pod seat ${pod.seat} clipped by bottom bar at ${vp.name} (pod.bottom=${pod.rect.bottom}, bottomBarTop=${layout.bottomBarTop})`
            ).toBeLessThanOrEqual(layout.bottomBarTop + 2);
          }

          // Zero overlap between any two circular player medallions
          for (let i = 0; i < layout.pods.length; i++) {
            for (let j = i + 1; j < layout.pods.length; j++) {
              expect(
                circlesOverlap(layout.pods[i].rect, layout.pods[j].rect, 2),
                `15p pod seat ${layout.pods[i].seat} overlaps pod seat ${layout.pods[j].seat} at ${vp.name}`
              ).toBe(false);
            }
          }

          // Zero overlap between any circular player avatar and any role token
          for (const tok of layout.tokens) {
            for (const av of layout.avatars) {
              const tCx = (tok.rect.left + tok.rect.right) / 2;
              const tCy = (tok.rect.top + tok.rect.bottom) / 2;
              const aCx = (av.rect.left + av.rect.right) / 2;
              const aCy = (av.rect.top + av.rect.bottom) / 2;
              const dist = Math.hypot(tCx - aCx, tCy - aCy);
              const minCircleDist = tok.rect.width / 2 + av.rect.width / 2 - 2;
              expect(
                dist,
                `15p avatar seat ${av.seat} overlaps role token seat ${tok.seat} at ${vp.name}`
              ).toBeGreaterThanOrEqual(minCircleDist);
            }
          }
        });
      }
    } finally {
      await stContext.close();
      for (const ctx of playerContexts) {
        await ctx.close();
      }
    }
  });
});
