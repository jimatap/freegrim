import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Feather,
  FileJson,
  Layers,
  Shield,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useAppConfig } from '../config/appConfig';
import { PARLORSPEC_SCHEMA_URI, PARLORSPEC_VERSION } from '../utils/parlorspec';

interface Props {
  onBack: () => void;
  onOpenScriptEditor?: () => void;
}

const MINIMAL_EXAMPLE = `{
  "$schema": "${PARLORSPEC_SCHEMA_URI}",
  "parlorspec": "${PARLORSPEC_VERSION}",
  "meta": {
    "id": "midnight-manor",
    "name": "Midnight Manor",
    "author": "Your Name",
    "difficulty": "beginner",
    "description": "A compact parlor mystery for your next game night."
  },
  "rules": {
    "votingRule": "on_the_block",
    "distributions": {
      "5": { "citizen": 3, "stranger": 0, "accomplice": 1, "fiend": 1 },
      "7": { "citizen": 5, "stranger": 0, "accomplice": 1, "fiend": 1 }
    },
    "overflowTeam": "wanderer"
  },
  "roles": [
    {
      "id": "watchman",
      "name": "Watchman",
      "team": "citizen",
      "ability": "Each night, choose 1 to 2 players: learn if any is evil.",
      "reminders": [
        {
          "label": "Watched",
          "description": "Chosen by the Watchman tonight."
        }
      ],
      "night": {
        "first": {
          "order": 20,
          "reminder": "Let the Watchman pick 1 or 2 players; nod if any is evil.",
          "action": {
            "kind": "pick_players",
            "minCount": 1,
            "maxCount": 2,
            "reply": "yes_no",
            "prompt": "Pick 1 to 2 players"
          }
        }
      },
      "x-grimcircle": { "iconKey": "eye" }
    }
  ],
  "x-grimcircle": { "accentColor": "#8a2323" }
}`;

export const BuildingScriptsPage: React.FC<Props> = ({ onBack, onOpenScriptEditor }) => {
  const { appName } = useAppConfig();
  const [copiedSchema, setCopiedSchema] = useState(false);
  const [copiedExample, setCopiedExample] = useState(false);

  const copyText = async (text: string, which: 'schema' | 'example') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'schema') {
        setCopiedSchema(true);
        window.setTimeout(() => setCopiedSchema(false), 2000);
      } else {
        setCopiedExample(true);
        window.setTimeout(() => setCopiedExample(false), 2000);
      }
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div style={{ maxWidth: '1040px', margin: '0 auto', padding: '1.5rem 1.25rem 4rem' }}>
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
          <button type="button" className="btn btn-sm" onClick={onBack}>
            <ArrowLeft size={14} /> Lobby
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <div
              className="wt-wax-seal"
              style={{ width: 34, height: 34, borderRadius: '999px', display: 'grid', placeItems: 'center' }}
            >
              <Shield size={16} strokeWidth={2.1} />
            </div>
            <div>
              <div className="display-title" style={{ fontSize: '1.1rem', fontWeight: 700, lineHeight: 1 }}>
                {appName}
                <span className="wt-beta-tag">Beta</span>
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Building Scripts</div>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {onOpenScriptEditor && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenScriptEditor}>
              <Feather size={14} /> Open Script Editor
            </button>
          )}
          <a
            href="https://parlorspec.org"
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={14} /> parlorspec.org
          </a>
        </div>
      </header>

      {/* Hero */}
      <section style={{ textAlign: 'center', maxWidth: '760px', margin: '0 auto 3rem' }}>
        <div
          className="badge"
          style={{
            marginBottom: '0.85rem',
            color: '#e6cfa3',
            background: 'var(--accent-brass-dim)',
            borderColor: 'var(--border-brass)',
          }}
        >
          <Sparkles size={12} /> Open Script Authoring
        </div>
        <h1
          className="display-title"
          style={{ margin: '0 0 0.75rem', fontSize: 'clamp(1.85rem, 4vw, 2.6rem)', lineHeight: 1.15 }}
        >
          Building Scripts for {appName}
        </h1>
        <p
          className="serif-body"
          style={{ margin: '0 auto 1.4rem', fontSize: '1.1rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}
        >
          Design every role by hand in our visual Script Editor, or author portable JSON files using{' '}
          <strong style={{ color: '#e6cfa3' }}>ParlorSpec</strong>, an open specification built for social deduction
          and parlor games.
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          {onOpenScriptEditor && (
            <button type="button" className="btn btn-primary" onClick={onOpenScriptEditor}>
              <Feather size={15} /> Launch Script Editor
            </button>
          )}
          <a
            href="https://parlorspec.org"
            target="_blank"
            rel="noreferrer"
            className="btn"
            style={{ textDecoration: 'none' }}
          >
            <BookOpen size={15} color="#c49852" /> Read the ParlorSpec Docs
          </a>
        </div>
      </section>

      {/* Two Ways to Build */}
      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
          gap: '1.15rem',
          marginBottom: '2.5rem',
        }}
      >
        <article className="card" style={{ padding: '1.4rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Feather size={18} color="#c49852" />
            <h2 className="display-title" style={{ margin: 0, fontSize: '1.2rem' }}>
              Visual Script Editor
            </h2>
          </div>
          <p className="serif-body" style={{ margin: 0, fontSize: '0.96rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            No code or JSON required. Add roles, drag first-night and other-night wake order, configure guided night
            prompts, define custom status tokens and jinxes, and export a clean ParlorSpec <code>.json</code> file
            for free anytime.
          </p>
          <ul
            style={{
              margin: '0.25rem 0 0',
              padding: 0,
              listStyle: 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.4rem',
              fontSize: '0.84rem',
              color: '#efe5d1',
            }}
          >
            <li style={{ display: 'flex', gap: '0.45rem', alignItems: 'flex-start' }}>
              <Check size={14} color="#c49852" style={{ marginTop: 3, flexShrink: 0 }} />
              <span>Free to use and download <code>.json</code> scripts</span>
            </li>
            <li style={{ display: 'flex', gap: '0.45rem', alignItems: 'flex-start' }}>
              <Check size={14} color="#c49852" style={{ marginTop: 3, flexShrink: 0 }} />
              <span>Imports ParlorSpec v0.3, v0.2, and legacy GrimCircle scripts</span>
            </li>
            <li style={{ display: 'flex', gap: '0.45rem', alignItems: 'flex-start' }}>
              <Check size={14} color="#c49852" style={{ marginTop: 3, flexShrink: 0 }} />
              <span>Save directly to your account library with a ($4/mo) Patreon membership</span>
            </li>
          </ul>
        </article>

        <article
          className="card"
          style={{
            padding: '1.4rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            borderColor: 'var(--border-brass)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <FileJson size={18} color="#c49852" />
            <h2 className="display-title" style={{ margin: 0, fontSize: '1.2rem' }}>
              ParlorSpec (Open Format)
            </h2>
          </div>
          <p className="serif-body" style={{ margin: 0, fontSize: '0.96rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            <strong style={{ color: '#e6cfa3' }}>ParlorSpec</strong> is an open, versioned JSON Schema (Apache 2.0) for
            describing social deduction and parlor game scripts in a clean, portable format that is not locked to a
            single app.
          </p>
          <ul
            style={{
              margin: '0.25rem 0 0',
              padding: 0,
              listStyle: 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.4rem',
              fontSize: '0.84rem',
              color: '#efe5d1',
            }}
          >
            <li style={{ display: 'flex', gap: '0.45rem', alignItems: 'flex-start' }}>
              <Check size={14} color="#c49852" style={{ marginTop: 3, flexShrink: 0 }} />
              <span>Host your scripts on GitHub, Gist, or any HTTPS URL and load them into a table</span>
            </li>
            <li style={{ display: 'flex', gap: '0.45rem', alignItems: 'flex-start' }}>
              <Check size={14} color="#c49852" style={{ marginTop: 3, flexShrink: 0 }} />
              <span>Supports app-specific <code>x-*</code> extensions without breaking validation</span>
            </li>
            <li style={{ display: 'flex', gap: '0.45rem', alignItems: 'flex-start' }}>
              <Check size={14} color="#c49852" style={{ marginTop: 3, flexShrink: 0 }} />
              <span>Built-in schema validation and editor autocomplete in VS Code</span>
            </li>
          </ul>
        </article>
      </section>

      {/* Why ParlorSpec Is Useful */}
      <section style={{ marginBottom: '2.5rem' }}>
        <div style={{ marginBottom: '1rem' }}>
          <h2 className="display-title" style={{ margin: '0 0 0.35rem', fontSize: '1.4rem' }}>
            Why ParlorSpec Is Useful
          </h2>
          <p className="serif-body" style={{ margin: 0, fontSize: '0.98rem', color: 'var(--text-secondary)' }}>
            Most tabletop script formats are either plain text or tightly coupled to one website. ParlorSpec gives
            script authors a real, versioned standard.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
          <div className="card" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#e6cfa3', fontWeight: 600 }}>
              <Layers size={16} color="#c49852" /> Portable &amp; Yours to Keep
            </div>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Every script is a plain, human-readable <code>.json</code> file. Track revisions in Git, share a link with
              your playgroup, or bring your scripts to any other ParlorSpec-compatible app.
            </p>
          </div>

          <div className="card" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#e6cfa3', fontWeight: 600 }}>
              <Code2 size={16} color="#c49852" /> Live Editor Autocomplete
            </div>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Drop the <code>$schema</code> URI at the top of any script file and VS Code (or any JSON Schema editor)
              automatically gives you field autocomplete, hover docs, and instant error checking.
            </p>
          </div>

          <div className="card" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#e6cfa3', fontWeight: 600 }}>
              <BookOpen size={16} color="#c49852" /> Playable Across Genres
            </div>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Handles 4-team deduction, Werewolf, One Night, and custom factions with player-count{' '}
              <code>distributions</code>, machine-readable <code>setupModifiers</code>, range-based guided night
              prompts (<code>minCount</code>/<code>maxCount</code>), detailed reminder tooltips, statuses, jinxes, and
              default voting rules.
            </p>
          </div>
        </div>
      </section>

      {/* Bring Your Own Workflow (Option B) */}
      <section
        className="card"
        style={{
          padding: '1.5rem',
          marginBottom: '2.5rem',
          borderColor: 'var(--border-brass)',
          background: 'linear-gradient(180deg, rgba(196, 152, 82, 0.08), var(--bg-panel))',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
          <Wrench size={18} color="#c49852" />
          <h2 className="display-title" style={{ margin: 0, fontSize: '1.25rem' }}>
            Bring Your Own Workflow
          </h2>
        </div>
        <p className="serif-body" style={{ margin: 0, fontSize: '1rem', color: '#efe5d1', lineHeight: 1.6 }}>
          ParlorSpec is built to be readable by both people and tools. Whether you hand-craft every role in the visual
          Script Editor, write JSON in VS Code with live schema validation, run a converter on an existing script, or
          use a drafting assistant to turn rough notes into a valid starting file, {appName} loads it cleanly so you
          can test and refine it at the table.
        </p>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
            padding: '0.75rem 0.9rem',
            borderRadius: '8px',
            background: 'rgba(0, 0, 0, 0.28)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted)' }}>
              ParlorSpec v{PARLORSPEC_VERSION} Schema URL
            </div>
            <code style={{ fontSize: '0.84rem', color: '#e6cfa3', wordBreak: 'break-all' }}>
              {PARLORSPEC_SCHEMA_URI}
            </code>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void copyText(PARLORSPEC_SCHEMA_URI, 'schema')}
          >
            {copiedSchema ? <Check size={14} color="#7ea874" /> : <Copy size={14} />}
            {copiedSchema ? 'Copied' : 'Copy Schema URL'}
          </button>
        </div>
      </section>

      {/* Minimal Example */}
      <section className="card" style={{ padding: '1.4rem', marginBottom: '2.5rem' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
            marginBottom: '0.85rem',
          }}
        >
          <div>
            <h2 className="display-title" style={{ margin: '0 0 0.2rem', fontSize: '1.2rem' }}>
              Minimal ParlorSpec v0.3 Example
            </h2>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Save this as a <code>.json</code> file and upload it directly in the Lobby or Script Editor.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void copyText(MINIMAL_EXAMPLE, 'example')}
          >
            {copiedExample ? <Check size={14} color="#7ea874" /> : <Copy size={14} />}
            {copiedExample ? 'Copied' : 'Copy Example'}
          </button>
        </div>
        <pre
          style={{
            margin: 0,
            padding: '1rem',
            borderRadius: '8px',
            background: 'rgba(0, 0, 0, 0.34)',
            border: '1px solid var(--border-subtle)',
            overflowX: 'auto',
            fontSize: '0.8rem',
            lineHeight: 1.55,
            color: '#efe5d1',
          }}
        >
          <code>{MINIMAL_EXAMPLE}</code>
        </pre>
      </section>

      {/* Bottom CTAs */}
      <div style={{ textAlign: 'center', display: 'flex', justifyContent: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
        {onOpenScriptEditor && (
          <button type="button" className="btn btn-primary" onClick={onOpenScriptEditor}>
            <Feather size={15} /> Open Script Editor
          </button>
        )}
        <a
          href="https://parlorspec.org"
          target="_blank"
          rel="noreferrer"
          className="btn"
          style={{ textDecoration: 'none' }}
        >
          <ExternalLink size={15} color="#c49852" /> Visit parlorspec.org
        </a>
        <button type="button" className="btn" onClick={onBack}>
          <ArrowLeft size={15} /> Back to Lobby
        </button>
      </div>
    </div>
  );
};
