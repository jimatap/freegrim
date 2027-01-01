import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from './api/client';
import { ConfirmModal, type ConfirmConfig } from './components/ConfirmModal';
import { GlobalAuthModal } from './components/GlobalAuthModal';
import { ViewAsBanner } from './components/ViewAsBanner';
import { AppConfigProvider, useAppConfig, useAppConfigLoaded } from './config/appConfig';
import { applyTableTheme, applyWaxSealColor, resolveEffectiveTheme, resolveEffectiveWaxSealColor } from './themes';
import { applyTokenArtStyle, getTokenArtStyle } from './tokenArt';
import { applyMotionPreferences } from './avatarMotion';
import { extractAndStripSecretKnockFromUrl } from './utils/secretKnock';
import type { UserSession, ViewAsMode } from './types/game';

const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const BuildingScriptsPage = lazy(() =>
  import('./pages/BuildingScriptsPage').then((m) => ({ default: m.BuildingScriptsPage }))
);
const ContactPage = lazy(() => import('./pages/ContactPage').then((m) => ({ default: m.ContactPage })));
const FeaturesPage = lazy(() => import('./pages/FeaturesPage').then((m) => ({ default: m.FeaturesPage })));
const GamePage = lazy(() => import('./pages/GamePage').then((m) => ({ default: m.GamePage })));
const HomePage = lazy(() => import('./pages/HomePage').then((m) => ({ default: m.HomePage })));
const LegalPage = lazy(() => import('./pages/LegalPage').then((m) => ({ default: m.LegalPage })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const ScriptEditorPage = lazy(() =>
  import('./pages/ScriptEditorPage').then((m) => ({ default: m.ScriptEditorPage }))
);

const PageLoadingFallback: React.FC = () => (
  <div
    style={{
      minHeight: '100vh',
      display: 'grid',
      placeItems: 'center',
      color: 'var(--text-secondary)',
      fontFamily: 'var(--font-serif, Georgia, serif)',
      fontSize: '0.95rem',
      letterSpacing: '0.04em',
    }}
  >
    Lighting the candles...
  </div>
);

export interface ActiveGame {
  code: string;
  name: string;
  asHost: boolean;
  asSpectator?: boolean;
  coHostToken?: string;
  playerId?: string;
  pronouns?: string;
}

const SESSION_PREFIX = 'wt_game_session_';

function parseLegalDocFromUrl(): 'privacy' | 'terms' | null {
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (p === '/privacy' || p === '/privacy-policy') return 'privacy';
  if (p === '/terms' || p === '/terms-of-service') return 'terms';
  return null;
}

function parseEditorFromUrl(): boolean {
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return p === '/editor' || p === '/script-editor';
}

function parseJoinLobbyFromUrl(): boolean {
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (p === '/join' || p === '/lobby') return true;
  if (/^\/game\/[a-z0-9]{4,12}$/.test(p)) return true;
  if (window.location.hash.startsWith('#oauth=')) return true;
  const params = new URLSearchParams(window.location.search);
  return (
    params.has('code') ||
    params.has('cost') ||
    params.has('magic') ||
    params.has('invite') ||
    params.has('verify') ||
    params.has('reset') ||
    params.has('oauth') ||
    params.has('patreon')
  );
}

function parseContactFromUrl(): boolean {
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return p === '/contact';
}

function parseBuildingScriptsFromUrl(): boolean {
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return p === '/building-scripts' || p === '/scripts-guide';
}

function parseAdminFromUrl(): boolean {
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return p === '/admin' || p.startsWith('/admin/');
}

function parseNotFoundFromUrl(): string | null {
  const raw = window.location.pathname;
  const p = raw.replace(/\/+$/, '').toLowerCase();
  if (
    p === '' ||
    p === '/' ||
    p === '/join' ||
    p === '/lobby' ||
    p === '/editor' ||
    p === '/script-editor' ||
    p === '/building-scripts' ||
    p === '/scripts-guide' ||
    p === '/contact' ||
    p === '/privacy' ||
    p === '/privacy-policy' ||
    p === '/terms' ||
    p === '/terms-of-service' ||
    p === '/admin' ||
    p.startsWith('/admin/') ||
    /^\/game\/[a-z0-9]{4,12}$/.test(p)
  ) {
    return null;
  }
  return raw;
}

function parseGameCodeFromUrl(): string | null {
  const match = window.location.pathname.match(/^\/game\/([A-Za-z0-9]{4,12})\/?$/);
  if (match) return match[1].toUpperCase();
  const params = new URLSearchParams(window.location.search);
  const q = params.get('code');
  return q ? q.trim().toUpperCase() : null;
}

function parseCoHostTokenFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get('cost')?.trim() || '';
}

function loadRoomSession(code: string): ActiveGame | null {
  try {
    const raw = localStorage.getItem(SESSION_PREFIX + code.toUpperCase());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveGame;
    if (parsed && parsed.code && parsed.name) return parsed;
  } catch {
    // ignore corrupt storage
  }
  return null;
}

function saveRoomSession(session: ActiveGame) {
  localStorage.setItem(SESSION_PREFIX + session.code.toUpperCase(), JSON.stringify(session));
}

function clearRoomSession(code: string) {
  localStorage.removeItem(SESSION_PREFIX + code.toUpperCase());
}

const AppContent: React.FC = () => {
  const appConfig = useAppConfig();
  const configLoaded = useAppConfigLoaded();
  const [user, setUser] = useState<UserSession | null>(null);
  const [viewAsBusy, setViewAsBusy] = useState(false);
  const [legalDoc, setLegalDoc] = useState<'privacy' | 'terms' | null>(() => parseLegalDocFromUrl());
  const [editorOpen, setEditorOpen] = useState<boolean>(() => parseEditorFromUrl());
  const [joinLobbyOpen, setJoinLobbyOpen] = useState<boolean>(() => parseJoinLobbyFromUrl());
  const [contactOpen, setContactOpen] = useState<boolean>(() => parseContactFromUrl());
  const [buildingScriptsOpen, setBuildingScriptsOpen] = useState<boolean>(() => parseBuildingScriptsFromUrl());
  const [adminOpen, setAdminOpen] = useState<boolean>(() => parseAdminFromUrl());
  const [notFoundPath, setNotFoundPath] = useState<string | null>(() => parseNotFoundFromUrl());
  const [editorScriptId, setEditorScriptId] = useState<string | undefined>(undefined);
  const [leaveConfirm, setLeaveConfirm] = useState<ConfirmConfig | null>(null);
  const [initialJoinCode, setInitialJoinCode] = useState<string>(() => parseGameCodeFromUrl() || '');
  const [initialCoHostToken, setInitialCoHostToken] = useState<string>(() => parseCoHostTokenFromUrl());
  const [initialAuthModal, setInitialAuthModal] = useState<'login' | 'register' | null>(null);
  const [globalAuthModal, setGlobalAuthModal] = useState<'login' | 'register' | null>(null);
  const openGlobalSignIn = useCallback((mode: 'login' | 'register' = 'login') => {
    setGlobalAuthModal(mode);
  }, []);
  const [activeGame, setActiveGame] = useState<ActiveGame | null>(() => {
    const urlCode = parseGameCodeFromUrl();
    if (!urlCode) return null;
    extractAndStripSecretKnockFromUrl(urlCode);
    const saved = loadRoomSession(urlCode);
    const coToken = parseCoHostTokenFromUrl();
    if (saved && coToken && !saved.coHostToken) {
      return { ...saved, coHostToken: coToken };
    }
    return saved;
  });

  useEffect(() => {
    let lastFetch = 0;
    const refreshMe = () => {
      if (!getStoredToken()) return;
      const now = Date.now();
      if (now - lastFetch < 20_000) return;
      lastFetch = now;
      api
        .me()
        .then((res) => setUser(res.user))
        .catch(() => {});
    };
    refreshMe();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshMe();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Apply the user's active Table & Token theme (enforces Parchment & Wax for non-supporters).
  useEffect(() => {
    applyMotionPreferences();
    applyTableTheme(resolveEffectiveTheme(user));
    applyWaxSealColor(resolveEffectiveWaxSealColor(user));
    if (user && !user.isGuest && user.tokenArtStyle) {
      applyTokenArtStyle(user.tokenArtStyle);
    } else {
      applyTokenArtStyle(getTokenArtStyle());
    }
  }, [user]);

  const handleSetViewAs = useCallback(async (nextMode: ViewAsMode) => {
    setViewAsBusy(true);
    try {
      const res = await api.setViewAs(nextMode);
      setUser(res.user);
    } catch {
      // ignore if user is not an admin or session expired
    } finally {
      setViewAsBusy(false);
    }
  }, []);

  const previewBanner = user?.viewAs ? (
    <ViewAsBanner
      viewAs={user.viewAs}
      busy={viewAsBusy}
      onChange={(next) => void handleSetViewAs(next)}
    />
  ) : null;

  const globalAuthOverlay = (
    <GlobalAuthModal
      mode={globalAuthModal}
      onModeChange={setGlobalAuthModal}
      onSignedIn={setUser}
    />
  );

  const enterGame = useCallback(
    (
      code: string,
      name: string,
      asHost: boolean,
      playerId?: string,
      pronouns?: string,
      asSpectator?: boolean,
      coHostToken?: string
    ) => {
      const normalized = code.trim().toUpperCase();
      const cleanedPronouns = pronouns?.trim() || undefined;
      if (cleanedPronouns) {
        localStorage.setItem('wt_pronouns', cleanedPronouns);
      }
      const session: ActiveGame = {
        code: normalized,
        name,
        asHost,
        asSpectator: !asHost && !coHostToken && !!asSpectator,
        coHostToken: coHostToken?.trim() || undefined,
        playerId,
        pronouns: cleanedPronouns,
      };
      saveRoomSession(session);
      setActiveGame(session);
      setNotFoundPath(null);
      setInitialJoinCode(normalized);
      setInitialCoHostToken('');
      const targetPath = `/game/${encodeURIComponent(normalized)}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ gameCode: normalized }, '', targetPath);
      }
    },
    []
  );

  const exitGame = useCallback(() => {
    if (activeGame) {
      clearRoomSession(activeGame.code);
    }
    setActiveGame(null);
    setInitialJoinCode('');
    setJoinLobbyOpen(true);
    if (window.location.pathname !== '/join') {
      window.history.pushState({ join: true }, '', '/join');
    }
  }, [activeGame]);

  const updateActiveGame = useCallback((patch: { name?: string; pronouns?: string }) => {
    setActiveGame((prev) => {
      if (!prev) return prev;
      const next: ActiveGame = {
        ...prev,
        name: patch.name !== undefined ? patch.name : prev.name,
        pronouns: patch.pronouns !== undefined ? (patch.pronouns.trim() || undefined) : prev.pronouns,
      };
      saveRoomSession(next);
      return next;
    });
  }, []);

  const openLegalDoc = useCallback((doc: 'privacy' | 'terms') => {
    setContactOpen(false);
    setBuildingScriptsOpen(false);
    setJoinLobbyOpen(false);
    setAdminOpen(false);
    setNotFoundPath(null);
    setLegalDoc(doc);
    const targetPath = doc === 'privacy' ? '/privacy' : '/terms';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ legalDoc: doc }, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const closeLegalDoc = useCallback(() => {
    setLegalDoc(null);
    setNotFoundPath(null);
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  }, []);

  const openContact = useCallback(() => {
    setLegalDoc(null);
    setEditorOpen(false);
    setJoinLobbyOpen(false);
    setBuildingScriptsOpen(false);
    setAdminOpen(false);
    setNotFoundPath(null);
    setContactOpen(true);
    if (window.location.pathname !== '/contact') {
      window.history.pushState({ contact: true }, '', '/contact');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const closeContact = useCallback(() => {
    setContactOpen(false);
    setNotFoundPath(null);
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  }, []);

  const openScriptEditor = useCallback((scriptId?: string) => {
    setLegalDoc(null);
    setJoinLobbyOpen(false);
    setBuildingScriptsOpen(false);
    setContactOpen(false);
    setAdminOpen(false);
    setNotFoundPath(null);
    setEditorScriptId(scriptId);
    setEditorOpen(true);
    if (window.location.pathname !== '/editor') {
      window.history.pushState({ editor: true }, '', '/editor');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const closeScriptEditor = useCallback(() => {
    setEditorOpen(false);
    setEditorScriptId(undefined);
    setNotFoundPath(null);
    setJoinLobbyOpen(true);
    if (window.location.pathname !== '/join') {
      window.history.pushState({ join: true }, '', '/join');
    }
  }, []);

  const openFeatures = useCallback(() => {
    setLegalDoc(null);
    setEditorOpen(false);
    setBuildingScriptsOpen(false);
    setContactOpen(false);
    setJoinLobbyOpen(false);
    setAdminOpen(false);
    setNotFoundPath(null);
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openJoinLobby = useCallback((authMode?: 'login' | 'register') => {
    setLegalDoc(null);
    setEditorOpen(false);
    setBuildingScriptsOpen(false);
    setContactOpen(false);
    setAdminOpen(false);
    setNotFoundPath(null);
    setInitialAuthModal(authMode ?? null);
    setJoinLobbyOpen(true);
    if (window.location.pathname !== '/join') {
      window.history.pushState({ join: true }, '', '/join');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openBuildingScripts = useCallback(() => {
    setLegalDoc(null);
    setEditorOpen(false);
    setJoinLobbyOpen(false);
    setContactOpen(false);
    setAdminOpen(false);
    setNotFoundPath(null);
    setBuildingScriptsOpen(true);
    if (window.location.pathname !== '/building-scripts') {
      window.history.pushState({ buildingScripts: true }, '', '/building-scripts');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openAdmin = useCallback(() => {
    setLegalDoc(null);
    setEditorOpen(false);
    setJoinLobbyOpen(false);
    setContactOpen(false);
    setBuildingScriptsOpen(false);
    setNotFoundPath(null);
    setAdminOpen(true);
    if (window.location.pathname !== '/admin') {
      window.history.pushState({ admin: true }, '', '/admin');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const closeAdmin = useCallback(() => {
    setAdminOpen(false);
    setNotFoundPath(null);
    if (!appConfig.showHostedPages) {
      setJoinLobbyOpen(true);
      if (window.location.pathname !== '/join') {
        window.history.pushState({ join: true }, '', '/join');
      }
      return;
    }
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  }, [appConfig.showHostedPages]);

  const closeBuildingScripts = useCallback(() => {
    setBuildingScriptsOpen(false);
    setNotFoundPath(null);
    if (!appConfig.showHostedPages) {
      setJoinLobbyOpen(true);
      if (window.location.pathname !== '/join') {
        window.history.pushState({ join: true }, '', '/join');
      }
      return;
    }
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  }, [appConfig.showHostedPages]);

  // Handle browser Back/Forward buttons cleanly.
  useEffect(() => {
    const onPopState = () => {
      setLegalDoc(parseLegalDocFromUrl());
      setEditorOpen(parseEditorFromUrl());
      setJoinLobbyOpen(parseJoinLobbyFromUrl());
      setContactOpen(parseContactFromUrl());
      setBuildingScriptsOpen(parseBuildingScriptsFromUrl());
      setAdminOpen(parseAdminFromUrl());
      setNotFoundPath(parseNotFoundFromUrl());
      const urlCode = parseGameCodeFromUrl();
      if (!urlCode && activeGame) {
        // Keep the user on the game route while showing an in-game confirmation modal.
        const currentGame = activeGame;
        window.history.pushState({ gameCode: currentGame.code }, '', `/game/${currentGame.code}`);
        setLeaveConfirm({
          title: `Leave Table ${currentGame.code}?`,
          message: `You will disconnect from table ${currentGame.code}. You can rejoin later with the invite link.`,
          confirmLabel: 'Leave Table',
          cancelLabel: 'Stay in Game',
          tone: 'danger',
          onConfirm: () => {
            clearRoomSession(currentGame.code);
            setActiveGame(null);
            setInitialJoinCode('');
            if (window.location.pathname !== '/') {
              window.history.pushState({}, '', '/');
            }
          },
        });
        return;
      }
      if (urlCode) {
        setInitialJoinCode(urlCode);
        const saved = loadRoomSession(urlCode);
        if (saved) setActiveGame(saved);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeGame]);

  const hostedRouteUnavailable = (contactOpen || legalDoc !== null) && configLoaded && !appConfig.showHostedPages;
  const hostedRoutePending = (contactOpen || legalDoc !== null) && !configLoaded;
  const effectiveNotFoundPath = notFoundPath || (hostedRouteUnavailable ? window.location.pathname : null);

  // On open-source / self-hosted deployments (SHOW_HOSTED_PAGES=false), redirect `/` straight to `/join`.
  useEffect(() => {
    if (!configLoaded || appConfig.showHostedPages) return;
    if (
      activeGame ||
      adminOpen ||
      editorOpen ||
      buildingScriptsOpen ||
      contactOpen ||
      legalDoc !== null ||
      joinLobbyOpen ||
      effectiveNotFoundPath
    ) {
      return;
    }
    setJoinLobbyOpen(true);
    const target = `/join${window.location.search}${window.location.hash}`;
    if (window.location.pathname !== '/join') {
      window.history.replaceState({ join: true }, '', target);
    }
  }, [
    configLoaded,
    appConfig.showHostedPages,
    activeGame,
    adminOpen,
    editorOpen,
    buildingScriptsOpen,
    contactOpen,
    legalDoc,
    joinLobbyOpen,
    effectiveNotFoundPath,
  ]);

  useEffect(() => {
    const appName = appConfig.appName;
    if (activeGame) {
      document.title = `Table ${activeGame.code} | ${appName}`;
    } else if (effectiveNotFoundPath) {
      document.title = `Page Not Found | ${appName}`;
    } else if (adminOpen) {
      document.title = `Admin | ${appName}`;
    } else if (editorOpen) {
      document.title = `Script Editor & Script Forge | ${appName}`;
    } else if (buildingScriptsOpen) {
      document.title = `Building Custom Scripts Guide | ${appName}`;
    } else if (contactOpen && appConfig.showHostedPages) {
      document.title = `Contact | ${appName}`;
    } else if (legalDoc === 'privacy' && appConfig.showHostedPages) {
      document.title = `Privacy Policy | ${appName}`;
    } else if (legalDoc === 'terms' && appConfig.showHostedPages) {
      document.title = `Terms of Service | ${appName}`;
    } else if (joinLobbyOpen) {
      document.title = `Join or Host a Table | ${appName}`;
    } else if (!hostedRoutePending) {
      document.title = `${appName} - Online Social Deduction Tabletop & Virtual Grimoire`;
    }
  }, [
    appConfig.appName,
    appConfig.showHostedPages,
    activeGame,
    effectiveNotFoundPath,
    adminOpen,
    editorOpen,
    buildingScriptsOpen,
    contactOpen,
    legalDoc,
    joinLobbyOpen,
    hostedRoutePending,
  ]);

  if (activeGame) {
    return (
      <>
        {previewBanner}
        <GamePage
          code={activeGame.code}
          playerName={activeGame.name}
          playerPronouns={activeGame.pronouns}
          asHost={activeGame.asHost}
          asSpectator={activeGame.asSpectator}
          coHostToken={activeGame.coHostToken}
          playerId={activeGame.playerId}
          user={user}
          onUserChange={setUser}
          onUpdateSession={updateActiveGame}
          onExit={exitGame}
        />
        <ConfirmModal config={leaveConfirm} onClose={() => setLeaveConfirm(null)} />
      </>
    );
  }

  if (adminOpen) {
    return (
      <>
        {previewBanner}
        <AdminPage
          user={user}
          onUserChange={setUser}
          onSetViewAs={handleSetViewAs}
          viewAsBusy={viewAsBusy}
          onBack={closeAdmin}
          onOpenJoin={() => openJoinLobby()}
          onOpenSignIn={() => openGlobalSignIn('login')}
          onOpenFeatures={appConfig.showHostedPages ? openFeatures : undefined}
          onOpenScriptEditor={() => openScriptEditor()}
          onOpenBuildingScripts={openBuildingScripts}
          onOpenContact={openContact}
          onSignOut={() => {
            setStoredToken(null);
            setUser(null);
            closeAdmin();
          }}
        />
        {globalAuthOverlay}
      </>
    );
  }

  if (editorOpen) {
    return (
      <>
        {previewBanner}
        <ScriptEditorPage
          user={user}
          initialScriptId={editorScriptId}
          onBack={closeScriptEditor}
          onOpenSignIn={openGlobalSignIn}
        />
        {globalAuthOverlay}
      </>
    );
  }

  if (buildingScriptsOpen) {
    return (
      <>
        {previewBanner}
        <BuildingScriptsPage
          onBack={closeBuildingScripts}
          onOpenScriptEditor={() => openScriptEditor()}
        />
      </>
    );
  }

  if (hostedRoutePending) {
    return <PageLoadingFallback />;
  }

  if (effectiveNotFoundPath) {
    return (
      <>
        {previewBanner}
        <NotFoundPage
          pathname={effectiveNotFoundPath}
          onGoHome={appConfig.showHostedPages ? openFeatures : () => openJoinLobby()}
          onOpenJoin={() => openJoinLobby()}
          onOpenScriptEditor={() => openScriptEditor()}
        />
      </>
    );
  }

  if (contactOpen && appConfig.showHostedPages) {
    return (
      <>
        {previewBanner}
        <ContactPage
          user={user}
          onBack={closeContact}
          onOpenLegal={openLegalDoc}
        />
      </>
    );
  }

  if (legalDoc && appConfig.showHostedPages) {
    return (
      <>
        {previewBanner}
        <LegalPage
          doc={legalDoc}
          onBack={closeLegalDoc}
          onNavigate={openLegalDoc}
          onOpenContact={openContact}
        />
      </>
    );
  }

  if (joinLobbyOpen) {
    return (
      <>
        {previewBanner}
        <HomePage
          user={user}
          initialJoinCode={initialJoinCode}
          initialCoHostToken={initialCoHostToken}
          initialAuthModal={initialAuthModal}
          onConsumeInitialAuthModal={() => setInitialAuthModal(null)}
          onUserChange={setUser}
          onSetViewAs={handleSetViewAs}
          viewAsBusy={viewAsBusy}
          onEnterGame={enterGame}
          onOpenLegal={appConfig.showHostedPages ? openLegalDoc : undefined}
          onOpenScriptEditor={openScriptEditor}
          onOpenFeatures={appConfig.showHostedPages ? openFeatures : undefined}
          onOpenBuildingScripts={openBuildingScripts}
          onOpenContact={appConfig.showHostedPages ? openContact : undefined}
          onOpenAdmin={openAdmin}
        />
      </>
    );
  }

  return (
    <>
      {previewBanner}
      <FeaturesPage
        user={user}
        onUserChange={setUser}
        onSetViewAs={handleSetViewAs}
        viewAsBusy={viewAsBusy}
        onOpenJoin={() => openJoinLobby()}
        onOpenSignIn={() => openGlobalSignIn('login')}
        onOpenScriptEditor={() => openScriptEditor()}
        onOpenBuildingScripts={openBuildingScripts}
        onOpenContact={appConfig.showHostedPages ? openContact : undefined}
        onOpenLegal={appConfig.showHostedPages ? openLegalDoc : undefined}
        onOpenAdmin={openAdmin}
      />
      {globalAuthOverlay}
    </>
  );
};

export const App: React.FC = () => (
  <AppConfigProvider>
    <Suspense fallback={<PageLoadingFallback />}>
      <AppContent />
    </Suspense>
  </AppConfigProvider>
);

export default App;
