import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Send, Sparkles, Users } from 'lucide-react';
import type { Player, PlayerNotice, Role } from '../types/game';
import { RoleIcon, TEAM_COLORS } from './RoleIcon';

interface Props {
  players: Player[];
  roles: Role[];
  bluffs: string[];
  notices?: PlayerNotice[];
  onSendNotice?: (payload: {
    targetId: string;
    roleId?: string;
    title: string;
    body: string;
    roleIds: string[];
    playerIds: string[];
  }) => void;
}

interface CardOverride {
  excludedIds?: Set<string>;
  extraIds?: string[];
  includeBluffs?: boolean;
  skipped?: boolean;
  customBody?: string;
}

export const EvilTeamIntroPanel: React.FC<Props> = ({
  players,
  roles,
  bluffs,
  notices = [],
  onSendNotice,
}) => {
  const roleById = useMemo(() => {
    const m = new Map<string, Role>();
    for (const r of roles) m.set(r.id, r);
    return m;
  }, [roles]);

  const seatedPlayers = useMemo(() => players.filter((p) => !p.isEmpty), [players]);

  const { fiends, accomplices } = useMemo(() => {
    const f: Player[] = [];
    const a: Player[] = [];
    for (const p of seatedPlayers) {
      const r = p.roleId ? roleById.get(p.roleId) : undefined;
      if (!r) continue;
      if (r.team === 'fiend') f.push(p);
      else if (r.team === 'accomplice') a.push(p);
    }
    return { fiends: f, accomplices: a };
  }, [seatedPlayers, roleById]);

  const isSmallTable = seatedPlayers.length < 7;
  const [expanded, setExpanded] = useState<boolean>(() => seatedPlayers.length >= 7);
  const [overrides, setOverrides] = useState<Record<string, CardOverride>>({});
  const [localSentIds, setLocalSentIds] = useState<Set<string>>(() => new Set());

  const bluffRoles = useMemo(
    () => bluffs.map((id) => roleById.get(id)).filter((r): r is Role => Boolean(r)),
    [bluffs, roleById]
  );

  // Detect intro cards already dispatched this game via the notices log
  const sentFromNotices = useMemo(() => {
    const s = new Set<string>();
    for (const n of notices) {
      if (n.title === 'Fiend Info' || n.title === 'Accomplice Info') {
        s.add(n.targetId);
      }
    }
    return s;
  }, [notices]);

  const cards = useMemo(() => {
    const list: {
      recipient: Player;
      recipientRole?: Role;
      kind: 'fiend' | 'accomplice';
      title: string;
      defaultPlayerIds: string[];
      defaultIncludeBluffs: boolean;
    }[] = [];

    for (const f of fiends) {
      list.push({
        recipient: f,
        recipientRole: f.roleId ? roleById.get(f.roleId) : undefined,
        kind: 'fiend',
        title: 'Fiend Info',
        defaultPlayerIds: accomplices.map((a) => a.id),
        defaultIncludeBluffs: bluffRoles.length > 0,
      });
    }
    for (const a of accomplices) {
      const others = [
        ...fiends.map((f) => f.id),
        ...accomplices.filter((o) => o.id !== a.id).map((o) => o.id),
      ];
      list.push({
        recipient: a,
        recipientRole: a.roleId ? roleById.get(a.roleId) : undefined,
        kind: 'accomplice',
        title: 'Accomplice Info',
        defaultPlayerIds: others,
        defaultIncludeBluffs: false,
      });
    }
    return list;
  }, [fiends, accomplices, roleById, bluffRoles.length]);

  if (cards.length === 0 || !onSendNotice) return null;

  const updateOverride = (playerId: string, updater: (prev: CardOverride) => CardOverride) => {
    setOverrides((prev) => ({
      ...prev,
      [playerId]: updater(prev[playerId] || {}),
    }));
  };

  const resolveCard = (card: (typeof cards)[number]) => {
    const ov = overrides[card.recipient.id] || {};
    const excluded = ov.excludedIds || new Set<string>();
    const extras = ov.extraIds || [];
    const candidateIds = Array.from(new Set([...card.defaultPlayerIds, ...extras]));
    const activePlayerIds = candidateIds.filter((id) => !excluded.has(id));
    const includeBluffs = ov.includeBluffs ?? card.defaultIncludeBluffs;
    const activeRoleIds = includeBluffs ? bluffRoles.map((r) => r.id) : [];
    const skipped = Boolean(ov.skipped);
    const isSent = localSentIds.has(card.recipient.id) || sentFromNotices.has(card.recipient.id);

    const activePlayers = activePlayerIds
      .map((id) => seatedPlayers.find((p) => p.id === id))
      .filter((p): p is Player => Boolean(p));

    let defaultBody = '';
    if (card.kind === 'fiend') {
      const allyNames = activePlayers.map((p) => p.name);
      const allyPart =
        allyNames.length === 0
          ? 'You have no Accomplices shown.'
          : allyNames.length === 1
          ? `Your Accomplice is ${allyNames[0]}.`
          : `Your Accomplices are ${allyNames.join(', ')}.`;
      const bluffPart =
        activeRoleIds.length > 0
          ? ` These ${activeRoleIds.length} ${activeRoleIds.length === 1 ? 'role is' : 'roles are'} not in play.`
          : '';
      defaultBody = `${allyPart}${bluffPart}`;
    } else {
      const fiendNames = activePlayers
        .filter((p) => {
          const r = p.roleId ? roleById.get(p.roleId) : undefined;
          return r?.team === 'fiend';
        })
        .map((p) => p.name);
      const otherNames = activePlayers
        .filter((p) => {
          const r = p.roleId ? roleById.get(p.roleId) : undefined;
          return r?.team !== 'fiend';
        })
        .map((p) => p.name);

      const parts: string[] = [];
      if (fiendNames.length === 1) {
        parts.push(`Your Fiend is ${fiendNames[0]}.`);
      } else if (fiendNames.length > 1) {
        parts.push(`Your Fiends are ${fiendNames.join(', ')}.`);
      }
      if (otherNames.length === 1) {
        parts.push(`Fellow Accomplice: ${otherNames[0]}.`);
      } else if (otherNames.length > 1) {
        parts.push(`Fellow Accomplices: ${otherNames.join(', ')}.`);
      }
      if (parts.length === 0) {
        parts.push('No evil teammates are shown.');
      }
      if (activeRoleIds.length > 0) {
        parts.push(`Not in play: ${bluffRoles.map((r) => r.name).join(', ')}.`);
      }
      defaultBody = parts.join(' ');
    }

    const body = ov.customBody !== undefined ? ov.customBody : defaultBody;
    return {
      candidateIds,
      excluded,
      activePlayerIds,
      includeBluffs,
      activeRoleIds,
      skipped,
      isSent,
      body,
    };
  };

  const resolvedCards = cards.map((card) => ({ card, resolved: resolveCard(card) }));
  const sentCount = resolvedCards.filter((x) => x.resolved.isSent).length;
  const readyToSendAll = resolvedCards.filter((x) => !x.resolved.skipped && !x.resolved.isSent);

  const sendCard = (card: (typeof cards)[number]) => {
    const res = resolveCard(card);
    onSendNotice({
      targetId: card.recipient.id,
      roleId: card.recipient.roleId,
      title: card.title,
      body: res.body.trim() || card.title,
      roleIds: res.activeRoleIds,
      playerIds: res.activePlayerIds,
    });
    setLocalSentIds((prev) => {
      const next = new Set(prev);
      next.add(card.recipient.id);
      return next;
    });
  };

  const handleSendAll = () => {
    for (const item of readyToSendAll) {
      sendCard(item.card);
    }
  };

  return (
    <div
      data-testid="evil-team-intro-panel"
      style={{
        borderRadius: '10px',
        border: '1px solid rgba(196, 152, 82, 0.42)',
        background: 'linear-gradient(180deg, rgba(46, 26, 22, 0.72), rgba(24, 16, 14, 0.85))',
        padding: '0.7rem 0.85rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
      }}
    >
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            background: 'transparent',
            border: 'none',
            padding: 0,
            color: '#f2e6cf',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <Users size={15} color="#d9897d" />
          <span style={{ fontWeight: 700, fontSize: '0.86rem' }}>
            Opening Evil Team Intro
          </span>
          <span className="badge" style={{ fontSize: '0.64rem' }}>
            {sentCount}/{cards.length} sent
          </span>
          {expanded ? <ChevronUp size={14} color="var(--text-muted)" /> : <ChevronDown size={14} color="var(--text-muted)" />}
        </button>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          {readyToSendAll.length > 0 ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              data-testid="evil-intro-send-all-btn"
              onClick={handleSendAll}
            >
              <Send size={12} /> Send All ({readyToSendAll.length})
            </button>
          ) : (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                fontSize: '0.72rem',
                color: '#a5c79b',
                fontWeight: 600,
              }}
            >
              <Check size={13} /> All active cards sent
            </span>
          )}
        </div>
      </div>

      {expanded && (
        <>
          {isSmallTable && (
            <div
              style={{
                fontSize: '0.74rem',
                color: '#f2c89b',
                background: 'rgba(196, 152, 82, 0.14)',
                border: '1px solid rgba(196, 152, 82, 0.4)',
                borderRadius: '7px',
                padding: '0.42rem 0.6rem',
                lineHeight: 1.38,
              }}
            >
              Small table ({seatedPlayers.length} seated): opening evil team info and bluffs are normally skipped below 7 players. You can still send cards manually if your script calls for it.
            </div>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: '0.6rem',
            }}
          >
            {resolvedCards.map(({ card, resolved }) => {
              const availableExtras = seatedPlayers.filter(
                (p) => p.id !== card.recipient.id && !resolved.candidateIds.includes(p.id)
              );
              return (
                <div
                  key={card.recipient.id}
                  data-testid={`evil-intro-card-${card.recipient.id}`}
                  style={{
                    borderRadius: '8px',
                    padding: '0.65rem 0.7rem',
                    background: 'rgba(15, 11, 9, 0.72)',
                    border: `1px solid ${
                      resolved.isSent
                        ? 'rgba(126, 179, 114, 0.55)'
                        : resolved.skipped
                        ? 'rgba(212, 195, 160, 0.12)'
                        : 'var(--border-subtle)'
                    }`,
                    opacity: resolved.skipped ? 0.58 : 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.48rem',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    {/* Card Header */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
                        {card.recipientRole && <RoleIcon role={card.recipientRole} size={18} />}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.63rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: card.kind === 'fiend' ? '#f08a80' : '#e0a96d', fontWeight: 700 }}>
                            {card.title}
                          </div>
                          <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#f2e6cf', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {card.recipient.name}{' '}
                            {card.recipientRole && (
                              <span style={{ fontWeight: 500, fontSize: '0.73rem', color: TEAM_COLORS[card.recipientRole.team] || 'var(--text-muted)' }}>
                                ({card.recipientRole.name})
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: '0.12rem 0.38rem', fontSize: '0.64rem' }}
                        onClick={() =>
                          updateOverride(card.recipient.id, (prev) => ({ ...prev, skipped: !prev.skipped }))
                        }
                        title={resolved.skipped ? 'Include this card in Send All' : 'Skip this card'}
                      >
                        {resolved.skipped ? 'Include' : 'Skip'}
                      </button>
                    </div>

                    {/* Clickable Player Chips */}
                    <div>
                      <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', marginBottom: '0.24rem' }}>
                        Shown players (click to toggle):
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', alignItems: 'center' }}>
                        {resolved.candidateIds.map((pid) => {
                          const p = seatedPlayers.find((x) => x.id === pid);
                          if (!p) return null;
                          const pr = p.roleId ? roleById.get(p.roleId) : undefined;
                          const isExcluded = resolved.excluded.has(pid);
                          return (
                            <button
                              key={pid}
                              type="button"
                              onClick={() =>
                                updateOverride(card.recipient.id, (prev) => {
                                  const nextEx = new Set(prev.excludedIds || []);
                                  if (nextEx.has(pid)) nextEx.delete(pid);
                                  else nextEx.add(pid);
                                  return { ...prev, excludedIds: nextEx };
                                })
                              }
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.22rem',
                                padding: '0.16rem 0.42rem',
                                borderRadius: '999px',
                                fontSize: '0.7rem',
                                cursor: 'pointer',
                                border: `1px solid ${isExcluded ? 'var(--border-subtle)' : 'rgba(206, 98, 92, 0.55)'}`,
                                background: isExcluded ? 'transparent' : 'rgba(153, 38, 38, 0.24)',
                                color: isExcluded ? 'var(--text-muted)' : '#f2e6cf',
                                textDecoration: isExcluded ? 'line-through' : undefined,
                                opacity: isExcluded ? 0.65 : 1,
                              }}
                              title={isExcluded ? `Click to include ${p.name}` : `Click to exclude ${p.name}`}
                            >
                              <span>{p.name}</span>
                              {pr && (
                                <span style={{ fontSize: '0.62rem', color: TEAM_COLORS[pr.team] || 'var(--text-muted)' }}>
                                  ({pr.name})
                                </span>
                              )}
                            </button>
                          );
                        })}

                        {availableExtras.length > 0 && (
                          <select
                            className="input"
                            aria-label={`Add player to ${card.recipient.name}'s intro card`}
                            value=""
                            onChange={(e) => {
                              const pid = e.target.value;
                              if (!pid) return;
                              updateOverride(card.recipient.id, (prev) => {
                                const nextEx = new Set(prev.excludedIds || []);
                                nextEx.delete(pid);
                                return {
                                  ...prev,
                                  excludedIds: nextEx,
                                  extraIds: Array.from(new Set([...(prev.extraIds || []), pid])),
                                };
                              });
                            }}
                            style={{
                              width: 'auto',
                              padding: '0.14rem 0.35rem',
                              fontSize: '0.66rem',
                              height: '24px',
                            }}
                          >
                            <option value="">+ Add player</option>
                            {availableExtras.map((p) => {
                              const pr = p.roleId ? roleById.get(p.roleId) : undefined;
                              return (
                                <option key={p.id} value={p.id}>
                                  {p.name}{pr ? ` (${pr.name})` : ''}
                                </option>
                              );
                            })}
                          </select>
                        )}
                      </div>
                    </div>

                    {/* Bluffs toggle & chips */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.24rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem' }}>
                        <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                          <Sparkles size={11} color="#c49852" /> Out-of-play Bluffs
                        </span>
                        {bluffRoles.length > 0 && (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={resolved.includeBluffs}
                            onClick={() =>
                              updateOverride(card.recipient.id, (prev) => ({
                                ...prev,
                                includeBluffs: !(prev.includeBluffs ?? card.defaultIncludeBluffs),
                              }))
                            }
                            style={{
                              padding: '0.1rem 0.42rem',
                              borderRadius: '999px',
                              fontSize: '0.64rem',
                              cursor: 'pointer',
                              border: `1px solid ${resolved.includeBluffs ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                              background: resolved.includeBluffs ? 'var(--accent-brass-dim)' : 'transparent',
                              color: resolved.includeBluffs ? '#f2e6cf' : 'var(--text-muted)',
                            }}
                          >
                            {resolved.includeBluffs ? 'Included' : 'Off'}
                          </button>
                        )}
                      </div>
                      {bluffRoles.length === 0 ? (
                        card.kind === 'fiend' && (
                          <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                            No bluffs selected yet. Choose bluffs in the Bluffs panel to attach them automatically.
                          </div>
                        )
                      ) : resolved.includeBluffs ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                          {bluffRoles.map((r) => (
                            <span
                              key={r.id}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.22rem',
                                padding: '0.14rem 0.4rem',
                                borderRadius: '999px',
                                fontSize: '0.68rem',
                                background: 'rgba(196, 152, 82, 0.16)',
                                border: '1px solid rgba(196, 152, 82, 0.45)',
                                color: '#f5e2ba',
                              }}
                            >
                              <RoleIcon role={r} size={12} />
                              {r.name}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    {/* Editable Message */}
                    <input
                      className="input"
                      style={{ fontSize: '0.73rem', padding: '0.3rem 0.45rem' }}
                      value={resolved.body}
                      onChange={(e) =>
                        updateOverride(card.recipient.id, (prev) => ({ ...prev, customBody: e.target.value }))
                      }
                      aria-label={`Message for ${card.recipient.name}`}
                    />
                  </div>

                  {/* Card Footer */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem', paddingTop: '0.15rem' }}>
                    <span style={{ fontSize: '0.67rem', color: resolved.isSent ? '#a5c79b' : 'var(--text-muted)', fontWeight: resolved.isSent ? 600 : 400 }}>
                      {resolved.isSent ? 'Sent' : resolved.skipped ? 'Skipped' : 'Ready'}
                    </span>
                    <button
                      type="button"
                      className={`btn btn-sm ${resolved.isSent ? '' : 'btn-primary'}`}
                      data-testid={`evil-intro-send-${card.recipient.id}`}
                      disabled={resolved.skipped}
                      onClick={() => sendCard(card)}
                    >
                      <Send size={11} /> {resolved.isSent ? 'Resend' : `Send to ${card.recipient.name}`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
