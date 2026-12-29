import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getStoredToken, wsGameUrl } from '../api/client';
import type { GameState } from '../types/game';

export type WsConnectionStatus = 'connecting' | 'connected' | 'disconnected';

interface UseGameSocketOptions {
  code: string;
  playerName: string;
  playerPronouns: string;
  asHost: boolean;
  asSpectator?: boolean;
  coHostToken?: string;
  playerId?: string;
  onKicked?: () => void;
  onVoiceIdleWarning?: () => void;
  onVoiceIdleExtended?: (by?: string) => void;
  onVoiceIdleDisconnect?: () => void;
}

export interface UseGameSocketResult {
  state: GameState | null;
  youId: string;
  isStoryteller: boolean;
  isSpectator: boolean;
  wsStatus: WsConnectionStatus;
  kickedReason: string | null;
  send: (payload: Record<string, unknown>) => void;
}

export function useGameSocket({
  code,
  playerName,
  playerPronouns,
  asHost,
  asSpectator,
  coHostToken,
  playerId,
  onKicked,
  onVoiceIdleWarning,
  onVoiceIdleExtended,
  onVoiceIdleDisconnect,
}: UseGameSocketOptions): UseGameSocketResult {
  const [state, setState] = useState<GameState | null>(null);
  const [youId, setYouId] = useState<string>(playerId || '');
  const [isStoryteller, setIsStoryteller] = useState<boolean>(asHost || !!coHostToken);
  const [isSpectator, setIsSpectator] = useState<boolean>(!asHost && !coHostToken && !!asSpectator);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('connecting');
  const [kickedReason, setKickedReason] = useState<string | null>(null);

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
        coHostToken
      );
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setWsStatus('connected');
      };
      ws.onclose = () => {
        if (closedByUser) return;
        setWsStatus('disconnected');
        const delay = Math.min(1000 * Math.pow(1.6, attempt), 8000);
        attempt += 1;
        reconnectTimer = window.setTimeout(() => {
          void connect();
        }, delay);
      };
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'kicked') {
            closedByUser = true;
            onKickedRef.current?.();
            setKickedReason(
              msg.reason || 'You were removed from the table by the Storyteller.'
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
  }, [code, asHost, asSpectator, playerId, coHostToken]);

  return {
    state,
    youId,
    isStoryteller,
    isSpectator,
    wsStatus,
    kickedReason,
    send,
  };
}
