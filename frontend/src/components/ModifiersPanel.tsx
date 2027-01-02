import React, { useMemo, useState } from 'react';
import { Bell, ChevronDown, ChevronRight, Coins, Dices, Feather, Hourglass, Lock, Plus, Scissors, Sparkles, Timer, Trash2, Unlock, Upload } from 'lucide-react';
import type { Role, TableLot } from '../types/game';
import {
  PLATFORM_MODIFIERS,
  loadCustomModifiers,
  parseModifierImport,
  saveCustomModifiers,
} from '../data/platformModifiers';
import { RoleIcon } from './RoleIcon';

interface Props {
  isStoryteller: boolean;
  scriptRoles: Role[];
  activeMythIds: Set<string>;
  activeMythRoles: Role[];
  onToggleMyth: (role: Role, isScriptMyth: boolean) => void;
  lastLot?: TableLot;
  onCastLot?: (kind: 'coin' | 'die' | 'rps', sides: number, label: string) => void;
  onOpenFairCoinPicker?: () => void;
  onViewLastLot?: () => void;
  whisperCurfewActive?: boolean;
  onToggleWhisperCurfew?: () => void;
  onStartTimer?: (kind: 'dusk' | 'recess' | 'debate', durationSec: number, label: string) => void;
  onOpenTimerPicker?: (kind: 'dusk' | 'recess' | 'debate') => void;
  youIsSilentWitness?: boolean;
  onToggleSelfSilentWitness?: () => void;
}

export const ModifiersPanel: React.FC<Props> = ({
  isStoryteller,
  scriptRoles,
  activeMythIds,
  activeMythRoles,
  onToggleMyth,
  lastLot,
  onCastLot,
  onOpenFairCoinPicker,
  onViewLastLot,
  whisperCurfewActive = false,
  onToggleWhisperCurfew,
  onStartTimer,
  onOpenTimerPicker,
  youIsSilentWitness = false,
  onToggleSelfSilentWitness,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<'all' | 'rule' | 'variant' | 'custom'>('all');
  const [customModifiers, setCustomModifiers] = useState<Role[]>(() => loadCustomModifiers());
  const [panelMode, setPanelMode] = useState<'none' | 'create' | 'import'>('none');
  const [newName, setNewName] = useState('');
  const [newSubtype, setNewSubtype] = useState<'rule' | 'variant'>('rule');
  const [newAbility, setNewAbility] = useState('');
  const [newIconKey, setNewIconKey] = useState('star');
  const [importDraft, setImportDraft] = useState('');
  const [importError, setImportError] = useState('');

  const QUICK_ICONS = ['star', 'shield', 'lantern', 'feather', 'bell', 'moon', 'hourglass', 'skull', 'crown', 'scales'];

  const scriptMyths = useMemo(
    () => scriptRoles.filter((r) => r.team === 'myth'),
    [scriptRoles]
  );
  const scriptMythIdSet = useMemo(() => new Set(scriptMyths.map((r) => r.id)), [scriptMyths]);

  // Combine script myths + platform modifiers + user custom modifiers (deduplicated by ID)
  const catalog = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ role: Role; source: 'script' | 'platform' | 'custom' }> = [];
    for (const r of scriptMyths) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        list.push({ role: r, source: 'script' });
      }
    }
    for (const r of customModifiers) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        list.push({ role: r, source: 'custom' });
      }
    }
    for (const r of PLATFORM_MODIFIERS) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        list.push({ role: r, source: 'platform' });
      }
    }
    return list;
  }, [scriptMyths, customModifiers]);

  const filteredCatalog = useMemo(() => {
    if (filter === 'all') return catalog;
    if (filter === 'custom') return catalog.filter((item) => item.source === 'custom' || item.source === 'script');
    return catalog.filter((item) => (item.role.subtype || 'rule') === filter);
  }, [catalog, filter]);

  const handleCreateCustom = (activateNow: boolean) => {
    const trimmedName = newName.trim();
    const trimmedAbility = newAbility.trim();
    if (!trimmedName || !trimmedAbility) return;
    const slug = trimmedName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const id = `custom_${slug || 'modifier'}_${Date.now().toString(36).slice(-4)}`;
    const created: Role = {
      id,
      name: trimmedName,
      team: 'myth',
      subtype: newSubtype,
      ability: trimmedAbility,
      firstNight: 0,
      firstNightReminder: '',
      otherNight: 0,
      otherNightReminder: '',
      reminders: [],
      setup: false,
      iconKey: newIconKey,
    };
    const next = [created, ...customModifiers];
    setCustomModifiers(next);
    saveCustomModifiers(next);
    setNewName('');
    setNewAbility('');
    setNewSubtype('rule');
    setNewIconKey('star');
    setPanelMode('none');
    setFilter('custom');
    if (activateNow) {
      onToggleMyth(created, false);
    }
  };

  const handleImport = () => {
    setImportError('');
    try {
      const parsed = parseModifierImport(importDraft);
      const existingById = new Map(customModifiers.map((m) => [m.id, m]));
      for (const m of parsed) {
        existingById.set(m.id, m);
      }
      const next = Array.from(existingById.values());
      setCustomModifiers(next);
      saveCustomModifiers(next);
      setImportDraft('');
      setPanelMode('none');
      setFilter('custom');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Invalid modifier JSON.');
    }
  };

  const handleDeleteCustom = (id: string) => {
    const next = customModifiers.filter((m) => m.id !== id);
    setCustomModifiers(next);
    saveCustomModifiers(next);
  };

  // For non-storytellers, only show the card if there are active modifiers on the table
  if (!isStoryteller && activeMythRoles.length === 0) {
    return null;
  }

  return (
    <div
      className="card"
      style={{
        padding: '0.8rem 0.85rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
        ...(isStoryteller && expanded ? { flex: '1 1 0', minHeight: 0 } : {}),
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexShrink: 0 }}>
        <button
          type="button"
          onClick={() => isStoryteller && setExpanded((v) => !v)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            background: 'transparent',
            border: 'none',
            padding: 0,
            color: '#e6cfa3',
            fontSize: '0.72rem',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            cursor: isStoryteller ? 'pointer' : 'default',
          }}
        >
          {isStoryteller ? (expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />) : <Sparkles size={12} />}
          <span>Table Modifiers</span>
          {activeMythRoles.length > 0 && (
            <span
              className="badge"
              style={{
                fontSize: '0.62rem',
                padding: '0.04rem 0.34rem',
                color: '#f2e6cf',
                borderColor: 'var(--border-brass)',
                background: 'var(--accent-brass-dim)',
              }}
            >
              {activeMythRoles.length}
            </span>
          )}
        </button>

        {isStoryteller && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ fontSize: '0.64rem', padding: '0.14rem 0.42rem' }}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? 'Hide' : 'Manage'}
          </button>
        )}
      </div>

      {/* Active Modifiers Summary */}
      {activeMythRoles.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', flexShrink: 0 }}>
          {activeMythRoles.map((myth) => (
            <div
              key={myth.id}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.45rem',
                padding: '0.38rem 0.45rem',
                borderRadius: '7px',
                background: 'rgba(196, 152, 82, 0.1)',
                border: '1px solid var(--border-brass)',
              }}
            >
              <RoleIcon role={myth} diameter={26} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#f2e6cf' }}>{myth.name}</span>
                  <span style={{ fontSize: '0.6rem', color: '#e6cfa3', opacity: 0.85, textTransform: 'uppercase' }}>
                    {myth.subtype === 'variant' ? 'Variant' : 'Rule'}
                  </span>
                </div>
                <div className="serif-body" style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', lineHeight: 1.28 }}>
                  {myth.ability}
                </div>
                {myth.id === 'grim_fair_coin' && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.28rem', marginTop: '0.35rem' }}>
                    {isStoryteller && onCastLot && (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ fontSize: '0.64rem', padding: '0.14rem 0.42rem', gap: '0.24rem' }}
                          onClick={() => onCastLot('coin', 2, '')}
                        >
                          <Coins size={11} /> Flip Coin
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ fontSize: '0.64rem', padding: '0.14rem 0.4rem', gap: '0.22rem' }}
                          onClick={() => onCastLot('die', 6, '')}
                        >
                          <Dices size={11} /> d6
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ fontSize: '0.64rem', padding: '0.14rem 0.4rem', gap: '0.22rem' }}
                          onClick={() => onCastLot('rps', 3, '')}
                        >
                          <Scissors size={11} /> R-P-S
                        </button>
                        {onOpenFairCoinPicker && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ fontSize: '0.64rem', padding: '0.14rem 0.4rem' }}
                            onClick={onOpenFairCoinPicker}
                          >
                            More...
                          </button>
                        )}
                      </>
                    )}
                    {lastLot && onViewLastLot && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{
                          fontSize: '0.64rem',
                          padding: '0.12rem 0.42rem',
                          borderColor: 'var(--border-brass)',
                          color: '#f7e1a8',
                        }}
                        onClick={onViewLastLot}
                        title="View latest Fair Coin result"
                      >
                        Last: {lastLot.kind === 'coin' || lastLot.kind === 'rps' ? lastLot.outcome : `d${lastLot.sides || 6} = ${lastLot.outcome}`}
                      </button>
                    )}
                  </div>
                )}
                {myth.id === 'grim_swift_dusk' && isStoryteller && onStartTimer && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.26rem', marginTop: '0.35rem' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ fontSize: '0.64rem', padding: '0.14rem 0.42rem', gap: '0.22rem' }}
                      onClick={() => onStartTimer('dusk', 300, 'Swift Dusk')}
                    >
                      <Hourglass size={11} /> 5m Dusk
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ fontSize: '0.64rem', padding: '0.14rem 0.38rem' }}
                      onClick={() => onStartTimer('dusk', 180, 'Swift Dusk')}
                    >
                      3m
                    </button>
                    {onOpenTimerPicker && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ fontSize: '0.64rem', padding: '0.14rem 0.4rem' }}
                        onClick={() => onOpenTimerPicker('dusk')}
                      >
                        Custom...
                      </button>
                    )}
                  </div>
                )}
                {myth.id === 'grim_hearth_keeper' && isStoryteller && onStartTimer && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.26rem', marginTop: '0.35rem' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ fontSize: '0.64rem', padding: '0.14rem 0.42rem', gap: '0.22rem' }}
                      onClick={() => onStartTimer('recess', 300, 'Table Recess')}
                    >
                      <Bell size={11} /> 5m Recess
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ fontSize: '0.64rem', padding: '0.14rem 0.4rem', gap: '0.22rem' }}
                      onClick={() => onStartTimer('debate', 60, 'Debate Timer')}
                    >
                      <Timer size={11} /> 1m Debate
                    </button>
                    {onOpenTimerPicker && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ fontSize: '0.64rem', padding: '0.14rem 0.4rem' }}
                        onClick={() => onOpenTimerPicker('recess')}
                      >
                        Custom...
                      </button>
                    )}
                  </div>
                )}
                {myth.id === 'grim_whisper_curfew' && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.28rem', marginTop: '0.35rem' }}>
                    <span
                      className="badge"
                      style={{
                        fontSize: '0.6rem',
                        padding: '0.06rem 0.36rem',
                        color: whisperCurfewActive ? '#ffd6cc' : '#c8b896',
                        borderColor: whisperCurfewActive ? 'var(--border-wax)' : 'var(--border-subtle)',
                        background: whisperCurfewActive ? 'rgba(153, 38, 38, 0.25)' : 'transparent',
                      }}
                    >
                      {whisperCurfewActive ? 'Curfew Active' : 'Whispers Open'}
                    </span>
                    {isStoryteller && onToggleWhisperCurfew && (
                      <button
                        type="button"
                        className={`btn btn-sm ${whisperCurfewActive ? 'btn-primary' : ''}`}
                        style={{ fontSize: '0.64rem', padding: '0.12rem 0.4rem', gap: '0.2rem' }}
                        onClick={onToggleWhisperCurfew}
                      >
                        {whisperCurfewActive ? <Unlock size={11} /> : <Lock size={11} />}
                        {whisperCurfewActive ? 'Lift Curfew' : 'Enforce Now'}
                      </button>
                    )}
                  </div>
                )}
                {myth.id === 'grim_silent_witness' && !isStoryteller && onToggleSelfSilentWitness && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem', marginTop: '0.35rem' }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${youIsSilentWitness ? 'btn-primary' : ''}`}
                      style={{ fontSize: '0.64rem', padding: '0.12rem 0.42rem', gap: '0.22rem' }}
                      onClick={onToggleSelfSilentWitness}
                    >
                      <Feather size={11} />
                      {youIsSilentWitness ? 'Text-Only Badge On' : 'Mark Myself Text-Only'}
                    </button>
                  </div>
                )}
              </div>
              {isStoryteller && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '0.1rem 0.32rem', fontSize: '0.66rem', color: '#f2b4ab' }}
                  title={`Deactivate ${myth.name}`}
                  onClick={() => onToggleMyth(myth, scriptMythIdSet.has(myth.id))}
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {isStoryteller && !expanded && activeMythRoles.length === 0 && (
        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
          Add optional table rules, variants, or custom modifiers without editing the script.
        </div>
      )}

      {/* Storyteller Catalog & Import */}
      {isStoryteller && expanded && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.45rem', flex: '1 1 0', minHeight: 0 }}>
          <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap', flexShrink: 0 }}>
            {([
              { id: 'all', label: 'All' },
              { id: 'rule', label: 'Rules' },
              { id: 'variant', label: 'Variants' },
              { id: 'custom', label: `Yours (${scriptMyths.length + customModifiers.length})` },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`btn btn-sm ${filter === tab.id ? 'btn-primary' : ''}`}
                style={{ fontSize: '0.64rem', padding: '0.16rem 0.42rem' }}
                onClick={() => setFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
            <div style={{ display: 'flex', gap: '0.25rem', marginLeft: 'auto' }}>
              <button
                type="button"
                className={`btn btn-sm ${panelMode === 'create' ? 'btn-primary' : ''}`}
                style={{ fontSize: '0.64rem', padding: '0.16rem 0.42rem' }}
                onClick={() => {
                  setPanelMode((m) => (m === 'create' ? 'none' : 'create'));
                  setImportError('');
                }}
                title="Write a new custom table rule or variant"
              >
                <Plus size={11} /> New
              </button>
              <button
                type="button"
                className={`btn btn-sm ${panelMode === 'import' ? 'btn-primary' : ''}`}
                style={{ fontSize: '0.64rem', padding: '0.16rem 0.42rem' }}
                onClick={() => {
                  setPanelMode((m) => (m === 'import' ? 'none' : 'import'));
                  setImportError('');
                }}
                title="Import reusable custom modifier JSON into your local library"
              >
                <Upload size={11} /> JSON
              </button>
            </div>
          </div>

          {panelMode === 'create' && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
                padding: '0.5rem',
                borderRadius: '7px',
                background: 'rgba(18, 13, 10, 0.55)',
                border: '1px solid var(--border-brass)',
              }}
            >
              <input
                className="input"
                style={{ fontSize: '0.76rem', padding: '0.32rem 0.5rem' }}
                placeholder="Rule or variant name (e.g. Late Arrival)"
                maxLength={48}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <div style={{ display: 'flex', gap: '0.28rem', alignItems: 'center' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${newSubtype === 'rule' ? 'btn-primary' : ''}`}
                  style={{ flex: 1, fontSize: '0.66rem', padding: '0.18rem 0.35rem' }}
                  onClick={() => setNewSubtype('rule')}
                >
                  Table Rule
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${newSubtype === 'variant' ? 'btn-primary' : ''}`}
                  style={{ flex: 1, fontSize: '0.66rem', padding: '0.18rem 0.35rem' }}
                  onClick={() => setNewSubtype('variant')}
                >
                  Table Variant
                </button>
              </div>
              <textarea
                className="input serif-body"
                rows={2}
                style={{ fontSize: '0.78rem', resize: 'vertical', padding: '0.32rem 0.5rem' }}
                placeholder="Describe what this rule or variant does for the table..."
                maxLength={280}
                value={newAbility}
                onChange={(e) => setNewAbility(e.target.value)}
              />
              <div style={{ display: 'flex', gap: '0.24rem', flexWrap: 'wrap', alignItems: 'center' }}>
                {QUICK_ICONS.map((iconKey) => {
                  const selected = newIconKey === iconKey;
                  const previewRole: Role = {
                    id: `preview_${iconKey}`,
                    name: newName || 'Preview',
                    team: 'myth',
                    ability: '',
                    firstNight: 0,
                    firstNightReminder: '',
                    otherNight: 0,
                    otherNightReminder: '',
                    reminders: [],
                    setup: false,
                    iconKey,
                  };
                  return (
                    <button
                      key={iconKey}
                      type="button"
                      onClick={() => setNewIconKey(iconKey)}
                      title={iconKey}
                      style={{
                        padding: '0.12rem',
                        borderRadius: '999px',
                        background: selected ? 'var(--accent-brass-dim)' : 'transparent',
                        border: `1.5px solid ${selected ? 'var(--border-brass)' : 'transparent'}`,
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      <RoleIcon role={previewRole} diameter={22} />
                    </button>
                  );
                })}
              </div>
              <div style={{ display: 'flex', gap: '0.3rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ fontSize: '0.66rem' }}
                  onClick={() => setPanelMode('none')}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ fontSize: '0.66rem' }}
                  disabled={!newName.trim() || !newAbility.trim()}
                  onClick={() => handleCreateCustom(false)}
                >
                  Save
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ fontSize: '0.66rem' }}
                  disabled={!newName.trim() || !newAbility.trim()}
                  onClick={() => handleCreateCustom(true)}
                >
                  <Plus size={11} /> Save &amp; Activate
                </button>
              </div>
            </div>
          )}

          {panelMode === 'import' && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.35rem',
                padding: '0.45rem',
                borderRadius: '7px',
                background: 'rgba(18, 13, 10, 0.55)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <textarea
                className="input"
                rows={3}
                style={{ fontSize: '0.72rem', fontFamily: 'monospace', resize: 'vertical' }}
                placeholder='{"name": "House Rule", "subtype": "rule", "ability": "..."}'
                value={importDraft}
                onChange={(e) => setImportDraft(e.target.value)}
              />
              {importError && <div style={{ fontSize: '0.7rem', color: '#f2b4ab' }}>{importError}</div>}
              <div style={{ display: 'flex', gap: '0.3rem', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-sm" style={{ fontSize: '0.66rem' }} onClick={() => setPanelMode('none')}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ fontSize: '0.66rem' }}
                  disabled={!importDraft.trim()}
                  onClick={handleImport}
                >
                  <Plus size={11} /> Save to Library
                </button>
              </div>
            </div>
          )}

          <div
            data-testid="modifiers-catalog-list"
            style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem', flex: '1 1 0', minHeight: '140px', overflowY: 'auto', paddingRight: '0.15rem' }}
          >
            {filteredCatalog.map(({ role, source }) => {
              const active = activeMythIds.has(role.id);
              return (
                <div
                  key={role.id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.42rem',
                    padding: '0.35rem 0.42rem',
                    borderRadius: '7px',
                    background: active ? 'rgba(196, 152, 82, 0.14)' : 'rgba(212, 195, 160, 0.04)',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                  }}
                >
                  <RoleIcon role={role} diameter={24} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.3rem' }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#f2e6cf', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {role.name}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.2rem', flexShrink: 0 }}>
                        {source === 'custom' && !active && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '0.1rem 0.25rem', color: '#f2b4ab' }}
                            title="Remove from your local modifier library"
                            onClick={() => handleDeleteCustom(role.id)}
                          >
                            <Trash2 size={10} />
                          </button>
                        )}
                        <button
                          type="button"
                          className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                          style={{ fontSize: '0.62rem', padding: '0.1rem 0.36rem' }}
                          onClick={() => onToggleMyth(role, source === 'script')}
                        >
                          {active ? 'Active' : 'Add'}
                        </button>
                      </div>
                    </div>
                    <div className="serif-body" style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', lineHeight: 1.25, marginTop: '0.1rem' }}>
                      {role.ability}
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredCatalog.length === 0 && (
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', padding: '0.25rem 0' }}>
                No modifiers in this category yet. Use Import to save custom modifiers.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
