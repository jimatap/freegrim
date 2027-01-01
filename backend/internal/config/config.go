package config

import (
	"bufio"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

type Config struct {
	AppName                  string
	SourceURL                string
	ShowHostedPages          bool
	ContactFormURL           string
	UmamiWebsiteID           string
	UmamiScriptURL           string
	Port                     string
	StaticDir                string
	DatabaseURL      string
	JWTSecret        string
	CORSOrigin       string
	LiveKitURL               string
	LiveKitAPIKey            string
	LiveKitAPISecret         string
	CFRealtimeAppID          string
	CFRealtimeAPIToken       string
	CFTurnKeyID              string
	CFTurnAPIToken           string
	AdminEmail               string
	AdminPassword            string
	AdminName                string
	FrontendURL              string
	PatreonClientID          string
	PatreonClientSecret      string
	PatreonRedirectURI       string
	PatreonWebhookSecret     string
	PatreonStorytellerTierID string
	PatreonProTierID         string
	PatreonCampaignURL       string
	ResendAPIKey             string
	ResendFromEmail          string
	GoogleClientID           string
	GoogleClientSecret       string
	GoogleRedirectURI        string
	DiscordClientID          string
	DiscordClientSecret      string
	DiscordRedirectURI       string
	TwitchClientID           string
	TwitchClientSecret       string
	TwitchRedirectURI        string
	AppleClientID            string
	AppleTeamID              string
	AppleKeyID               string
	ApplePrivateKey          string
	AppleRedirectURI         string
	OAuthMockBaseURL         string
	OpenRouterAPIKey         string
	OpenRouterModel          string
	OpenRouterBaseURL        string
	OpenRouterProviderOnly   string
}

func (c Config) PatreonConfigured() bool {
	return strings.TrimSpace(c.PatreonClientID) != "" && strings.TrimSpace(c.PatreonClientSecret) != ""
}

// UmamiConfigured reports whether Umami analytics is enabled via UMAMI_WEBSITE_ID
// with a valid http(s) script URL.
func (c Config) UmamiConfigured() bool {
	if strings.TrimSpace(c.UmamiWebsiteID) == "" {
		return false
	}
	u, err := url.Parse(strings.TrimSpace(c.UmamiScriptURL))
	if err != nil || u.Host == "" {
		return false
	}
	scheme := strings.ToLower(u.Scheme)
	return scheme == "https" || scheme == "http"
}

// IsProduction reports whether the server is running in a production configuration
// (GIN_MODE=release or a non-localhost FRONTEND_URL).
func (c Config) IsProduction() bool {
	if strings.EqualFold(strings.TrimSpace(os.Getenv("GIN_MODE")), "release") {
		return true
	}
	u, err := url.Parse(strings.TrimSpace(c.FrontendURL))
	if err != nil || u.Hostname() == "" {
		return false
	}
	host := strings.ToLower(u.Hostname())
	return host != "localhost" && host != "127.0.0.1" && host != "::1"
}

var insecureJWTSecretPlaceholders = map[string]bool{
	"": true,
	"dev-insecure-grimcircle-secret-change-in-prod":   true,
	"change-me-in-production-to-a-long-random-secret": true,
}

// ValidateOrInitJWTSecret ensures a strong JWT signing secret is configured.
// In production, startup fails if JWT_SECRET is missing, weak (<32 chars), or a known placeholder.
// In local development, an ephemeral 32-byte random secret is generated when unset.
func (c *Config) ValidateOrInitJWTSecret() (ephemeral bool, err error) {
	secret := strings.TrimSpace(c.JWTSecret)
	isPlaceholder := insecureJWTSecretPlaceholders[secret]
	if c.IsProduction() {
		if isPlaceholder || len(secret) < 32 {
			return false, errors.New("JWT_SECRET must be set to a unique random value of at least 32 characters in production")
		}
		return false, nil
	}
	if isPlaceholder {
		b := make([]byte, 32)
		if _, rerr := rand.Read(b); rerr != nil {
			return false, fmt.Errorf("failed to generate ephemeral dev JWT secret: %w", rerr)
		}
		c.JWTSecret = hex.EncodeToString(b)
		return true, nil
	}
	return false, nil
}

func Load() Config {
	loadDotEnv(".env")
	loadDotEnv(filepath.Join("..", ".env"))

	appName := envOr("APP_NAME", "FreeGrim")
	return Config{
		AppName:                  appName,
		SourceURL:                envOr("SOURCE_URL", "https://github.com/jimatap/freegrim"),
		ShowHostedPages:          envBool("SHOW_HOSTED_PAGES", false),
		ContactFormURL:           envOr("CONTACT_FORM_URL", ""),
		UmamiWebsiteID:           envOr("UMAMI_WEBSITE_ID", ""),
		UmamiScriptURL:           envOr("UMAMI_SCRIPT_URL", "https://cloud.umami.is/script.js"),
		Port:                     envOr("PORT", "8080"),
		StaticDir:                envOr("STATIC_DIR", ""),
		DatabaseURL:              envOr("DATABASE_URL", "postgres://localhost:5432/freegrim?sslmode=disable"),
		JWTSecret:                envOr("JWT_SECRET", ""),
		CORSOrigin:               envOr("CORS_ORIGIN", "http://localhost:5173"),
		LiveKitURL:               envOr("LIVEKIT_URL", ""),
		LiveKitAPIKey:            envOr("LIVEKIT_API_KEY", ""),
		LiveKitAPISecret:         envOr("LIVEKIT_API_SECRET", ""),
		CFRealtimeAppID:          envOrFirst("CF_REALTIME_APP_ID", "CF_SFU_APP_ID"),
		CFRealtimeAPIToken:       envOrFirst("CF_REALTIME_API_TOKEN", "CF_SFU_APP_SECRET"),
		CFTurnKeyID:              envOr("CF_TURN_KEY_ID", ""),
		CFTurnAPIToken:           envOr("CF_TURN_API_TOKEN", ""),
		AdminEmail:               envOr("ADMIN_EMAIL", ""),
		AdminPassword:            envOr("ADMIN_PASSWORD", ""),
		AdminName:                envOr("ADMIN_NAME", "Admin"),
		FrontendURL:              envOr("FRONTEND_URL", "http://localhost:5173"),
		PatreonClientID:          envOr("PATREON_CLIENT_ID", ""),
		PatreonClientSecret:      envOr("PATREON_CLIENT_SECRET", ""),
		PatreonRedirectURI:       envOr("PATREON_REDIRECT_URI", "http://localhost:8080/api/auth/patreon/callback"),
		PatreonWebhookSecret:     envOr("PATREON_WEBHOOK_SECRET", ""),
		PatreonStorytellerTierID: envOr("PATREON_STORYTELLER_TIER_ID", ""),
		PatreonProTierID:         envOr("PATREON_PRO_TIER_ID", ""),
		PatreonCampaignURL:       envOr("PATREON_CAMPAIGN_URL", ""),
		ResendAPIKey:             envOr("RESEND_API_KEY", ""),
		ResendFromEmail:          envOr("RESEND_FROM_EMAIL", appName+" <noreply@freegrim.local>"),
		GoogleClientID:           envOr("GOOGLE_CLIENT_ID", ""),
		GoogleClientSecret:       envOr("GOOGLE_CLIENT_SECRET", ""),
		GoogleRedirectURI:        envOr("GOOGLE_REDIRECT_URI", "http://localhost:8080/api/auth/oauth/google/callback"),
		DiscordClientID:          envOr("DISCORD_CLIENT_ID", ""),
		DiscordClientSecret:      envOr("DISCORD_CLIENT_SECRET", ""),
		DiscordRedirectURI:       envOr("DISCORD_REDIRECT_URI", "http://localhost:8080/api/auth/oauth/discord/callback"),
		TwitchClientID:           envOr("TWITCH_CLIENT_ID", ""),
		TwitchClientSecret:       envOr("TWITCH_CLIENT_SECRET", ""),
		TwitchRedirectURI:        envOr("TWITCH_REDIRECT_URI", "http://localhost:8080/api/auth/oauth/twitch/callback"),
		AppleClientID:            envOr("APPLE_CLIENT_ID", ""),
		AppleTeamID:              envOr("APPLE_TEAM_ID", ""),
		AppleKeyID:               envOr("APPLE_KEY_ID", ""),
		ApplePrivateKey:          envOr("APPLE_PRIVATE_KEY", ""),
		AppleRedirectURI:         envOr("APPLE_REDIRECT_URI", "http://localhost:8080/api/auth/oauth/apple/callback"),
		OAuthMockBaseURL:         envOr("OAUTH_MOCK_BASE_URL", ""),
		OpenRouterAPIKey:         envOr("OPENROUTER_API_KEY", ""),
		OpenRouterModel:          envOr("OPENROUTER_MODEL", "anthropic/claude-haiku-5.5"),
		OpenRouterBaseURL:        envOr("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"),
		OpenRouterProviderOnly:   envOr("OPENROUTER_PROVIDER_ONLY", ""),
	}
}

func envOr(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func envOrFirst(keys ...string) string {
	for _, key := range keys {
		if v := strings.TrimSpace(os.Getenv(key)); v != "" {
			return v
		}
	}
	return ""
}

func envBool(key string, fallback bool) bool {
	v := strings.ToLower(strings.TrimSpace(os.Getenv(key)))
	switch v {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	default:
		return fallback
	}
}

// loadDotEnv parses KEY=VALUE lines without overriding already-set env vars.
func loadDotEnv(path string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		k = strings.TrimSpace(k)
		v = strings.Trim(strings.TrimSpace(v), `"'`)
		if _, exists := os.LookupEnv(k); k != "" && !exists {
			_ = os.Setenv(k, v)
		}
	}
}
