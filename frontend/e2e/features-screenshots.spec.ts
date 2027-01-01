import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clickStorytellerMenu, forbidNativeDialogs, signInAsAdmin } from './helpers';
import { parseScriptJson } from '../src/utils/parlorspec';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = path.join(__dirname, 'fixtures', 'turnip_hollow.json');
const publicImagesDir = path.resolve(__dirname, '..', 'public', 'images');
const publicFeaturesDir = path.resolve(__dirname, '..', 'public', 'features');
const distFeaturesDir = path.resolve(__dirname, '..', 'dist', 'features');

const ARTWORK_BY_NAME: Record<string, string> = {
  'Arthur Vance': 'raven_seal',
  Evelyn: 'fox_lantern',
  Alden: 'owl_keys',
  Maren: 'black_cat_glass',
  Theo: 'badger_watchman',
  Elias: 'squirrel_scroll',
  Nadia: 'hound_alchemist',
  Bram: 'wolf_tavern',
  Sora: 'hourglass_seal',
  Wren: 'crow_magnifier',
  Gideon: 'stag_mist',
  Iris: 'tuxedo_cat_cloak',
  Callum: 'plague_herbalist',
  Freya: 'hare_bell',
  Dorian: 'tarot_stranger',
  Tessa: 'toad_vial',
  Clara: 'tuxedo_cat_cloak',
  Rowan: 'tarot_stranger',
};

const SHADOW_SHOWCASE_SCRIPT = {
  id: 'showcase_shadow_court',
  name: 'Shadow Court',
  author: 'GrimCircle Showcase',
  difficulty: 'Intermediate',
  accentColor: '#82a9ec',
  roles: [
    { id: 'sh_dreamer', name: 'Moon Dreamer', team: 'citizen', ability: 'Each night, choose a player: learn 1 good and 1 evil role, 1 of which is true.', firstNight: 12, otherNight: 14, reminders: ['Dreamt'], iconKey: 'moon' },
    { id: 'sh_oracle', name: 'Night Oracle', team: 'citizen', ability: 'Each night*, learn how many dead players are evil.', firstNight: 0, otherNight: 18, reminders: ['Foreseen'], iconKey: 'crystal_orb' },
    { id: 'sh_scribe', name: 'Crypt Scribe', team: 'citizen', ability: 'Each night*, learn if a Fiend voted today.', firstNight: 0, otherNight: 20, reminders: ['Voted'], iconKey: 'scroll' },
    { id: 'sh_seeker', name: 'Glass Seeker', team: 'citizen', ability: 'Each night, choose 2 players: learn if either is a Fiend.', firstNight: 13, otherNight: 16, reminders: ['Herring'], iconKey: 'magnifier' },
    { id: 'sh_alchemist', name: 'Mist Alchemist', team: 'citizen', ability: 'You start knowing the distance to the nearest Evil pair.', firstNight: 15, otherNight: 0, reminders: ['Measured'], iconKey: 'flask' },
    { id: 'sh_keeper', name: 'Hourglass Keeper', team: 'citizen', ability: 'Each night*, learn if an Accomplice nominated today.', firstNight: 0, otherNight: 19, reminders: ['Timed'], iconKey: 'hourglass' },
    { id: 'sh_mirror', name: 'Mirror Walker', team: 'citizen', ability: 'Once per game at night, learn 2 statements, 1 true and 1 false.', firstNight: 0, otherNight: 21, reminders: ['Reflected'], iconKey: 'mirror' },
    { id: 'sh_owl', name: 'Watchful Owl', team: 'citizen', ability: 'Each night, learn if either neighbor woke tonight.', firstNight: 16, otherNight: 17, reminders: ['Watched'], iconKey: 'owl' },
    { id: 'sh_outcast', name: 'Veiled Outcast', team: 'stranger', ability: 'If you claim to be a Stranger, you might be executed.', firstNight: 0, otherNight: 0, reminders: ['Mad'], iconKey: 'moth' },
    { id: 'sh_vial', name: 'Bitter Vial', team: 'stranger', ability: 'When you die, choose a living player: if evil, your team loses.', firstNight: 0, otherNight: 0, reminders: ['Chosen'], iconKey: 'vial' },
    { id: 'sh_hexer', name: 'Hex Weaver', team: 'accomplice', ability: 'Each night, choose a player and a good role: they are mad they are that role.', firstNight: 8, otherNight: 8, reminders: ['Hexed'], iconKey: 'eye' },
    { id: 'sh_serpent', name: 'Ash Serpent', team: 'accomplice', ability: 'Each night, choose a player: their vote counts negatively tomorrow.', firstNight: 9, otherNight: 9, reminders: ['Bitten'], iconKey: 'serpent' },
    { id: 'sh_wraith', name: 'Hollow Wraith', team: 'fiend', ability: 'Each night*, choose a player: they die.', firstNight: 0, otherNight: 24, reminders: ['Slain'], iconKey: 'bat' },
  ],
};

async function loadAvatarDataUrls(
  nameMap: Record<string, string>
): Promise<Record<string, string>> {
  const uniqueKeys = Array.from(new Set(Object.values(nameMap)));
  const keyToDataUrl = new Map<string, string>();
  await Promise.all(
    uniqueKeys.map(async (key) => {
      const buf = await fs.readFile(path.join(publicImagesDir, 'avatars', `${key}.webp`));
      keyToDataUrl.set(key, `data:image/webp;base64,${buf.toString('base64')}`);
    })
  );
  const resolved: Record<string, string> = {};
  for (const [name, key] of Object.entries(nameMap)) {
    const url = keyToDataUrl.get(key);
    if (url) resolved[name] = url;
  }
  return resolved;
}

async function publishScreenshot(
  page: import('@playwright/test').Page,
  filename: string,
  clip?: { x: number; y: number; width: number; height: number }
) {
  const pubTarget = path.join(publicFeaturesDir, filename);
  await page.screenshot({ path: pubTarget, clip, animations: 'allow' });
  // Mirror into dist/features when dist/ exists so /features immediately serves fresh captures.
  try {
    await fs.mkdir(distFeaturesDir, { recursive: true });
    await fs.copyFile(pubTarget, path.join(distFeaturesDir, filename));
  } catch {
    // dist/ may not exist before first build
  }
}

test.describe('Features Showcase Screenshots & /features Page', () => {
  test('generates live app screenshots using Turnip Hollow fixture and verifies the Features page', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    await fs.mkdir(publicFeaturesDir, { recursive: true });
    const rawScript = await fs.readFile(fixturePath, 'utf-8');
    const showcaseScript = parseScriptJson(JSON.parse(rawScript));
    if (!showcaseScript) {
      throw new Error('Failed to parse turnip_hollow.json fixture');
    }

    const stContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p1Context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p2Context = await browser.newContext({ viewport: { width: 1440, height: 900 } });

    const stPage = await stContext.newPage();
    const p1Page = await p1Context.newPage();
    const p2Page = await p2Context.newPage();

    for (const p of [stPage, p1Page, p2Page]) {
      forbidNativeDialogs(p);
    }

    try {
      // 1. Storyteller signs in, sets an atmospheric Storyteller name ("Arthur Vance"), configures
      //    Executioner Axe pointer & Etched Woodcut art, uploads Turnip Hollow, opens table
      await signInAsAdmin(stPage);

      await stPage.locator('header').getByTitle(/Edit your display name and pronouns/i).click();
      const prefsModal = stPage.locator('.modal-panel');
      await prefsModal.locator('input.input').nth(0).fill('Arthur Vance');
      await prefsModal.locator('input.input').nth(1).fill('he/him');
      await prefsModal.getByRole('tab', { name: /Appearance/i }).click();
      await prefsModal.getByRole('button', { name: /Axe & Mace/i }).click();
      await prefsModal.getByRole('button', { name: /Etched Woodcut/i }).click();
      await prefsModal.getByRole('button', { name: /Save Changes/i }).click();
      await expect(prefsModal).toBeHidden();

      const existingScriptBtn = stPage.getByRole('button', { name: new RegExp(showcaseScript.name) });
      if (await existingScriptBtn.isVisible().catch(() => false)) {
        await existingScriptBtn.click();
      } else {
        const fileInput = stPage.locator('input[type="file"][accept*=".json"]');
        await fileInput.setInputFiles(fixturePath);
        await expect(stPage.getByRole('button', { name: new RegExp(showcaseScript.name) })).toBeVisible();
      }

      await stPage.getByPlaceholder('Friday Night Lanterns').fill('Turnip Hollow Candlelight');
      await stPage.getByRole('button', { name: /Open Grimoire/i }).click();
      await expect(stPage.getByText('Turnip Hollow Candlelight')).toBeVisible();

      const roomCode = (
        await stPage.locator('header').getByTitle(/Copy direct invite link/i).innerText()
      ).trim();

      // 2. Two signed-in players join with Pride nameplate outlines (Evelyn: Trans Flag card outline,
      //    Alden: Classic Rainbow card outline) + Storyteller adds 6 demo seats for an 8-player Town Circle
      const uniqueSuffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
      const joinSignedInPlayer = async (
        page: typeof p1Page,
        name: string,
        pronouns: string,
        emailPrefix: string,
        nameplateTheme: string,
        nameplateStyle: string
      ) => {
        await page.goto('/join');
        const regRes = await page.request.post('/api/auth/register', {
          data: {
            email: `${emailPrefix}_${uniqueSuffix}@grimcircle.test`,
            password: 'ShowcasePassword123!',
            displayName: name,
            pttKey: 'KeyV',
          },
        });
        expect(regRes.ok()).toBeTruthy();
        const regBody = (await regRes.json()) as { token: string };
        const profRes = await page.request.patch('/api/auth/me', {
          headers: { Authorization: `Bearer ${regBody.token}` },
          data: {
            displayName: name,
            pronouns,
            pttKey: 'KeyV',
            nameplateTheme,
            nameplateStyle,
          },
        });
        expect(profRes.ok()).toBeTruthy();
        const profBody = (await profRes.json()) as { token?: string };
        const finalToken = profBody.token || regBody.token;
        await page.evaluate(
          ({ token, p }) => {
            localStorage.setItem('wt_auth_token', token);
            localStorage.setItem('wt_pronouns', p);
          },
          { token: finalToken, p: pronouns }
        );
        await page.reload();
        await page.getByPlaceholder('K7M9QP').fill(roomCode);
        await page.getByRole('button', { name: /Join Table/i }).click();
        await expect(page.getByText('Turnip Hollow Candlelight')).toBeVisible();
        await page.getByTestId('take-seat-btn').click();
      };

      // Open 2 empty seats so Evelyn and Alden can take seats in the circle
      await stPage.locator('header').getByRole('button', { name: /^Table$/i }).click();
      const addOpenSeatBtn = stPage.getByRole('button', { name: 'Add open seat' });
      await expect(addOpenSeatBtn).toBeVisible();
      await addOpenSeatBtn.click();
      await addOpenSeatBtn.click();
      await stPage.keyboard.press('Escape');

      await joinSignedInPlayer(p1Page, 'Evelyn', 'she/her', 'e2e_evelyn', 'trans', 'pod');
      await joinSignedInPlayer(p2Page, 'Alden', 'he/him', 'e2e_alden', 'rainbow', 'pod');

      await clickStorytellerMenu(stPage, 'Table', /Add \+3 Demo Players/i);
      await clickStorytellerMenu(stPage, 'Table', /Add \+3 Demo Players/i);
      await expect(stPage.getByText('8 living · 8 seated')).toBeVisible();

      // Deal roles from Lanterns of Turnip Hollow
      await clickStorytellerMenu(stPage, 'Game', /Deal Random Roles/i);

      // Inspect Alden: add a visual reminder token from the Script reminder picker
      const seatModal = stPage.getByTestId('st-seat-modal');
      await stPage.getByRole('button', { name: /\bAlden\b/ }).first().click();
      await expect(seatModal).toBeVisible();
      await seatModal.getByRole('button', { name: /Reminders/i }).click();
      const spoiledToken = seatModal.getByRole('button', { name: /Spoiled Broth/i }).first();
      if (await spoiledToken.isVisible().catch(() => false)) {
        await spoiledToken.click();
      }
      await stPage.keyboard.press('Escape');
      await expect(seatModal).toBeHidden();
      // Mark one of the demo seats dead so the charcoal shroud & ghost-vote seal show on the Grimoire
      await stPage.locator('button.wt-seat-btn').nth(4).click();
      await expect(seatModal).toBeVisible();
      await seatModal.getByRole('button', { name: /Mark Dead/i }).click();
      await stPage.keyboard.press('Escape');
      await expect(seatModal).toBeHidden();
      await expect(stPage.getByText('7 living · 8 seated')).toBeVisible();

      const artworkAvatars = await loadAvatarDataUrls(ARTWORK_BY_NAME);

      const applyShowcaseAvatars = async (
        targetPage: typeof stPage,
        avatarsByName: Record<string, string>
      ) => {
        await targetPage.evaluate(
          ({ map }) => {
            const names = Object.keys(map).sort((a, b) => b.length - a.length);

            const injectPortrait = (container: HTMLElement, src: string, alt: string) => {
              // Remove any previously injected showcase portrait and raw initial text nodes
              container.querySelectorAll('[data-showcase-avatar]').forEach((el) => el.remove());
              for (const node of Array.from(container.childNodes)) {
                if (node.nodeType === Node.TEXT_NODE && (node.textContent || '').trim()) {
                  node.textContent = '';
                }
              }
              container.style.paddingBottom = '0';
              const img = document.createElement('img');
              img.setAttribute('data-showcase-avatar', 'true');
              img.src = src;
              img.alt = alt;
              img.draggable = false;
              img.style.width = '100%';
              img.style.height = '100%';
              img.style.objectFit = 'cover';
              img.style.display = 'block';
              container.insertBefore(img, container.firstChild);
            };

            const pods = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="player-pod"]'));
            for (const pod of pods) {
              const text = pod.innerText || '';
              const matchedName = names.find((n) => text.includes(n));
              if (!matchedName) continue;
              const avatar = pod.querySelector<HTMLElement>('[data-testid="player-avatar"]');
              if (avatar) {
                injectPortrait(avatar, map[matchedName], matchedName);
              }
            }

            // Storyteller card circular avatar (Arthur Vance)
            const stSrc = map['Arthur Vance'];
            if (stSrc) {
              const stMedallions = Array.from(
                document.querySelectorAll<HTMLElement>('div.display-title[data-speaking]')
              ).filter((el) => !el.closest('[data-testid="player-pod"]'));
              for (const el of stMedallions) {
                injectPortrait(el, stSrc, 'Arthur Vance');
              }
            }
          },
          { map: avatarsByName }
        );
      };

      // Helper to highlight selected players as actively speaking with lit-up portraits for the showcase
      const applySpeakingHighlight = async (
        targetPage: typeof stPage,
        speakers: Array<{ name: string; hex: string; bright: string; rgb: string }>
      ) => {
        await targetPage.evaluate((list) => {
          const pods = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-testid="player-pod"]'));
          for (const pod of pods) {
            const text = pod.innerText || '';
            const match = list.find((s) => text.includes(s.name));
            if (!match) continue;
            const avatar = pod.querySelector<HTMLElement>('[data-testid="player-avatar"]');
            if (avatar) {
              avatar.dataset.speaking = 'true';
              avatar.classList.add('wt-portrait-speaking');
              avatar.style.setProperty('--speaking-rgb', match.rgb);
              avatar.style.borderColor = match.bright;
              avatar.style.boxShadow = `0 0 0 3px rgba(${match.rgb}, 0.92), 0 0 20px rgba(${match.rgb}, 0.8), 0 0 34px rgba(${match.rgb}, 0.4)`;
              // Add speaking indicator dot on the portrait wrapper if not already present
              const wrapper = avatar.parentElement;
              if (wrapper && !wrapper.querySelector('[data-showcase-voice-dot]')) {
                const dot = document.createElement('span');
                dot.setAttribute('data-showcase-voice-dot', 'true');
                dot.style.position = 'absolute';
                dot.style.bottom = '2px';
                dot.style.right = '2px';
                dot.style.width = '10px';
                dot.style.height = '10px';
                dot.style.borderRadius = '999px';
                dot.style.background = match.hex;
                dot.style.border = '1.5px solid #18120e';
                wrapper.appendChild(dot);
              }
            }
            // If this pod does not already have a pride gradient outline, light up its pod border too
            if (!pod.classList.contains('wt-nameplate-shimmer-border')) {
              pod.style.borderColor = match.hex;
              pod.style.boxShadow = `0 0 16px rgba(${match.rgb}, 0.5), 0 4px 12px rgba(0, 0, 0, 0.65)`;
            }
          }
        }, speakers);
      };

      const showcaseSpeakers = [
        { name: 'Evelyn', hex: '#e8b95c', bright: '#f5d286', rgb: '232, 185, 92' },
        { name: 'Maren', hex: '#6ea8e8', bright: '#95c4f7', rgb: '110, 168, 232' },
        { name: 'Bram', hex: '#82c78e', bright: '#a4dba9', rgb: '130, 199, 142' },
      ];

      const resetWorkspaceScroll = async (targetPage: typeof stPage) => {
        await targetPage.evaluate(() => {
          window.scrollTo(0, 0);
          document.querySelectorAll<HTMLElement>('.wt-workspace, main').forEach((el) => {
            el.scrollLeft = 0;
            el.scrollTop = 0;
          });
        });
      };

      // Unpin the right drawer and clear focus so the Town Circle sits unobstructed dead-center
      const unpinBtn = stPage.locator('button[title*="Unpin drawer"]');
      if (await unpinBtn.isVisible().catch(() => false)) {
        await unpinBtn.click();
      }
      await stPage.locator('body').click({ position: { x: 200, y: 200 } });
      await stPage.mouse.move(200, 200);
      await resetWorkspaceScroll(stPage);
      await applyShowcaseAvatars(stPage, artworkAvatars);
      await applySpeakingHighlight(stPage, showcaseSpeakers);
      await stPage.waitForTimeout(450);

      // SCREENSHOT 1: Storyteller Grimoire & Town Circle (IP-safe player artwork)
      await publishScreenshot(stPage, 'grimoire-circle.png');

      // SCREENSHOT 3: Live Nomination, Executioner Axe Pointer & Cast Votes
      await stPage.getByRole('button', { name: /\bAlden\b/ }).first().click();
      await expect(seatModal).toBeVisible();
      await seatModal.getByRole('button', { name: /Nominate Alden/i }).click();
      await expect(stPage.locator('.wt-vote-clock')).toBeVisible();
      if (await unpinBtn.isVisible().catch(() => false)) {
        await unpinBtn.click();
      }

      // Evelyn votes via Spacebar
      await p1Page.locator('body').click({ position: { x: 10, y: 10 } });
      await p1Page.keyboard.press('Space');
      await expect(stPage.locator('.wt-vote-clock').getByText(/1 \/ \d+ needed/)).toBeVisible();

      await stPage.locator('body').click({ position: { x: 200, y: 200 } });
      await stPage.mouse.move(200, 200);
      await resetWorkspaceScroll(stPage);
      await applyShowcaseAvatars(stPage, artworkAvatars);
      await stPage.waitForTimeout(550);
      await publishScreenshot(stPage, 'vote-clock.png');

      // Close nomination
      await stPage.locator('.wt-vote-clock').getByRole('button', { name: /Close/i }).click();
      await expect(stPage.locator('.wt-vote-clock')).toBeHidden();

      // SCREENSHOT 4: Secret Player View (Evelyn sees her own role, speculative role guesses on neighbors & Whisper with Alden)
      const markPlayerGuess = async (seatName: string, roleName: string) => {
        await p1Page.getByRole('button', { name: new RegExp(`\\b${seatName}\\b`) }).first().click();
        const guessModal = p1Page.locator('.modal-panel');
        await expect(guessModal).toBeVisible();
        await guessModal.getByRole('button', { name: new RegExp(roleName, 'i') }).first().click();
        await expect(guessModal).toBeHidden();
      };
      await markPlayerGuess('Alden', 'Candle Sniffer');
      await markPlayerGuess('Maren', 'Bog Cartographer');
      await markPlayerGuess('Bram', 'Hollow Wolf');
      await markPlayerGuess('Theo', 'Soup Saboteur');

      await p1Page.locator('header').getByRole('button', { name: /Pin Script/i }).click();
      await p1Page.locator('.wt-binder-tab-right', { hasText: 'Chat' }).click();
      await p1Page.getByTestId('chat-tab-private').click();
      await p1Page.locator('aside').locator('button[title^="Whisper"][title*="Alden"]').first().click();
      const whisperInput = p1Page.getByPlaceholder(/Whisper privately to Alden/i);
      await whisperInput.fill('My lantern flickered near the hollow. Do you trust the Night Baker?');
      await whisperInput.press('Enter');
      await expect(p1Page.getByText(/My lantern flickered/i)).toBeVisible();
      await applyShowcaseAvatars(p1Page, artworkAvatars);
      await applySpeakingHighlight(p1Page, showcaseSpeakers);
      await p1Page.waitForTimeout(250);
      await publishScreenshot(p1Page, 'player-view.png');

      // SCREENSHOT 5: Night Phase + Guided Night Sheet Modal
      await stPage.locator('header').getByRole('button', { name: /Go to Night/i }).click();
      await expect(stPage.locator('.wt-workspace.is-night')).toBeVisible();
      await applyShowcaseAvatars(stPage, artworkAvatars);
      await clickStorytellerMenu(stPage, 'Game', /Night Order/i);
      const nightModal = stPage.locator('.modal-panel');
      await expect(nightModal.getByText(/Guided Night Sheet/i)).toBeVisible();
      const toggleInPlay = nightModal.getByRole('button', { name: /In Play Only/i });
      if (await toggleInPlay.isVisible().catch(() => false)) {
        await toggleInPlay.click();
      }
      await nightModal.getByPlaceholder(/Message or number/i).fill('You learn 1 neighbor is Evil tonight.');
      await stPage.waitForTimeout(250);
      await publishScreenshot(stPage, 'night-sheet.png');

      // Close Night Sheet & return to Day before capturing Hearth & Shadow and Streaming Workspace showcases
      await stPage.locator('.modal-backdrop').click({ position: { x: 20, y: 20 } });
      await expect(nightModal).toBeHidden();
      await stPage.locator('header').getByRole('button', { name: /Dawn/i }).click();
      await expect(stPage.locator('.wt-workspace.is-night')).toBeHidden();

      // SCREENSHOT 5B: Hearth & Shadow Mode (two simultaneous scripts with companion mini-tokens & switcher)
      await clickStorytellerMenu(stPage, 'Table', /ST Preferences/i);
      const hsCheckbox = stPage.locator('.modal-panel input[type="checkbox"]').first();
      await hsCheckbox.click();
      await expect(hsCheckbox).toBeChecked();
      await stPage.locator('.modal-panel').getByRole('button', { name: /Load Shadow Script/i }).click();
      const shadowFileInput = stPage.locator('.modal-panel input[type="file"][accept*=".json"]');
      await shadowFileInput.setInputFiles({
        name: 'shadow_court.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(SHADOW_SHOWCASE_SCRIPT), 'utf-8'),
      });
      await expect(stPage.locator('.modal-panel')).toHaveCount(0);

      const hsSwitcher = stPage.locator('[data-testid="hearth-shadow-switcher"]');
      await expect(hsSwitcher).toBeVisible();
      await hsSwitcher.getByRole('button', { name: /Shadow/i }).click();
      await clickStorytellerMenu(stPage, 'Game', /Deal Random \(Shadow\)/i);

      if (await unpinBtn.isVisible().catch(() => false)) {
        await unpinBtn.click();
      }
      await resetWorkspaceScroll(stPage);
      await applyShowcaseAvatars(stPage, artworkAvatars);
      await applySpeakingHighlight(stPage, showcaseSpeakers);
      const companionBadges = stPage.locator('[data-testid="hearth-shadow-companion-badge"]');
      await expect(companionBadges).toHaveCount(8);
      await companionBadges.nth(1).hover();
      await expect(stPage.getByText(/Hearth \(Alive\)/i)).toBeVisible();
      await stPage.waitForTimeout(300);
      await publishScreenshot(stPage, 'hearth-shadow.png');

      // Turn off Hearth & Shadow Mode cleanly
      await clickStorytellerMenu(stPage, 'Table', /ST Preferences/i);
      await stPage.locator('.modal-panel input[type="checkbox"]').first().click();
      await expect(stPage.getByText(/Turn Off Hearth & Shadow Mode\?/i)).toBeVisible();
      await stPage.getByRole('button', { name: /End & Clear Shadow/i }).click();
      await expect(hsSwitcher).toHaveCount(0);

      // SCREENSHOT 5C: Streaming Safety (Secret Knock stream-guard popover + BRB badge) & Undocked Floating Panel with GrimPeek
      await p2Page.locator('header').getByRole('button', { name: /^BRB$/i }).click();
      await expect(p2Page.locator('header').getByRole('button', { name: /^Back$/i })).toBeVisible();

      await clickStorytellerMenu(stPage, 'Game', /Secret Knock/i);
      const knockModal = stPage.getByTestId('secret-knock-modal');
      await expect(knockModal).toBeVisible();
      await knockModal.locator('input.input').fill('lantern-hollow-7');
      await knockModal.getByRole('button', { name: /^Save$/i }).click();
      await expect(knockModal).toBeHidden();

      // Pin Script drawer, close Table menu, undock Script into a floating window with GrimPeek, then unpin the right drawer
      await clickStorytellerMenu(stPage, 'Table', /Pin Script/i);
      await stPage.keyboard.press('Escape');
      await stPage.getByTestId('undock-right-sheet').click();
      if (await unpinBtn.isVisible().catch(() => false)) {
        await unpinBtn.click();
      }

      // Position the floating Script Reference window neatly under the Storyteller card on the left so
      // its GrimPeek header, the Town Circle, and the top-right Secret Knock popover are all unobstructed
      const floatingScript = stPage.getByTestId('floating-panel-right:sheet');
      await expect(floatingScript).toBeVisible();
      const floatBox = await floatingScript.boundingBox();
      if (floatBox) {
        const dragStartX = floatBox.x + 70;
        const dragStartY = floatBox.y + 18;
        await stPage.mouse.move(dragStartX, dragStartY);
        await stPage.mouse.down();
        await stPage.mouse.move(124, 285, { steps: 10 });
        await stPage.mouse.up();
      }

      // Open the Secret Knock stream-guard reveal popover (does not expose the passcode on screen)
      await stPage.getByTestId('toggle-secret-knock-popover-btn').click();
      await expect(stPage.getByTestId('secret-knock-reveal-popover')).toBeVisible();

      await resetWorkspaceScroll(stPage);
      await applyShowcaseAvatars(stPage, artworkAvatars);
      await applySpeakingHighlight(stPage, [
        { name: 'Evelyn', hex: '#e8b95c', bright: '#f5d286', rgb: '232, 185, 92' },
        { name: 'Maren', hex: '#6ea8e8', bright: '#95c4f7', rgb: '110, 168, 232' },
      ]);
      await stPage.waitForTimeout(300);
      await publishScreenshot(stPage, 'streaming-workspace.png');

      // Clean up streaming safety & floating panel before Personalization shots
      await stPage.getByTestId('toggle-secret-knock-popover-btn').click();
      await stPage.getByTestId('floating-panel-dock-right:sheet').click();
      await expect(floatingScript).toBeHidden();
      await clickStorytellerMenu(stPage, 'Game', /Secret Knock/i);
      await expect(knockModal).toBeVisible();
      await knockModal.getByRole('button', { name: /Disable Knock/i }).click();
      await expect(knockModal).toBeHidden();
      await p2Page.locator('header').getByRole('button', { name: /^Back$/i }).click();

      // SCREENSHOT 7 (Personalization 1): Cropped cascade of 3 Pride & Heritage nameplate selectors + live previews
      await stPage.getByRole('button', { name: /^Preferences$/i }).click();
      const appearanceModal = stPage.locator('.modal-panel');
      await expect(appearanceModal).toBeVisible();
      await appearanceModal.getByRole('tab', { name: /Appearance/i }).click();
      await appearanceModal.getByRole('button', { name: /Parchment & Wax/i }).click();

      const prideVariants = [
        { label: /Trans Flag/i, style: /Full Pod/i, glow: /Lantern Blue/i },
        { label: /Classic Rainbow/i, style: /Halo Pill/i, glow: /Amethyst/i },
        { label: /Progress Pride/i, style: /Top Bar/i, glow: /Sage Moss/i },
      ];
      const prideCrops: string[] = [];

      // Hide sibling sections below Nameplate Outline and below the Seat & Nameplate preview during the crop so nothing bleeds into the bottom edge.
      await appearanceModal.evaluate((modal) => {
        const preview = modal.querySelector<HTMLElement>('.prefs-appearance-preview');
        if (preview) {
          for (let i = 2; i < preview.children.length; i++) {
            (preview.children[i] as HTMLElement).style.visibility = 'hidden';
          }
        }
        const buttons = Array.from(modal.querySelectorAll('button'));
        const defaultBtn = buttons.find((b) => b.textContent?.trim() === 'Default');
        const nameplateBlock = defaultBtn?.parentElement?.parentElement as HTMLElement | null;
        let next = nameplateBlock?.nextElementSibling as HTMLElement | null;
        while (next) {
          next.style.visibility = 'hidden';
          next = next.nextElementSibling as HTMLElement | null;
        }
      });

      for (const variant of prideVariants) {
        const glowBtn = appearanceModal.getByRole('button', { name: variant.glow });
        await glowBtn.scrollIntoViewIfNeeded();
        await glowBtn.click();
        const optBtn = appearanceModal.getByRole('button', { name: variant.label });
        await optBtn.scrollIntoViewIfNeeded();
        await optBtn.click();
        const styleBtn = appearanceModal.getByRole('button', { name: variant.style });
        await styleBtn.scrollIntoViewIfNeeded();
        await styleBtn.click();
        await stPage.waitForTimeout(220);

        // Align the Nameplate Outline section with the sticky Live Preview header so the crop starts cleanly at Nameplate Outline + LIVE PREVIEW with no extra section above.
        await appearanceModal.evaluate((modal) => {
          const buttons = Array.from(modal.querySelectorAll('button'));
          const defaultBtn = buttons.find((b) => b.textContent?.trim() === 'Default');
          const nameplateBlock = defaultBtn?.parentElement?.parentElement as HTMLElement | null;
          const preview = modal.querySelector<HTMLElement>('.prefs-appearance-preview');
          const previewHeader = preview?.children[0] as HTMLElement | undefined;
          if (!nameplateBlock) return;
          nameplateBlock.scrollIntoView({ block: 'start', behavior: 'instant' });
          if (previewHeader) {
            const diff = nameplateBlock.getBoundingClientRect().top - previewHeader.getBoundingClientRect().top;
            // Find the scrollable ancestor of nameplateBlock and adjust by diff so both headers align horizontally.
            let scroller: HTMLElement | null = nameplateBlock.parentElement;
            while (scroller && scroller !== modal.parentElement) {
              const style = window.getComputedStyle(scroller);
              if (/(auto|scroll)/.test(style.overflowY) && scroller.scrollHeight > scroller.clientHeight) {
                scroller.scrollTop += diff;
                break;
              }
              scroller = scroller.parentElement;
            }
          }
        });
        await stPage.waitForTimeout(100);

        const clip = await appearanceModal.evaluate((modal) => {
          const modalRect = modal.getBoundingClientRect();
          const preview = modal.querySelector<HTMLElement>('.prefs-appearance-preview');
          const previewHeader = preview?.children[0]?.getBoundingClientRect();
          const previewCard = preview?.children[1]?.getBoundingClientRect();
          const buttons = Array.from(modal.querySelectorAll('button'));
          const defaultBtn = buttons.find((b) => b.textContent?.trim() === 'Default');
          const nameplateBlock = defaultBtn?.parentElement?.parentElement?.getBoundingClientRect();
          if (!nameplateBlock || !previewCard) {
            return {
              x: Math.round(modalRect.x + 14),
              y: Math.round(modalRect.y + 135),
              width: Math.round(modalRect.width - 28),
              height: 330,
            };
          }
          const pad = 16;
          const topCandidates = [nameplateBlock.y, previewCard.y];
          if (previewHeader) topCandidates.push(previewHeader.y);
          const x = Math.max(Math.round(modalRect.x + 8), Math.round(nameplateBlock.x - pad));
          const y = Math.max(Math.round(modalRect.y + 8), Math.round(Math.min(...topCandidates) - pad));
          const right = Math.min(Math.round(modalRect.right - 8), Math.round(Math.max(nameplateBlock.right, previewCard.right) + pad));
          const bottom = Math.min(Math.round(modalRect.bottom - 8), Math.round(Math.max(nameplateBlock.bottom, previewCard.bottom) + pad));
          return { x, y, width: right - x, height: bottom - y };
        });

        const buf = await stPage.screenshot({ clip, animations: 'allow' });
        prideCrops.push(`data:image/png;base64,${buf.toString('base64')}`);
      }

      // Restore hidden sections
      await appearanceModal.evaluate((modal) => {
        const preview = modal.querySelector<HTMLElement>('.prefs-appearance-preview');
        if (preview) {
          for (let i = 2; i < preview.children.length; i++) {
            (preview.children[i] as HTMLElement).style.visibility = '';
          }
        }
        const buttons = Array.from(modal.querySelectorAll('button'));
        const defaultBtn = buttons.find((b) => b.textContent?.trim() === 'Default');
        const nameplateBlock = defaultBtn?.parentElement?.parentElement as HTMLElement | null;
        let next = nameplateBlock?.nextElementSibling as HTMLElement | null;
        while (next) {
          next.style.visibility = '';
          next = next.nextElementSibling as HTMLElement | null;
        }
      });

      const cascadePage = await stContext.newPage();
      await cascadePage.setViewportSize({ width: 1440, height: 900 });
      await cascadePage.setContent(`
        <!doctype html>
        <html>
          <head>
            <style>
              * { box-sizing: border-box; margin: 0; padding: 0; }
              html, body {
                width: 1440px;
                height: 900px;
                overflow: hidden;
                background:
                  radial-gradient(circle at 22% 20%, rgba(196, 152, 82, 0.14), transparent 46%),
                  radial-gradient(circle at 78% 82%, rgba(153, 38, 38, 0.16), transparent 50%),
                  radial-gradient(circle at 50% 50%, #241b15 0%, #120d0a 100%);
                position: relative;
              }
              .card {
                position: absolute;
                width: 940px;
                border-radius: 14px;
                overflow: hidden;
                border: 1.5px solid rgba(196, 152, 82, 0.65);
                background: #1b1410;
                box-shadow: 0 24px 54px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(0, 0, 0, 0.5);
              }
              .card img {
                display: block;
                width: 100%;
                height: auto;
              }
              .c1 { top: 34px; left: 48px; z-index: 1; }
              .c2 { top: 274px; left: 250px; z-index: 2; }
              .c3 { top: 514px; left: 452px; z-index: 3; }
            </style>
          </head>
          <body>
            <div class="card c1"><img src="${prideCrops[0]}" alt="Trans Flag Full Pod nameplate preview" /></div>
            <div class="card c2"><img src="${prideCrops[1]}" alt="Classic Rainbow Halo Pill nameplate preview" /></div>
            <div class="card c3"><img src="${prideCrops[2]}" alt="Progress Pride Top Bar nameplate preview" /></div>
          </body>
        </html>
      `);
      await cascadePage.waitForTimeout(150);
      await publishScreenshot(cascadePage, 'prefs-pride.png');
      await cascadePage.close();

      // SCREENSHOT 8 (Personalization 3): Preferences -> Shortcuts tab (tight 16:10 crop around the modal)
      await appearanceModal.getByRole('tab', { name: /Shortcuts/i }).click();
      await expect(appearanceModal.getByText(/Reset All Shortcuts/i)).toBeVisible();
      await stPage.waitForTimeout(250);
      const shortcutsClip = await appearanceModal.evaluate((modal) => {
        const r = modal.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const padY = 24;
        const height = Math.min(vh, Math.round(r.height + padY * 2));
        const width = Math.min(vw, Math.round(height * 1.6));
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const x = Math.max(0, Math.min(vw - width, Math.round(cx - width / 2)));
        const y = Math.max(0, Math.min(vh - height, Math.round(cy - height / 2)));
        return { x, y, width, height };
      });
      await publishScreenshot(stPage, 'prefs-shortcuts.png', shortcutsClip);

      // Switch Storyteller table theme to Velvet & Silver + Painted Emblem tokens for alternate theme showcase
      await appearanceModal.getByRole('tab', { name: /Appearance/i }).click();
      const velvetBtn = appearanceModal.getByRole('button', { name: /Velvet & Silver/i });
      await velvetBtn.scrollIntoViewIfNeeded();
      await velvetBtn.click();
      const paintedBtn = appearanceModal.getByRole('button', { name: /Painted Emblem/i });
      await paintedBtn.scrollIntoViewIfNeeded();
      await paintedBtn.click();
      await appearanceModal.getByRole('button', { name: /Save Changes/i }).click();
      await expect(appearanceModal).toBeHidden();

      // SCREENSHOT 9 (Personalization 2): Live Town Circle in Velvet & Silver theme with custom glows, outlines & player artwork
      await stPage.locator('body').click({ position: { x: 200, y: 200 } });
      await stPage.mouse.move(200, 200);
      await applyShowcaseAvatars(stPage, artworkAvatars);
      await applySpeakingHighlight(stPage, [
        { name: 'Evelyn', hex: '#b388eb', bright: '#d4b8fa', rgb: '179, 136, 235' },
        { name: 'Maren', hex: '#6ea8e8', bright: '#95c4f7', rgb: '110, 168, 232' },
        { name: 'Bram', hex: '#e88b9c', bright: '#f5b3bf', rgb: '232, 139, 156' },
      ]);
      await stPage.waitForTimeout(350);
      await publishScreenshot(stPage, 'prefs-themes.png');

      // Restore default Parchment & Wax theme & Etched Woodcut tokens before Spectator Box shot
      await stPage.getByRole('button', { name: /^Preferences$/i }).click();
      const restoreModal = stPage.locator('.modal-panel');
      await restoreModal.getByRole('tab', { name: /Appearance/i }).click();
      await restoreModal.getByRole('button', { name: /Parchment & Wax/i }).click();
      await restoreModal.getByRole('button', { name: /Etched Woodcut/i }).click();
      await restoreModal.getByRole('button', { name: /^Default$/i }).first().click();
      await restoreModal.getByRole('button', { name: /Save Changes/i }).click();
      await expect(restoreModal).toBeHidden();

      // SCREENSHOT 10 (Personalization 4): Spectator Box with a live spectator chatting with the Storyteller
      const specContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const specPage = await specContext.newPage();
      forbidNativeDialogs(specPage);
      try {
        await specPage.goto('/join');
        await specPage.getByPlaceholder('K7M9QP').fill(roomCode);
        await specPage.getByPlaceholder(/Clara/i).fill('Iris (Gallery)');
        await specPage.getByRole('button', { name: /Join Table/i }).click();
        await expect(specPage.getByText('Turnip Hollow Candlelight')).toBeVisible();

        // Spectator requests Grimoire access and Storyteller approves so Spectator Box chat unlocks
        await specPage.locator('header').getByRole('button', { name: /Request Grim/i }).click();
        const grimReqBanner = stPage.getByTestId('st-grim-request-banner');
        await expect(grimReqBanner).toBeVisible();
        await grimReqBanner.getByRole('button', { name: /^Approve$/i }).click();
        await expect(grimReqBanner).toBeHidden();

        // Storyteller ensures right drawer is pinned and opens Spectators tab
        if (!(await unpinBtn.isVisible().catch(() => false))) {
          await clickStorytellerMenu(stPage, 'Table', /Pin Script/i);
          await stPage.keyboard.press('Escape');
        }
        await stPage.getByTitle('Spectator Box').click();
        await expect(stPage.getByText(/Spectator Box \(1\)/i)).toBeVisible();

        // Spectator sends a message from the gallery and Storyteller replies
        await specPage.locator('header').getByRole('button', { name: /Pin Script/i }).click();
        await specPage.getByTitle('Spectator Box').click();
        const specInput = specPage.getByPlaceholder(/Message (unspoiled|spoiled) gallery/i);
        await specInput.fill('What a bluff from the Soup Saboteur! Is Evelyn buying it?');
        await specInput.press('Enter');
        await expect(stPage.getByText(/What a bluff from the Soup Saboteur/i)).toBeVisible();

        const stSpecInput = stPage.getByPlaceholder(/Message (unspoiled|spoiled) gallery/i);
        await stSpecInput.fill('Wait until you see what happens at dusk.');
        await stSpecInput.press('Enter');
        await expect(stPage.getByText(/Wait until you see what happens at dusk/i)).toBeVisible();

        // Open Table Ambience popover, enable Dusk & Dawn chime + Hearth Fire + Evening Rain, and shift it cleanly to the left of the pinned Spectator Box drawer
        await stPage.getByRole('button', { name: /Table Ambience/i }).click();
        await expect(stPage.getByText('Clocktower Bell')).toBeVisible();
        await stPage.evaluate(() => {
          const cards = Array.from(document.querySelectorAll<HTMLElement>('.card'));
          const ambienceCard = cards.find((el) => el.textContent?.includes('Clocktower Bell'));
          if (ambienceCard) {
            ambienceCard.style.right = '300px';
          }
        });

        // Toggle on Dusk & Dawn chime, Hearth Fire, and Evening Rain so the Table Ambience controls look active
        const duskDawnCheckbox = stPage.locator('.card', { hasText: 'Clocktower Bell' }).locator('input[type="checkbox"]');
        if (await duskDawnCheckbox.isVisible().catch(() => false)) {
          if (!(await duskDawnCheckbox.isChecked())) {
            await duskDawnCheckbox.click();
          }
        }
        const ambiencePopover = stPage.locator('.card', { hasText: 'Clocktower Bell' });
        const offButtons = ambiencePopover.getByRole('button', { name: /^Off$/i });
        const offCount = await offButtons.count();
        for (let i = 0; i < offCount; i++) {
          await ambiencePopover.getByRole('button', { name: /^Off$/i }).first().click();
        }

        await applyShowcaseAvatars(stPage, artworkAvatars);
        await applySpeakingHighlight(stPage, showcaseSpeakers);
        await stPage.waitForTimeout(300);

        // Tight 16:10 crop framing the Table Ambience popover and Spectator Box side by side with the candlelit circle edge
        await publishScreenshot(stPage, 'prefs-spectator.png', {
          x: 540,
          y: 0,
          width: 900,
          height: 562,
        });
      } finally {
        await specContext.close();
      }

      // SCREENSHOT 6: Script Editor with Engraved Icons & Script Forge Chat
      await stPage.route('**/api/scripts/forge-status', async (route) => {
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
      await stPage.route('**/api/scripts/forge-chat', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            reply:
              'I balanced the First Night order and paired the Hollow Wolf with the Soup Saboteur so good Citizens have rich competing clues.',
            script: showcaseScript,
            model: 'anthropic/claude-haiku-5.5',
          }),
        });
      });

      await stPage.goto('/editor');
      await expect(stPage.getByRole('heading', { name: /Script Editor/i })).toBeVisible();

      // Load Turnip Hollow into the editor via the Load -> Import .json menu
      await stPage.getByRole('button', { name: /^Load$/i }).click();
      await stPage.locator('input[type="file"][accept*=".json"]').setInputFiles(fixturePath);
      await expect(stPage.getByPlaceholder('Midnight Vigil')).toHaveValue(showcaseScript.name);

      // Select Hollow Wolf so the parchment wolf token & engraved icon grid look crisp
      await stPage.getByRole('button', { name: /Hollow Wolf/i }).click();

      // Show an active Script Forge exchange with a proposed script preview card
      await stPage.getByPlaceholder(/Ask Script Forge/i).fill(
        'Balance night order and icons for Lanterns of Turnip Hollow'
      );
      await stPage.getByRole('button', { name: 'Send message to Script Forge' }).click();
      await expect(stPage.getByText(/balanced the First Night order/i)).toBeVisible();
      await stPage.evaluate(() => window.scrollTo(0, 0));
      await stPage.waitForTimeout(250);
      await publishScreenshot(stPage, 'script-editor.png');

      // VERIFY /features PAGE LOADS ALL 7 SCREENSHOTS, BUILT-IN VIDEO SECTION, ALL 3 TOKEN ART STYLES & LIGHTBOX WORKS
      await stPage.goto('/features');
      await expect(stPage.getByRole('heading', { name: /Inside the Grimoire\./i })).toBeVisible();
      await expect(stPage.getByRole('heading', { name: /Run Two Simultaneous Scripts Around One Circle/i })).toBeVisible();
      await expect(stPage.getByRole('heading', { name: /Streaming-Safe Rooms, Secret Knocks & Floating Panels/i })).toBeVisible();
      await expect(stPage.getByRole('heading', { name: /Face-to-Face Video Chat, Right Around the Circle/i })).toBeVisible();
      await expect(stPage.getByRole('heading', { name: /Three Token Art Styles/i })).toBeVisible();
      await expect(stPage.locator('[data-token-art="woodcut"]').first()).toBeVisible();
      await expect(stPage.locator('[data-token-art="painted"]').first()).toBeVisible();
      await expect(stPage.locator('[data-token-art="engraved_svg"]').first()).toBeVisible();

      const imgs = stPage.locator('article img');
      await expect(imgs).toHaveCount(7);
      for (let i = 0; i < 7; i++) {
        const img = imgs.nth(i);
        await img.scrollIntoViewIfNeeded();
        await expect
          .poll(async () =>
            img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)
          )
          .toBe(true);
      }

      const personalImgs = stPage.locator('[data-personalization-card] img');
      await expect(personalImgs).toHaveCount(4);
      for (let i = 0; i < 4; i++) {
        const img = personalImgs.nth(i);
        await img.scrollIntoViewIfNeeded();
        await expect
          .poll(async () =>
            img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)
          )
          .toBe(true);
      }

      // Click first screenshot to verify themed lightbox opens and Escape closes it
      await imgs.first().click();
      await expect(stPage.locator('.modal-panel img')).toBeVisible();
      await stPage.keyboard.press('Escape');
      await expect(stPage.locator('.modal-panel')).toBeHidden();
    } finally {
      // Restore default admin display name so other E2E tests stay untouched
      try {
        const token = await stPage.evaluate(() => localStorage.getItem('wt_auth_token'));
        if (token) {
          await stPage.request.patch('/api/auth/me', {
            headers: { Authorization: `Bearer ${token}` },
            data: { displayName: 'E2E Storyteller', pronouns: '' },
          });
        }
      } catch {
        // ignore cleanup errors
      }
      await Promise.all([stContext.close(), p1Context.close(), p2Context.close()]);
    }
  });
});
