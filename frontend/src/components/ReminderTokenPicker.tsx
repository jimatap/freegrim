import React, { useMemo, useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import type { ReminderToken, Role, StatusEffect } from '../types/game';
import { TEAM_RING_COLORS } from './RoleIcon';
import {
  COMMON_REMINDER_PRESETS,
  REMINDER_COLOR_OPTIONS,
  REMINDER_ICON_OPTIONS,
  ReminderTokenBadge,
} from './ReminderTokenBadge';
import { ReminderTooltip } from './ReminderTooltip';

export interface NewReminderInput {
  label: string;
  color: string;
  iconKey: string;
  roleId?: string;
  isCustom?: boolean;
}

interface Props {
  activeTokens: ReminderToken[];
  roles: Role[];
  /** Optional script-defined status effects shown in the Status tab (replaces generic defaults when provided). */
  scriptStatuses?: StatusEffect[];
  /** Optional list of role IDs currently assigned to players (Storyteller view prioritizes these). */
  inPlayRoleIds?: string[];
  /** Visual distinction for private player notes vs. Storyteller Grimoire tokens. */
  isPrivateNote?: boolean;
  onAdd: (token: NewReminderInput) => void;
  onRemove: (reminderId: string) => void;
}

export const ReminderTokenPicker: React.FC<Props> = ({
  activeTokens,
  roles,
  scriptStatuses,
  inPlayRoleIds,
  isPrivateNote = false,
  onAdd,
  onRemove,
}) => {
  const [tab, setTab] = useState<'script' | 'presets' | 'custom'>('script');
  const [inPlayOnly, setInPlayOnly] = useState(!isPrivateNote);
  const [showDefaultStatuses, setShowDefaultStatuses] = useState(false);
  const [customLabel, setCustomLabel] = useState('');
  const [customIcon, setCustomIcon] = useState('flask');
  const [customColor, setCustomColor] = useState(REMINDER_COLOR_OPTIONS[0].hex);
  const [search, setSearch] = useState('');

  const roleMap = useMemo(() => new Map<string, Role>(roles.map((r) => [r.id, r])), [roles]);

  const scriptReminders = useMemo(() => {
    const inPlaySet = new Set(inPlayRoleIds || []);
    const items: Array<{
      key: string;
      label: string;
      role: Role;
      color: string;
      iconKey: string;
      inPlay: boolean;
    }> = [];
    for (const r of roles) {
      if (!r.reminders || r.reminders.length === 0) continue;
      const defaultColor = TEAM_RING_COLORS[r.team]?.rim || '#b88428';
      r.reminders.forEach((label, idx) => {
        const customStyle = r.reminderStyles?.[label];
        items.push({
          key: `${r.id}:${idx}:${label}`,
          label,
          role: r,
          color: customStyle?.color || defaultColor,
          iconKey: customStyle?.iconKey || r.iconKey,
          inPlay: inPlaySet.has(r.id),
        });
      });
    }
    // Sort in-play roles first for Storytellers
    items.sort((a, b) => Number(b.inPlay) - Number(a.inPlay));
    return items;
  }, [roles, inPlayRoleIds]);

  const hasInPlayRoles = (inPlayRoleIds || []).length > 0;
  const inPlayReminderCount = useMemo(
    () => scriptReminders.filter((item) => item.inPlay).length,
    [scriptReminders]
  );

  const filteredScriptReminders = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = scriptReminders;
    if (hasInPlayRoles && inPlayOnly && inPlayReminderCount > 0 && !q) {
      list = list.filter((item) => item.inPlay);
    }
    if (!q) return list;
    return list.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.role.name.toLowerCase().includes(q)
    );
  }, [scriptReminders, search, hasInPlayRoles, inPlayOnly, inPlayReminderCount]);

  const hasCustomStatuses = (scriptStatuses || []).length > 0;
  const statusPresets = useMemo(() => {
    if (hasCustomStatuses && !showDefaultStatuses) {
      return (scriptStatuses || []).map((st) => ({
        label: st.label,
        iconKey: st.iconKey || 'flask',
        color: st.color || '#73449e',
        description: st.description,
      }));
    }
    return COMMON_REMINDER_PRESETS;
  }, [hasCustomStatuses, showDefaultStatuses, scriptStatuses]);

  const handleAddCustom = () => {
    const trimmed = customLabel.trim();
    if (!trimmed) return;
    onAdd({
      label: trimmed,
      color: customColor,
      iconKey: customIcon,
      isCustom: true,
    });
    setCustomLabel('');
  };

  const previewToken: ReminderToken = {
    id: 'preview',
    label: customLabel.trim() || 'Preview',
    color: customColor,
    iconKey: customIcon,
    isCustom: true,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
      {/* Active tokens placed on this seat */}
      {activeTokens.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
          {activeTokens.map((rem) => (
            <ReminderTokenBadge
              key={rem.id}
              token={rem}
              role={rem.roleId ? roleMap.get(rem.roleId) : undefined}
              variant="chip"
              isPrivateNote={isPrivateNote}
              onRemove={() => onRemove(rem.id)}
            />
          ))}
        </div>
      )}

      {/* Compact mode switcher */}
      <div style={{ display: 'flex', gap: '0.3rem' }}>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'script' ? 'btn-primary' : ''}`}
          style={{ flex: 1, fontSize: '0.72rem', padding: '0.26rem 0.4rem', whiteSpace: 'nowrap' }}
          onClick={() => setTab('script')}
        >
          Role Tokens
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'presets' ? 'btn-primary' : ''}`}
          style={{ flex: 1, fontSize: '0.72rem', padding: '0.26rem 0.4rem', whiteSpace: 'nowrap' }}
          onClick={() => setTab('presets')}
        >
          Generic
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'custom' ? 'btn-primary' : ''}`}
          style={{ flex: 1, fontSize: '0.72rem', padding: '0.26rem 0.4rem', whiteSpace: 'nowrap' }}
          onClick={() => setTab('custom')}
        >
          Custom
        </button>
      </div>

      {/* Tab 1: Script role reminder tokens */}
      {tab === 'script' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          {(scriptReminders.length > 6 || (hasInPlayRoles && inPlayReminderCount > 0)) && (
            <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
              {scriptReminders.length > 6 && (
                <input
                  className="input"
                  style={{ flex: 1, fontSize: '0.76rem', padding: '0.32rem 0.55rem' }}
                  placeholder="Filter role tokens or roles..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              )}
              {hasInPlayRoles && inPlayReminderCount > 0 && (
                <button
                  type="button"
                  className={`btn btn-sm ${inPlayOnly ? 'btn-primary' : ''}`}
                  style={{ fontSize: '0.68rem', padding: '0.26rem 0.45rem', whiteSpace: 'nowrap' }}
                  onClick={() => setInPlayOnly((v) => !v)}
                  title="Show only reminders for roles currently dealt to players"
                >
                  {inPlayOnly ? `In Play (${inPlayReminderCount})` : `All (${scriptReminders.length})`}
                </button>
              )}
            </div>
          )}
          {filteredScriptReminders.length === 0 ? (
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', padding: '0.25rem 0' }}>
              No matching role reminder tokens. Try Generic or Custom.
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(124px, 1fr))',
                gap: '0.35rem',
                maxHeight: '180px',
                overflowY: 'auto',
                paddingRight: '0.15rem',
              }}
            >
              {filteredScriptReminders.map((item) => {
                const tokenObj: ReminderToken = {
                  id: item.key,
                  label: item.label,
                  color: item.color,
                  iconKey: item.iconKey,
                  roleId: item.role.id,
                };
                return (
                  <ReminderTooltip
                    key={item.key}
                    token={tokenObj}
                    role={item.role}
                    hint="Click to place on this seat"
                    isPrivateNote={isPrivateNote}
                    as="div"
                    style={{ display: 'flex' }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onAdd({
                          label: item.label,
                          color: item.color,
                          iconKey: item.iconKey,
                          roleId: item.role.id,
                        })
                      }
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        padding: '0.3rem 0.42rem',
                        borderRadius: '7px',
                        textAlign: 'left',
                        background: item.inPlay
                          ? 'rgba(196, 152, 82, 0.14)'
                          : 'rgba(212, 195, 160, 0.045)',
                        border: `1px solid ${
                          item.inPlay ? 'var(--border-brass)' : 'var(--border-subtle)'
                        }`,
                        transition: 'border-color 0.15s ease, background 0.15s ease',
                      }}
                    >
                      <ReminderTokenBadge
                        token={tokenObj}
                        role={item.role}
                        variant="circle"
                        size={24}
                        showLabel={false}
                        showTooltip={false}
                        isPrivateNote={isPrivateNote}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontSize: '0.74rem',
                            fontWeight: 600,
                            color: '#f2e6cf',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {item.label}
                        </div>
                        <div
                          style={{
                            fontSize: '0.64rem',
                            color: item.inPlay ? '#e6cfa3' : 'var(--text-secondary)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.18rem',
                          }}
                        >
                          {item.inPlay && <Sparkles size={9} />}
                          <span>{item.role.name}</span>
                        </div>
                      </div>
                    </button>
                  </ReminderTooltip>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Generic role-free status markers (script-defined or universal defaults) */}
      {tab === 'presets' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          {hasCustomStatuses ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
              <span>
                {showDefaultStatuses
                  ? 'Universal markers (not tied to a role)'
                  : 'General table markers (not tied to a role)'}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                style={{ fontSize: '0.64rem', padding: '0.12rem 0.4rem', whiteSpace: 'nowrap' }}
                onClick={() => setShowDefaultStatuses((v) => !v)}
              >
                {showDefaultStatuses ? 'Show Script' : 'Show Defaults'}
              </button>
            </div>
          ) : (
            <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
              Role-free status markers (for private notes or general table states).
            </div>
          )}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))',
              gap: '0.35rem',
            }}
          >
            {statusPresets.map((preset) => {
              const tokenObj: ReminderToken = {
                id: preset.label,
                label: preset.label,
                color: preset.color,
                iconKey: preset.iconKey,
              };
              return (
                <ReminderTooltip
                  key={preset.label}
                  token={tokenObj}
                  description={preset.description}
                  hint="Click to place on this seat"
                  isPrivateNote={isPrivateNote}
                  as="div"
                  style={{ display: 'flex' }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      onAdd({
                        label: preset.label,
                        color: preset.color,
                        iconKey: preset.iconKey,
                      })
                    }
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.42rem',
                      padding: '0.32rem 0.45rem',
                      borderRadius: '7px',
                      background: 'rgba(212, 195, 160, 0.045)',
                      border: `1px solid ${preset.color}77`,
                      textAlign: 'left',
                    }}
                  >
                    <ReminderTokenBadge
                      token={tokenObj}
                      variant="circle"
                      size={24}
                      showLabel={false}
                      showTooltip={false}
                      isPrivateNote={isPrivateNote}
                    />
                    <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#f2e6cf' }}>
                      {preset.label}
                    </span>
                  </button>
                </ReminderTooltip>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 3: Custom visual token creator (label + icon + color) */}
      {tab === 'custom' && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
            padding: '0.5rem',
            borderRadius: '8px',
            background: 'rgba(18, 13, 10, 0.55)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <div style={{ flexShrink: 0 }}>
              <ReminderTokenBadge
                token={previewToken}
                variant="circle"
                size={30}
                showTooltip={false}
                isPrivateNote={isPrivateNote}
              />
            </div>
            <div style={{ display: 'flex', gap: '0.35rem', flex: 1 }}>
              <input
                className="input"
                maxLength={32}
                placeholder="Token label (e.g. Poisoned)"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustom();
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleAddCustom}
                disabled={!customLabel.trim()}
                title="Place token"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          {/* Icon grid */}
          <div>
            <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
              Icon
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.26rem' }}>
              {REMINDER_ICON_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = customIcon === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    title={opt.label}
                    onClick={() => setCustomIcon(opt.key)}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '6px',
                      display: 'grid',
                      placeItems: 'center',
                      background: active ? `${customColor}33` : 'rgba(212, 195, 160, 0.05)',
                      border: `1.5px solid ${active ? customColor : 'var(--border-subtle)'}`,
                      color: active ? '#f5ebd8' : 'var(--text-secondary)',
                    }}
                  >
                    <Icon size={14} />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Color swatches */}
          <div>
            <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
              Color
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.32rem' }}>
              {REMINDER_COLOR_OPTIONS.map((swatch) => {
                const active = customColor === swatch.hex;
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    title={swatch.name}
                    onClick={() => setCustomColor(swatch.hex)}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '999px',
                      background: swatch.hex,
                      border: active ? '2.5px solid #f5ebd8' : '1.5px solid rgba(255,248,232,0.28)',
                      boxShadow: active ? `0 0 0 2px ${swatch.hex}88` : 'none',
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
