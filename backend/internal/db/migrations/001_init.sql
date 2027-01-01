CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY,
    email TEXT UNIQUE,
    password_hash TEXT,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'player', -- 'player', 'storyteller', 'admin'
    plan_tier TEXT NOT NULL DEFAULT 'free', -- 'free', 'storyteller_pro'
    stripe_customer_id TEXT,
    subscription_status TEXT NOT NULL DEFAULT 'none',
    oauth_provider TEXT,
    oauth_subject TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_oauth
    ON users (oauth_provider, oauth_subject)
    WHERE oauth_provider IS NOT NULL AND oauth_subject IS NOT NULL;

ALTER TABLE users ADD COLUMN IF NOT EXISTS patreon_user_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS patreon_tier TEXT NOT NULL DEFAULT 'none';
ALTER TABLE users ADD COLUMN IF NOT EXISTS patreon_access_token TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS gratis_tier TEXT NOT NULL DEFAULT 'none';

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_patreon_user_id
    ON users (patreon_user_id)
    WHERE patreon_user_id IS NOT NULL;

ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_token TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_expires_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pronouns TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS ptt_key TEXT NOT NULL DEFAULT 'KeyV';
ALTER TABLE users ADD COLUMN IF NOT EXISTS nomination_pointer TEXT NOT NULL DEFAULT 'clock_hand';
ALTER TABLE users ADD COLUMN IF NOT EXISTS pointer_preference TEXT NOT NULL DEFAULT 'storyteller';
ALTER TABLE users ADD COLUMN IF NOT EXISTS table_theme TEXT NOT NULL DEFAULT 'parchment_wax';
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_art_style TEXT NOT NULL DEFAULT 'woodcut';
ALTER TABLE users ALTER COLUMN token_art_style SET DEFAULT 'woodcut';

CREATE TABLE IF NOT EXISTS schema_migrations (
    id TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE id = '20261227_default_woodcut_token_art') THEN
        UPDATE users SET token_art_style = 'woodcut' WHERE token_art_style = 'engraved_svg';
        INSERT INTO schema_migrations (id) VALUES ('20261227_default_woodcut_token_art');
    END IF;
END $$;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS wax_seal_color TEXT NOT NULL DEFAULT 'crimson';
ALTER TABLE users ADD COLUMN IF NOT EXISTS speaking_color TEXT NOT NULL DEFAULT 'amber';
ALTER TABLE users ADD COLUMN IF NOT EXISTS nameplate_theme TEXT NOT NULL DEFAULT 'none';
ALTER TABLE users ADD COLUMN IF NOT EXISTS nameplate_style TEXT NOT NULL DEFAULT 'halo';
ALTER TABLE users ADD COLUMN IF NOT EXISTS table_visibility JSONB;
ALTER TABLE users ADD COLUMN IF NOT EXISTS keybinds JSONB;
ALTER TABLE users ADD COLUMN IF NOT EXISTS role_aliases JSONB;
ALTER TABLE users ADD COLUMN IF NOT EXISTS compact_script_drawer BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS starter_script_seeded BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_users_verification_token
    ON users (email_verification_token)
    WHERE email_verification_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS user_identities (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    subject TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider, subject)
);

CREATE INDEX IF NOT EXISTS idx_user_identities_user ON user_identities (user_id);

CREATE TABLE IF NOT EXISTS magic_login_tokens (
    token TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_magic_login_tokens_email ON magic_login_tokens (email);

CREATE TABLE IF NOT EXISTS games (
    id UUID PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    host_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    host_name TEXT NOT NULL,
    script_id TEXT NOT NULL,
    script_name TEXT NOT NULL,
    state JSONB NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_games_code ON games (code);

CREATE TABLE IF NOT EXISTS user_scripts (
    id TEXT PRIMARY KEY,
    owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    author TEXT NOT NULL DEFAULT '',
    difficulty TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    accent_color TEXT NOT NULL DEFAULT '#8a2323',
    script_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_scripts_owner ON user_scripts (owner_user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS player_game_stats (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game_code TEXT NOT NULL,
    script_name TEXT NOT NULL DEFAULT '',
    role_id TEXT NOT NULL,
    role_name TEXT NOT NULL,
    team TEXT NOT NULL,
    alignment TEXT NOT NULL,
    won BOOLEAN NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_player_game_stats_user
    ON player_game_stats (user_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS user_avatars (
    id TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content_type TEXT NOT NULL,
    data BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_avatars_user
    ON user_avatars (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_custom_characters (
    id TEXT PRIMARY KEY,
    owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    team TEXT NOT NULL DEFAULT 'citizen',
    role_json JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_custom_characters_owner
    ON user_custom_characters (owner_user_id, updated_at DESC);
