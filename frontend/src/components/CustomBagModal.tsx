import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Plus, Shuffle, Sparkles, Trash2, Users, X } from 'lucide-react';
import type { Player, Role, TeamType } from '../types/game';
import { getEffectiveDisguiseTeams } from '../roleDisguise';
import { GrimMinimizedPill, GrimPeekButton, useGrimPeek } from './GrimPeekControls';
import { RoleIcon, TEAM_COLORS, TEAM_LABELS } from './RoleIcon';
import { RoleTooltip } from './RoleTooltip';

interface Props {
  open: boolean;
  scriptName: string;
  roles: Role[];
  players: Player[];
  distributions?: Record<string, Record<string, number>>;
  onClose: () => void;
  onDeal: (payload: {
    assignments: Record<string, string>;
    roleIds: string[];
    perceivedRoles: Record<string, string>;
    openBluffsAfter: boolean;
  }) => void;
}

type BagTeam = 'citizen' | 'stranger' | 'accomplice' | 'fiend';
const BAG_TEAMS: BagTeam[] = ['citizen', 'stranger', 'accomplice', 'fiend'];
const TEAM_PLURALS: Record<BagTeam, string> = {
  citizen: 'Citizens',
  stranger: 'Strangers',
  accomplice: 'Accomplices',
  fiend: 'Fiends',
};

function getStandardDistribution(
  playerCount: number,
  distributions?: Record<string, Record<string, number>>
): Record<BagTeam, number> {
  const n = Math.max(0, playerCount);
  if (n === 0) return { citizen: 0, stranger: 0, accomplice: 0, fiend: 0 };
  const row = distributions?.[String(n)];
  if (row) {
    return {
      citizen: row.citizen ?? 0,
      stranger: row.stranger ?? 0,
      accomplice: row.accomplice ?? 0,
      fiend: row.fiend ?? 0,
    };
  }
  const fiend = 1;
  let accomplice = 1;
  let stranger = 0;
  if (n >= 15) {
    accomplice = 3;
    stranger = 2;
  } else if (n >= 14) {
    accomplice = 3;
    stranger = 1;
  } else if (n >= 13) {
    accomplice = 3;
    stranger = 0;
  } else if (n === 12) {
    accomplice = 2;
    stranger = 2;
  } else if (n === 11) {
    accomplice = 2;
    stranger = 1;
  } else if (n === 10) {
    accomplice = 2;
    stranger = 0;
  } else if (n === 9) {
    accomplice = 1;
    stranger = 2;
  } else if (n === 8) {
    accomplice = 1;
    stranger = 1;
  } else if (n === 7) {
    accomplice = 1;
    stranger = 0;
  } else if (n === 6) {
    accomplice = 1;
    stranger = 1;
  } else {
    accomplice = n >= 4 ? 1 : 0;
    stranger = 0;
  }
  const citizen = Math.max(0, n - fiend - accomplice - stranger);
  return { citizen, stranger, accomplice, fiend };
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getRoleStrangerDelta(role: Role | undefined): number {
  if (!role) return 0;
  if (role.setupModifiers && role.setupModifiers.length > 0) {
    let total = 0;
    for (const mod of role.setupModifiers) {
      if (mod.kind !== 'team_delta') continue;
      const t = mod.team.toLowerCase().trim();
      if (t !== 'stranger' && t !== 'outsider') continue;
      if (typeof mod.delta === 'number') {
        total += mod.delta;
      }
    }
    return total;
  }
  if (!role.setup) return 0;
  const ability = role.ability || '';
  if (/(-1\s+or\s+\+1|\+1\s+or\s+-1)\s*(stranger|outsider)s?/i.test(ability)) return 0;
  if (/(\+2\s*(stranger|outsider)s?|adds?\s+(two|2)\s+(extra\s+)?(stranger|outsider)s?|two\s+extra\s+(stranger|outsider)s?)/i.test(ability)) {
    return 2;
  }
  if (/(\+1\s*(stranger|outsider)s?|adds?\s+(one|1)\s+(extra\s+)?(stranger|outsider)s?|one\s+extra\s+(stranger|outsider)s?)/i.test(ability)) {
    return 1;
  }
  if (/(-\s*1\s*(stranger|outsider)s?|removes?\s+(one|1)\s+(stranger|outsider)s?)/i.test(ability)) {
    return -1;
  }
  return 0;
}

export const CustomBagModal: React.FC<Props> = ({
  open,
  scriptName,
  roles,
  players,
  distributions,
  onClose,
  onDeal,
}) => {
  const playableRoles = useMemo(
    () => roles.filter((r) => r.team !== 'myth'),
    [roles]
  );
  const roleMap = useMemo(
    () => new Map<string, Role>(playableRoles.map((r) => [r.id, r])),
    [playableRoles]
  );
  const sortedPlayers = useMemo(
    () => [...players].sort((a, b) => a.seat - b.seat),
    [players]
  );

  const [step, setStep] = useState<'compose' | 'seats'>('compose');
  const [bagRoleIds, setBagRoleIds] = useState<string[]>([]);
  const [seatAssignments, setSeatAssignments] = useState<Record<string, string>>({});
  const [perceivedRoles, setPerceivedRoles] = useState<Record<string, string>>({});
  const [heldRoleId, setHeldRoleId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [teamFilter, setTeamFilter] = useState<'all' | BagTeam | 'wanderer'>('all');
  const wasOpenRef = useRef(false);

  // Initialize from currently assigned roles only when the modal transitions from closed -> open.
  // Do not reset on background WebSocket state updates while the Storyteller is editing the bag.
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setStep('compose');
    setHeldRoleId(null);
    setSearchQuery('');
    setTeamFilter('all');

    const initialAssignments: Record<string, string> = {};
    const initialPerceived: Record<string, string> = {};
    const initialBag: string[] = [];
    const seen = new Set<string>();
    for (const p of sortedPlayers) {
      if (p.roleId && roleMap.has(p.roleId)) {
        initialAssignments[p.id] = p.roleId;
        if (p.perceivedRoleId && roleMap.has(p.perceivedRoleId)) {
          initialPerceived[p.roleId] = p.perceivedRoleId;
        }
        if (!seen.has(p.roleId)) {
          seen.add(p.roleId);
          initialBag.push(p.roleId);
        }
      }
    }
    setBagRoleIds(initialBag);
    setSeatAssignments(initialAssignments);
    setPerceivedRoles(initialPerceived);
  }, [open, sortedPlayers, roleMap]);

  const hasWanderers = useMemo(
    () => playableRoles.some((r) => r.team === 'wanderer'),
    [playableRoles]
  );

  const setupRolesInBag = useMemo(
    () =>
      bagRoleIds
        .map((id) => roleMap.get(id))
        .filter((r): r is Role => Boolean(r && r.setup)),
    [bagRoleIds, roleMap]
  );

  const wandererCountInBag = useMemo(
    () => bagRoleIds.filter((id) => roleMap.get(id)?.team === 'wanderer').length,
    [bagRoleIds, roleMap]
  );

  const basePlayerCount = Math.max(0, sortedPlayers.length - wandererCountInBag);

  const targetDist = useMemo(() => {
    const base = getStandardDistribution(basePlayerCount, distributions);
    const strangerDelta = setupRolesInBag.reduce((sum, r) => sum + getRoleStrangerDelta(r), 0);
    if (strangerDelta !== 0) {
      const maxGood = base.citizen + base.stranger;
      const nextStranger = Math.max(0, Math.min(maxGood, base.stranger + strangerDelta));
      return {
        ...base,
        citizen: Math.max(0, maxGood - nextStranger),
        stranger: nextStranger,
      };
    }
    return base;
  }, [basePlayerCount, distributions, setupRolesInBag]);

  const bagCounts = useMemo(() => {
    const counts: Record<BagTeam, number> = { citizen: 0, stranger: 0, accomplice: 0, fiend: 0 };
    for (const id of bagRoleIds) {
      const r = roleMap.get(id);
      if (r && r.team in counts) {
        counts[r.team as BagTeam]++;
      }
    }
    return counts;
  }, [bagRoleIds, roleMap]);

  const unassignedPool = useMemo(() => {
    const assigned = new Set(Object.values(seatAssignments));
    return bagRoleIds.filter((id) => !assigned.has(id));
  }, [bagRoleIds, seatAssignments]);

  const grimPeek = useGrimPeek(open, true);

  if (!open) return null;

  const toggleBagRole = (roleId: string) => {
    setBagRoleIds((prev) => {
      if (prev.includes(roleId)) {
        setSeatAssignments((sa) => {
          const next = { ...sa };
          for (const pid of Object.keys(next)) {
            if (next[pid] === roleId) delete next[pid];
          }
          return next;
        });
        if (heldRoleId === roleId) setHeldRoleId(null);
        return prev.filter((id) => id !== roleId);
      }
      return [...prev, roleId];
    });
  };

  const autoFillRemaining = () => {
    const next = [...bagRoleIds];
    const counts = { ...bagCounts };
    for (const team of ['fiend', 'accomplice', 'stranger', 'citizen'] as BagTeam[]) {
      const needed = Math.max(0, targetDist[team] - counts[team]);
      if (needed <= 0) continue;
      const pool = shuffleArray(
        playableRoles.filter((r) => r.team === team && !next.includes(r.id))
      );
      for (let i = 0; i < needed && i < pool.length; i++) {
        next.push(pool[i].id);
        counts[team]++;
      }
    }
    setBagRoleIds(next);
  };

  const generateRandomBag = () => {
    const keptWanderers = bagRoleIds.filter((id) => roleMap.get(id)?.team === 'wanderer');
    const coreCount = Math.max(0, sortedPlayers.length - keptWanderers.length);
    const base = getStandardDistribution(coreCount, distributions);
    const next: string[] = [...keptWanderers];
    const pickTeam = (team: BagTeam, count: number) => {
      const pool = shuffleArray(
        playableRoles.filter((r) => r.team === team && !next.includes(r.id))
      );
      for (let i = 0; i < count && i < pool.length; i++) {
        next.push(pool[i].id);
      }
    };
    pickTeam('fiend', base.fiend);
    pickTeam('accomplice', base.accomplice);
    const strangerDelta = next.reduce((sum, id) => sum + getRoleStrangerDelta(roleMap.get(id)), 0);
    const maxGood = base.citizen + base.stranger;
    const strangerTarget = Math.max(0, Math.min(maxGood, base.stranger + strangerDelta));
    const citizenTarget = Math.max(0, maxGood - strangerTarget);
    pickTeam('stranger', strangerTarget);
    pickTeam('citizen', citizenTarget);

    setBagRoleIds(next);
    setSeatAssignments({});
    setPerceivedRoles({});
    setHeldRoleId(null);
  };

  const clearBag = () => {
    setBagRoleIds([]);
    setSeatAssignments({});
    setPerceivedRoles({});
    setHeldRoleId(null);
  };

  const shuffleWholeBagToSeats = () => {
    if (bagRoleIds.length === 0) return;
    onDeal({
      assignments: {},
      roleIds: bagRoleIds,
      perceivedRoles,
      openBluffsAfter: false,
    });
  };

  const handleSeatClick = (playerId: string) => {
    if (heldRoleId) {
      setSeatAssignments((prev) => {
        const next = { ...prev };
        for (const pid of Object.keys(next)) {
          if (next[pid] === heldRoleId) delete next[pid];
        }
        next[playerId] = heldRoleId;
        return next;
      });
      setHeldRoleId(null);
    } else if (seatAssignments[playerId]) {
      setSeatAssignments((prev) => {
        const next = { ...prev };
        delete next[playerId];
        return next;
      });
    }
  };

  const handleDropdownAssign = (playerId: string, roleId: string) => {
    setSeatAssignments((prev) => {
      const next = { ...prev };
      if (!roleId) {
        delete next[playerId];
        return next;
      }
      const prevOwner = Object.keys(next).find((pid) => pid !== playerId && next[pid] === roleId);
      const currentOnTarget = next[playerId];
      if (prevOwner) {
        if (currentOnTarget) next[prevOwner] = currentOnTarget;
        else delete next[prevOwner];
      }
      next[playerId] = roleId;
      return next;
    });
    setHeldRoleId(null);
  };

  const shuffleRemainingSeats = () => {
    const openSeats = sortedPlayers.filter((p) => !seatAssignments[p.id]);
    const pool = shuffleArray(unassignedPool);
    if (openSeats.length === 0 || pool.length === 0) return;
    setSeatAssignments((prev) => {
      const next = { ...prev };
      openSeats.forEach((p, idx) => {
        if (pool[idx]) next[p.id] = pool[idx];
      });
      return next;
    });
    setHeldRoleId(null);
  };

  const handleConfirmDeal = (openBluffsAfter: boolean) => {
    onDeal({
      assignments: seatAssignments,
      roleIds: unassignedPool,
      perceivedRoles,
      openBluffsAfter,
    });
  };

  const playerCount = sortedPlayers.length;
  const totalInBag = bagRoleIds.length;
  const assignedCount = Object.keys(seatAssignments).length;
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleTeams: TeamType[] =
    teamFilter === 'all'
      ? hasWanderers
        ? [...BAG_TEAMS, 'wanderer']
        : BAG_TEAMS
      : [teamFilter];

  const teamOrder: Record<TeamType, number> = {
    citizen: 0,
    stranger: 1,
    accomplice: 2,
    fiend: 3,
    wanderer: 4,
    myth: 5,
  };
  const sortedSelectedRoles = bagRoleIds
    .map((id) => roleMap.get(id))
    .filter((r): r is Role => Boolean(r))
    .sort((a, b) => teamOrder[a.team] - teamOrder[b.team] || a.name.localeCompare(b.name));

  const disguisedRolesInBag = sortedSelectedRoles.filter(
    (r) => getEffectiveDisguiseTeams(r).length > 0
  );

  if (grimPeek.minimized) {
    return (
      <GrimMinimizedPill
        title={`Custom Bag · ${totalInBag}/${playerCount}`}
        subtitle={`${scriptName} · Click to restore`}
        offsetBottomPx={68}
        onRestore={() => grimPeek.setMinimized(false)}
        onClose={onClose}
      />
    );
  }

  return (
    <div className="modal-backdrop" style={grimPeek.backdropStyle} onClick={onClose}>
      <div
        className="modal-panel"
        style={{
          maxWidth: '1040px',
          width: 'min(1040px, 96vw)',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
          borderColor: 'var(--border-brass)',
          overflow: 'hidden',
          ...grimPeek.panelStyle,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
            paddingBottom: '0.65rem',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div style={grimPeek.contentStyle}>
            <div
              style={{
                fontSize: '0.68rem',
                color: '#e6cfa3',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
              }}
            >
              {scriptName} ·{' '}
              {wandererCountInBag > 0
                ? `${basePlayerCount} Base ${basePlayerCount === 1 ? 'Player' : 'Players'} (+${wandererCountInBag}W)`
                : `${playerCount} Seated ${playerCount === 1 ? 'Player' : 'Players'}`}
            </div>
            <h2 className="display-title" style={{ margin: '0.15rem 0 0', fontSize: '1.25rem', color: '#f2e6cf' }}>
              Custom Bag Builder
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <GrimPeekButton
              peeking={grimPeek.peeking}
              onPeekChange={grimPeek.setPeeking}
              onMinimize={() => grimPeek.setMinimized(true)}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', ...grimPeek.contentStyle }}>
            <button
              type="button"
              className={`btn btn-sm ${step === 'compose' ? 'btn-primary' : ''}`}
              onClick={() => setStep('compose')}
            >
              1. Compose Bag ({totalInBag}/{playerCount})
            </button>
            <span style={{ color: '#8f7a5e', fontSize: '0.8rem' }}>&rarr;</span>
            <button
              type="button"
              className={`btn btn-sm ${step === 'seats' ? 'btn-primary' : ''}`}
              onClick={() => setStep('seats')}
              disabled={bagRoleIds.length === 0}
            >
              2. Assign Seats ({assignedCount}/{playerCount})
            </button>
            <button type="button" className="btn btn-sm" onClick={onClose} title="Close">
              <X size={15} />
            </button>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', flex: 1, minHeight: 0, overflow: 'hidden', ...grimPeek.contentStyle }}>

        {/* Scrollable Body */}
        <div style={{ overflowY: 'auto', flex: 1, paddingRight: '0.2rem' }}>
          {step === 'compose' ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1.8fr) minmax(250px, 1fr)',
                gap: '0.9rem',
                alignItems: 'start',
              }}
            >
              {/* Left: Distribution & Script Roles */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', minWidth: 0 }}>
                {/* Distribution Bar */}
                <div
                  className="card"
                  style={{
                    position: 'sticky',
                    top: 0,
                    zIndex: 6,
                    padding: '0.75rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.6rem',
                    background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
                    boxShadow: '0 8px 20px rgba(0, 0, 0, 0.48)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: '#e6cfa3', fontWeight: 700 }}>
                        Bag Distribution
                      </span>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          padding: '0.12rem 0.5rem',
                          borderRadius: '999px',
                          border:
                            totalInBag === playerCount
                              ? '1px solid rgba(90, 184, 128, 0.6)'
                              : '1px solid rgba(196, 152, 82, 0.55)',
                          background:
                            totalInBag === playerCount
                              ? 'rgba(34, 88, 56, 0.4)'
                              : 'rgba(92, 66, 26, 0.35)',
                          color: totalInBag === playerCount ? '#9de6b8' : '#f3d89c',
                        }}
                      >
                        {totalInBag} / {playerCount}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-sm" onClick={autoFillRemaining} disabled={playerCount === 0}>
                        <Sparkles size={13} /> Auto-Fill Rest
                      </button>
                      <button type="button" className="btn btn-sm" onClick={generateRandomBag} disabled={playerCount === 0}>
                        <Shuffle size={13} /> Random Bag
                      </button>
                      <button type="button" className="btn btn-sm" onClick={clearBag} disabled={bagRoleIds.length === 0}>
                        <Trash2 size={13} /> Clear
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.45rem' }}>
                    {BAG_TEAMS.map((team) => {
                      const count = bagCounts[team];
                      const target = targetDist[team];
                      const matched = count === target;
                      return (
                        <div
                          key={team}
                          style={{
                            padding: '0.35rem 0.55rem',
                            borderRadius: '6px',
                            background: 'rgba(15, 11, 8, 0.65)',
                            border: matched ? '1px solid rgba(92, 168, 114, 0.55)' : '1px solid var(--border-subtle)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            fontSize: '0.76rem',
                          }}
                        >
                          <span style={{ color: TEAM_COLORS[team], fontWeight: 600 }}>{TEAM_PLURALS[team]}</span>
                          <span style={{ fontFamily: 'monospace', color: matched ? '#9de6b8' : '#efe3cc' }}>
                            {count}/{target}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {setupRolesInBag.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                      {setupRolesInBag.map((r) => (
                        <div
                          key={r.id}
                          style={{
                            fontSize: '0.74rem',
                            padding: '0.35rem 0.55rem',
                            borderRadius: '6px',
                            background: 'rgba(196, 152, 82, 0.14)',
                            border: '1px solid rgba(196, 152, 82, 0.45)',
                            color: '#f2d9a2',
                          }}
                        >
                          <strong>Setup ({r.name}):</strong> {r.ability}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Search + Team Filter */}
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    type="text"
                    className="input"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter roles by name or ability..."
                    style={{ flex: 1, minWidth: '170px', fontSize: '0.82rem', padding: '0.4rem 0.65rem' }}
                  />
                  <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                    {(['all', ...BAG_TEAMS, ...(hasWanderers ? (['wanderer'] as const) : [])] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setTeamFilter(f)}
                        style={{
                          fontSize: '0.72rem',
                          padding: '0.25rem 0.5rem',
                          borderColor: teamFilter === f ? 'var(--border-brass)' : undefined,
                          background: teamFilter === f ? 'rgba(196, 152, 82, 0.22)' : undefined,
                          color: teamFilter === f ? '#fae7be' : undefined,
                        }}
                      >
                        {f === 'all' ? 'All' : f === 'wanderer' ? 'Wanderers' : TEAM_PLURALS[f]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Role Groups */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {visibleTeams.map((team) => {
                    const list = playableRoles.filter(
                      (r) =>
                        r.team === team &&
                        (!normalizedQuery ||
                          r.name.toLowerCase().includes(normalizedQuery) ||
                          r.ability.toLowerCase().includes(normalizedQuery))
                    );
                    if (list.length === 0) return null;
                    const selectedInGroup = list.filter((r) => bagRoleIds.includes(r.id)).length;
                    return (
                      <div key={team} style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem' }}>
                          <span style={{ color: TEAM_COLORS[team], fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                            {team === 'wanderer' ? 'Wanderers' : TEAM_PLURALS[team as BagTeam]}
                          </span>
                          <span style={{ color: '#9d8a6d' }}>{selectedInGroup} in bag</span>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.45rem' }}>
                          {list.map((role) => {
                            const selected = bagRoleIds.includes(role.id);
                            return (
                              <button
                                key={role.id}
                                type="button"
                                onClick={() => toggleBagRole(role.id)}
                                style={{
                                  textAlign: 'left',
                                  padding: '0.5rem 0.6rem',
                                  borderRadius: '8px',
                                  border: selected
                                    ? `1.5px solid ${TEAM_COLORS[role.team]}`
                                    : '1px solid var(--border-subtle)',
                                  background: selected
                                    ? 'rgba(196, 152, 82, 0.14)'
                                    : 'rgba(20, 15, 12, 0.65)',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '0.28rem',
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', fontWeight: 600, color: '#f5e7ca' }}>
                                    <RoleIcon role={role} size={18} />
                                    <span>{role.name}</span>
                                  </span>
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                    {role.setup && (
                                      <span
                                        style={{
                                          fontSize: '0.64rem',
                                          padding: '0.05rem 0.35rem',
                                          borderRadius: '4px',
                                          background: 'rgba(196, 152, 82, 0.22)',
                                          border: '1px solid rgba(196, 152, 82, 0.55)',
                                          color: '#f3d89c',
                                        }}
                                      >
                                        Setup
                                      </span>
                                    )}
                                    <span
                                      style={{
                                        width: '18px',
                                        height: '18px',
                                        borderRadius: '50%',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        background: selected ? '#c49852' : 'transparent',
                                        border: selected ? '1px solid #f6e6c2' : '1px solid #6b5740',
                                        color: selected ? '#1a120c' : '#9d8a6d',
                                      }}
                                    >
                                      {selected ? <Check size={11} strokeWidth={3} /> : <Plus size={11} />}
                                    </span>
                                  </span>
                                </div>
                                <div
                                  style={{
                                    fontSize: '0.72rem',
                                    color: '#b8a588',
                                    lineHeight: 1.35,
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                  }}
                                >
                                  {role.ability}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Current Bag Rail */}
              <div
                className="card"
                style={{
                  padding: '0.85rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.65rem',
                  position: 'sticky',
                  top: 0,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 className="display-title" style={{ margin: 0, fontSize: '0.96rem', color: '#f2dfb8' }}>
                    Your Custom Bag
                  </h3>
                  <span style={{ fontSize: '0.72rem', color: totalInBag === playerCount ? '#9de6b8' : '#e6cfa3' }}>
                    {totalInBag === playerCount ? 'Matches seats' : `${totalInBag} / ${playerCount}`}
                  </span>
                </div>

                {sortedSelectedRoles.length === 0 ? (
                  <div
                    style={{
                      fontSize: '0.78rem',
                      color: '#8f7b60',
                      fontStyle: 'italic',
                      textAlign: 'center',
                      padding: '1.6rem 0.5rem',
                    }}
                  >
                    Click roles on the left to build your bag, or click Random Bag to start from a standard set.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem', maxHeight: '320px', overflowY: 'auto' }}>
                    {sortedSelectedRoles.map((role) => (
                      <div
                        key={role.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.4rem',
                          padding: '0.35rem 0.5rem',
                          borderRadius: '6px',
                          background: 'rgba(15, 11, 8, 0.65)',
                          border: '1px solid var(--border-subtle)',
                          fontSize: '0.78rem',
                        }}
                      >
                        <RoleTooltip role={role} showStorytellerMeta style={{ minWidth: 0 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', minWidth: 0, cursor: 'help' }}>
                            <RoleIcon role={role} size={16} />
                            <span style={{ color: '#f2e2c2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {role.name}
                            </span>
                          </span>
                        </RoleTooltip>
                        <button
                          type="button"
                          onClick={() => toggleBagRole(role.id)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#a38e70',
                            cursor: 'pointer',
                            fontSize: '0.72rem',
                            flexShrink: 0,
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {disguisedRolesInBag.length > 0 && (
                  <div
                    style={{
                      paddingTop: '0.6rem',
                      borderTop: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.7rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        color: '#e6cfa3',
                        fontWeight: 700,
                      }}
                    >
                      Disguised Roles (Player Sees)
                    </div>
                    {disguisedRolesInBag.map((dRole) => {
                      const allowedTeams = getEffectiveDisguiseTeams(dRole);
                      const candidates = playableRoles
                        .filter((r) => r.id !== dRole.id && allowedTeams.includes(r.team))
                        .sort((a, b) => {
                          const aInBag = bagRoleIds.includes(a.id) ? 1 : 0;
                          const bInBag = bagRoleIds.includes(b.id) ? 1 : 0;
                          if (aInBag !== bInBag) return aInBag - bInBag;
                          return a.name.localeCompare(b.name);
                        });
                      return (
                        <div
                          key={dRole.id}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.25rem',
                            padding: '0.45rem 0.55rem',
                            borderRadius: '6px',
                            background: 'rgba(196, 152, 82, 0.08)',
                            border: '1px solid rgba(196, 152, 82, 0.32)',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.75rem', color: '#f2e2c2', fontWeight: 600 }}>
                            <RoleIcon role={dRole} size={14} />
                            <span>{dRole.name} thinks they are:</span>
                          </div>
                          <select
                            className="input"
                            style={{ padding: '0.32rem 0.45rem', fontSize: '0.76rem' }}
                            value={perceivedRoles[dRole.id] || ''}
                            onChange={(e) =>
                              setPerceivedRoles((prev) => ({
                                ...prev,
                                [dRole.id]: e.target.value,
                              }))
                            }
                          >
                            <option value="">Random (out of play)</option>
                            {candidates.map((cand) => (
                              <option key={cand.id} value={cand.id}>
                                {cand.name}
                                {bagRoleIds.includes(cand.id) ? ' (in bag)' : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div
                  style={{
                    paddingTop: '0.65rem',
                    borderTop: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={bagRoleIds.length === 0}
                    onClick={() => setStep('seats')}
                    style={{ width: '100%', justifyContent: 'center' }}
                  >
                    Assign to Specific Seats <ArrowRight size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={bagRoleIds.length === 0 || playerCount === 0}
                    onClick={shuffleWholeBagToSeats}
                    style={{ width: '100%', justifyContent: 'center' }}
                  >
                    <Shuffle size={14} /> Shuffle Bag Randomly to Seats
                  </button>
                  <div style={{ fontSize: '0.71rem', color: '#9d8a6d', lineHeight: 1.4 }}>
                    Non-standard counts are always allowed if your script or Fables modify setup.
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* STEP 2: ASSIGN ROLES TO SEATS */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {/* Unassigned Pool */}
              <div className="card" style={{ padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: '#e6cfa3', fontWeight: 700 }}>
                      Unassigned Bag Pool
                    </span>
                    <span style={{ fontSize: '0.74rem', color: '#cbb68d' }}>
                      {unassignedPool.length} left to place
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={shuffleRemainingSeats}
                      disabled={unassignedPool.length === 0 || assignedCount >= playerCount}
                    >
                      <Shuffle size={13} /> Shuffle Remaining into Open Seats
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setSeatAssignments({});
                        setHeldRoleId(null);
                      }}
                      disabled={assignedCount === 0}
                    >
                      Unassign All
                    </button>
                  </div>
                </div>

                <div style={{ fontSize: '0.74rem', color: '#a59174' }}>
                  Click a role token to pick it up, then click any seat on the circle to place it (or use the seat dropdowns to assign and swap).
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', paddingTop: '0.2rem' }}>
                  {unassignedPool.length === 0 ? (
                    <span style={{ fontSize: '0.76rem', color: '#9de6b8' }}>
                      All roles from your bag are assigned to seats.
                    </span>
                  ) : (
                    unassignedPool.map((id) => {
                      const r = roleMap.get(id);
                      if (!r) return null;
                      const isHeld = heldRoleId === id;
                      return (
                        <RoleTooltip key={id} role={r} showStorytellerMeta>
                          <button
                            type="button"
                            onClick={() => setHeldRoleId(isHeld ? null : id)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              padding: '0.3rem 0.65rem',
                              borderRadius: '999px',
                              fontSize: '0.78rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              border: isHeld ? '1.5px solid #f5dfa6' : `1px solid ${TEAM_COLORS[r.team]}`,
                              background: isHeld ? 'rgba(196, 152, 82, 0.34)' : 'rgba(20, 15, 12, 0.8)',
                              color: '#f5e7ca',
                              boxShadow: isHeld ? '0 0 0 2px rgba(245, 223, 166, 0.35)' : undefined,
                            }}
                          >
                            <RoleIcon role={r} size={15} />
                            {r.name}
                          </button>
                        </RoleTooltip>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Mini Town Circle + Seat Rows */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                  gap: '0.9rem',
                  alignItems: 'start',
                }}
              >
                {/* Mini Town Circle */}
                <div className="card" style={{ padding: '0.85rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', fontSize: '0.74rem' }}>
                    <span style={{ color: '#e6cfa3', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                      Town Circle Preview
                    </span>
                    <span style={{ color: '#cbb68d' }}>
                      {heldRoleId && roleMap.get(heldRoleId)
                        ? `Placing: ${roleMap.get(heldRoleId)!.name}`
                        : 'Click a seat to place or clear'}
                    </span>
                  </div>

                  <div
                    style={{
                      position: 'relative',
                      width: '100%',
                      maxWidth: '360px',
                      aspectRatio: '1 / 1',
                      margin: '0 auto',
                    }}
                  >
                    <div
                      style={{
                        position: 'absolute',
                        inset: '16%',
                        borderRadius: '50%',
                        border: '1px dashed rgba(196, 152, 82, 0.35)',
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        pointerEvents: 'none',
                        textAlign: 'center',
                      }}
                    >
                      <Users size={16} color="#c49852" />
                      <div className="display-title" style={{ fontSize: '0.85rem', color: '#f3e3c2', marginTop: '0.2rem' }}>
                        {assignedCount} / {playerCount} Seated
                      </div>
                    </div>

                    {sortedPlayers.map((p, idx) => {
                      const angle = (idx / Math.max(1, sortedPlayers.length)) * Math.PI * 2 - Math.PI / 2;
                      const radiusPct = 39;
                      const left = 50 + radiusPct * Math.cos(angle);
                      const top = 50 + radiusPct * Math.sin(angle);
                      const rid = seatAssignments[p.id];
                      const role = rid ? roleMap.get(rid) : undefined;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleSeatClick(p.id)}
                          style={{
                            position: 'absolute',
                            left: `${left}%`,
                            top: `${top}%`,
                            transform: 'translate(-50%, -50%)',
                            width: '88px',
                            padding: '0.32rem 0.38rem',
                            borderRadius: '8px',
                            border: role
                              ? `1.5px solid ${TEAM_COLORS[role.team]}`
                              : heldRoleId
                                ? '1.5px dashed #c49852'
                                : '1px solid var(--border-subtle)',
                            background: role ? 'rgba(32, 24, 18, 0.94)' : 'rgba(18, 14, 11, 0.88)',
                            cursor: 'pointer',
                            textAlign: 'center',
                          }}
                        >
                          <div style={{ fontSize: '0.68rem', color: '#cbb68d', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {p.seat}. {p.name}
                          </div>
                          <div
                            style={{
                              fontSize: '0.73rem',
                              fontWeight: 700,
                              color: role ? TEAM_COLORS[role.team] : heldRoleId ? '#e6cfa3' : '#7e6c54',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              marginTop: '0.1rem',
                            }}
                          >
                            {role ? role.name : heldRoleId ? '+ Place' : 'Open'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Seat Dropdown List */}
                <div className="card" style={{ padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem' }}>
                    <span style={{ color: '#e6cfa3', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                      Seat Assignments
                    </span>
                    <span style={{ color: '#9d8a6d' }}>Pin seats or leave open to shuffle</span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: '340px', overflowY: 'auto' }}>
                    {sortedPlayers.map((p) => {
                      const rid = seatAssignments[p.id] || '';
                      const role = rid ? roleMap.get(rid) : undefined;
                      return (
                        <div
                          key={p.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '0.5rem',
                            padding: '0.38rem 0.55rem',
                            borderRadius: '6px',
                            background: 'rgba(15, 11, 8, 0.65)',
                            border: role ? '1px solid rgba(196, 152, 82, 0.45)' : '1px solid var(--border-subtle)',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                            <span
                              style={{
                                width: '20px',
                                height: '20px',
                                borderRadius: '50%',
                                background: '#2a2018',
                                border: '1px solid #5a4530',
                                fontSize: '0.7rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: '#d8be8f',
                                flexShrink: 0,
                              }}
                            >
                              {p.seat}
                            </span>
                            <span style={{ fontSize: '0.82rem', color: '#f2e2c2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {p.name}
                            </span>
                          </div>
                          <select
                            className="input"
                            value={rid}
                            onChange={(e) => handleDropdownAssign(p.id, e.target.value)}
                            style={{ fontSize: '0.76rem', padding: '0.25rem 0.45rem', maxWidth: '195px' }}
                          >
                            <option value="">Open (Shuffle on deal)</option>
                            {sortedSelectedRoles.map((r) => {
                              const holder = sortedPlayers.find(
                                (other) => other.id !== p.id && seatAssignments[other.id] === r.id
                              );
                              return (
                                <option key={r.id} value={r.id}>
                                  {r.name} ({TEAM_LABELS[r.team]})
                                  {holder ? ` [Swap w/ ${holder.name}]` : ''}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        {step === 'seats' && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
              flexWrap: 'wrap',
              paddingTop: '0.65rem',
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <button type="button" className="btn btn-sm" onClick={() => setStep('compose')}>
              <ArrowLeft size={14} /> Back to Bag
            </button>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn"
                onClick={() => handleConfirmDeal(false)}
                disabled={bagRoleIds.length === 0}
              >
                Deal to Table
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleConfirmDeal(true)}
                disabled={bagRoleIds.length === 0}
              >
                Deal to Table &amp; Pick Bluffs <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
