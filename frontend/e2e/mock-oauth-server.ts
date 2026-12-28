import crypto from 'node:crypto';
import http from 'node:http';

export interface MockAppleProfile {
  sub: string;
  email?: string;
  emailVerified?: boolean;
}

export interface MockPatreonProfile {
  id: string;
  email?: string;
  isEmailVerified?: boolean;
  vanity?: string;
  patronStatus?: 'active_patron' | 'declined_patron' | 'former_patron' | 'none';
  tierIds?: string[];
  amountCents?: number;
}

export interface MockGoogleProfile {
  sub: string;
  email: string;
  emailVerified?: boolean;
}

export interface MockDiscordProfile {
  id: string;
  username: string;
  globalName?: string;
  email?: string;
  verified?: boolean;
}

export interface MockTwitchProfile {
  id: string;
  login: string;
  displayName?: string;
  email?: string;
}

export interface MockAuthConfig {
  error?: string;
  apple?: MockAppleProfile;
  patreon?: MockPatreonProfile;
  google?: MockGoogleProfile;
  discord?: MockDiscordProfile;
  twitch?: MockTwitchProfile;
}

export const E2E_PATREON_STORYTELLER_TIER_ID = 'tier_storyteller_e2e';
export const E2E_PATREON_PRO_TIER_ID = 'tier_inner_circle_e2e';
export const E2E_PATREON_WEBHOOK_SECRET = 'e2e-patreon-webhook-secret';
export const E2E_APPLE_CLIENT_ID = 'app.grimcircle.e2e.web';

function b64url(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj), 'utf-8').toString('base64url');
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function readBody(req: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf-8');
}

export function signPatreonWebhook(body: string, secret = E2E_PATREON_WEBHOOK_SECRET): string {
  return crypto.createHmac('md5', secret).update(body).digest('hex');
}

/**
 * Lightweight local HTTP server that speaks the real OAuth2 / OIDC / Apple form_post
 * protocols for Apple, Patreon, Google, Discord, and Twitch during Playwright E2E tests.
 */
export class MockOAuthServer {
  private server: http.Server;
  private nextConfig: MockAuthConfig = {};
  private codes = new Map<string, MockAuthConfig>();
  private tokens = new Map<string, MockAuthConfig>();
  private patreonById = new Map<string, MockPatreonProfile>();
  public lastAppleClientSecret = '';
  public lastAuthorizeQueries: Record<string, Record<string, string>> = {};

  constructor() {
    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });
  }

  setNextAuth(cfg: MockAuthConfig): void {
    this.nextConfig = cfg;
    if (cfg.patreon) {
      this.patreonById.set(cfg.patreon.id, { ...cfg.patreon });
    }
  }

  /**
   * Mutates a stored Patreon member's tier/status so /api/auth/patreon/refresh
   * returns the updated pledge without re-running the OAuth consent screen.
   */
  updatePatreonProfile(patreonId: string, patch: Partial<MockPatreonProfile>): void {
    const existing = this.patreonById.get(patreonId);
    if (!existing) {
      throw new Error(`No mock Patreon profile found for id=${patreonId}`);
    }
    this.patreonById.set(patreonId, { ...existing, ...patch });
  }

  async start(port = Number(process.env.E2E_MOCK_OAUTH_PORT || '18089')): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(port, '127.0.0.1', () => {
        this.server.off('error', reject);
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.server.close(() => resolve());
    });
  }

  private issueCode(cfg: MockAuthConfig): string {
    const code = `mock_code_${crypto.randomBytes(8).toString('hex')}`;
    this.codes.set(code, cfg);
    return code;
  }

  private issueToken(cfg: MockAuthConfig): string {
    const tok = `mock_tok_${crypto.randomBytes(8).toString('hex')}`;
    this.tokens.set(tok, cfg);
    return tok;
  }

  private getBearerConfig(req: http.IncomingMessage): MockAuthConfig | undefined {
    const auth = req.headers.authorization || '';
    const tok = auth.replace(/^Bearer\s+/i, '').trim();
    return this.tokens.get(tok);
  }

  private sendJson(res: http.ServerResponse, status: number, body: unknown): void {
    const payload = JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
    });
    res.end(payload);
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const path = url.pathname;
    const method = (req.method || 'GET').toUpperCase();

    // --- Authorize endpoints ---
    if (
      method === 'GET' &&
      (path === '/apple/auth/authorize' ||
        path === '/patreon/oauth2/authorize' ||
        path === '/google/o/oauth2/v2/auth' ||
        path === '/discord/api/oauth2/authorize' ||
        path === '/twitch/oauth2/authorize')
    ) {
      const provider = path.split('/')[1];
      const queryObj: Record<string, string> = {};
      url.searchParams.forEach((v, k) => {
        queryObj[k] = v;
      });
      this.lastAuthorizeQueries[provider] = queryObj;

      const redirectUri = url.searchParams.get('redirect_uri') || '';
      const state = url.searchParams.get('state') || '';
      const responseMode = url.searchParams.get('response_mode') || 'query';
      const cfg = { ...this.nextConfig };

      if (responseMode === 'form_post') {
        // Apple Sign-In uses HTTP POST (response_mode=form_post) to the callback URL.
        const fields = cfg.error
          ? `<input type="hidden" name="error" value="${escapeHtmlAttr(cfg.error)}" />
             <input type="hidden" name="state" value="${escapeHtmlAttr(state)}" />`
          : `<input type="hidden" name="code" value="${escapeHtmlAttr(this.issueCode(cfg))}" />
             <input type="hidden" name="state" value="${escapeHtmlAttr(state)}" />`;
        const html = `<!DOCTYPE html>
<html><body>
  <form id="apple-form" method="POST" action="${escapeHtmlAttr(redirectUri)}">
    ${fields}
  </form>
  <script>document.getElementById('apple-form').submit();</script>
</body></html>`;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      const target = new URL(redirectUri);
      target.searchParams.set('state', state);
      if (cfg.error) {
        target.searchParams.set('error', cfg.error);
      } else {
        target.searchParams.set('code', this.issueCode(cfg));
      }
      res.writeHead(302, { Location: target.toString() });
      res.end();
      return;
    }

    // --- Apple token exchange ---
    if (method === 'POST' && path === '/apple/auth/token') {
      const form = new URLSearchParams(await readBody(req));
      const code = form.get('code') || '';
      this.lastAppleClientSecret = form.get('client_secret') || '';
      const cfg = this.codes.get(code);
      if (!cfg?.apple || !this.lastAppleClientSecret) {
        this.sendJson(res, 400, { error: 'invalid_grant' });
        return;
      }
      const idToken = [
        b64url({ alg: 'RS256', kid: 'mock-apple-key' }),
        b64url({
          iss: 'https://appleid.apple.com',
          aud: E2E_APPLE_CLIENT_ID,
          sub: cfg.apple.sub,
          email: cfg.apple.email || '',
          email_verified: cfg.apple.emailVerified ?? true,
        }),
        'mock_signature',
      ].join('.');
      this.sendJson(res, 200, { access_token: this.issueToken(cfg), id_token: idToken });
      return;
    }

    // --- Patreon token + identity ---
    if (method === 'POST' && path === '/patreon/api/oauth2/token') {
      const form = new URLSearchParams(await readBody(req));
      const cfg = this.codes.get(form.get('code') || '');
      if (!cfg?.patreon) {
        this.sendJson(res, 400, { error: 'invalid_grant' });
        return;
      }
      this.sendJson(res, 200, { access_token: this.issueToken(cfg), token_type: 'Bearer' });
      return;
    }

    if (method === 'GET' && path === '/patreon/api/oauth2/v2/identity') {
      const cfg = this.getBearerConfig(req);
      if (!cfg?.patreon) {
        this.sendJson(res, 401, { error: 'unauthorized' });
        return;
      }
      const latest = this.patreonById.get(cfg.patreon.id) || cfg.patreon;
      const included =
        latest.patronStatus && latest.patronStatus !== 'none'
          ? [
              {
                type: 'member',
                id: `member_${latest.id}`,
                attributes: {
                  patron_status: latest.patronStatus,
                  currently_entitled_amount_cents: latest.amountCents ?? 0,
                },
                relationships: {
                  currently_entitled_tiers: {
                    data: (latest.tierIds || []).map((id) => ({ id, type: 'tier' })),
                  },
                },
              },
            ]
          : [];
      this.sendJson(res, 200, {
        data: {
          id: latest.id,
          type: 'user',
          attributes: {
            email: latest.email || '',
            is_email_verified: latest.isEmailVerified ?? true,
            vanity: latest.vanity || '',
          },
        },
        included,
      });
      return;
    }

    // --- Google token + userinfo ---
    if (method === 'POST' && path === '/google/token') {
      const form = new URLSearchParams(await readBody(req));
      const cfg = this.codes.get(form.get('code') || '');
      if (!cfg?.google) {
        this.sendJson(res, 400, { error: 'invalid_grant' });
        return;
      }
      this.sendJson(res, 200, { access_token: this.issueToken(cfg), token_type: 'Bearer' });
      return;
    }

    if (method === 'GET' && path === '/google/v1/userinfo') {
      const cfg = this.getBearerConfig(req);
      if (!cfg?.google) {
        this.sendJson(res, 401, { error: 'unauthorized' });
        return;
      }
      this.sendJson(res, 200, {
        sub: cfg.google.sub,
        email: cfg.google.email,
        email_verified: cfg.google.emailVerified ?? true,
      });
      return;
    }

    // --- Discord token + user ---
    if (method === 'POST' && path === '/discord/api/oauth2/token') {
      const form = new URLSearchParams(await readBody(req));
      const cfg = this.codes.get(form.get('code') || '');
      if (!cfg?.discord) {
        this.sendJson(res, 400, { error: 'invalid_grant' });
        return;
      }
      this.sendJson(res, 200, { access_token: this.issueToken(cfg), token_type: 'Bearer' });
      return;
    }

    if (method === 'GET' && path === '/discord/api/users/@me') {
      const cfg = this.getBearerConfig(req);
      if (!cfg?.discord) {
        this.sendJson(res, 401, { error: 'unauthorized' });
        return;
      }
      this.sendJson(res, 200, {
        id: cfg.discord.id,
        username: cfg.discord.username,
        global_name: cfg.discord.globalName || '',
        email: cfg.discord.email || '',
        verified: cfg.discord.verified ?? true,
      });
      return;
    }

    // --- Twitch token + user ---
    if (method === 'POST' && path === '/twitch/oauth2/token') {
      const form = new URLSearchParams(await readBody(req));
      const cfg = this.codes.get(form.get('code') || '');
      if (!cfg?.twitch) {
        this.sendJson(res, 400, { error: 'invalid_grant' });
        return;
      }
      this.sendJson(res, 200, { access_token: this.issueToken(cfg), token_type: 'Bearer' });
      return;
    }

    if (method === 'GET' && path === '/twitch/helix/users') {
      const cfg = this.getBearerConfig(req);
      if (!cfg?.twitch) {
        this.sendJson(res, 401, { error: 'unauthorized' });
        return;
      }
      this.sendJson(res, 200, {
        data: [
          {
            id: cfg.twitch.id,
            login: cfg.twitch.login,
            display_name: cfg.twitch.displayName || cfg.twitch.login,
            email: cfg.twitch.email || '',
          },
        ],
      });
      return;
    }

    this.sendJson(res, 404, { error: `unhandled mock oauth route: ${method} ${path}` });
  }
}
