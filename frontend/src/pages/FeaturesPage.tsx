import React, { useEffect, useState } from 'react';
import {
  Check,
  Crown,
  ExternalLink,
  Eye,
  Feather,
  Flame,
  Gavel,
  Keyboard,
  Lock,
  MessageSquare,
  Moon,
  Palette,
  Shield,
  SlidersHorizontal,
  Users,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { FossNotice } from '../components/FossNotice';
import { RoleIcon } from '../components/RoleIcon';
import { SiteMenu, SiteUserStatus } from '../components/SiteMenu';
import { useAppConfig } from '../config/appConfig';
import { TOKEN_ART_STYLES } from '../tokenArt';
import type { Role, UserSession, ViewAsMode } from '../types/game';

interface Props {
  user: UserSession | null;
  onUserChange: (u: UserSession | null) => void;
  onSetViewAs?: (mode: ViewAsMode) => Promise<void> | void;
  viewAsBusy?: boolean;
  onOpenJoin: () => void;
  onOpenSignIn?: () => void;
  onOpenScriptEditor?: () => void;
  onOpenBuildingScripts?: () => void;
  onOpenContact?: () => void;
  onOpenLegal?: (doc: 'privacy' | 'terms') => void;
  onOpenAdmin?: () => void;
}

interface LightboxItem {
  eyebrow: string;
  title: string;
  imageSrc: string;
  imageAlt: string;
}

interface FeatureShowcase extends LightboxItem {
  id: string;
  description: string;
  highlights: string[];
  icon: React.ReactNode;
}

interface PersonalizationShowcase extends LightboxItem {
  id: string;
  description: string;
  icon: React.ReactNode;
}

const SCREENSHOT_REV = '15';

const ART_PREVIEW_ROLES: Role[] = [
  {
    id: 'showcase_lantern',
    name: 'Lantern Keeper',
    team: 'citizen',
    iconKey: 'lantern',
    ability: 'Each night, learn a clue from the village square.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: [],
    setup: false,
  },
  {
    id: 'showcase_cauldron',
    name: 'Soup Saboteur',
    team: 'accomplice',
    iconKey: 'cauldron',
    ability: 'Each night, choose a player to spoil their brew.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: [],
    setup: false,
  },
  {
    id: 'showcase_wolf',
    name: 'Hollow Wolf',
    team: 'fiend',
    iconKey: 'wolf',
    ability: 'Each night*, choose a player: they die.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: [],
    setup: false,
  },
];

const SHOWCASES: FeatureShowcase[] = [
  {
    id: 'grimoire',
    eyebrow: 'Storyteller Grimoire',
    title: 'Run the Circle Solo or With Up to 4 Co-Storytellers',
    description:
      'Deal or assign roles, drop reminder tokens straight onto seats with a radial fan, mark dead players with phase badges (D2/N3), and reveal roles one by one in Blank Canvas mode.',
    highlights: [
      'Parchment role tokens in Woodcut, Painted, or Engraved styles with quick radial reminders',
      'Up to 4 Storytellers sharing live Night Logs, broadcast notes, and stealth Sanctum access',
      'Death shrouds, Grim-only death phase badges, one-click ghost votes, and Blank Canvas reveals',
    ],
    imageSrc: `/features/grimoire-circle.png?v=${SCREENSHOT_REV}`,
    imageAlt: 'Storyteller Grimoire showing seated players, etched woodcut parchment role tokens, reminder badges, and death shrouds around the Town Circle',
    icon: <Crown size={16} color="#c49852" />,
  },
  {
    id: 'voting',
    eyebrow: 'Nominations & Voting',
    title: 'A Live Vote Clock for Every Nomination',
    description:
      'Call a vote from any seat, track who is On the Block with automatic thresholds, run Wanderer exiles, or switch on Secret Vote mode to hide raised hands and tallies from town.',
    highlights: [
      'Live On the Block tracking with automatic vote thresholds and Wanderer exile rules',
      'Clock Hands, Axe & Mace, or Twin Daggers pointers with adjustable dial speeds',
      'Optional Secret Vote mode that hides raised hands and tallies while Storytellers see all',
    ],
    imageSrc: `/features/vote-clock.png?v=${SCREENSHOT_REV}`,
    imageAlt: 'Live nomination showing the Vote Clock, rotating pointer, cast crimson wax vote seals, and majority threshold',
    icon: <Gavel size={16} color="#c49852" />,
  },
  {
    id: 'night',
    eyebrow: 'Guided Night Phase',
    title: 'Step-by-Step Night Order and Card Previews',
    description:
      'Move cleanly through First Night and Other Nights. Auto-stage Opening Evil Team Intros, preview every private card before sending it, and hover GrimPeek to glance at the circle underneath.',
    highlights: [
      'Auto-staged Opening Evil Team Intro cards with clickable player chips and bluff toggles',
      'Live Player Preview for info cards, interactive prompts, and one-click Grimoire peeks',
      'Synced checkmarks and shared Night Log across Storytellers, plus automatic night camera pause',
    ],
    imageSrc: `/features/night-sheet.png?v=${SCREENSHOT_REV}`,
    imageAlt: 'Guided Night Sheet modal during Night phase showing step-by-step night order and private info card composer',
    icon: <Moon size={16} color="#c49852" />,
  },
  {
    id: 'hearth-shadow',
    eyebrow: 'Hearth & Shadow Mode',
    title: 'Two Simultaneous Scripts Around One Circle',
    description:
      'Load a second Shadow script onto any table and flip between the warm Hearth board and cool Shadow board with Tab. Roles, reminders, bluffs, and vote history stay separated per board.',
    highlights: [
      'Companion mini-tokens on every seat so players and Storytellers track both boards at once',
      'Isolated roles, reminders, bluffs, night privacy, ghost votes, and vote history per script',
      'Shared seats and voice rooms with automatic board switching when a nomination opens',
    ],
    imageSrc: `/features/hearth-shadow.png?v=${SCREENSHOT_REV}`,
    imageAlt: 'Hearth and Shadow dual-script mode showing the centered Hearth and Shadow board switcher, cool Shadow Town Circle, and warm Hearth companion mini-tokens on each seat',
    icon: <Flame size={16} color="#c49852" />,
  },
  {
    id: 'streaming-privacy',
    eyebrow: 'Streaming Safety & Workspace',
    title: 'Secret Knocks, Stream Guards & Floating Panels',
    description:
      'Protect rooms with a Secret Knock link that strips itself from the address bar, hide any camera locally, or undock drawer tabs into draggable floating windows with GrimPeek.',
    highlights: [
      'Secret Knock room protection with one-click invite links and a reveal confirmation guard',
      'Undockable floating panels (Script, Whispers, Bluffs, Notes, Votes) with hover or Alt GrimPeek',
      'Per-player Hide Portrait/Camera toggle, Secret Vote mode, and one-click BRB seat status',
    ],
    imageSrc: `/features/streaming-workspace.png?v=${SCREENSHOT_REV}`,
    imageAlt: 'Streaming-safe table showing the Secret Knock lock indicator, stream-guard confirmation popover, and an undocked floating Script drawer with GrimPeek controls',
    icon: <Lock size={16} color="#c49852" />,
  },
  {
    id: 'player-privacy',
    eyebrow: 'Player Experience',
    title: 'Private Roles, Notebook & Neighbor Whispers',
    description:
      'Players only see their own role and private notes. Track theories with role guesses, a private Notebook, self-token overrides, in-play script marks, and privacy-safe Whisper Trails.',
    highlights: [
      'Private per-table Notebook, optional Player Bluffs tab, and clickable In Play / Out script marks',
      'Whisper Trails between neighbors alongside split Public Chat and Private Whispers tabs',
      'Private self-token override, base character counts (T shortcut), and quick private room invites',
    ],
    imageSrc: `/features/player-view.png?v=${SCREENSHOT_REV}`,
    imageAlt: 'Player perspective showing secret assigned role, private neighbor whispers, and hidden neighbor tokens',
    icon: <Eye size={16} color="#c49852" />,
  },
  {
    id: 'script-editor',
    eyebrow: 'Script Editor & Script Forge',
    title: 'Build Custom Scripts & Characters in the Browser',
    description:
      'Design full scripts or tweak a role mid-game with the Mini Character Editor. Preview tokens in all three art styles, save reusable characters, import ParlorSpec JSON, or draft faster with Script Forge.',
    highlights: [
      'Over 80 illustrated icons in Woodcut, Painted, and Engraved styles',
      'Reusable Custom Characters library and in-game Mini Character Editor for mid-game tweaks',
      'Import or share ParlorSpec v0.3 JSON scripts, plus Script Forge included for Supporters',
    ],
    imageSrc: `/features/script-editor.png?v=${SCREENSHOT_REV}`,
    imageAlt: 'Script Editor showing the live parchment token preview, icon picker, role roster, and Script Forge panel',
    icon: <Feather size={16} color="#c49852" />,
  },
];

const PERSONALIZATION_SHOWCASES: PersonalizationShowcase[] = [
  {
    id: 'prefs-pride',
    eyebrow: 'Personalization',
    title: '30+ Pride, Heritage & Nature Outlines',
    description:
      'Frame your seat or Storyteller card with 30+ free Pride, Heritage, Wellness, and Nature gradients in Full Pod, Halo Pill, or Top Bar styles, plus Static Colors and Reduced Motion options.',
    imageSrc: `/features/prefs-pride.png?v=${SCREENSHOT_REV}`,
    imageAlt: 'Preferences Appearance tab showing Trans Flag Full Pod, Classic Rainbow Halo Pill, and Progress Pride Top Bar nameplate styles with custom speaking glow colors',
    icon: <SlidersHorizontal size={15} color="#c49852" />,
  },
  {
    id: 'prefs-themes',
    eyebrow: 'Personalization',
    title: 'Themes, Portraits & Seals',
    description:
      'Supporters unlock four table themes, custom static and animated GIF portraits (up to 3 MB), and custom colors for vote wax seals and speaking glows.',
    imageSrc: `/features/prefs-themes.png?v=${SCREENSHOT_REV}`,
    imageAlt: 'Town Circle styled in the Velvet and Silver alternate table theme with custom speaking glows and nameplate outlines',
    icon: <Palette size={15} color="#c49852" />,
  },
  {
    id: 'prefs-shortcuts',
    eyebrow: 'Personalization',
    title: 'Custom Keyboard Shortcuts',
    description:
      'Rebind Push-to-Talk, Raise Hand, drawers, quick private chat pills, and Storyteller shortcuts in Preferences. Your setup follows your account automatically.',
    imageSrc: `/features/prefs-shortcuts.png?v=${SCREENSHOT_REV}`,
    imageAlt: 'Preferences Shortcuts tab showing customizable keyboard bindings for voice, voting, drawers, and Storyteller controls',
    icon: <Keyboard size={15} color="#c49852" />,
  },
  {
    id: 'prefs-spectator',
    eyebrow: 'Personalization',
    title: 'Table Ambience & Spectator Box',
    description:
      'Layer cozy Hearth Fire and Evening Rain soundscapes with Clocktower bells, alongside a unified Spectator Box chat with live unspoiled-spectator warnings and one-click seat claiming.',
    imageSrc: `/features/prefs-spectator.png?v=${SCREENSHOT_REV}`,
    imageAlt: 'Table Ambience audio controls with Clocktower Bell, Hearth Fire, and Evening Rain alongside the live Spectator Box chat drawer',
    icon: <Volume2 size={15} color="#c49852" />,
  },
];

export const FeaturesPage: React.FC<Props> = ({
  user,
  onUserChange,
  onSetViewAs,
  viewAsBusy = false,
  onOpenJoin,
  onOpenSignIn,
  onOpenScriptEditor,
  onOpenBuildingScripts,
  onOpenContact,
  onOpenLegal,
  onOpenAdmin,
}) => {
  const appConfig = useAppConfig();
  const [lightbox, setLightbox] = useState<LightboxItem | null>(null);
  const [patreonCampaignUrl, setPatreonCampaignUrl] = useState('');
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const effectivePatreonUrl = patreonCampaignUrl || appConfig.patreonCampaignUrl;
  const showSupporterTiers = appConfig.patreonEnabled || Boolean(effectivePatreonUrl);

  useEffect(() => {
    api
      .patreonInfo()
      .then((info) => setPatreonCampaignUrl(info.campaignUrl || ''))
      .catch(() => {
        /* ignore if unavailable */
      });
  }, []);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  return (
    <div style={{ maxWidth: '1160px', margin: '0 auto', padding: '1.5rem 1.25rem 4rem' }}>
      {/* Top Bar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          flexWrap: 'wrap',
          marginBottom: '2.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <div
              className="wt-wax-seal"
              style={{ width: 38, height: 38, borderRadius: '999px', display: 'grid', placeItems: 'center' }}
            >
              <Shield size={18} strokeWidth={2.1} />
            </div>
            <div>
              <div className="display-title" style={{ fontSize: '1.2rem', fontWeight: 700, lineHeight: 1 }}>
                {appConfig.appName}
                <span className="wt-beta-tag">Beta</span>
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Social Deduction Grimoire</div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {user ? (
            <SiteUserStatus user={user} onOpenPreferences={() => setPrefsOpen(true)} />
          ) : (
            onOpenSignIn && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenSignIn}>
                Sign In
              </button>
            )
          )}

          <a
            href="/join"
            className="btn btn-primary btn-sm"
            style={{ textDecoration: 'none' }}
            onClick={(e) => {
              e.preventDefault();
              onOpenJoin();
            }}
          >
            Join / Host a Table
          </a>

          <SiteMenu
            user={user}
            onUserChange={onUserChange}
            onSetViewAs={onSetViewAs}
            viewAsBusy={viewAsBusy}
            patreonCampaignUrl={effectivePatreonUrl}
            onOpenJoin={onOpenJoin}
            onOpenSignIn={onOpenSignIn}
            onOpenScriptEditor={onOpenScriptEditor}
            onOpenBuildingScripts={onOpenBuildingScripts}
            onOpenContact={onOpenContact}
            onOpenAdmin={onOpenAdmin}
            preferencesOpen={prefsOpen}
            onPreferencesOpenChange={setPrefsOpen}
            onNotice={(msg) => {
              setError('');
              setNotice(msg);
            }}
            onError={(msg) => {
              setNotice('');
              setError(msg);
            }}
          />
        </div>
      </header>

      {(error || notice) && (
        <div
          className="surface"
          style={{
            padding: '0.65rem 0.9rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            borderColor: error ? 'var(--border-crimson)' : 'var(--border-brass)',
            background: error ? 'rgba(139, 30, 38, 0.16)' : 'var(--accent-brass-dim)',
            color: error ? '#f5c2c7' : '#f2e6cf',
            fontSize: '0.85rem',
          }}
        >
          <span>{error || notice}</span>
          <button
            type="button"
            className="btn btn-sm"
            aria-label="Dismiss message"
            onClick={() => {
              setError('');
              setNotice('');
            }}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Hero */}
      <section style={{ textAlign: 'center', maxWidth: '740px', margin: '0 auto 2.25rem' }}>
        <div
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.12em',
            color: 'var(--accent-brass)',
            marginBottom: '0.55rem',
          }}
        >
          Online Social Deduction Tabletop
        </div>
        <h1 className="display-title" style={{ margin: '0 0 0.7rem', fontSize: 'clamp(1.95rem, 4.2vw, 2.85rem)', lineHeight: 1.14 }}>
          Gather the Circle. Keep Your Secrets.
        </h1>
        <p className="serif-body" style={{ margin: '0 auto 1.35rem', fontSize: '1.12rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          Run social deduction nights in the browser with a live Storyteller Grimoire, built-in voice and video, private whispers, and custom scripts.
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <a
            href="/join"
            className="btn btn-primary"
            style={{ textDecoration: 'none' }}
            onClick={(e) => {
              e.preventDefault();
              onOpenJoin();
            }}
          >
            Host or Join a Table
          </a>
          {onOpenScriptEditor && (
            <button type="button" className="btn" onClick={onOpenScriptEditor}>
              Try the Script Editor
            </button>
          )}
        </div>
      </section>

      {/* Lead Tabletop Showcase */}
      {SHOWCASES[0] && (
        <section style={{ marginBottom: '3.25rem' }}>
          <button
            type="button"
            onClick={() => setLightbox(SHOWCASES[0])}
            title="Click to inspect full-size screenshot"
            style={{
              display: 'block',
              width: '100%',
              padding: 0,
              border: '1px solid var(--border-brass)',
              borderRadius: '10px',
              overflow: 'hidden',
              background: '#120e0b',
              boxShadow: '0 18px 44px rgba(0, 0, 0, 0.6)',
              cursor: 'zoom-in',
            }}
          >
            <img
              src={SHOWCASES[0].imageSrc}
              alt={SHOWCASES[0].imageAlt}
              loading="eager"
              style={{
                display: 'block',
                width: '100%',
                height: 'auto',
                aspectRatio: '16 / 10',
                objectFit: 'cover',
              }}
            />
          </button>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: '1.25rem',
              marginTop: '1.25rem',
              padding: '0 0.25rem',
              alignItems: 'start',
            }}
          >
            <div>
              <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--accent-brass)', fontWeight: 700, marginBottom: '0.3rem' }}>
                {SHOWCASES[0].eyebrow}
              </div>
              <h2 className="display-title" style={{ margin: '0 0 0.45rem', fontSize: '1.38rem', lineHeight: 1.22 }}>
                {SHOWCASES[0].title}
              </h2>
              <p className="serif-body" style={{ margin: 0, fontSize: '1.02rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                {SHOWCASES[0].description}
              </p>
            </div>
            <ul style={{ margin: '0.2rem 0 0', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {SHOWCASES[0].highlights.map((h) => (
                <li
                  key={h}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.5rem',
                    fontSize: '0.86rem',
                    color: '#efe5d1',
                    lineHeight: 1.45,
                  }}
                >
                  <Check size={14} color="#c49852" style={{ marginTop: '0.2rem', flexShrink: 0 }} />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Feature Showcases */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '2.75rem', marginBottom: '3.5rem' }}>
        {SHOWCASES.slice(1).map((item, idx) => {
          const reversed = idx % 2 === 1;
          return (
            <article
              key={item.id}
              style={{
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: '2.5rem',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
                gap: '2rem',
                alignItems: 'center',
              }}
            >
              {/* Copy column */}
              <div
                style={{
                  order: reversed ? 2 : 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.7rem',
                  padding: '0.2rem 0',
                }}
              >
                <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--accent-brass)', fontWeight: 700 }}>
                  {item.eyebrow}
                </div>
                <h2 className="display-title" style={{ margin: 0, fontSize: '1.38rem', lineHeight: 1.22 }}>
                  {item.title}
                </h2>
                <p className="serif-body" style={{ margin: 0, fontSize: '1.02rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  {item.description}
                </p>
                <ul style={{ margin: '0.2rem 0 0', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  {item.highlights.map((h) => (
                    <li
                      key={h}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '0.5rem',
                        fontSize: '0.84rem',
                        color: '#efe5d1',
                        lineHeight: 1.42,
                      }}
                    >
                      <Check size={14} color="#c49852" style={{ marginTop: '0.18rem', flexShrink: 0 }} />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Screenshot column */}
              <div style={{ order: reversed ? 1 : 2 }}>
                <button
                  type="button"
                  onClick={() => setLightbox(item)}
                  title="Click to inspect full-size screenshot"
                  style={{
                    position: 'relative',
                    display: 'block',
                    width: '100%',
                    padding: 0,
                    border: '1px solid var(--border-strong)',
                    borderRadius: '8px',
                    overflow: 'hidden',
                    background: '#120e0b',
                    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.5)',
                    cursor: 'zoom-in',
                  }}
                >
                  <img
                    src={item.imageSrc}
                    alt={item.imageAlt}
                    loading={idx < 1 ? 'eager' : 'lazy'}
                    style={{
                      display: 'block',
                      width: '100%',
                      height: 'auto',
                      aspectRatio: '16 / 10',
                      objectFit: 'cover',
                    }}
                  />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Built-In Video, Voice & Whisper Rooms (No Screenshot) */}
      <section
        aria-label="Built-In Video and Voice"
        style={{
          borderTop: '1px solid var(--border-subtle)',
          paddingTop: '2.5rem',
          marginBottom: '3rem',
        }}
      >
        <div style={{ textAlign: 'center', maxWidth: '680px', margin: '0 auto 1.75rem' }}>
          <div
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.12em',
              color: 'var(--accent-brass)',
              marginBottom: '0.45rem',
            }}
          >
            Built-In Video &amp; Voice
          </div>
          <h2 className="display-title" style={{ margin: '0 0 0.55rem', fontSize: 'clamp(1.35rem, 2.8vw, 1.85rem)', lineHeight: 1.2 }}>
            Face-to-Face Video Chat, Right Around the Circle
          </h2>
          <p className="serif-body" style={{ margin: 0, fontSize: '1.05rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            No extra voice apps or split-screen juggling. Every table includes live Town Square video, voice, and private Whisper Rooms built straight into the seats.
          </p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
            gap: '1.15rem',
          }}
        >
          <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
              <Video size={17} color="#c49852" />
              <h3 className="display-title" style={{ margin: 0, fontSize: '1rem', color: '#f2e6cf' }}>
                Town Square Video &amp; Voice
              </h3>
            </div>
            <p className="serif-body" style={{ margin: 0, fontSize: '0.96rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Join on camera or mic right inside your circular seat medallion for up to 20 seats (15 players + 5 Wanderers), up to 4 Storytellers, and unlimited spectators, with on-device Auto-Frame Face, Background Blur, Night camera pause, and Push-to-Talk.
            </p>
          </div>

          <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
              <MessageSquare size={17} color="#c49852" />
              <h3 className="display-title" style={{ margin: 0, fontSize: '1rem', color: '#f2e6cf' }}>
                Breakout &amp; Private Rooms
              </h3>
            </div>
            <p className="serif-body" style={{ margin: 0, fontSize: '0.96rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Slip into The Tavern, The Library, The Courtyard, Storyteller Sanctum, or private 1-on-1 rooms in a resizable floating video window (with automatic room text chat when voice is off), or ring the Clocktower Bell to recall everyone to Town Square.
            </p>
          </div>

          <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
              <Users size={17} color="#c49852" />
              <h3 className="display-title" style={{ margin: 0, fontSize: '1rem', color: '#f2e6cf' }}>
                Camera-Off Portraits &amp; GIFs
              </h3>
            </div>
            <p className="serif-body" style={{ margin: 0, fontSize: '0.96rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Playing voice-only? Choose from 16 free hand-illustrated portraits on any account (including guests), or upload custom static and animated GIF portraits (up to 3 MB) as a Supporter, with a Disable GIF Animations preference for comfort.
            </p>
          </div>
        </div>
      </section>

      {/* Three Token Art Styles Showcase */}
      <section
        aria-label="Three Token Art Styles"
        style={{
          borderTop: '1px solid var(--border-subtle)',
          paddingTop: '2.5rem',
          marginBottom: '3rem',
        }}
      >
        <div style={{ textAlign: 'center', maxWidth: '680px', margin: '0 auto 1.75rem' }}>
          <div
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.12em',
              color: 'var(--accent-brass)',
              marginBottom: '0.45rem',
            }}
          >
            Free for Every Player
          </div>
          <h2 className="display-title" style={{ margin: '0 0 0.5rem', fontSize: '1.65rem' }}>
            Three Token Art Styles
          </h2>
          <p className="serif-body" style={{ margin: 0, fontSize: '1.02rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            Switch your tabletop between Victorian Etched Woodcuts, full-color Painted Emblems, or crisp Engraved Line art anytime in Preferences.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1.1rem' }}>
          {TOKEN_ART_STYLES.map((styleDef, idx) => (
            <div
              key={styleDef.id}
              className="card"
              style={{
                padding: '1.25rem 1.1rem',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.9rem',
                borderColor: idx === 0 ? 'var(--border-brass)' : 'var(--border-subtle)',
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                  <h3 className="display-title" style={{ margin: 0, fontSize: '1.15rem', color: '#f2e6cf' }}>
                    {styleDef.label}
                  </h3>
                  {idx === 0 && (
                    <span
                      className="badge"
                      style={{
                        fontSize: '0.62rem',
                        padding: '0.08rem 0.42rem',
                        color: '#e6cfa3',
                        borderColor: 'var(--border-brass)',
                      }}
                    >
                      Default
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                  {styleDef.desc}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.75rem',
                  flexWrap: 'wrap',
                  padding: '0.85rem 0.65rem',
                  width: '100%',
                  borderRadius: '10px',
                  background: 'radial-gradient(circle at 50% 45%, rgba(44, 33, 25, 0.72), rgba(18, 13, 10, 0.92))',
                  border: '1px solid rgba(212, 195, 160, 0.14)',
                }}
              >
                {ART_PREVIEW_ROLES.map((role) => (
                  <RoleIcon
                    key={`${styleDef.id}-${role.id}`}
                    role={role}
                    diameter={82}
                    showName
                    artStyleOverride={styleDef.id}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Personalization, Controls & Table Craft */}
      <section
        aria-label="Personalization and Table Craft"
        style={{
          borderTop: '1px solid var(--border-subtle)',
          paddingTop: '2.5rem',
          marginBottom: '3rem',
        }}
      >
        <div style={{ textAlign: 'center', maxWidth: '660px', margin: '0 auto 1.6rem' }}>
          <h2 className="display-title" style={{ margin: '0 0 0.45rem', fontSize: '1.55rem' }}>
            Personalize Your Seat &amp; Tabletop
          </h2>
          <p className="serif-body" style={{ margin: 0, fontSize: '1rem', color: 'var(--text-secondary)' }}>
            Make your seat your own with a live preview in Preferences.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '1.25rem' }}>
          {PERSONALIZATION_SHOWCASES.map((item) => (
            <div
              key={item.id}
              data-personalization-card={item.id}
              className="card"
              style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', color: '#e6cfa3', fontSize: '0.94rem', fontWeight: 700 }}>
                  {item.icon} {item.title}
                </div>
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {item.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightbox(item)}
                title="Click to inspect full-size screenshot"
                style={{
                  position: 'relative',
                  display: 'block',
                  width: '100%',
                  marginTop: 'auto',
                  padding: 0,
                  border: '1px solid var(--border-brass)',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  background: '#120e0b',
                  boxShadow: '0 10px 24px rgba(0, 0, 0, 0.45)',
                  cursor: 'zoom-in',
                }}
              >
                <img
                  src={item.imageSrc}
                  alt={item.imageAlt}
                  loading="lazy"
                  style={{
                    display: 'block',
                    width: '100%',
                    height: 'auto',
                    aspectRatio: '16 / 10',
                    objectFit: 'cover',
                  }}
                />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Membership Tiers Overview (shown when Patreon is configured) */}
      {showSupporterTiers ? (
      <section style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '2.5rem' }}>
        <div style={{ textAlign: 'center', maxWidth: '640px', margin: '0 auto 1.8rem' }}>
          <h2 className="display-title" style={{ margin: '0 0 0.45rem', fontSize: '1.6rem' }}>
            One Simple Supporter Tier
          </h2>
          <p className="serif-body" style={{ margin: 0, fontSize: '1rem', color: 'var(--text-secondary)' }}>
            Playing at any table is always free. A single Supporter tier unlocks unlimited Storyteller hosting, saved script libraries, Script Forge, and every cosmetic perk.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', maxWidth: '780px', margin: '0 auto' }}>
          <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <h3 className="display-title" style={{ margin: 0, fontSize: '1.1rem' }}>Free Player</h3>
              <span style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-secondary)' }}>$0</span>
            </div>
            <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              <li style={{ display: 'flex', gap: '0.45rem' }}><Check size={14} color="#7ea874" /> Join any table with live voice &amp; video</li>
              <li style={{ display: 'flex', gap: '0.45rem' }}><Check size={14} color="#7ea874" /> Private neighbor whispers &amp; role guesses</li>
              <li style={{ display: 'flex', gap: '0.45rem' }}><Check size={14} color="#7ea874" /> Full manual Script Editor &amp; .json download</li>
            </ul>
          </div>

          <div className="card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.65rem', borderColor: 'var(--border-wax)', background: 'linear-gradient(180deg, rgba(153, 38, 38, 0.12), var(--bg-panel))' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <h3 className="display-title" style={{ margin: 0, fontSize: '1.1rem', color: '#f2e6cf' }}>Supporter</h3>
              <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#e6cfa3' }}>$4 / mo</span>
            </div>
            <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.82rem', color: '#efe5d1' }}>
              <li style={{ display: 'flex', gap: '0.45rem' }}><Check size={14} color="#c49852" /> Host unlimited tables (including Hearth &amp; Shadow dual-script mode and streaming Secret Knocks) for up to 20 seats, 4 Storytellers &amp; unlimited spectators</li>
              <li style={{ display: 'flex', gap: '0.45rem' }}><Check size={14} color="#c49852" /> Save custom scripts &amp; reusable characters permanently to your account + Script Forge</li>
              <li style={{ display: 'flex', gap: '0.45rem' }}><Check size={14} color="#c49852" /> Alternate table themes (Tarnished Brass &amp; Slate, Woodcut &amp; Soot, Velvet &amp; Silver)</li>
              <li style={{ display: 'flex', gap: '0.45rem' }}><Check size={14} color="#c49852" /> Custom static &amp; animated GIF portraits (up to 3 MB), vote wax seal colors &amp; speaking glow colors</li>
              <li style={{ display: 'flex', gap: '0.45rem' }}><Check size={14} color="#c49852" /> Personal win/loss stats by alignment &amp; role + Table Ambience soundscapes</li>
              <li style={{ display: 'flex', gap: '0.45rem' }}><Check size={14} color="#c49852" /> Supporter flair &amp; early access to new features</li>
            </ul>
          </div>
        </div>

        <div style={{ textAlign: 'center', marginTop: '2rem', display: 'flex', justifyContent: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <a
            href="/join"
            className="btn btn-primary"
            style={{ textDecoration: 'none' }}
            onClick={(e) => {
              e.preventDefault();
              onOpenJoin();
            }}
          >
            Go to Join / Host Lobby
          </a>
          {effectivePatreonUrl && (
            <a
              href={effectivePatreonUrl}
              target="_blank"
              rel="noreferrer"
              className="btn"
              style={{ textDecoration: 'none' }}
            >
              <ExternalLink size={14} color="#c49852" /> Support on Patreon
            </a>
          )}
        </div>
      </section>
      ) : (
        <section style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '2.5rem', textAlign: 'center' }}>
          <h2 className="display-title" style={{ margin: '0 0 0.45rem', fontSize: '1.5rem' }}>
            Ready to Gather the Circle?
          </h2>
          <p className="serif-body" style={{ margin: '0 auto 1.4rem', maxWidth: '580px', fontSize: '1rem', color: 'var(--text-secondary)' }}>
            All hosting, table themes, portraits, stats, and Script Editor tools are unlocked on this self-hosted {appConfig.appName} instance.
          </p>
          <a
            href="/join"
            className="btn btn-primary"
            style={{ textDecoration: 'none' }}
            onClick={(e) => {
              e.preventDefault();
              onOpenJoin();
            }}
          >
            Go to Join / Host Lobby
          </a>
        </section>
      )}

      <footer
        style={{
          marginTop: '3rem',
          paddingTop: '1.25rem',
          borderTop: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.6rem',
          fontSize: '0.78rem',
          color: 'var(--text-muted)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: '0.85rem',
            flexWrap: 'wrap',
          }}
        >
        <span>{appConfig.appName} Beta · v{__APP_VERSION__}</span>
        <span aria-hidden="true">·</span>
        <a
          href="/join"
          style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
          onClick={(e) => {
            e.preventDefault();
            onOpenJoin();
          }}
        >
          Join / Host
        </a>
        {onOpenBuildingScripts && (
          <>
            <span aria-hidden="true">·</span>
            <a
              href="/building-scripts"
              style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
              onClick={(e) => {
                e.preventDefault();
                onOpenBuildingScripts();
              }}
            >
              Building Scripts
            </a>
          </>
        )}
        {onOpenScriptEditor && (
          <>
            <span aria-hidden="true">·</span>
            <a
              href="/editor"
              style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
              onClick={(e) => {
                e.preventDefault();
                onOpenScriptEditor();
              }}
            >
              Script Editor
            </a>
          </>
        )}
        {effectivePatreonUrl && (
          <>
            <span aria-hidden="true">·</span>
            <a
              href={effectivePatreonUrl}
              target="_blank"
              rel="noreferrer"
              style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
            >
              Patreon
            </a>
          </>
        )}
        {onOpenLegal && (
          <>
            <span aria-hidden="true">·</span>
            <a
              href="/privacy"
              style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
              onClick={(e) => {
                e.preventDefault();
                onOpenLegal('privacy');
              }}
            >
              Privacy Policy
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="/terms"
              style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
              onClick={(e) => {
                e.preventDefault();
                onOpenLegal('terms');
              }}
            >
              Terms of Service
            </a>
          </>
        )}
        {onOpenContact && (
          <>
            <span aria-hidden="true">·</span>
            <a
              href="/contact"
              style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
              onClick={(e) => {
                e.preventDefault();
                onOpenContact();
              }}
            >
              Contact &amp; Feedback
            </a>
          </>
        )}
        </div>
        <FossNotice />
      </footer>

      {/* Lightbox Modal */}
      {lightbox && (
        <div className="modal-backdrop" onClick={() => setLightbox(null)}>
          <div
            className="modal-panel"
            style={{ maxWidth: '1120px', width: '94vw', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
              <div>
                <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#e6cfa3' }}>
                  {lightbox.eyebrow}
                </div>
                <h3 className="display-title" style={{ margin: 0, fontSize: '1.15rem' }}>
                  {lightbox.title}
                </h3>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setLightbox(null)}>
                <X size={16} />
              </button>
            </div>
            <img
              src={lightbox.imageSrc}
              alt={lightbox.imageAlt}
              style={{
                width: '100%',
                height: 'auto',
                borderRadius: '8px',
                border: '1px solid var(--border-brass)',
                display: 'block',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
