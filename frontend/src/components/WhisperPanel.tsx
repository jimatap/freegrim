import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowLeftRight, ArrowRight, Crown, Globe, Lock, Megaphone, Send, X } from 'lucide-react';
import type { CoStoryteller, Player, Spectator, WhisperMessage } from '../types/game';

export interface WhisperPanelPersistedState {
  section: 'public' | 'private';
  activeKey: string;
  lastPrivateKey: string;
}

interface Props {
  youId: string;
  hostUserId: string;
  hostName: string;
  coHosts?: CoStoryteller[];
  isStoryteller: boolean;
  isSpectator?: boolean;
  canSeeGrim?: boolean;
  players: Player[];
  spectators?: Spectator[];
  whispers: WhisperMessage[];
  nightWhispersBlocked?: boolean;
  whisperCurfewActive?: boolean;
  silentWitnessActive?: boolean;
  persistedState?: WhisperPanelPersistedState;
  onPersistedStateChange?: (next: WhisperPanelPersistedState) => void;
  selectedThreadKey?: string | null;
  selectedThreadNonce?: number;
  onSendWhisper: (recipientIds: string[], body: string) => void;
  onSendPublicChat: (body: string) => void;
  onDeleteWhisper?: (messageId: string) => void;
  onRelayToTable?: (senderId: string, senderName: string, body: string) => void;
  onActivePeerIdsChange?: (peerIds: string[]) => void;
}

export function makeThreadKey(a: string, b: string): string {
  return [a, b].sort().join(',');
}

export function makeStorytellerBroadcastKey(playerId: string): string {
  return `st:${playerId}`;
}

export const WhisperPanel: React.FC<Props> = ({
  youId,
  hostUserId,
  hostName,
  coHosts = [],
  isStoryteller,
  isSpectator = false,
  canSeeGrim = false,
  players,
  spectators = [],
  whispers,
  nightWhispersBlocked = false,
  whisperCurfewActive = false,
  silentWitnessActive = false,
  persistedState,
  onPersistedStateChange,
  selectedThreadKey,
  selectedThreadNonce,
  onSendWhisper,
  onSendPublicChat,
  onDeleteWhisper,
  onRelayToTable,
  onActivePeerIdsChange,
}) => {
  // 'public', a private threadKey, or '' (no private thread selected yet)
  const [activeKey, setActiveKey] = useState<string>(
    persistedState?.activeKey ?? selectedThreadKey ?? 'public'
  );
  const [chatSection, setChatSection] = useState<'public' | 'private'>(
    persistedState?.section ??
      (selectedThreadKey && selectedThreadKey !== 'public' ? 'private' : 'public')
  );
  const [lastPrivateKey, setLastPrivateKey] = useState<string>(
    persistedState?.lastPrivateKey ??
      (selectedThreadKey && selectedThreadKey !== 'public' ? selectedThreadKey : '')
  );
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const handledNonceRef = useRef<number | undefined>(selectedThreadNonce);

  useEffect(() => {
    onPersistedStateChange?.({
      section: chatSection,
      activeKey,
      lastPrivateKey,
    });
  }, [chatSection, activeKey, lastPrivateKey, onPersistedStateChange]);

  useEffect(() => {
    if (!selectedThreadKey) return;
    if (selectedThreadNonce !== undefined && handledNonceRef.current === selectedThreadNonce) {
      return;
    }
    handledNonceRef.current = selectedThreadNonce;
    setActiveKey(selectedThreadKey);
    if (selectedThreadKey === 'public') {
      setChatSection('public');
    } else {
      setChatSection('private');
      setLastPrivateKey(selectedThreadKey);
    }
    window.setTimeout(() => inputRef.current?.focus(), 60);
  }, [selectedThreadKey, selectedThreadNonce]);

  // Determine immediate left (clockwise, +1) and right (counter-clockwise, -1) neighbors in the circle.
  const { leftNeighbor, rightNeighbor } = useMemo(() => {
    if (isStoryteller || players.length < 2) {
      return { leftNeighbor: null as Player | null, rightNeighbor: null as Player | null };
    }
    const idx = players.findIndex((p) => p.id === youId);
    if (idx === -1) {
      return { leftNeighbor: null as Player | null, rightNeighbor: null as Player | null };
    }
    const n = players.length;
    const left = players[(idx + 1) % n];
    const right = players[(idx - 1 + n) % n];
    return { leftNeighbor: left, rightNeighbor: right };
  }, [isStoryteller, players, youId]);

  const sameNeighbor = !!(leftNeighbor && rightNeighbor && leftNeighbor.id === rightNeighbor.id);
  const leftKey = leftNeighbor ? makeThreadKey(youId, leftNeighbor.id) : null;
  const rightKey = rightNeighbor ? makeThreadKey(youId, rightNeighbor.id) : null;
  const displayHostName = hostName.trim() || 'Storyteller';
  const allStorytellers = useMemo(() => {
    const list: { id: string; name: string }[] = [];
    if (hostUserId) list.push({ id: hostUserId, name: displayHostName });
    for (const ch of coHosts) {
      if (ch.id && !list.some((x) => x.id === ch.id)) {
        list.push({ id: ch.id, name: ch.name?.trim() || 'Storyteller' });
      }
    }
    return list;
  }, [hostUserId, displayHostName, coHosts]);
  const hasMultipleSTs = allStorytellers.length > 1;
  const storytellerBroadcastKey =
    !isStoryteller && youId && allStorytellers.length > 0
      ? makeStorytellerBroadcastKey(youId)
      : null;
  const storytellerKey =
    !isStoryteller && hostUserId && youId && hostUserId !== youId
      ? makeThreadKey(youId, hostUserId)
      : null;
  const individualStByKey = useMemo(() => {
    const m = new Map<string, { id: string; name: string }>();
    if (isStoryteller || !youId) return m;
    for (const st of allStorytellers) {
      if (st.id !== youId) {
        m.set(makeThreadKey(youId, st.id), st);
      }
    }
    return m;
  }, [isStoryteller, youId, allStorytellers]);

  const otherStorytellers = useMemo(
    () => allStorytellers.filter((st) => st.id !== youId),
    [allStorytellers, youId]
  );

  // Lookup map for Storyteller initiating a new DM to any seated player, spectator, or fellow Storyteller.
  const directTargetByKey = useMemo(() => {
    const m = new Map<string, { id: string; name: string }>();
    if (!isStoryteller || !youId) return m;
    for (const st of otherStorytellers) {
      m.set(makeThreadKey(youId, st.id), { id: st.id, name: `${st.name} (ST)` });
    }
    for (const p of players) {
      if (p.id !== youId) m.set(makeThreadKey(youId, p.id), { id: p.id, name: p.name });
    }
    for (const sp of spectators) {
      if (sp.id !== youId) m.set(makeThreadKey(youId, sp.id), { id: sp.id, name: sp.name });
    }
    return m;
  }, [isStoryteller, otherStorytellers, players, spectators, youId]);

  const liveNameById = useMemo(() => {
    const m = new Map<string, string>();
    if (hostUserId) m.set(hostUserId, `${displayHostName} (ST)`);
    for (const ch of coHosts) {
      if (ch.id) m.set(ch.id, `${ch.name?.trim() || 'Storyteller'} (ST)`);
    }
    for (const p of players) {
      if (!p.isEmpty && p.id) m.set(p.id, p.name);
    }
    for (const sp of spectators) {
      if (sp.id && !m.has(sp.id)) m.set(sp.id, sp.name);
    }
    return m;
  }, [hostUserId, displayHostName, coHosts, players, spectators]);

  const { publicMessages, privateThreads } = useMemo(() => {
    const pub: WhisperMessage[] = [];
    const map = new Map<
      string,
      { key: string; label: string; messages: WhisperMessage[]; otherIds: string[] }
    >();

    for (const msg of whispers) {
      if (msg.isPublic || msg.threadKey === 'public') {
        pub.push(msg);
        continue;
      }
      let t = map.get(msg.threadKey);
      if (!t) {
        const allIds = Array.from(new Set([msg.senderId, ...msg.recipientIds]));
        const otherIds = allIds.filter((id) => id !== youId);
        let resolvedLabel = msg.threadLabel;
        if (msg.threadKey.startsWith('st:')) {
          const targetId = msg.threadKey.slice(3);
          const liveTarget = liveNameById.get(targetId);
          if (liveTarget) resolvedLabel = `${liveTarget} & Storytellers`;
        } else if (allIds.length === 2) {
          const a = liveNameById.get(allIds[0]);
          const b = liveNameById.get(allIds[1]);
          if (a && b) resolvedLabel = `${a} & ${b}`;
        }
        t = { key: msg.threadKey, label: resolvedLabel, messages: [], otherIds };
        map.set(msg.threadKey, t);
      }
      t.messages.push(msg);
    }

    const sorted = Array.from(map.values()).sort(
      (a, b) =>
        (b.messages[b.messages.length - 1]?.timestamp || 0) -
        (a.messages[a.messages.length - 1]?.timestamp || 0)
    );
    return { publicMessages: pub, privateThreads: sorted };
  }, [whispers, youId, liveNameById]);

  const privateThreadByKey = useMemo(() => {
    const m = new Map<string, { key: string; label: string; messages: WhisperMessage[]; otherIds: string[] }>();
    for (const t of privateThreads) {
      m.set(t.key, t);
    }
    return m;
  }, [privateThreads]);

  const isValidPrivateKey = (key: string): boolean => {
    if (!key || key === 'public') return false;
    if (isStoryteller) {
      return (
        key.startsWith('st:') ||
        privateThreadByKey.has(key) ||
        directTargetByKey.has(key)
      );
    }
    const isStorytellerDm =
      key === storytellerKey ||
      key === storytellerBroadcastKey ||
      individualStByKey.has(key);
    const isCurrentNeighbor = key === leftKey || key === rightKey;
    const isArchivedThread = privateThreadByKey.has(key);
    return isStorytellerDm || isCurrentNeighbor || isArchivedThread;
  };

  // If the currently selected private key is no longer valid (e.g. seating changed),
  // clear it on the Whispers tab (never bleed Public Chat into the Whispers tab).
  useEffect(() => {
    if (!activeKey || activeKey === 'public') return;
    if (!isValidPrivateKey(activeKey)) {
      if (chatSection === 'private') {
        const nextFallback =
          privateThreads[0]?.key ||
          (!isStoryteller && (storytellerBroadcastKey || storytellerKey || leftKey || rightKey)) ||
          '';
        setActiveKey(nextFallback);
        setLastPrivateKey(nextFallback);
      } else {
        setActiveKey('public');
      }
    }
  }, [
    activeKey,
    chatSection,
    isStoryteller,
    leftKey,
    rightKey,
    storytellerKey,
    storytellerBroadcastKey,
    individualStByKey,
    privateThreadByKey,
    privateThreads,
    directTargetByKey,
  ]);

  const activeMessages = useMemo(() => {
    if (chatSection === 'public') return publicMessages;
    if (!activeKey || activeKey === 'public') return [];
    return privateThreadByKey.get(activeKey)?.messages || [];
  }, [chatSection, activeKey, publicMessages, privateThreadByKey]);

  // Auto-scroll to newest message when switching channels or receiving messages
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [chatSection, activeKey, activeMessages.length]);

  // Determine who we are sending to and whether sending is allowed in the active channel.
  const sendTarget = useMemo(() => {
    if (chatSection === 'public') {
      return {
        canSend: !isSpectator,
        isPublic: true,
        recipientIds: [] as string[],
        title: 'Public Chat',
        placeholder: isSpectator
          ? 'Spectators cannot post in Public Chat. Use the Spec tab or DM the Storyteller.'
          : 'Typing to Everyone',
      };
    }
    if (!activeKey || activeKey === 'public') {
      return {
        canSend: false,
        isPublic: false,
        recipientIds: [] as string[],
        title: 'Private Whispers',
        placeholder: isStoryteller
          ? 'Select a player above to start a private whisper.'
          : 'Select a neighbor or Storyteller above to whisper.',
      };
    }
    if (!isStoryteller) {
      if (storytellerBroadcastKey && activeKey === storytellerBroadcastKey) {
        return {
          canSend: true,
          isPublic: false,
          recipientIds: ['storytellers'],
          title: hasMultipleSTs ? 'All Storytellers' : `Storyteller · ${displayHostName}`,
          placeholder: hasMultipleSTs
            ? 'Message all Storytellers…'
            : `Direct message ${displayHostName}…`,
        };
      }
      const specificSt = individualStByKey.get(activeKey);
      if (specificSt) {
        return {
          canSend: true,
          isPublic: false,
          recipientIds: [specificSt.id],
          title: `Storyteller · ${specificSt.name}`,
          placeholder: `Direct message ${specificSt.name}…`,
        };
      }
      const neighborBlocked = nightWhispersBlocked || whisperCurfewActive;
      const blockedReason = whisperCurfewActive
        ? 'Whisper Curfew is active during nominations. Discuss openly in Public Chat or DM the Storyteller.'
        : 'Private whispers are paused during Night by the Storyteller. You can still DM the Storyteller.';
      if (leftNeighbor && activeKey === leftKey) {
        return {
          canSend: !neighborBlocked,
          isPublic: false,
          recipientIds: [leftNeighbor.id],
          title: sameNeighbor ? `Whisper · ${leftNeighbor.name}` : `Left · ${leftNeighbor.name}`,
          placeholder: neighborBlocked ? blockedReason : `Whisper privately to ${leftNeighbor.name}…`,
        };
      }
      if (rightNeighbor && activeKey === rightKey) {
        return {
          canSend: !neighborBlocked,
          isPublic: false,
          recipientIds: [rightNeighbor.id],
          title: `Right · ${rightNeighbor.name}`,
          placeholder: neighborBlocked ? blockedReason : `Whisper privately to ${rightNeighbor.name}…`,
        };
      }
      const archived = privateThreadByKey.get(activeKey);
      return {
        canSend: false,
        isPublic: false,
        recipientIds: [] as string[],
        title: archived?.label || (isSpectator ? 'Private Whisper' : 'Past Whisper'),
        placeholder: isSpectator
          ? 'Read-only spectator view. Use Public Chat, Spectator Chat, or DM Storyteller to send messages.'
          : 'You can only whisper your left/right neighbor or DM the Storyteller.',
      };
    }

    // Storyteller inspecting an existing private thread or starting a new DM
    if (activeKey.startsWith('st:')) {
      const targetPlayerId = activeKey.slice(3);
      const thread = privateThreadByKey.get(activeKey);
      const targetName =
        players.find((p) => p.id === targetPlayerId)?.name ||
        spectators.find((s) => s.id === targetPlayerId)?.name ||
        thread?.label ||
        'Player';
      return {
        canSend: Boolean(targetPlayerId),
        isPublic: false,
        recipientIds: ['storytellers', targetPlayerId],
        title: thread?.label || `${targetName} & Storytellers`,
        placeholder: `Reply to ${targetName} (visible to all STs)…`,
      };
    }
    const thread = privateThreadByKey.get(activeKey);
    if (thread && thread.otherIds.length > 0) {
      return {
        canSend: true,
        isPublic: false,
        recipientIds: thread.otherIds,
        title: thread.label,
        placeholder: `Reply to ${thread.label}…`,
      };
    }
    const direct = directTargetByKey.get(activeKey);
    if (direct) {
      return {
        canSend: true,
        isPublic: false,
        recipientIds: [direct.id],
        title: `DM · ${direct.name}`,
        placeholder: `Direct message ${direct.name}…`,
      };
    }
    return {
      canSend: false,
      isPublic: false,
      recipientIds: [] as string[],
      title: 'Whisper',
      placeholder: 'Select a channel…',
    };
  }, [
    chatSection,
    activeKey,
    isStoryteller,
    isSpectator,
    storytellerKey,
    storytellerBroadcastKey,
    hasMultipleSTs,
    individualStByKey,
    hostUserId,
    displayHostName,
    leftKey,
    leftNeighbor,
    rightKey,
    rightNeighbor,
    sameNeighbor,
    nightWhispersBlocked,
    whisperCurfewActive,
    privateThreadByKey,
    directTargetByKey,
    players,
    spectators,
  ]);

  useEffect(() => {
    if (!onActivePeerIdsChange) return;
    if (chatSection === 'private' && !sendTarget.isPublic && sendTarget.recipientIds.length > 0) {
      onActivePeerIdsChange(sendTarget.recipientIds);
    } else {
      onActivePeerIdsChange([]);
    }
  }, [chatSection, sendTarget.isPublic, sendTarget.recipientIds, onActivePeerIdsChange]);

  const handleSend = () => {
    const text = draft.trim();
    if (!text || !sendTarget.canSend) return;
    if (sendTarget.isPublic) {
      onSendPublicChat(text);
    } else if (sendTarget.recipientIds.length > 0) {
      onSendWhisper(sendTarget.recipientIds, text);
    }
    setDraft('');
  };

  const leftCount = leftKey ? privateThreadByKey.get(leftKey)?.messages.length || 0 : 0;
  const rightCount = rightKey ? privateThreadByKey.get(rightKey)?.messages.length || 0 : 0;
  const storytellerBroadcastCount = storytellerBroadcastKey
    ? privateThreadByKey.get(storytellerBroadcastKey)?.messages.length || 0
    : 0;
  const storytellerCount = storytellerKey
    ? privateThreadByKey.get(storytellerKey)?.messages.length || 0
    : 0;

  const openPrivateSection = () => {
    setChatSection('private');
    if (!activeKey || activeKey === 'public') {
      const restored =
        (isValidPrivateKey(lastPrivateKey) ? lastPrivateKey : '') ||
        privateThreads[0]?.key ||
        (!isStoryteller && (storytellerBroadcastKey || storytellerKey || leftKey || rightKey)) ||
        '';
      setActiveKey(restored);
      if (restored) {
        setLastPrivateKey(restored);
      }
    }
  };

  const selectPrivateThread = (key: string) => {
    setChatSection('private');
    setActiveKey(key);
    if (key && key !== 'public') {
      setLastPrivateKey(key);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
      {/* Top-level Public Chat vs Private Whispers tab bar */}
      <div
        role="tablist"
        aria-label="Chat section"
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '0.32rem',
          padding: '0.24rem',
          borderRadius: '8px',
          background: 'rgba(14, 10, 8, 0.72)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={chatSection === 'public'}
          data-testid="chat-tab-public"
          onClick={() => {
            setChatSection('public');
            setActiveKey('public');
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.32rem',
            padding: '0.38rem 0.45rem',
            borderRadius: '6px',
            border: `1px solid ${chatSection === 'public' ? 'rgba(245, 180, 65, 0.65)' : 'transparent'}`,
            background: chatSection === 'public' ? 'rgba(217, 145, 38, 0.24)' : 'transparent',
            color: chatSection === 'public' ? '#fde6b0' : 'var(--text-secondary)',
            fontSize: '0.74rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <Globe size={12} />
          <span>Public</span>
          {publicMessages.length > 0 && (
            <span style={{ fontSize: '0.64rem', opacity: 0.85 }}>({publicMessages.length})</span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={chatSection === 'private'}
          data-testid="chat-tab-private"
          onClick={openPrivateSection}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.32rem',
            padding: '0.38rem 0.45rem',
            borderRadius: '6px',
            border: `1px solid ${chatSection === 'private' ? 'rgba(176, 130, 210, 0.6)' : 'transparent'}`,
            background: chatSection === 'private' ? 'rgba(110, 64, 148, 0.28)' : 'transparent',
            color: chatSection === 'private' ? '#e7d2f8' : 'var(--text-secondary)',
            fontSize: '0.74rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <Lock size={12} />
          <span>Whispers</span>
          {privateThreads.length > 0 && (
            <span style={{ fontSize: '0.64rem', opacity: 0.85 }}>({privateThreads.length})</span>
          )}
        </button>
      </div>

      {/* Private Whispers controls & thread list (only rendered on the Whispers tab so Public Chat is never squeezed) */}
      {chatSection === 'private' && (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>

        {!isStoryteller && hasMultipleSTs && storytellerBroadcastKey && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
            <button
              type="button"
              onClick={() => selectPrivateThread(storytellerBroadcastKey)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.4rem',
                padding: '0.48rem 0.6rem',
                borderRadius: '7px',
                border: `1px solid ${activeKey === storytellerBroadcastKey ? 'var(--border-brass)' : 'var(--border-wax)'}`,
                background:
                  activeKey === storytellerBroadcastKey
                    ? 'var(--accent-brass-dim)'
                    : 'rgba(153, 38, 38, 0.14)',
                color: '#f2e6cf',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                }}
              >
                <Crown size={13} color="#e6cfa3" style={{ flexShrink: 0 }} />
                <span>Message Storytellers (All {allStorytellers.length})</span>
              </span>
              <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                {storytellerBroadcastCount}
              </span>
            </button>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', paddingLeft: '0.15rem' }}>
              {allStorytellers.map((st) => {
                const k = makeThreadKey(youId, st.id);
                const cnt = privateThreadByKey.get(k)?.messages.length || 0;
                const active = activeKey === k;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => selectPrivateThread(k)}
                    title={`Whisper ${st.name} individually`}
                    style={{
                      padding: '0.22rem 0.45rem',
                      borderRadius: '999px',
                      border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                      background: active ? 'var(--accent-brass-dim)' : 'rgba(212, 195, 160, 0.05)',
                      color: active ? '#f5e8cc' : 'var(--text-secondary)',
                      fontSize: '0.68rem',
                      cursor: 'pointer',
                    }}
                  >
                    DM {st.name}{cnt > 0 ? ` (${cnt})` : ''}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {!isStoryteller && !hasMultipleSTs && storytellerKey && (
          <button
            type="button"
            onClick={() => selectPrivateThread(storytellerKey)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.4rem',
              padding: '0.48rem 0.6rem',
              borderRadius: '7px',
              border: `1px solid ${activeKey === storytellerKey ? 'var(--border-brass)' : 'var(--border-wax)'}`,
              background:
                activeKey === storytellerKey
                  ? 'var(--accent-brass-dim)'
                  : 'rgba(153, 38, 38, 0.14)',
              color: '#f2e6cf',
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.8rem',
                fontWeight: 600,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              <Crown size={13} color="#e6cfa3" style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                DM Storyteller ({displayHostName})
              </span>
            </span>
            <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', flexShrink: 0 }}>
              {storytellerCount}
            </span>
          </button>
        )}

        {!isStoryteller && !isSpectator && (
          <>
            {leftNeighbor ? (
              sameNeighbor ? (
                <button
                  type="button"
                  onClick={() => leftKey && selectPrivateThread(leftKey)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.4rem',
                    padding: '0.48rem 0.6rem',
                    borderRadius: '7px',
                    border: `1px solid ${activeKey === leftKey ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: activeKey === leftKey ? 'var(--accent-brass-dim)' : 'rgba(212, 195, 160, 0.04)',
                    color: '#efe5d1',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <ArrowLeftRight size={13} /> {leftNeighbor.name}
                  </span>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                    {leftCount}
                  </span>
                </button>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem' }}>
                  <button
                    type="button"
                    onClick={() => leftKey && selectPrivateThread(leftKey)}
                    title={`Whisper left neighbor (${leftNeighbor.name})`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.3rem',
                      padding: '0.46rem 0.52rem',
                      borderRadius: '7px',
                      border: `1px solid ${activeKey === leftKey ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                      background: activeKey === leftKey ? 'var(--accent-brass-dim)' : 'rgba(212, 195, 160, 0.04)',
                      color: '#efe5d1',
                      cursor: 'pointer',
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.28rem',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <ArrowLeft size={12} style={{ flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{leftNeighbor.name}</span>
                    </span>
                    {leftCount > 0 && (
                      <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                        {leftCount}
                      </span>
                    )}
                  </button>

                  {rightNeighbor && (
                    <button
                      type="button"
                      onClick={() => rightKey && selectPrivateThread(rightKey)}
                      title={`Whisper right neighbor (${rightNeighbor.name})`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.3rem',
                        padding: '0.46rem 0.52rem',
                        borderRadius: '7px',
                        border: `1px solid ${activeKey === rightKey ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                        background: activeKey === rightKey ? 'var(--accent-brass-dim)' : 'rgba(212, 195, 160, 0.04)',
                        color: '#efe5d1',
                        cursor: 'pointer',
                        minWidth: 0,
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.28rem',
                          fontSize: '0.76rem',
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{rightNeighbor.name}</span>
                        <ArrowRight size={12} style={{ flexShrink: 0 }} />
                      </span>
                      {rightCount > 0 && (
                        <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                          {rightCount}
                        </span>
                      )}
                    </button>
                  )}
                </div>
              )
            ) : (
              <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', padding: '0.1rem 0.15rem' }}>
                Private whispers unlock once neighbors are seated to your left or right.
              </div>
            )}
          </>
        )}
        {isSpectator && !canSeeGrim && (
          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', padding: '0.1rem 0.15rem' }}>
            Private whispers between players stay hidden until the Storyteller approves your Grimoire request.
          </div>
        )}
      </div>

      {/* Storyteller: quick-whisper fellow Storytellers */}
      {isStoryteller && otherStorytellers.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Whisper Co-Storyteller
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
            {otherStorytellers.map((st) => {
              const key = makeThreadKey(youId, st.id);
              const isSelected = activeKey === key;
              return (
                <button
                  key={st.id}
                  type="button"
                  data-testid="whisper-co-st-btn"
                  className={`btn btn-sm ${isSelected ? 'btn-primary' : ''}`}
                  onClick={() => {
                    selectPrivateThread(key);
                    window.setTimeout(() => inputRef.current?.focus(), 40);
                  }}
                  style={{ fontSize: '0.74rem', padding: '0.24rem 0.52rem' }}
                >
                  <Lock size={11} />
                  <span>{st.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Storyteller: start a new DM with any seated player or fellow Storyteller */}
      {isStoryteller && (players.length > 0 || otherStorytellers.length > 0) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Direct Message
          </div>
          <select
            className="input"
            style={{ padding: '0.38rem 0.52rem', fontSize: '0.78rem' }}
            value={directTargetByKey.has(activeKey) ? activeKey : ''}
            onChange={(e) => {
              if (e.target.value) {
                selectPrivateThread(e.target.value);
                window.setTimeout(() => inputRef.current?.focus(), 40);
              }
            }}
          >
            <option value="">Select recipient to DM</option>
            {otherStorytellers.length > 0 && (
              <optgroup label="Storytellers">
                {otherStorytellers.map((st) => (
                  <option key={st.id} value={makeThreadKey(youId, st.id)}>
                    {st.name} (ST)
                  </option>
                ))}
              </optgroup>
            )}
            {players.length > 0 && (
              <optgroup label="Players">
                {players.map((p) => (
                  <option key={p.id} value={makeThreadKey(youId, p.id)}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
      )}
      </div>
      )}

      {/* Active conversation feed + input */}
      <div
        style={{
          borderTop: '1px solid var(--border-subtle)',
          paddingTop: '0.65rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.74rem', fontWeight: 600, color: '#e6cfa3' }}>
            {sendTarget.isPublic ? <Globe size={12} /> : <Lock size={12} />}
            {sendTarget.title}
          </span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0.18rem 0.5rem',
              borderRadius: '4px',
              fontSize: '0.68rem',
              fontWeight: 700,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              background: 'linear-gradient(180deg, #b5302a 0%, #861d1a 100%)',
              border: '1px solid #e06a60',
              color: '#fff5ec',
              boxShadow: '0 2px 6px rgba(153, 38, 38, 0.45)',
            }}
          >
            {sendTarget.isPublic ? 'Everyone' : 'Private'}
          </span>
        </div>

        <div
          ref={listRef}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
            minHeight: chatSection === 'public' ? '220px' : '120px',
            maxHeight: chatSection === 'public' ? '400px' : '260px',
            overflowY: 'auto',
            paddingRight: '0.15rem',
          }}
        >
          {activeMessages.length === 0 ? (
            <div
              className="serif-body"
              style={{
                fontSize: '0.82rem',
                color: 'var(--text-muted)',
                fontStyle: 'italic',
                padding: '0.6rem 0.2rem',
              }}
            >
              {sendTarget.isPublic
                ? 'No public messages yet. Say hello to the town square.'
                : 'No whispers here yet.'}
            </div>
          ) : (
            activeMessages.map((m) => {
              const mine = m.senderId === youId;
              const displaySenderName = liveNameById.get(m.senderId) || m.senderName;
              return (
                <div
                  key={m.id}
                  style={{
                    alignSelf: mine ? 'flex-end' : 'flex-start',
                    maxWidth: '88%',
                    padding: '0.42rem 0.58rem',
                    borderRadius: '7px',
                    background: mine ? 'rgba(153, 38, 38, 0.28)' : 'rgba(212, 195, 160, 0.08)',
                    border: `1px solid ${mine ? 'var(--border-wax)' : 'var(--border-subtle)'}`,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', marginBottom: '0.12rem' }}>
                    <span style={{ fontSize: '0.66rem', color: '#bfa980' }}>{displaySenderName}</span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                      {isStoryteller && silentWitnessActive && !sendTarget.isPublic && !mine && onRelayToTable && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '0.06rem 0.3rem', fontSize: '0.6rem', gap: '0.18rem', color: '#f3dfba' }}
                          title="Relay this message publicly to the Town Square"
                          onClick={() => onRelayToTable(m.senderId, displaySenderName, m.body)}
                        >
                          <Megaphone size={10} /> Relay
                        </button>
                      )}
                      {isStoryteller && mine && onDeleteWhisper && (
                        <button
                          type="button"
                          data-testid="delete-whisper-btn"
                          aria-label={`Clear message from ${displaySenderName}`}
                          title="Clear your message"
                          onClick={() => onDeleteWhisper(m.id)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '0.08rem',
                            border: 'none',
                            borderRadius: '4px',
                            background: 'transparent',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            lineHeight: 1,
                          }}
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="serif-body" style={{ fontSize: '0.88rem', lineHeight: 1.32, color: '#efe5d1' }}>
                    {m.body}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {sendTarget.canSend ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            {sendTarget.isPublic ? (
              <div
                data-testid="public-chat-warning-banner"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '0.26rem 0.5rem',
                  borderRadius: '6px',
                  background: 'rgba(217, 145, 38, 0.2)',
                  border: '1px solid rgba(245, 180, 65, 0.65)',
                  color: '#fde6b0',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  whiteSpace: 'nowrap',
                  textAlign: 'center',
                }}
              >
                Public Chat: Visible to Everyone
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.32rem',
                  padding: '0.22rem 0.48rem',
                  borderRadius: '6px',
                  background: 'rgba(110, 64, 148, 0.18)',
                  border: '1px solid rgba(176, 130, 210, 0.4)',
                  color: '#dfc7f5',
                  fontSize: '0.67rem',
                  fontWeight: 600,
                }}
              >
                <Lock size={10} />
                <span>Private: {sendTarget.title}</span>
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              <input
                ref={inputRef}
                className="input"
                style={{
                  padding: '0.4rem 0.55rem',
                  fontSize: '0.82rem',
                  borderColor: sendTarget.isPublic
                    ? 'rgba(245, 180, 65, 0.72)'
                    : 'rgba(176, 130, 210, 0.45)',
                }}
                placeholder={sendTarget.placeholder}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleSend}
                title={sendTarget.isPublic ? 'Post publicly to everyone at the table' : 'Send private whisper'}
                style={
                  sendTarget.isPublic
                    ? {
                        background: 'linear-gradient(180deg, #e09a2b, #b36f14)',
                        borderColor: '#f8cb74',
                        color: '#1b1108',
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }
                    : {
                        background: 'linear-gradient(180deg, #744499, #4f2a6d)',
                        borderColor: 'rgba(202, 162, 232, 0.55)',
                        color: '#f5ecfc',
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }
                }
              >
                <Send size={12} />
                <span>{sendTarget.isPublic ? 'Post Publicly' : 'Whisper'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
            {sendTarget.placeholder}
          </div>
        )}
      </div>

      {/* Storyteller & Grim-approved Spectators: private whisper history list below the chat window */}
      {chatSection === 'private' && (isStoryteller || canSeeGrim) && privateThreads.length > 0 && (
        <div
          style={{
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: '0.55rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.3rem',
            maxHeight: '210px',
            overflowY: 'auto',
            paddingRight: '0.15rem',
          }}
        >
          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Private DMs &amp; Whispers
          </div>
          {privateThreads.map((t) => {
            const last = t.messages[t.messages.length - 1];
            const isSelected = activeKey === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => selectPrivateThread(t.key)}
                style={{
                  textAlign: 'left',
                  padding: '0.45rem 0.58rem',
                  borderRadius: '7px',
                  border: `1px solid ${isSelected ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                  background: isSelected ? 'var(--accent-brass-dim)' : 'rgba(212, 195, 160, 0.04)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.12rem',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                  <span style={{ fontSize: '0.76rem', fontWeight: 600, color: '#efe5d1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {t.label}
                  </span>
                  <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                    {t.messages.length}
                  </span>
                </div>
                {last && (
                  <div
                    className="serif-body"
                    style={{
                      fontSize: '0.78rem',
                      color: 'var(--text-secondary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <strong>{last.senderName}:</strong> {last.body}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {chatSection === 'private' && isSpectator && canSeeGrim && privateThreads.length === 0 && (
        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', padding: '0.1rem 0.15rem' }}>
          No private whispers between players yet. They will appear here as players chat.
        </div>
      )}
    </div>
  );
};
