import { defineConfig, devices } from '@playwright/test';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const backendDir = path.join(repoRoot, 'backend');
const frontendDist = path.join(repoRoot, 'frontend', 'dist');

const PORT = process.env.E2E_PORT || '18080';
const BASE_URL = process.env.E2E_BASE_URL || `http://127.0.0.1:${PORT}`;
const MOCK_OAUTH_PORT = process.env.E2E_MOCK_OAUTH_PORT || '18089';
const MOCK_OAUTH_BASE_URL = `http://127.0.0.1:${MOCK_OAUTH_PORT}`;

// Ephemeral ECDSA P-256 key so Apple Sign-In's ES256 client_secret generation runs for real in E2E.
const { privateKey: e2eApplePrivateKey } = crypto.generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `go build -o /tmp/grimcircle-e2e . && /tmp/grimcircle-e2e`,
        cwd: backendDir,
        url: `${BASE_URL}/api/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
        env: {
          PORT,
          STATIC_DIR: frontendDist,
          FRONTEND_URL: BASE_URL,
          CORS_ORIGIN: BASE_URL,
          SHOW_HOSTED_PAGES: 'true',
          RESEND_API_KEY: 'disabled',
          LIVEKIT_URL: '',
          LIVEKIT_API_KEY: '',
          LIVEKIT_API_SECRET: '',
          CF_REALTIME_APP_ID: '',
          CF_REALTIME_API_TOKEN: '',
          CF_TURN_KEY_ID: '',
          CF_TURN_API_TOKEN: '',
          ADMIN_EMAIL: 'e2e-admin@grimcircle.test',
          ADMIN_PASSWORD: 'E2eAdminPass123!',
          ADMIN_NAME: 'E2E Storyteller',
          OAUTH_MOCK_BASE_URL: MOCK_OAUTH_BASE_URL,
          APPLE_CLIENT_ID: 'app.grimcircle.e2e.web',
          APPLE_TEAM_ID: 'E2ETEAM123',
          APPLE_KEY_ID: 'E2EKEY1234',
          APPLE_PRIVATE_KEY: e2eApplePrivateKey.replace(/\n/g, '\\n'),
          APPLE_REDIRECT_URI: `${BASE_URL}/api/auth/oauth/apple/callback`,
          PATREON_CLIENT_ID: 'e2e-patreon-client',
          PATREON_CLIENT_SECRET: 'e2e-patreon-secret',
          PATREON_REDIRECT_URI: `${BASE_URL}/api/auth/patreon/callback`,
          PATREON_STORYTELLER_TIER_ID: 'tier_storyteller_e2e',
          PATREON_PRO_TIER_ID: 'tier_inner_circle_e2e',
          PATREON_WEBHOOK_SECRET: 'e2e-patreon-webhook-secret',
          PATREON_CAMPAIGN_URL: 'https://www.patreon.com/grimcircle',
          GOOGLE_CLIENT_ID: 'e2e-google-client',
          GOOGLE_CLIENT_SECRET: 'e2e-google-secret',
          GOOGLE_REDIRECT_URI: `${BASE_URL}/api/auth/oauth/google/callback`,
          DISCORD_CLIENT_ID: 'e2e-discord-client',
          DISCORD_CLIENT_SECRET: 'e2e-discord-secret',
          DISCORD_REDIRECT_URI: `${BASE_URL}/api/auth/oauth/discord/callback`,
          TWITCH_CLIENT_ID: 'e2e-twitch-client',
          TWITCH_CLIENT_SECRET: 'e2e-twitch-secret',
          TWITCH_REDIRECT_URI: `${BASE_URL}/api/auth/oauth/twitch/callback`,
        },
      },
});
