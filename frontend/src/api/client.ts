import type { AdminOverview, AdminUser, GameState, MembershipTier, NameplateStyleId, NameplateThemeId, PersonalStats, PointerPreference, Role, Script, ScriptSummary, SpeakingColorId, StatsTimeRange, TableThemeId, TableVisibility, TokenArtStyle, UserSession, ViewAsMode, WaxSealColorId } from '../types/game';

const TOKEN_KEY = 'wt_auth_token';
export const MAX_SCRIPT_BYTES = 512 * 1024; // 512 KB (matches backend scripts.MaxScriptBytes)

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface CFPublishedTrack {
  trackName: string;
  kind: 'audio' | 'video';
  mid?: string;
}

export interface CFPeerInfo {
  identity: string;
  name: string;
  hidden?: boolean;
  sessionId: string;
  micEnabled: boolean;
  camEnabled: boolean;
  tracks: CFPublishedTrack[];
  updatedAt: number;
}

export interface CFTracksResponse {
  requiresImmediateRenegotiation?: boolean;
  sessionDescription?: { type: string; sdp: string };
  tracks?: {
    trackName?: string;
    mid?: string;
    sessionId?: string;
    errorCode?: string;
    errorDescription?: string;
  }[];
}

export interface PublicAppConfig {
  appName: string;
  baseProjectName: string;
  sourceUrl: string;
  copyrightHolder: string;
  license: string;
  version: string;
  patreonEnabled: boolean;
  patreonCampaignUrl: string;
  showHostedPages: boolean;
  contactFormUrl: string;
  umamiWebsiteId: string;
  umamiScriptUrl: string;
  selfHostedAllUnlocked: boolean;
  voiceConfigured?: boolean;
  voiceProviders?: {
    livekit: boolean;
    cloudflare: boolean;
  };
}

export const api = {
  health: () => apiFetch<{ status: string; database: boolean }>('/api/health'),
  config: () => apiFetch<PublicAppConfig>('/api/config'),

  register: async (email: string, password: string, displayName: string, pttKey?: string) => {
    const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, displayName, pttKey: pttKey || 'KeyV' }),
    });
    setStoredToken(res.token);
    return res;
  },

  login: async (email: string, password: string) => {
    const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.token);
    return res;
  },

  guest: async (displayName: string) => {
    const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/guest', {
      method: 'POST',
      body: JSON.stringify({ displayName }),
    });
    setStoredToken(res.token);
    return res;
  },

  me: () => apiFetch<{ user: UserSession }>('/api/auth/me'),

  setViewAs: async (viewAs: ViewAsMode) => {
    const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/view-as', {
      method: 'POST',
      body: JSON.stringify({ viewAs }),
    });
    setStoredToken(res.token);
    return res;
  },

  myStats: (range: StatsTimeRange = 'all') => {
    const params = new URLSearchParams({
      range,
      tzOffset: String(new Date().getTimezoneOffset()),
    });
    return apiFetch<PersonalStats>(`/api/auth/me/stats?${params.toString()}`);
  },

  updateProfile: async (payload: {
    displayName?: string;
    pronouns?: string;
    pttKey?: string;
    nominationPointer?: string;
    pointerPreference?: PointerPreference;
    tableTheme?: TableThemeId;
    tokenArtStyle?: TokenArtStyle;
    avatarUrl?: string;
    waxSealColor?: WaxSealColorId;
    speakingColor?: SpeakingColorId;
    nameplateTheme?: NameplateThemeId;
    nameplateStyle?: NameplateStyleId;
    tableVisibility?: TableVisibility;
    keybinds?: Record<string, string>;
    roleAliases?: Record<string, string>;
    compactScriptDrawer?: boolean;
  }) => {
    const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    setStoredToken(res.token);
    return res;
  },

  uploadAvatar: async (file: Blob, filename = 'avatar.webp'): Promise<{ avatarUrl: string }> => {
    const token = getStoredToken();
    const formData = new FormData();
    formData.append('file', file, filename);
    const res = await fetch('/api/auth/me/avatar', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    if (!res.ok) {
      throw new Error(data.error || `Upload failed (${res.status})`);
    }
    return data as { avatarUrl: string };
  },

  verifyEmail: (token: string) =>
    apiFetch<{ verified: boolean }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  resendVerification: () =>
    apiFetch<{ sent?: boolean; alreadyVerified?: boolean }>('/api/auth/resend-verification', {
      method: 'POST',
    }),

  getInviteInfo: (token: string) =>
    apiFetch<{ email: string; displayName: string; gratisTier: MembershipTier }>(
      `/api/auth/invite/${encodeURIComponent(token)}`
    ),

  acceptInvite: async (
    token: string,
    displayName: string,
    password: string,
    pronouns?: string,
    pttKey?: string
  ) => {
    const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/accept-invite', {
      method: 'POST',
      body: JSON.stringify({
        token,
        displayName,
        password,
        pronouns: pronouns?.trim() || '',
        pttKey: pttKey || 'KeyV',
      }),
    });
    setStoredToken(res.token);
    return res;
  },

  patreonInfo: () => apiFetch<{ configured: boolean; campaignUrl: string }>('/api/auth/patreon/info'),

  authProviders: () =>
    apiFetch<{
      discord: boolean;
      google: boolean;
      patreon: boolean;
      twitch: boolean;
      apple: boolean;
      magicLink: boolean;
    }>('/api/auth/providers'),

  completeOAuthSignup: async (pendingToken: string, displayName: string, pronouns?: string) => {
    const res = await apiFetch<{ token: string; user: UserSession }>('/api/auth/oauth/complete', {
      method: 'POST',
      body: JSON.stringify({ pendingToken, displayName, pronouns: pronouns?.trim() || '' }),
    });
    setStoredToken(res.token);
    return res;
  },

  requestMagicLink: (email: string) =>
    apiFetch<{ sent: boolean; devMode?: boolean }>('/api/auth/magic-link/request', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  verifyMagicLink: async (token: string) => {
    const res = await apiFetch<
      | { mode: 'signed_in'; token: string; user: UserSession }
      | { mode: 'needs_onboarding'; provider: string; email: string; pendingToken: string }
    >('/api/auth/magic-link/verify', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
    if (res.mode === 'signed_in') {
      setStoredToken(res.token);
    }
    return res;
  },

  patreonLink: () => apiFetch<{ url: string }>('/api/auth/patreon/link'),

  patreonRefresh: () =>
    apiFetch<{ user: UserSession }>('/api/auth/patreon/refresh', {
      method: 'POST',
    }),

  patreonUnlink: () =>
    apiFetch<{ user: UserSession }>('/api/auth/patreon/unlink', {
      method: 'POST',
    }),

  listScripts: () => apiFetch<{ scripts: ScriptSummary[] }>('/api/scripts'),

  getScript: (id: string) => apiFetch<{ script: Script }>(`/api/scripts/${encodeURIComponent(id)}`),

  uploadScript: (rawJson: string) =>
    apiFetch<{ script: Script; saved: boolean }>('/api/scripts/upload', {
      method: 'POST',
      body: rawJson,
    }),

  loadScriptFromUrl: (url: string) =>
    apiFetch<{ script: Script; saved: boolean }>('/api/scripts/from-url', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),

  scriptForgeStatus: () =>
    apiFetch<{ configured: boolean; model: string; allowed: boolean }>('/api/scripts/forge-status'),

  scriptForgeChat: (payload: {
    messages: { role: 'user' | 'assistant'; content: string }[];
    script?: Script;
  }) =>
    apiFetch<{ reply: string; script?: Script; model: string }>('/api/scripts/forge-chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  scriptForgeImport: (payload: {
    source: string;
    filename?: string;
    notes?: string;
  }) =>
    apiFetch<{ reply: string; script?: Script; model: string }>('/api/scripts/forge-import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteScript: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/scripts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  adminOverview: () => apiFetch<AdminOverview>('/api/admin/overview'),

  adminListUsers: () => apiFetch<{ users: AdminUser[] }>('/api/admin/users'),

  adminCreateUser: (payload: {
    email: string;
    password?: string;
    displayName?: string;
    role: 'player' | 'storyteller' | 'admin';
    planTier?: 'free' | 'storyteller_pro';
    gratisTier?: MembershipTier;
  }) =>
    apiFetch<{ user: AdminUser; inviteUrl?: string; emailSent?: boolean }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminResendInvite: (id: string) =>
    apiFetch<{ inviteUrl: string; emailSent: boolean }>(
      `/api/admin/users/${encodeURIComponent(id)}/resend-invite`,
      { method: 'POST' }
    ),

  adminUpdateUser: (
    id: string,
    payload: {
      displayName?: string;
      role?: 'player' | 'storyteller' | 'admin';
      planTier?: 'free' | 'storyteller_pro';
      gratisTier?: MembershipTier;
      password?: string;
    }
  ) =>
    apiFetch<{ user: AdminUser }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  adminDeleteUser: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createGame: (payload: {
    name?: string;
    scriptId?: string;
    script?: Script;
    hostName?: string;
    secretKnock?: string;
    secretKnockScope?: 'players' | 'all';
  }) =>
    apiFetch<{ code: string; hostId: string; state: GameState }>('/api/games', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getGame: (code: string, knock?: string, spectator?: boolean) => {
    const params = new URLSearchParams();
    if (knock?.trim()) params.set('knock', knock.trim());
    if (spectator) params.set('spectator', 'true');
    const qs = params.toString();
    return apiFetch<{
      state: GameState;
      hasSecretKnock?: boolean;
      secretKnockScope?: 'players' | 'all' | '';
      knockValid?: boolean;
    }>(`/api/games/${encodeURIComponent(code)}${qs ? `?${qs}` : ''}`);
  },

  listCustomCharacters: () => apiFetch<{ characters: Role[] }>('/api/custom-characters'),

  saveCustomCharacter: (role: Role, overwrite: boolean) =>
    apiFetch<{ character: Role }>('/api/custom-characters', {
      method: 'POST',
      body: JSON.stringify({ role, overwrite }),
    }),

  deleteCustomCharacter: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/custom-characters/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getVoiceToken: (payload: {
    gameCode: string;
    room: string;
    identity: string;
    name: string;
    spectator?: boolean;
  }) =>
    apiFetch<{
      configured: boolean;
      url?: string;
      token?: string;
      room?: string;
      hidden?: boolean;
      error?: string;
    }>('/api/voice/token', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cfCreateSession: (payload: {
    gameCode: string;
    room: string;
    name: string;
    spectator?: boolean;
  }) =>
    apiFetch<{
      configured: boolean;
      sessionId?: string;
      room?: string;
      hidden?: boolean;
      iceServers?: RTCIceServer[];
      peers?: CFPeerInfo[];
      error?: string;
    }>('/api/voice/cf/session', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cfGetPeers: (gameCode: string, room: string) =>
    apiFetch<{ peers: CFPeerInfo[] }>(
      `/api/voice/cf/peers?gameCode=${encodeURIComponent(gameCode)}&room=${encodeURIComponent(room)}`
    ),

  cfPushTracks: (payload: {
    gameCode: string;
    room: string;
    sessionId: string;
    sessionDescription?: { type: string; sdp: string };
    tracks: { location: 'local'; trackName: string; mid?: string; kind?: 'audio' | 'video' }[];
    micEnabled?: boolean;
    camEnabled?: boolean;
  }) =>
    apiFetch<CFTracksResponse>('/api/voice/cf/tracks/push', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cfPullTracks: (payload: {
    gameCode: string;
    room: string;
    sessionId: string;
    tracks: { location: 'remote'; sessionId: string; trackName: string }[];
  }) =>
    apiFetch<CFTracksResponse>('/api/voice/cf/tracks/pull', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cfRenegotiate: (payload: {
    gameCode: string;
    room: string;
    sessionId: string;
    sessionDescription: { type: string; sdp: string };
  }) =>
    apiFetch<Record<string, unknown>>('/api/voice/cf/renegotiate', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  cfCloseTracks: (payload: {
    gameCode: string;
    room: string;
    sessionId: string;
    tracks: { mid: string; trackName?: string }[];
    sessionDescription?: { type: string; sdp: string };
    force?: boolean;
    micEnabled?: boolean;
    camEnabled?: boolean;
  }) =>
    apiFetch<CFTracksResponse>('/api/voice/cf/tracks/close', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cfUpdateState: (payload: {
    gameCode: string;
    room: string;
    sessionId: string;
    micEnabled?: boolean;
    camEnabled?: boolean;
  }) =>
    apiFetch<{ ok: boolean }>('/api/voice/cf/state', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cfLeaveSession: (payload: { gameCode: string; room: string; sessionId: string }) =>
    apiFetch<{ ok: boolean }>('/api/voice/cf/leave', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export function wsGameUrl(
  code: string,
  name: string,
  host: boolean,
  playerId?: string,
  pronouns?: string,
  spectator?: boolean,
  coHostToken?: string,
  secretKnock?: string
): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams();
  const token = getStoredToken();
  if (token) params.set('token', token);
  if (name) params.set('name', name);
  if (host) params.set('host', 'true');
  if (spectator && !host) params.set('spectator', 'true');
  if (coHostToken) params.set('cost', coHostToken);
  if (secretKnock?.trim()) params.set('knock', secretKnock.trim());
  if (playerId) params.set('playerId', playerId);
  if (pronouns) params.set('pronouns', pronouns);
  try {
    const npTheme = localStorage.getItem('wt_nameplate_theme');
    const npStyle = localStorage.getItem('wt_nameplate_style');
    const localAvatar = localStorage.getItem('wt_avatar_url');
    if (npTheme && npTheme !== 'none') params.set('nameplateTheme', npTheme);
    if (npStyle) params.set('nameplateStyle', npStyle);
    if (localAvatar && localAvatar.startsWith('/images/avatars/')) {
      params.set('avatarUrl', localAvatar);
    }
  } catch {
    // ignore storage errors
  }
  return `${proto}//${window.location.host}/ws/games/${encodeURIComponent(code)}?${params.toString()}`;
}
