import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, type PublicAppConfig } from '../api/client';

function readInitialAppName(): string {
  if (typeof document !== 'undefined') {
    const meta = document
      .querySelector('meta[property="og:site_name"]')
      ?.getAttribute('content')
      ?.trim();
    if (meta) return meta;
  }
  return 'FreeGrim';
}

const DEFAULT_APP_CONFIG: PublicAppConfig = {
  appName: readInitialAppName(),
  baseProjectName: 'FreeGrim',
  sourceUrl: 'https://github.com/jimatap/freegrim',
  copyrightHolder: 'Artist Point LLC',
  license: 'AGPL-3.0',
  version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '',
  patreonEnabled: false,
  patreonCampaignUrl: '',
  showHostedPages: false,
  contactFormUrl: '',
  umamiWebsiteId: '',
  umamiScriptUrl: '',
  selfHostedAllUnlocked: true,
  voiceConfigured: true,
  voiceProviders: {
    livekit: true,
    cloudflare: false,
  },
};

interface AppConfigContextValue {
  config: PublicAppConfig;
  loaded: boolean;
}

const AppConfigContext = createContext<AppConfigContextValue>({
  config: DEFAULT_APP_CONFIG,
  loaded: false,
});

export const AppConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<PublicAppConfig>(DEFAULT_APP_CONFIG);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .config()
      .then((res) => {
        if (!active || !res) return;
        setConfig({
          ...DEFAULT_APP_CONFIG,
          ...res,
          appName: res.appName?.trim() || DEFAULT_APP_CONFIG.appName,
          baseProjectName: res.baseProjectName?.trim() || DEFAULT_APP_CONFIG.baseProjectName,
          sourceUrl: res.sourceUrl?.trim() || DEFAULT_APP_CONFIG.sourceUrl,
          copyrightHolder: res.copyrightHolder?.trim() || DEFAULT_APP_CONFIG.copyrightHolder,
          license: res.license?.trim() || DEFAULT_APP_CONFIG.license,
        });
      })
      .catch(() => {
        // Keep defaults if /api/config is unreachable.
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const websiteId = config.umamiWebsiteId?.trim();
    const scriptUrl = config.umamiScriptUrl?.trim();
    if (!websiteId || !scriptUrl) return;
    if (document.querySelector('script[data-website-id]')) return;

    const script = document.createElement('script');
    script.defer = true;
    script.src = scriptUrl;
    script.dataset.websiteId = websiteId;
    document.head.appendChild(script);
  }, [config.umamiWebsiteId, config.umamiScriptUrl]);

  return (
    <AppConfigContext.Provider value={{ config, loaded }}>
      {children}
    </AppConfigContext.Provider>
  );
};

export function useAppConfig(): PublicAppConfig {
  return useContext(AppConfigContext).config;
}

export function useAppConfigLoaded(): boolean {
  return useContext(AppConfigContext).loaded;
}
