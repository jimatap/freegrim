import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getStoredToken, setStoredToken, wsGameUrl } from '../api/client';
import type { GameState } from '../types/game';

export type WsConnectionStatus = 'connecting' | 'connected' | 'disconnected';

interface UseGameSocketOptions {
  code: string;
  playerName: string;
  playerPronouns: string;
  asHost: boolean;
  asSpectator?: boolean;
  coHostToken?: string;
  secretKnock?: string;
  playerId?: string;
  onKicked?: () => void;
  onVoiceIdleWarning?: () => void;
  onVoiceIdleExtended?: (by?: string) => void;
  onVoiceIdleDisconnect?: () => void;
  onVoiceRoomRemoved?: (roomLabel?: string, by?: string) => void;
  onVoiceInviteAccepted?: (roomId: string, roomLabel?: string) => void;
  onCFVoiceUpdate?: (roomId: string) => void;
  onVoiceProviderChanged?: (provider: 'livekit' | 'cloudflare', by?: string) => void;
  onSecretKnockError?: (message: string) => void;
}

export interface UseGameSocketResult {
  state: GameState | null;
  youId: string;
  isStoryteller: boolean;
  isSpectator: boolean;
  wsStatus: WsConnectionStatus;
  kickedReason: string | null;
  connectionError: string | null;
  authExpired: boolean;
  secretKnockRequired: boolean;
  secretKnockScope: 'players' | 'all' | '';
  retryConnect: () => void;
  send: (payload: Record<string, unknown>) => void;
}

export function useGameSocket({
  code,
  playerName,
  playerPronouns,
  asHost,
  asSpectator,
  coHostToken,
  secretKnock,
  playerId,
  onKicked,
  onVoiceIdleWarning,
  onVoiceIdleExtended,
  onVoiceIdleDisconnect,
  onVoiceRoomRemoved,
  onVoiceInviteAccepted,
  onCFVoiceUpdate,
  onVoiceProviderChanged,
  onSecretKnockError,
}: UseGameSocketOptions): UseGameSocketResult {
  const [state, setState] = useState<GameState | null>(null);
  const [youId, setYouId] = useState<string>(playerId || '');
  const [isStoryteller, setIsStoryteller] = useState<boolean>(asHost || !!coHostToken);
  const [isSpectator, setIsSpectator] = useState<boolean>(!asHost && !coHostToken && !!asSpectator);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('connecting');
  const [kickedReason, setKickedReason] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [authExpired, setAuthExpired] = useState<boolean>(false);
  const [secretKnockRequired, setSecretKnockRequired] = useState<boolean>(false);
  const [secretKnockScope, setSecretKnockScope] = useState<'players' | 'all' | ''>('');
  const [connectNonce, setConnectNonce] = useState<number>(0);

  const retryConnect = useCallback(() => {
    setConnectionError(null);
    setAuthExpired(false);
    setSecretKnockRequired(false);
    setConnectNonce((n) => n + 1);
  }, []);

  const wsRef = useRef<WebSocket | null>(null);
  const playerNameRef = useRef(playerName);
  playerNameRef.current = playerName;
  const playerPronounsRef = useRef(playerPronouns);
  playerPronounsRef.current = playerPronouns;
  const onKickedRef = useRef(onKicked);
  onKickedRef.current = onKicked;
  const onVoiceIdleWarningRef = useRef(onVoiceIdleWarning);
  onVoiceIdleWarningRef.current = onVoiceIdleWarning;
  const onVoiceIdleExtendedRef = useRef(onVoiceIdleExtended);
  onVoiceIdleExtendedRef.current = onVoiceIdleExtended;
  const onVoiceIdleDisconnectRef = useRef(onVoiceIdleDisconnect);
  onVoiceIdleDisconnectRef.current = onVoiceIdleDisconnect;
  const onVoiceRoomRemovedRef = useRef(onVoiceRoomRemoved);
  onVoiceRoomRemovedRef.current = onVoiceRoomRemoved;
  const onVoiceInviteAcceptedRef = useRef(onVoiceInviteAccepted);
  onVoiceInviteAcceptedRef.current = onVoiceInviteAccepted;
  const onCFVoiceUpdateRef = useRef(onCFVoiceUpdate);
  onCFVoiceUpdateRef.current = onCFVoiceUpdate;
  const onVoiceProviderChangedRef = useRef(onVoiceProviderChanged);
  onVoiceProviderChangedRef.current = onVoiceProviderChanged;
  const onSecretKnockErrorRef = useRef(onSecretKnockError);
  onSecretKnockErrorRef.current = onSecretKnockError;

  const send = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  useEffect(() => {
    let closedByUser = false;
    let reconnectTimer: number | undefined;
    let attempt = 0;

    const connect = async () => {
      if (closedByUser) return;
      setWsStatus('connecting');
      if (!getStoredToken()) {
        try {
          await api.guest(playerNameRef.current || 'Traveler');
        } catch {
          // If minting a guest token fails, fall through and retry on close.
        }
      }
      if (closedByUser) return;
      const url = wsGameUrl(
        code,
        playerNameRef.current,
        asHost,
        playerId,
        playerPronounsRef.current,
        asSpectator,
        coHostToken,
        secretKnock
      );
      const ws = new WebSocket(url);
      wsRef.current = ws;
      let opened = false;

      ws.onopen = () => {
        opened = true;
        attempt = 0;
        setConnectionError(null);
        setAuthExpired(false);
        setSecretKnockRequired(false);
        setWsStatus('connected');
      };
      ws.onclose = () => {
        if (closedByUser) return;
        setWsStatus('disconnected');

        // If the WebSocket handshake failed before opening, check whether the room is gone
        // or the stored JWT was invalidated (e.g. after a server secret change).
        if (!opened) {
          void (async () => {
            if (closedByUser) return;
            try {
              const token = getStoredToken();
              if (token) {
                const meRes = await fetch('/api/auth/me', {
                  headers: { Authorization: `Bearer ${token}` },
                });
                if (closedByUser) return;
                if (meRes.status === 401) {
                  setStoredToken(null);
                  setAuthExpired(true);
                  setConnectionError('Your session expired. Sign in again to reconnect, or continue as a guest.');
                  return;
                }
              }
              const params = new URLSearchParams();
              if (secretKnock?.trim()) params.set('knock', secretKnock.trim());
              if (asSpectator) params.set('spectator', 'true');
              const qs = params.toString();
              const gameRes = await fetch(
                `/api/games/${encodeURIComponent(code)}${qs ? `?${qs}` : ''}`,
                token ? { headers: { Authorization: `Bearer ${token}` } } : undefined
              );
              if (closedByUser) return;
              if (gameRes.status === 404) {
                setConnectionError(`Table ${code} was not found or has been closed.`);
                return;
              }
              if (gameRes.ok) {
                const gameData = (await gameRes.json()) as {
                  hasSecretKnock?: boolean;
                  secretKnockScope?: 'players' | 'all' | '';
                  knockValid?: boolean;
                };
                if (gameData.hasSecretKnock && gameData.knockValid === false) {
                  setSecretKnockRequired(true);
                  setSecretKnockScope(gameData.secretKnockScope || 'all');
                  return;
                }
              }
            } catch {
              // Network/server temporarily down; fall through to backoff retry.
            }
            if (closedByUser) return;
            const delay = Math.min(1000 * Math.pow(1.6, attempt), 8000);
            attempt += 1;
            reconnectTimer = window.setTimeout(() => {
              void connect();
            }, delay);
          })();
          return;
        }

        const delay = Math.min(1000 * Math.pow(1.6, attempt), 8000);
        attempt += 1;
        reconnectTimer = window.setTimeout(() => {
          void connect();
        }, delay);
      };
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'kicked' || msg.type === 'room_closed') {
            closedByUser = true;
            onKickedRef.current?.();
            setKickedReason(
              msg.reason ||
                (msg.type === 'room_closed'
                  ? 'This table was closed by the Storyteller.'
                  : 'You were removed from the table by the Storyteller.')
            );
            ws.close();
            return;
          }
          if (msg.type === 'voice_idle_warning') {
            onVoiceIdleWarningRef.current?.();
            return;
          }
          if (msg.type === 'voice_idle_extended') {
            onVoiceIdleExtendedRef.current?.(typeof msg.by === 'string' ? msg.by : undefined);
            return;
          }
          if (msg.type === 'voice_idle_disconnect') {
            onVoiceIdleDisconnectRef.current?.();
            return;
          }
          if (msg.type === 'voice_room_removed') {
            onVoiceRoomRemovedRef.current?.(
              typeof msg.roomLabel === 'string' ? msg.roomLabel : undefined,
              typeof msg.by === 'string' ? msg.by : undefined
            );
            return;
          }
          if (msg.type === 'voice_invite_accepted' && typeof msg.roomId === 'string') {
            onVoiceInviteAcceptedRef.current?.(
              msg.roomId,
              typeof msg.roomLabel === 'string' ? msg.roomLabel : undefined
            );
            return;
          }
          if (msg.type === 'cf_voice_update' && typeof msg.roomId === 'string') {
            onCFVoiceUpdateRef.current?.(msg.roomId);
            return;
          }
          if (msg.type === 'voice_provider_changed' && typeof msg.provider === 'string') {
            const prov = msg.provider === 'cloudflare' ? 'cloudflare' : 'livekit';
            onVoiceProviderChangedRef.current?.(prov, typeof msg.by === 'string' ? msg.by : undefined);
            return;
          }
          if (msg.type === 'secret_knock_error') {
            onSecretKnockErrorRef.current?.(
              typeof msg.message === 'string' && msg.message.trim()
                ? msg.message
                : 'Incorrect Secret Knock. Check the passcode with the Storyteller.'
            );
            return;
          }
          if (msg.type === 'state' && msg.state) {
            setState(msg.state);
            setIsStoryteller(!!msg.isStoryteller);
            setIsSpectator(!!msg.isSpectator);
            if (msg.you) setYouId(msg.you);
          }
        } catch {
          // ignore malformed message
        }
      };
    };

    void connect();
    return () => {
      closedByUser = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [code, asHost, asSpectator, playerId, coHostToken, secretKnock, connectNonce]);

  return {
    state,
    youId,
    isStoryteller,
    isSpectator,
    wsStatus,
    kickedReason,
    connectionError,
    authExpired,
    secretKnockRequired,
    secretKnockScope,
    retryConnect,
    send,
  };
}
