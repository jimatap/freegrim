package auth

import (
	"context"
	"crypto/ecdsa"
	"crypto/rand"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"html"
	"io"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type OAuthConfig struct {
	AppName             string
	FrontendURL         string
	GoogleClientID      string
	GoogleClientSecret  string
	GoogleRedirectURI   string
	DiscordClientID     string
	DiscordClientSecret string
	DiscordRedirectURI  string
	TwitchClientID      string
	TwitchClientSecret  string
	TwitchRedirectURI   string
	AppleClientID       string
	AppleTeamID         string
	AppleKeyID          string
	ApplePrivateKey     string
	AppleRedirectURI    string
	MockBaseURL         string
}

func (o OAuthConfig) appName() string {
	if name := strings.TrimSpace(o.AppName); name != "" {
		return name
	}
	return "FreeGrim"
}

func (o OAuthConfig) endpoint(prodURL, mockPath string) string {
	if base := strings.TrimRight(strings.TrimSpace(o.MockBaseURL), "/"); base != "" {
		return base + mockPath
	}
	return prodURL
}

func (o OAuthConfig) GoogleConfigured() bool {
	return strings.TrimSpace(o.GoogleClientID) != "" && strings.TrimSpace(o.GoogleClientSecret) != ""
}

func (o OAuthConfig) DiscordConfigured() bool {
	return strings.TrimSpace(o.DiscordClientID) != "" && strings.TrimSpace(o.DiscordClientSecret) != ""
}

func (o OAuthConfig) TwitchConfigured() bool {
	return strings.TrimSpace(o.TwitchClientID) != "" && strings.TrimSpace(o.TwitchClientSecret) != ""
}

func (o OAuthConfig) AppleConfigured() bool {
	return strings.TrimSpace(o.AppleClientID) != "" &&
		strings.TrimSpace(o.AppleTeamID) != "" &&
		strings.TrimSpace(o.AppleKeyID) != "" &&
		strings.TrimSpace(o.ApplePrivateKey) != ""
}

type oauthStateClaims struct {
	Provider string `json:"prv"`
	Popup    bool   `json:"pop"`
	jwt.RegisteredClaims
}

type pendingSignupClaims struct {
	Provider           string `json:"prv"`
	ProviderSubject    string `json:"sub_id"`
	Email              string `json:"email"`
	EmailVerified      bool   `json:"ev"`
	SuggestedHandle    string `json:"sh,omitempty"`
	PatreonTier        string `json:"pt,omitempty"`
	PatreonAccessToken string `json:"pat,omitempty"`
	jwt.RegisteredClaims
}

type oauthProfile struct {
	Provider           string
	Subject            string
	Email              string
	EmailVerified      bool
	SuggestedHandle    string
	PatreonTier        string
	PatreonAccessToken string
}

type oauthPopupPayload struct {
	Mode            string        `json:"mode"` // "signed_in" | "needs_onboarding" | "error"
	Provider        string        `json:"provider,omitempty"`
	Token           string        `json:"token,omitempty"`
	User            *userResponse `json:"user,omitempty"`
	PendingToken    string        `json:"pendingToken,omitempty"`
	Email           string        `json:"email,omitempty"`
	SuggestedHandle string        `json:"suggestedHandle,omitempty"`
	Error           string        `json:"error,omitempty"`
}

// AuthProviders returns which sign-in providers are configured on the server.
func (h *Handler) AuthProviders(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{
		"discord":   h.oauth.DiscordConfigured(),
		"google":    h.oauth.GoogleConfigured(),
		"patreon":   h.patreon.Configured(),
		"twitch":    h.oauth.TwitchConfigured(),
		"apple":     h.oauth.AppleConfigured(),
		"magicLink": true,
	})
}

func (h *Handler) frontendOrigin() string {
	base := strings.TrimRight(strings.TrimSpace(h.oauth.FrontendURL), "/")
	if base == "" {
		base = strings.TrimRight(strings.TrimSpace(h.patreon.FrontendURL), "/")
	}
	if base == "" {
		base = "http://localhost:5173"
	}
	u, err := url.Parse(base)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return "http://localhost:5173"
	}
	return u.Scheme + "://" + u.Host
}

func (h *Handler) frontendBaseURL() string {
	base := strings.TrimRight(strings.TrimSpace(h.oauth.FrontendURL), "/")
	if base == "" {
		base = strings.TrimRight(strings.TrimSpace(h.patreon.FrontendURL), "/")
	}
	if base == "" {
		base = "http://localhost:5173"
	}
	return base
}

func (h *Handler) signOAuthState(provider string, popup bool) (string, error) {
	now := time.Now()
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, oauthStateClaims{
		Provider: provider,
		Popup:    popup,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   "oauth_login",
			ID:        uuid.NewString(),
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(10 * time.Minute)),
		},
	})
	return tok.SignedString([]byte(h.jwtSecret))
}

func (h *Handler) parseOAuthState(stateStr string) (*oauthStateClaims, error) {
	parsed, err := jwt.ParseWithClaims(stateStr, &oauthStateClaims{}, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, errors.New("unexpected signing method")
		}
		return []byte(h.jwtSecret), nil
	})
	if err != nil || !parsed.Valid {
		return nil, errors.New("expired or invalid OAuth state")
	}
	claims, ok := parsed.Claims.(*oauthStateClaims)
	if !ok || claims.Subject != "oauth_login" || claims.Provider == "" {
		return nil, errors.New("invalid OAuth state")
	}
	return claims, nil
}

func (h *Handler) signPendingSignup(profile oauthProfile) (string, error) {
	now := time.Now()
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, pendingSignupClaims{
		Provider:           profile.Provider,
		ProviderSubject:    profile.Subject,
		Email:              strings.ToLower(strings.TrimSpace(profile.Email)),
		EmailVerified:      profile.EmailVerified,
		SuggestedHandle:    strings.TrimSpace(profile.SuggestedHandle),
		PatreonTier:        profile.PatreonTier,
		PatreonAccessToken: profile.PatreonAccessToken,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   "oauth_pending",
			ID:        uuid.NewString(),
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(15 * time.Minute)),
		},
	})
	return tok.SignedString([]byte(h.jwtSecret))
}

func (h *Handler) parsePendingSignup(tokenStr string) (*pendingSignupClaims, error) {
	parsed, err := jwt.ParseWithClaims(tokenStr, &pendingSignupClaims{}, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, errors.New("unexpected signing method")
		}
		return []byte(h.jwtSecret), nil
	})
	if err != nil || !parsed.Valid {
		return nil, errors.New("sign-up session expired. Please try signing in again")
	}
	claims, ok := parsed.Claims.(*pendingSignupClaims)
	if !ok || claims.RegisteredClaims.Subject != "oauth_pending" || claims.Provider == "" {
		return nil, errors.New("invalid sign-up session")
	}
	return claims, nil
}

// OAuthStart redirects the browser (or popout window) to the chosen provider's consent screen.
func (h *Handler) OAuthStart(c *gin.Context) {
	provider := strings.ToLower(strings.TrimSpace(c.Param("provider")))
	popup := c.Query("popup") == "1" || c.Query("popup") == "true"

	state, err := h.signOAuthState(provider, popup)
	if err != nil {
		h.deliverOAuthResult(c, popup, oauthPopupPayload{Mode: "error", Provider: provider, Error: "failed to initialize sign-in"})
		return
	}

	var authURL string
	switch provider {
	case "discord":
		if !h.oauth.DiscordConfigured() {
			h.deliverOAuthResult(c, popup, oauthPopupPayload{Mode: "error", Provider: provider, Error: "Discord sign-in is not configured"})
			return
		}
		q := url.Values{}
		q.Set("response_type", "code")
		q.Set("client_id", h.oauth.DiscordClientID)
		q.Set("redirect_uri", h.oauth.DiscordRedirectURI)
		q.Set("scope", "identify email")
		q.Set("state", state)
		authURL = h.oauth.endpoint("https://discord.com/api/oauth2/authorize", "/discord/api/oauth2/authorize") + "?" + q.Encode()

	case "google":
		if !h.oauth.GoogleConfigured() {
			h.deliverOAuthResult(c, popup, oauthPopupPayload{Mode: "error", Provider: provider, Error: "Google sign-in is not configured"})
			return
		}
		q := url.Values{}
		q.Set("response_type", "code")
		q.Set("client_id", h.oauth.GoogleClientID)
		q.Set("redirect_uri", h.oauth.GoogleRedirectURI)
		q.Set("scope", "openid email profile")
		q.Set("prompt", "select_account")
		q.Set("state", state)
		authURL = h.oauth.endpoint("https://accounts.google.com/o/oauth2/v2/auth", "/google/o/oauth2/v2/auth") + "?" + q.Encode()

	case "patreon":
		if !h.patreon.Configured() {
			h.deliverOAuthResult(c, popup, oauthPopupPayload{Mode: "error", Provider: provider, Error: "Patreon sign-in is not configured"})
			return
		}
		q := url.Values{}
		q.Set("response_type", "code")
		q.Set("client_id", h.patreon.ClientID)
		q.Set("redirect_uri", h.patreon.RedirectURI)
		q.Set("scope", "identity identity[email] identity.memberships")
		q.Set("state", state)
		authURL = h.patreon.endpoint("https://www.patreon.com/oauth2/authorize", "/patreon/oauth2/authorize") + "?" + q.Encode()

	case "twitch":
		if !h.oauth.TwitchConfigured() {
			h.deliverOAuthResult(c, popup, oauthPopupPayload{Mode: "error", Provider: provider, Error: "Twitch sign-in is not configured"})
			return
		}
		q := url.Values{}
		q.Set("response_type", "code")
		q.Set("client_id", h.oauth.TwitchClientID)
		q.Set("redirect_uri", h.oauth.TwitchRedirectURI)
		q.Set("scope", "user:read:email")
		q.Set("state", state)
		authURL = h.oauth.endpoint("https://id.twitch.tv/oauth2/authorize", "/twitch/oauth2/authorize") + "?" + q.Encode()

	case "apple":
		if !h.oauth.AppleConfigured() {
			h.deliverOAuthResult(c, popup, oauthPopupPayload{Mode: "error", Provider: provider, Error: "Apple sign-in is not configured"})
			return
		}
		q := url.Values{}
		q.Set("response_type", "code")
		q.Set("response_mode", "form_post")
		q.Set("client_id", h.oauth.AppleClientID)
		q.Set("redirect_uri", h.oauth.AppleRedirectURI)
		q.Set("scope", "name email")
		q.Set("state", state)
		authURL = h.oauth.endpoint("https://appleid.apple.com/auth/authorize", "/apple/auth/authorize") + "?" + q.Encode()

	default:
		h.deliverOAuthResult(c, popup, oauthPopupPayload{Mode: "error", Provider: provider, Error: "unsupported sign-in provider"})
		return
	}

	c.Redirect(http.StatusFound, authURL)
}

// OAuthCallback handles GET (Discord/Google/Patreon/Twitch) and POST (Apple form_post) callbacks.
func (h *Handler) OAuthCallback(c *gin.Context) {
	provider := strings.ToLower(strings.TrimSpace(c.Param("provider")))
	h.handleOAuthCallbackForProvider(c, provider)
}

func (h *Handler) handleOAuthCallbackForProvider(c *gin.Context, provider string) {
	var code, stateStr, errParam string
	if c.Request.Method == http.MethodPost {
		code = strings.TrimSpace(c.PostForm("code"))
		stateStr = strings.TrimSpace(c.PostForm("state"))
		errParam = strings.TrimSpace(c.PostForm("error"))
	} else {
		code = strings.TrimSpace(c.Query("code"))
		stateStr = strings.TrimSpace(c.Query("state"))
		errParam = strings.TrimSpace(c.Query("error"))
	}

	stateClaims, stateErr := h.parseOAuthState(stateStr)
	popup := true
	if stateErr == nil {
		popup = stateClaims.Popup
	}

	if errParam != "" {
		msg := "sign-in was cancelled"
		if errParam != "access_denied" && errParam != "user_cancelled_authorize" {
			msg = "provider returned error: " + errParam
		}
		h.deliverOAuthResult(c, popup, oauthPopupPayload{Mode: "error", Provider: provider, Error: msg})
		return
	}
	if stateErr != nil || stateClaims.Provider != provider {
		h.deliverOAuthResult(c, popup, oauthPopupPayload{Mode: "error", Provider: provider, Error: "expired or invalid sign-in state"})
		return
	}
	if code == "" {
		h.deliverOAuthResult(c, popup, oauthPopupPayload{Mode: "error", Provider: provider, Error: "missing authorization code"})
		return
	}
	if h.pool == nil {
		h.deliverOAuthResult(c, popup, oauthPopupPayload{Mode: "error", Provider: provider, Error: "database unavailable"})
		return
	}

	ctx := c.Request.Context()
	var (
		profile oauthProfile
		err     error
	)
	switch provider {
	case "discord":
		profile, err = h.exchangeDiscord(ctx, code)
	case "google":
		profile, err = h.exchangeGoogle(ctx, code)
	case "patreon":
		profile, err = h.exchangePatreonLogin(ctx, code)
	case "twitch":
		profile, err = h.exchangeTwitch(ctx, code)
	case "apple":
		profile, err = h.exchangeApple(ctx, code)
	default:
		err = errors.New("unsupported provider")
	}
	if err != nil {
		log.Printf("[oauth:%s] callback exchange failed: %v", provider, err)
		h.deliverOAuthResult(c, popup, oauthPopupPayload{Mode: "error", Provider: provider, Error: "could not complete sign-in with " + providerDisplayName(provider)})
		return
	}

	payload, err := h.resolveOAuthProfile(ctx, profile)
	if err != nil {
		log.Printf("[oauth:%s] resolve failed: %v", provider, err)
		h.deliverOAuthResult(c, popup, oauthPopupPayload{Mode: "error", Provider: provider, Error: err.Error()})
		return
	}
	h.deliverOAuthResult(c, popup, payload)
}

func (h *Handler) resolveOAuthProfile(ctx context.Context, profile oauthProfile) (oauthPopupPayload, error) {
	// 1. Check user_identities, users(oauth_provider, oauth_subject), or patreon_user_id.
	var userID uuid.UUID
	err := h.pool.QueryRow(ctx, `
		SELECT user_id FROM user_identities WHERE provider = $1 AND subject = $2
	`, profile.Provider, profile.Subject).Scan(&userID)

	if errors.Is(err, pgx.ErrNoRows) {
		err = h.pool.QueryRow(ctx, `
			SELECT id FROM users WHERE oauth_provider = $1 AND oauth_subject = $2
		`, profile.Provider, profile.Subject).Scan(&userID)
	}
	if errors.Is(err, pgx.ErrNoRows) && profile.Provider == "patreon" {
		err = h.pool.QueryRow(ctx, `
			SELECT id FROM users WHERE patreon_user_id = $1
		`, profile.Subject).Scan(&userID)
	}

	email := strings.ToLower(strings.TrimSpace(profile.Email))
	if errors.Is(err, pgx.ErrNoRows) && email != "" && profile.EmailVerified {
		// Only auto-link to an existing account if that account's email is already verified
		// (or has no password set, e.g., an admin-invited account). This prevents pre-account
		// takeover where an attacker pre-registers an unverified password account with a victim's email.
		var existingVerified bool
		var existingPassHash string
		err = h.pool.QueryRow(ctx, `
			SELECT id, COALESCE(email_verified, FALSE), COALESCE(password_hash, '')
			FROM users WHERE LOWER(email) = $1
		`, email).Scan(&userID, &existingVerified, &existingPassHash)
		if err == nil && !existingVerified && existingPassHash != "" {
			return oauthPopupPayload{}, errors.New("an unverified password account already exists for this email; please verify that account or sign in with your password or an email magic link")
		}
	}

	if err == nil {
		// Existing user found; ensure identity row exists and sync Patreon if applicable.
		_, _ = h.pool.Exec(ctx, `
			INSERT INTO user_identities (id, user_id, provider, subject, email)
			VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (provider, subject) DO NOTHING
		`, uuid.New(), userID, profile.Provider, profile.Subject, email)

		if profile.EmailVerified {
			_, _ = h.pool.Exec(ctx, `
				UPDATE users SET email_verified = TRUE, updated_at = NOW()
				WHERE id = $1 AND email_verified = FALSE
			`, userID)
		}
		if profile.Provider == "patreon" && profile.Subject != "" {
			_, _ = h.pool.Exec(ctx, `
				UPDATE users
				SET patreon_user_id = $2, patreon_tier = $3, patreon_access_token = $4, updated_at = NOW()
				WHERE id = $1
			`, userID, profile.Subject, NormalizeTier(profile.PatreonTier, "none"), profile.PatreonAccessToken)
		}

		token, userResp, uerr := h.issueSessionForUserID(ctx, userID.String())
		if uerr != nil {
			return oauthPopupPayload{}, uerr
		}
		return oauthPopupPayload{
			Mode:     "signed_in",
			Provider: profile.Provider,
			Token:    token,
			User:     &userResp,
		}, nil
	}

	if !errors.Is(err, pgx.ErrNoRows) {
		return oauthPopupPayload{}, errors.New("failed to look up account")
	}

	// Brand-new user; require them to choose their own Display Name (+ optional Pronouns) first!
	pendingToken, err := h.signPendingSignup(profile)
	if err != nil {
		return oauthPopupPayload{}, errors.New("failed to start onboarding")
	}
	return oauthPopupPayload{
		Mode:            "needs_onboarding",
		Provider:        profile.Provider,
		PendingToken:    pendingToken,
		Email:           email,
		SuggestedHandle: profile.SuggestedHandle,
	}, nil
}

type completeOAuthRequest struct {
	PendingToken string `json:"pendingToken" binding:"required"`
	DisplayName  string `json:"displayName" binding:"required,min=2,max=40"`
	Pronouns     string `json:"pronouns"`
}

// CompleteOAuthSignup finishes onboarding for a new OAuth or Magic Link user once they choose their Display Name.
func (h *Handler) CompleteOAuthSignup(c *gin.Context) {
	if h.pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
		return
	}
	var req completeOAuthRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "display name must be 2–40 characters"})
		return
	}

	pending, err := h.parsePendingSignup(strings.TrimSpace(req.PendingToken))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	name := strings.TrimSpace(req.DisplayName)
	if len(name) < 2 || len(name) > 40 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "display name must be 2–40 characters"})
		return
	}
	pronouns := strings.TrimSpace(req.Pronouns)
	if len(pronouns) > 32 {
		pronouns = pronouns[:32]
	}

	ctx := c.Request.Context()
	id := uuid.New()

	var emailArg any
	if pending.Email != "" {
		emailArg = pending.Email
	}
	var oauthProviderArg, oauthSubjectArg any
	if pending.Provider != "email" && pending.ProviderSubject != "" {
		oauthProviderArg = pending.Provider
		oauthSubjectArg = pending.ProviderSubject
	}
	var patreonUserArg, patreonTokenArg any
	patreonTier := "none"
	if pending.Provider == "patreon" && pending.ProviderSubject != "" {
		patreonUserArg = pending.ProviderSubject
		patreonTier = NormalizeTier(pending.PatreonTier, "none")
		if pending.PatreonAccessToken != "" {
			patreonTokenArg = pending.PatreonAccessToken
		}
	}

	_, err = h.pool.Exec(ctx, `
		INSERT INTO users (
			id, email, display_name, pronouns, role, plan_tier, subscription_status,
			oauth_provider, oauth_subject,
			patreon_user_id, patreon_tier, patreon_access_token,
			gratis_tier, email_verified
		)
		VALUES ($1, $2, $3, $4, 'player', 'free', 'none', $5, $6, $7, $8, $9, 'none', $10)
	`, id, emailArg, name, pronouns, oauthProviderArg, oauthSubjectArg, patreonUserArg, patreonTier, patreonTokenArg, pending.EmailVerified)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "duplicate") || strings.Contains(strings.ToLower(err.Error()), "unique") {
			c.JSON(http.StatusConflict, gin.H{"error": "an account with that email or sign-in already exists. Try signing in again"})
			return
		}
		log.Printf("[oauth] complete signup insert failed: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create account"})
		return
	}

	if pending.Provider != "email" && pending.ProviderSubject != "" {
		_, _ = h.pool.Exec(ctx, `
			INSERT INTO user_identities (id, user_id, provider, subject, email)
			VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (provider, subject) DO NOTHING
		`, uuid.New(), id, pending.Provider, pending.ProviderSubject, pending.Email)
	}

	token, userResp, err := h.issueSessionForUserID(ctx, id.String())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to issue session"})
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"token": token,
		"user":  userResp,
	})
}

func (h *Handler) issueSessionForUserID(ctx context.Context, userID string) (string, userResponse, error) {
	u, err := h.loadUserByID(ctx, userID)
	if err != nil {
		return "", userResponse{}, errors.New("account not found")
	}

	claims := Claims{
		UserID:      userID,
		DisplayName: u.DisplayName,
		Role:        u.Role,
		PlanTier:    u.PlanTier,
		IsGuest:     false,
	}
	token, err := SignToken(h.jwtSecret, claims, 7*24*time.Hour)
	if err != nil {
		return "", userResponse{}, errors.New("failed to issue token")
	}

	return token, u.toUserResponse(""), nil
}

func (h *Handler) deliverOAuthResult(c *gin.Context, popup bool, payload oauthPopupPayload) {
	rawJSON, _ := json.Marshal(payload)
	encoded := base64.RawURLEncoding.EncodeToString(rawJSON)
	fallbackURL := h.frontendBaseURL() + "/#oauth=" + encoded

	if !popup {
		c.Redirect(http.StatusFound, fallbackURL)
		return
	}

	targetOrigin := h.frontendOrigin()
	// Safely embed JSON and strings inside inline script tag.
	safeJSON := strings.ReplaceAll(string(rawJSON), "</", `<\/`)
	safeOrigin, _ := json.Marshal(targetOrigin)
	safeFallback, _ := json.Marshal(fallbackURL)

	appName := h.oauth.appName()
	title := "Signing in to " + appName + "..."
	if payload.Mode == "error" {
		title = "Sign-In Issue"
	}

	nonceBytes := make([]byte, 16)
	_, _ = rand.Read(nonceBytes)
	nonce := base64.RawStdEncoding.EncodeToString(nonceBytes)
	c.Header("Content-Security-Policy", fmt.Sprintf("default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-%s'; base-uri 'none'; frame-ancestors 'none'", nonce))

	page := fmt.Sprintf(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>%s</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #15100d; color: #efe5d1; font-family: Georgia, serif; padding: 24px; text-align: center; }
    .box { max-width: 360px; background: #1d1612; border: 1px solid #594635; border-radius: 10px; padding: 24px; }
    a { color: #c49852; }
  </style>
</head>
<body>
  <div class="box">
    <p id="msg">Completing sign-in with %s...</p>
    <p style="font-size: 13px; color: #b9aa92;">This window will close automatically.</p>
  </div>
  <script nonce="%s">
    (function() {
      var payload = %s;
      var targetOrigin = %s;
      var fallbackUrl = %s;
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage({ type: 'grimcircle_oauth', payload: payload }, targetOrigin);
          window.close();
          setTimeout(function() {
            document.getElementById('msg').textContent = 'Signed in! You can close this window.';
          }, 400);
          return;
        }
      } catch (e) {}
      window.location.replace(fallbackUrl);
    })();
  </script>
</body>
</html>`, html.EscapeString(title), html.EscapeString(appName), nonce, safeJSON, string(safeOrigin), string(safeFallback))

	c.Data(http.StatusOK, "text/html; charset=utf-8", []byte(page))
}

func providerDisplayName(p string) string {
	switch p {
	case "discord":
		return "Discord"
	case "google":
		return "Google"
	case "patreon":
		return "Patreon"
	case "twitch":
		return "Twitch"
	case "apple":
		return "Apple"
	default:
		return "provider"
	}
}

// --- Provider Exchanges ---

func (h *Handler) exchangeDiscord(ctx context.Context, code string) (oauthProfile, error) {
	form := url.Values{}
	form.Set("client_id", h.oauth.DiscordClientID)
	form.Set("client_secret", h.oauth.DiscordClientSecret)
	form.Set("grant_type", "authorization_code")
	form.Set("code", code)
	form.Set("redirect_uri", h.oauth.DiscordRedirectURI)

	tokReq, err := http.NewRequestWithContext(ctx, http.MethodPost, h.oauth.endpoint("https://discord.com/api/oauth2/token", "/discord/api/oauth2/token"), strings.NewReader(form.Encode()))
	if err != nil {
		return oauthProfile{}, err
	}
	tokReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	client := &http.Client{Timeout: 10 * time.Second}
	tokResp, err := client.Do(tokReq)
	if err != nil {
		return oauthProfile{}, err
	}
	defer tokResp.Body.Close()
	if tokResp.StatusCode >= 300 {
		return oauthProfile{}, fmt.Errorf("discord token status %d", tokResp.StatusCode)
	}
	var tok struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(tokResp.Body).Decode(&tok); err != nil || tok.AccessToken == "" {
		return oauthProfile{}, errors.New("invalid discord token response")
	}

	userReq, err := http.NewRequestWithContext(ctx, http.MethodGet, h.oauth.endpoint("https://discord.com/api/users/@me", "/discord/api/users/@me"), nil)
	if err != nil {
		return oauthProfile{}, err
	}
	userReq.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	userResp, err := client.Do(userReq)
	if err != nil {
		return oauthProfile{}, err
	}
	defer userResp.Body.Close()
	if userResp.StatusCode >= 300 {
		return oauthProfile{}, fmt.Errorf("discord user status %d", userResp.StatusCode)
	}

	var u struct {
		ID         string `json:"id"`
		Username   string `json:"username"`
		GlobalName string `json:"global_name"`
		Email      string `json:"email"`
		Verified   bool   `json:"verified"`
	}
	if err := json.NewDecoder(userResp.Body).Decode(&u); err != nil || u.ID == "" {
		return oauthProfile{}, errors.New("invalid discord user payload")
	}

	handle := strings.TrimSpace(u.GlobalName)
	if handle == "" {
		handle = strings.TrimSpace(u.Username)
	}
	return oauthProfile{
		Provider:        "discord",
		Subject:         u.ID,
		Email:           strings.ToLower(strings.TrimSpace(u.Email)),
		EmailVerified:   u.Verified && strings.TrimSpace(u.Email) != "",
		SuggestedHandle: handle,
	}, nil
}

func (h *Handler) exchangeGoogle(ctx context.Context, code string) (oauthProfile, error) {
	form := url.Values{}
	form.Set("client_id", h.oauth.GoogleClientID)
	form.Set("client_secret", h.oauth.GoogleClientSecret)
	form.Set("grant_type", "authorization_code")
	form.Set("code", code)
	form.Set("redirect_uri", h.oauth.GoogleRedirectURI)

	tokReq, err := http.NewRequestWithContext(ctx, http.MethodPost, h.oauth.endpoint("https://oauth2.googleapis.com/token", "/google/token"), strings.NewReader(form.Encode()))
	if err != nil {
		return oauthProfile{}, err
	}
	tokReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	client := &http.Client{Timeout: 10 * time.Second}
	tokResp, err := client.Do(tokReq)
	if err != nil {
		return oauthProfile{}, err
	}
	defer tokResp.Body.Close()
	if tokResp.StatusCode >= 300 {
		return oauthProfile{}, fmt.Errorf("google token status %d", tokResp.StatusCode)
	}
	var tok struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(tokResp.Body).Decode(&tok); err != nil || tok.AccessToken == "" {
		return oauthProfile{}, errors.New("invalid google token response")
	}

	userReq, err := http.NewRequestWithContext(ctx, http.MethodGet, h.oauth.endpoint("https://openidconnect.googleapis.com/v1/userinfo", "/google/v1/userinfo"), nil)
	if err != nil {
		return oauthProfile{}, err
	}
	userReq.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	userResp, err := client.Do(userReq)
	if err != nil {
		return oauthProfile{}, err
	}
	defer userResp.Body.Close()
	if userResp.StatusCode >= 300 {
		return oauthProfile{}, fmt.Errorf("google userinfo status %d", userResp.StatusCode)
	}

	var u struct {
		Sub           string `json:"sub"`
		Email         string `json:"email"`
		EmailVerified bool   `json:"email_verified"`
	}
	if err := json.NewDecoder(userResp.Body).Decode(&u); err != nil || u.Sub == "" {
		return oauthProfile{}, errors.New("invalid google userinfo payload")
	}

	// Intentionally leave SuggestedHandle empty for Google so real names are never pre-filled or assumed.
	return oauthProfile{
		Provider:      "google",
		Subject:       u.Sub,
		Email:         strings.ToLower(strings.TrimSpace(u.Email)),
		EmailVerified: u.EmailVerified && strings.TrimSpace(u.Email) != "",
	}, nil
}

func (h *Handler) exchangePatreonLogin(ctx context.Context, code string) (oauthProfile, error) {
	accessToken, err := h.exchangePatreonCode(ctx, code)
	if err != nil {
		return oauthProfile{}, err
	}

	endpoint := h.patreon.endpoint("https://www.patreon.com/api/oauth2/v2/identity", "/patreon/api/oauth2/v2/identity") + "?include=memberships,memberships.currently_entitled_tiers&fields[user]=email,is_email_verified,vanity&fields[member]=patron_status,currently_entitled_amount_cents"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return oauthProfile{}, err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return oauthProfile{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return oauthProfile{}, fmt.Errorf("patreon identity status %d", resp.StatusCode)
	}

	var idResp struct {
		Data struct {
			ID         string `json:"id"`
			Attributes struct {
				Email           string `json:"email"`
				IsEmailVerified bool   `json:"is_email_verified"`
				Vanity          string `json:"vanity"`
			} `json:"attributes"`
		} `json:"data"`
		Included []struct {
			Type       string `json:"type"`
			ID         string `json:"id"`
			Attributes struct {
				PatronStatus                 string `json:"patron_status"`
				CurrentlyEntitledAmountCents int    `json:"currently_entitled_amount_cents"`
			} `json:"attributes"`
			Relationships struct {
				CurrentlyEntitledTiers struct {
					Data []struct {
						ID string `json:"id"`
					} `json:"data"`
				} `json:"currently_entitled_tiers"`
			} `json:"relationships"`
		} `json:"included"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&idResp); err != nil || idResp.Data.ID == "" {
		return oauthProfile{}, errors.New("invalid patreon identity payload")
	}

	bestTier := "none"
	for _, inc := range idResp.Included {
		if inc.Type != "member" || inc.Attributes.PatronStatus != "active_patron" {
			continue
		}
		tierIDs := make([]string, 0, len(inc.Relationships.CurrentlyEntitledTiers.Data))
		for _, t := range inc.Relationships.CurrentlyEntitledTiers.Data {
			tierIDs = append(tierIDs, t.ID)
		}
		candidate := h.classifyPatreonTier(tierIDs, inc.Attributes.CurrentlyEntitledAmountCents)
		if TierRank(candidate) > TierRank(bestTier) {
			bestTier = candidate
		}
	}

	return oauthProfile{
		Provider:           "patreon",
		Subject:            idResp.Data.ID,
		Email:              strings.ToLower(strings.TrimSpace(idResp.Data.Attributes.Email)),
		EmailVerified:      idResp.Data.Attributes.IsEmailVerified && strings.TrimSpace(idResp.Data.Attributes.Email) != "",
		SuggestedHandle:    strings.TrimSpace(idResp.Data.Attributes.Vanity),
		PatreonTier:        bestTier,
		PatreonAccessToken: accessToken,
	}, nil
}

func (h *Handler) exchangeTwitch(ctx context.Context, code string) (oauthProfile, error) {
	form := url.Values{}
	form.Set("client_id", h.oauth.TwitchClientID)
	form.Set("client_secret", h.oauth.TwitchClientSecret)
	form.Set("grant_type", "authorization_code")
	form.Set("code", code)
	form.Set("redirect_uri", h.oauth.TwitchRedirectURI)

	tokReq, err := http.NewRequestWithContext(ctx, http.MethodPost, h.oauth.endpoint("https://id.twitch.tv/oauth2/token", "/twitch/oauth2/token"), strings.NewReader(form.Encode()))
	if err != nil {
		return oauthProfile{}, err
	}
	tokReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	client := &http.Client{Timeout: 10 * time.Second}
	tokResp, err := client.Do(tokReq)
	if err != nil {
		return oauthProfile{}, err
	}
	defer tokResp.Body.Close()
	if tokResp.StatusCode >= 300 {
		return oauthProfile{}, fmt.Errorf("twitch token status %d", tokResp.StatusCode)
	}
	var tok struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(tokResp.Body).Decode(&tok); err != nil || tok.AccessToken == "" {
		return oauthProfile{}, errors.New("invalid twitch token response")
	}

	userReq, err := http.NewRequestWithContext(ctx, http.MethodGet, h.oauth.endpoint("https://api.twitch.tv/helix/users", "/twitch/helix/users"), nil)
	if err != nil {
		return oauthProfile{}, err
	}
	userReq.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	userReq.Header.Set("Client-Id", h.oauth.TwitchClientID)
	userResp, err := client.Do(userReq)
	if err != nil {
		return oauthProfile{}, err
	}
	defer userResp.Body.Close()
	if userResp.StatusCode >= 300 {
		return oauthProfile{}, fmt.Errorf("twitch user status %d", userResp.StatusCode)
	}

	var u struct {
		Data []struct {
			ID          string `json:"id"`
			Login       string `json:"login"`
			DisplayName string `json:"display_name"`
			Email       string `json:"email"`
		} `json:"data"`
	}
	if err := json.NewDecoder(userResp.Body).Decode(&u); err != nil || len(u.Data) == 0 || u.Data[0].ID == "" {
		return oauthProfile{}, errors.New("invalid twitch user payload")
	}

	first := u.Data[0]
	handle := strings.TrimSpace(first.DisplayName)
	if handle == "" {
		handle = strings.TrimSpace(first.Login)
	}
	email := strings.ToLower(strings.TrimSpace(first.Email))
	// Twitch Helix /helix/users does not expose an email_verified claim, so never treat it
	// as verified for automatic cross-provider account linking.
	return oauthProfile{
		Provider:        "twitch",
		Subject:         first.ID,
		Email:           email,
		EmailVerified:   false,
		SuggestedHandle: handle,
	}, nil
}

func (h *Handler) exchangeApple(ctx context.Context, code string) (oauthProfile, error) {
	clientSecret, err := h.generateAppleClientSecret()
	if err != nil {
		return oauthProfile{}, err
	}

	form := url.Values{}
	form.Set("client_id", h.oauth.AppleClientID)
	form.Set("client_secret", clientSecret)
	form.Set("code", code)
	form.Set("grant_type", "authorization_code")
	form.Set("redirect_uri", h.oauth.AppleRedirectURI)

	tokReq, err := http.NewRequestWithContext(ctx, http.MethodPost, h.oauth.endpoint("https://appleid.apple.com/auth/token", "/apple/auth/token"), strings.NewReader(form.Encode()))
	if err != nil {
		return oauthProfile{}, err
	}
	tokReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	client := &http.Client{Timeout: 10 * time.Second}
	tokResp, err := client.Do(tokReq)
	if err != nil {
		return oauthProfile{}, err
	}
	defer tokResp.Body.Close()
	if tokResp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(tokResp.Body, 2048))
		return oauthProfile{}, fmt.Errorf("apple token status %d: %s", tokResp.StatusCode, strings.TrimSpace(string(body)))
	}

	var tok struct {
		IDToken string `json:"id_token"`
	}
	if err := json.NewDecoder(tokResp.Body).Decode(&tok); err != nil || tok.IDToken == "" {
		return oauthProfile{}, errors.New("invalid apple token response")
	}

	// Token was fetched directly from Apple's token endpoint over TLS; decode & validate claims.
	parts := strings.Split(tok.IDToken, ".")
	if len(parts) != 3 {
		return oauthProfile{}, errors.New("malformed apple id_token")
	}
	payloadBytes, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return oauthProfile{}, errors.New("failed to decode apple id_token")
	}
	var claims struct {
		Iss           string `json:"iss"`
		Aud           string `json:"aud"`
		Sub           string `json:"sub"`
		Email         string `json:"email"`
		EmailVerified any    `json:"email_verified"`
	}
	if err := json.Unmarshal(payloadBytes, &claims); err != nil || claims.Sub == "" {
		return oauthProfile{}, errors.New("invalid apple id_token claims")
	}
	if claims.Iss != "https://appleid.apple.com" || claims.Aud != h.oauth.AppleClientID {
		return oauthProfile{}, errors.New("apple id_token issuer/audience mismatch")
	}

	emailVerified := false
	switch v := claims.EmailVerified.(type) {
	case bool:
		emailVerified = v
	case string:
		emailVerified = strings.EqualFold(v, "true")
	}

	// Intentionally leave SuggestedHandle empty for Apple so real names are never pre-filled or assumed.
	return oauthProfile{
		Provider:      "apple",
		Subject:       claims.Sub,
		Email:         strings.ToLower(strings.TrimSpace(claims.Email)),
		EmailVerified: emailVerified && strings.TrimSpace(claims.Email) != "",
	}, nil
}

func (h *Handler) generateAppleClientSecret() (string, error) {
	rawKey := strings.ReplaceAll(strings.TrimSpace(h.oauth.ApplePrivateKey), `\n`, "\n")
	block, _ := pem.Decode([]byte(rawKey))
	if block == nil {
		return "", errors.New("invalid APPLE_PRIVATE_KEY PEM")
	}
	var ecKey *ecdsa.PrivateKey
	if k, err := x509.ParsePKCS8PrivateKey(block.Bytes); err == nil {
		var ok bool
		ecKey, ok = k.(*ecdsa.PrivateKey)
		if !ok {
			return "", errors.New("APPLE_PRIVATE_KEY is not an ECDSA key")
		}
	} else if k2, err2 := x509.ParseECPrivateKey(block.Bytes); err2 == nil {
		ecKey = k2
	} else {
		return "", fmt.Errorf("failed to parse APPLE_PRIVATE_KEY: %w", err)
	}

	now := time.Now()
	tok := jwt.NewWithClaims(jwt.SigningMethodES256, jwt.RegisteredClaims{
		Issuer:    h.oauth.AppleTeamID,
		Subject:   h.oauth.AppleClientID,
		Audience:  jwt.ClaimStrings{"https://appleid.apple.com"},
		IssuedAt:  jwt.NewNumericDate(now),
		ExpiresAt: jwt.NewNumericDate(now.Add(5 * time.Minute)),
	})
	tok.Header["kid"] = h.oauth.AppleKeyID
	return tok.SignedString(ecKey)
}
