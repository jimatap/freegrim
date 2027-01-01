import { expect, test } from '@playwright/test';
import {
  clickStorytellerMenu,
  E2E_SCRIPT,
  ensureAdminScriptUploaded,
  forbidNativeDialogs,
  signInAsAdmin,
} from './helpers';

const VIEWPORTS = [
  { name: 'Desktop 1280x800', width: 1280, height: 800, expectCollapsed: false },
  { name: 'iPad Landscape 1024x768', width: 1024, height: 768, expectCollapsed: true },
] as const;

test.describe('Co-Storytelling (Up to 4 STs, Shared Night Sheet, Sanctum, Broadcast Messaging)', () => {
  test('4 Storytellers shrink cleanly and do not crowd Desktop or iPad viewports', async ({ browser }) => {
    const st1Context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const co1Context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const co2Context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const co3Context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const p1Context = await browser.newContext({ viewport: { width: 1280, height: 800 } });

    const st1Page = await st1Context.newPage();
    const co1Page = await co1Context.newPage();
    const co2Page = await co2Context.newPage();
    const co3Page = await co3Context.newPage();
    const p1Page = await p1Context.newPage();

    for (const p of [st1Page, co1Page, co2Page, co3Page, p1Page]) {
      forbidNativeDialogs(p);
    }

    try {
      await signInAsAdmin(st1Page);
      await ensureAdminScriptUploaded(st1Page);
      await st1Page.getByPlaceholder('Friday Night Lanterns').fill('Four ST Table');
      await st1Page.getByRole('button', { name: /Open Grimoire/i }).click();
      await expect(st1Page.getByText(E2E_SCRIPT.name, { exact: true })).toBeVisible();

      const roomCode = (
        await st1Page.locator('header').getByTitle(/Copy direct invite link/i).innerText()
      ).trim();

      // Add 6 open seats around the Town Circle (stepper keeps the Table menu open)
      await st1Page.locator('header').getByRole('button', { name: /^Table$/i }).click();
      const addSeatBtn = st1Page.locator('header .nav-popover').getByRole('button', { name: /^Add open seat$/i });
      for (let i = 0; i < 6; i++) {
        await addSeatBtn.click();
      }
      await st1Page.keyboard.press('Escape');

      // Join 1 seated player
      await p1Page.goto('/join');
      await p1Page.getByPlaceholder('K7M9QP').fill(roomCode);
      await p1Page.getByPlaceholder(/Clara/i).fill('Clara');
      await p1Page.getByRole('button', { name: /Join Table/i }).click();
      await expect(p1Page.getByText('Four ST Table')).toBeVisible();
      await p1Page.getByTestId('take-seat-btn').click();
      await expect(p1Page.getByTestId('player-pod').first()).toBeVisible();

      // Join 3 spectators and promote all 3 to Co-Storytellers (4 STs total)
      const coSpecs = [
        { page: co1Page, name: 'Elena' },
        { page: co2Page, name: 'Marcus' },
        { page: co3Page, name: 'Soren' },
      ];
      for (const spec of coSpecs) {
        await spec.page.goto('/join');
        await spec.page.getByPlaceholder('K7M9QP').fill(roomCode);
        await spec.page.getByPlaceholder(/Clara/i).fill(spec.name);
        await spec.page.getByRole('button', { name: /Join Table/i }).click();
        await expect(spec.page.getByText('Four ST Table')).toBeVisible();
      }

      // Promote each spectator to Co-Storyteller from the Spectator Box popover
      for (const spec of coSpecs) {
        await st1Page.locator('header').getByTitle(/manage spectator Grimoire access/i).click();
        const specRow = st1Page
          .locator('header')
          .locator('div', { hasText: spec.name })
          .filter({ has: st1Page.getByRole('button', { name: /^ST$/i }) })
          .last();
        await specRow.getByRole('button', { name: /^ST$/i }).click();
        await expect(spec.page.getByRole('button', { name: /Go to Night/i })).toBeVisible();
      }

      // Verify StorytellerCard displays 4 Storytellers on both player & ST views
      const p1StCard = p1Page.getByTestId('storyteller-card').last();
      await expect(p1StCard).toHaveAttribute('data-st-count', '4');
      await expect(p1StCard.getByTestId('storyteller-tile')).toHaveCount(4);

      for (const vp of VIEWPORTS) {
        await test.step(`Verify 4-ST card shrinks and does not crowd ${vp.name}`, async () => {
          await p1Page.setViewportSize({ width: vp.width, height: vp.height });
          await p1Page.waitForTimeout(180);

          // 1. No horizontal overflow
          const overflow = await p1Page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth
          );
          expect(overflow, `Horizontal overflow at ${vp.name}`).toBeLessThanOrEqual(4);

          // 2. Storyteller card stays compact (on <=1180px collapses to active speaker until tapped)
          if (vp.expectCollapsed) {
            await expect(p1StCard).toHaveAttribute('data-st-collapsed', 'true');
            const collapsedBox = await p1StCard.boundingBox();
            expect(collapsedBox, `Collapsed ST card box at ${vp.name}`).not.toBeNull();
            expect(collapsedBox!.width, `Collapsed 4-ST card width at ${vp.name}`).toBeLessThanOrEqual(190);
            expect(collapsedBox!.height, `Collapsed 4-ST card height at ${vp.name}`).toBeLessThanOrEqual(150);

            // Collapsed card must NOT overlap any player pod on iPad Landscape
            const pods = p1Page.getByTestId('player-pod');
            const podCount = await pods.count();
            for (let i = 0; i < podCount; i++) {
              const podBox = await pods.nth(i).boundingBox();
              expect(podBox).not.toBeNull();
              const overlapsPod =
                collapsedBox!.x < podBox!.x + podBox!.width - 2 &&
                collapsedBox!.x + collapsedBox!.width > podBox!.x + 2 &&
                collapsedBox!.y < podBox!.y + podBox!.height - 2 &&
                collapsedBox!.y + collapsedBox!.height > podBox!.y + 2;
              expect(overlapsPod, `Collapsed 4-ST card overlaps player pod ${i} at ${vp.name}`).toBe(false);
            }

            // Tapping expands to all 4 Storytellers, and tapping Compact collapses back
            await p1StCard.getByTestId('st-expand-toggle').click();
            await expect(p1StCard).toHaveAttribute('data-st-collapsed', 'false');
            await expect(p1StCard.getByTestId('storyteller-tile')).toHaveCount(4);
            await p1StCard.getByTestId('st-collapse-toggle').click();
            await expect(p1StCard).toHaveAttribute('data-st-collapsed', 'true');
          } else {
            await expect(p1StCard).toHaveAttribute('data-st-collapsed', 'false');
            await expect(p1StCard.getByTestId('storyteller-tile')).toHaveCount(4);
          }

          const cardBox = await p1StCard.boundingBox();
          expect(cardBox, `ST card box at ${vp.name}`).not.toBeNull();
          expect(cardBox!.width, `4-ST card width at ${vp.name}`).toBeLessThanOrEqual(290);
          expect(cardBox!.height, `4-ST card height at ${vp.name}`).toBeLessThanOrEqual(285);

          // 3. Center Day/Pregame pill and script name remain unobstructed
          const dayPill = p1Page.getByText(/^(Pregame|Day \d+)$/).first();
          const dayBox = await dayPill.boundingBox();
          expect(dayBox, `Day pill box at ${vp.name}`).not.toBeNull();

          const overlapsCenter =
            cardBox!.x < dayBox!.x + dayBox!.width &&
            cardBox!.x + cardBox!.width > dayBox!.x &&
            cardBox!.y < dayBox!.y + dayBox!.height &&
            cardBox!.y + cardBox!.height > dayBox!.y;
          expect(overlapsCenter, `4-ST card overlaps center pill at ${vp.name}`).toBe(false);

          // 4. All player pods stay within viewport bounds
          const pods = p1Page.getByTestId('player-pod');
          const podCount = await pods.count();
          expect(podCount).toBeGreaterThanOrEqual(6);
          for (let i = 0; i < podCount; i++) {
            const box = await pods.nth(i).boundingBox();
            expect(box).not.toBeNull();
            expect(box!.x, `Pod ${i} left edge at ${vp.name}`).toBeGreaterThanOrEqual(-4);
            expect(box!.x + box!.width, `Pod ${i} right edge at ${vp.name}`).toBeLessThanOrEqual(vp.width + 4);
          }
        });
      }
    } finally {
      await st1Context.close();
      await co1Context.close();
      await co2Context.close();
      await co3Context.close();
      await p1Context.close();
    }
  });

  test('shared Night Order checkmarks, conversation record across STs, and ST broadcast + individual whispers', async ({
    browser,
  }) => {
    const st1Context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const co1Context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const p1Context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const p2Context = await browser.newContext({ viewport: { width: 1280, height: 800 } });

    const st1Page = await st1Context.newPage();
    const co1Page = await co1Context.newPage();
    const p1Page = await p1Context.newPage();
    const p2Page = await p2Context.newPage();

    for (const p of [st1Page, co1Page, p1Page, p2Page]) {
      forbidNativeDialogs(p);
    }

    try {
      await signInAsAdmin(st1Page);
      await ensureAdminScriptUploaded(st1Page);
      await st1Page.getByPlaceholder('Friday Night Lanterns').fill('Shared Night Table');
      await st1Page.getByRole('button', { name: /Open Grimoire/i }).click();
      await expect(st1Page.getByText(E2E_SCRIPT.name, { exact: true })).toBeVisible();

      const roomCode = (
        await st1Page.locator('header').getByTitle(/Copy direct invite link/i).innerText()
      ).trim();

      // Add 2 seats (stepper keeps the Table menu open)
      await st1Page.locator('header').getByRole('button', { name: /^Table$/i }).click();
      const addSeatBtn = st1Page.locator('header .nav-popover').getByRole('button', { name: /^Add open seat$/i });
      for (let i = 0; i < 2; i++) {
        await addSeatBtn.click();
      }
      await st1Page.keyboard.press('Escape');

      // Join Alice & Bob and sit them down
      for (const [page, name] of [
        [p1Page, 'Alice'],
        [p2Page, 'Bob'],
      ] as const) {
        await page.goto('/join');
        await page.getByPlaceholder('K7M9QP').fill(roomCode);
        await page.getByPlaceholder(/Clara/i).fill(name);
        await page.getByRole('button', { name: /Join Table/i }).click();
        await expect(page.getByText('Shared Night Table')).toBeVisible();
        await page.getByTestId('take-seat-btn').click();
      }

      // Join Elena and promote her to Co-Storyteller
      await co1Page.goto('/join');
      await co1Page.getByPlaceholder('K7M9QP').fill(roomCode);
      await co1Page.getByPlaceholder(/Clara/i).fill('Elena');
      await co1Page.getByRole('button', { name: /Join Table/i }).click();
      await expect(co1Page.getByText('Shared Night Table')).toBeVisible();

      await st1Page.locator('header').getByTitle(/manage spectator Grimoire access/i).click();
      await st1Page.locator('header').getByRole('button', { name: /^ST$/i }).first().click();
      await expect(co1Page.getByRole('button', { name: /Go to Night/i })).toBeVisible();

      // 1. Test Broadcast "Msg STs" whisper from Alice -> Elena replies -> Alice & ST1 both see it
      const p1StCard = p1Page.getByTestId('storyteller-card').last();
      await p1StCard.getByRole('button', { name: /Msg STs/i }).click();
      await p1Page.getByPlaceholder(/Message all Storytellers/i).fill('Broadcast question to all STs');
      await p1Page.getByPlaceholder(/Message all Storytellers/i).press('Enter');

      // Co-ST Elena opens Whispers and sees the broadcast thread, then replies
      await co1Page.locator('.wt-binder-tab-right', { hasText: 'Chat' }).click();
      await co1Page.getByTestId('chat-tab-private').click();
      await co1Page.getByRole('button', { name: /Alice & Storytellers/i }).click();
      await expect(co1Page.getByText('Broadcast question to all STs', { exact: true })).toBeVisible();
      await co1Page.getByPlaceholder(/Reply to Alice \(visible to all STs\)/i).fill('Elena replying to broadcast');
      await co1Page.getByPlaceholder(/Reply to Alice \(visible to all STs\)/i).press('Enter');
      await expect(p1Page.getByText('Elena replying to broadcast', { exact: true })).toBeVisible();

      // 2. Switch to Night and verify Storyteller Sanctum is visible to STs at Night, hidden from Alice
      await st1Page.getByRole('button', { name: /Go to Night/i }).click();
      await expect(st1Page.getByText(/Night 1/i).first()).toBeVisible();

      await st1Page.locator('.wt-binder-tab-left').filter({ hasText: /Voice|Chat/ }).click();
      await expect(st1Page.getByRole('button', { name: /Storyteller Sanctum/i })).toBeVisible();

      await p1Page.locator('.wt-binder-tab-left').filter({ hasText: /Voice|Chat/ }).click();
      await expect(p1Page.getByRole('button', { name: /Storyteller Sanctum/i })).toHaveCount(0);

      // 3. Shared Night Order Sheet: ST1 sends a prompt to Alice and checks step; Co-ST sees it live
      await clickStorytellerMenu(st1Page, 'Game', /Night Order/i);
      await clickStorytellerMenu(co1Page, 'Game', /Night Order/i);

      // Switch ST1 to Ask Player -> Yes/No and send to Alice
      await st1Page.getByRole('button', { name: /Ask Player/i }).click();
      await st1Page.getByRole('button', { name: /Ask Yes\/No/i }).click();
      await st1Page.getByRole('button', { name: /Send Prompt to/i }).click();
      await st1Page.getByRole('button', { name: /^Check$/i }).click();

      // Co-ST sees "Uncheck" (synced checkmark!) and the sent prompt in Night Conversation Record
      await expect(co1Page.getByRole('button', { name: /^Uncheck$/i })).toBeVisible();
      await expect(co1Page.getByTestId('night-player-conversation')).toBeVisible();

      // Alice answers Yes to the night prompt
      await expect(p1Page.getByRole('button', { name: /^Yes$/i })).toBeVisible();
      await p1Page.getByRole('button', { name: /^Yes$/i }).click();

      // Both ST1 and Co-ST see Alice's response in the Night Log even after switching roles
      await st1Page.getByTestId('night-log-toggle').click();
      await expect(st1Page.getByTestId('night-conversation-log')).toContainText('replied:');
      await expect(st1Page.getByTestId('night-conversation-log')).toContainText('Yes');

      await co1Page.getByTestId('night-log-toggle').click();
      await expect(co1Page.getByTestId('night-conversation-log')).toContainText('Yes');
    } finally {
      await st1Context.close();
      await co1Context.close();
      await p1Context.close();
      await p2Context.close();
    }
  });
});
