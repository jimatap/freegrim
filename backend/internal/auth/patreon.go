package auth

import (
	"context"
	"crypto/hmac"
	"crypto/md5"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync/atomic"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

type PatreonConfig struct {
	AppName           string
	ClientID          string
	ClientSecret      string
	RedirectURI       string
	WebhookSecret     string
	StorytellerTierID string
	ProTierID         string
	CampaignURL       string
	FrontendURL       string
	MockBaseURL       string
}

func (p PatreonConfig) endpoint(prodURL, mockPath string) string {
	if base := strings.TrimRight(strings.TrimSpace(p.MockBaseURL), "/"); base != "" {
		return base + mockPath
	}
	return prodURL
}

func (p PatreonConfig) Configured() bool {
	return strings.TrimSpace(p.ClientID) != "" && strings.TrimSpace(p.ClientSecret) != ""
}

// TierRank orders membership tiers so max(patreonTier, gratisTier) is unambiguous.
func TierRank(tier string) int {
	switch strings.ToLower(strings.TrimSpace(tier)) {
	case "storyteller":
		return 2
	case "player_pro":
		return 1
	default:
		return 0
	}
}

func NormalizeTier(tier, fallback string) string {
	switch strings.ToLower(strings.TrimSpace(tier)) {
	case "none", "player_pro", "storyteller":
		return strings.ToLower(strings.TrimSpace(tier))
	default:
		return fallback
	}
}

func (p PatreonConfig) appName() string {
	if name := strings.TrimSpace(p.AppName); name != "" {
		return name
	}
	return "FreeGrim"
}

var selfHostedUnlockAll atomic.Bool

// SetSelfHostedUnlockAll enables or disables unlocking all supporter/hosting features
// by default for signed-in accounts (used when Patreon is not configured on self-hosted instances).
func SetSelfHostedUnlockAll(enabled bool) {
	selfHostedUnlockAll.Store(enabled)
}

// SelfHostedUnlockAll reports whether all features are unlocked by default for self-hosted mode.
func SelfHostedUnlockAll() bool {
	return selfHostedUnlockAll.Load()
}

// EffectiveTier computes the user's highest active tier from role, Patreon, and Admin gratis grant.
// When self-hosted unlock-all mode is active (Patreon unconfigured), all signed-in accounts receive full access.
func EffectiveTier(role, patreonTier, gratisTier string) (effective string, canHost bool, hasPro bool) {
	if selfHostedUnlockAll.Load() {
		return "storyteller", true, true
	}
	switch strings.ToLower(strings.TrimSpace(role)) {
	case "admin", "storyteller":
		return "storyteller", true, true
	}
	pTier := NormalizeTier(patreonTier, "none")
	gTier := NormalizeTier(gratisTier, "none")
	if TierRank(gTier) >= TierRank(pTier) {
		effective = gTier
	} else {
		effective = pTier
	}
	// Single-tier supporter model: any active supporter tier (including legacy player_pro)
	// unlocks all supporter perks and Storyteller hosting.
	canHost = effective == "storyteller" || effective == "player_pro"
	hasPro = effective == "storyteller" || effective == "player_pro"
	return effective, canHost, hasPro
}

type patreonStateClaims struct {
	UserID string `json:"uid"`
	jwt.RegisteredClaims
}

func (h *Handler) PatreonInfo(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{
		"configured":  h.patreon.Configured(),
		"campaignUrl": h.patreon.CampaignURL,
	})
}

// PatreonLinkURL returns the Patreon OAuth2 authorize URL for the currently signed-in account.
func (h *Handler) PatreonLinkURL(c *gin.Context) {
	if !h.patreon.Configured() {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Patreon linking is not configured on the server yet"})
		return
	}
	claims := GetClaims(c)
	if claims == nil || claims.IsGuest {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "sign in with an account first"})
		return
	}

	now := time.Now()
	stateToken := jwt.NewWithClaims(jwt.SigningMethodHS256, patreonStateClaims{
		UserID: claims.UserID,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   "patreon_link",
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(10 * time.Minute)),
		},
	})
	signedState, err := stateToken.SignedString([]byte(h.jwtSecret))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate OAuth state"})
		return
	}

	q := url.Values{}
	q.Set("response_type", "code")
	q.Set("client_id", h.patreon.ClientID)
	q.Set("redirect_uri", h.patreon.RedirectURI)
	q.Set("scope", "identity identity.memberships")
	q.Set("state", signedState)

	c.JSON(http.StatusOK, gin.H{
		"url": h.patreon.endpoint("https://www.patreon.com/oauth2/authorize", "/patreon/oauth2/authorize") + "?" + q.Encode(),
	})
}

func (h *Handler) patreonRedirect(c *gin.Context, status, reason string) {
	base := strings.TrimRight(h.patreon.FrontendURL, "/")
	if base == "" {
		base = "http://localhost:5173"
	}
	q := url.Values{}
	q.Set("patreon", status)
	if reason != "" {
		q.Set("reason", reason)
	}
	c.Redirect(http.StatusFound, base+"/?"+q.Encode())
}

// PatreonCallback handles Patreon's OAuth2 redirect.
// It supports both linking Patreon to an already signed-in account ("patreon_link")
// and signing in / signing up directly with Patreon ("oauth_login").
func (h *Handler) PatreonCallback(c *gin.Context) {
	// If the signed state was created by OAuthStart for Patreon sign-in, route to the unified OAuth flow.
	if stateStr := strings.TrimSpace(c.Query("state")); stateStr != "" {
		if sc, err := h.parseOAuthState(stateStr); err == nil && sc.Provider == "patreon" {
			h.handleOAuthCallbackForProvider(c, "patreon")
			return
		}
	}

	if !h.patreon.Configured() || h.pool == nil {
		h.patreonRedirect(c, "error", "Patreon is not configured")
		return
	}
	if errParam := c.Query("error"); errParam != "" {
		h.patreonRedirect(c, "error", errParam)
		return
	}
	code := strings.TrimSpace(c.Query("code"))
	stateStr := strings.TrimSpace(c.Query("state"))
	if code == "" || stateStr == "" {
		h.patreonRedirect(c, "error", "missing OAuth parameters")
		return
	}

	parsed, err := jwt.ParseWithClaims(stateStr, &patreonStateClaims{}, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, errors.New("unexpected signing method")
		}
		return []byte(h.jwtSecret), nil
	})
	if err != nil || !parsed.Valid {
		h.patreonRedirect(c, "error", "expired or invalid OAuth state")
		return
	}
	stateClaims, ok := parsed.Claims.(*patreonStateClaims)
	if !ok || stateClaims.Subject != "patreon_link" || stateClaims.UserID == "" {
		h.patreonRedirect(c, "error", "invalid OAuth state")
		return
	}

	accessToken, err := h.exchangePatreonCode(c.Request.Context(), code)
	if err != nil {
		h.patreonRedirect(c, "error", "token exchange failed")
		return
	}

	patreonUserID, tier, err := h.fetchPatreonIdentityAndTier(c.Request.Context(), accessToken)
	if err != nil {
		h.patreonRedirect(c, "error", "failed to fetch Patreon membership")
		return
	}

	_, err = h.pool.Exec(c.Request.Context(), `
		UPDATE users
		SET patreon_user_id = $2, patreon_tier = $3, patreon_access_token = $4, updated_at = NOW()
		WHERE id = $1
	`, stateClaims.UserID, patreonUserID, tier, accessToken)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "duplicate") || strings.Contains(strings.ToLower(err.Error()), "unique") {
			h.patreonRedirect(c, "error", "that Patreon account is already linked to another "+h.patreon.appName()+" user")
			return
		}
		h.patreonRedirect(c, "error", "failed to save Patreon link")
		return
	}

	h.patreonRedirect(c, "linked", "")
}

// PatreonRefresh re-checks the signed-in user's Patreon membership using their stored access token.
func (h *Handler) PatreonRefresh(c *gin.Context) {
	claims := GetClaims(c)
	if claims == nil || claims.IsGuest || h.pool == nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "account sign-in required"})
		return
	}

	var accessToken string
	err := h.pool.QueryRow(c.Request.Context(), `
		SELECT COALESCE(patreon_access_token, '') FROM users WHERE id = $1
	`, claims.UserID).Scan(&accessToken)
	if err != nil || accessToken == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Patreon is not linked on this account"})
		return
	}

	patreonUserID, tier, err := h.fetchPatreonIdentityAndTier(c.Request.Context(), accessToken)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": "could not refresh Patreon status; try reconnecting Patreon"})
		return
	}

	_, err = h.pool.Exec(c.Request.Context(), `
		UPDATE users
		SET patreon_user_id = $2, patreon_tier = $3, updated_at = NOW()
		WHERE id = $1
	`, claims.UserID, patreonUserID, tier)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update Patreon tier"})
		return
	}

	h.Me(c)
}

// PatreonUnlink disconnects Patreon from the signed-in account without affecting gratis_tier.
func (h *Handler) PatreonUnlink(c *gin.Context) {
	claims := GetClaims(c)
	if claims == nil || claims.IsGuest || h.pool == nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "account sign-in required"})
		return
	}
	_, err := h.pool.Exec(c.Request.Context(), `
		UPDATE users
		SET patreon_user_id = NULL, patreon_tier = 'none', patreon_access_token = NULL, updated_at = NOW()
		WHERE id = $1
	`, claims.UserID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to unlink Patreon"})
		return
	}
	h.Me(c)
}

// PatreonWebhook handles Patreon member pledge create/update/delete webhooks.
func (h *Handler) PatreonWebhook(c *gin.Context) {
	secret := strings.TrimSpace(h.patreon.WebhookSecret)
	if secret == "" {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Patreon webhooks are not configured"})
		return
	}
	if h.pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
		return
	}

	body, err := io.ReadAll(io.LimitReader(c.Request.Body, 1<<20))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "failed to read webhook body"})
		return
	}

	sig := strings.TrimSpace(c.GetHeader("X-Patreon-Signature"))
	mac := hmac.New(md5.New, []byte(secret))
	mac.Write(body)
	expected := hex.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(strings.ToLower(sig)), []byte(expected)) {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid webhook signature"})
		return
	}

	event := strings.TrimSpace(c.GetHeader("X-Patreon-Event"))
	var payload patreonWebhookPayload
	if err := json.Unmarshal(body, &payload); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid webhook JSON"})
		return
	}

	patreonUserID := payload.Data.Relationships.User.Data.ID
	if patreonUserID == "" {
		c.JSON(http.StatusOK, gin.H{"ignored": true})
		return
	}

	tier := "none"
	if event != "members:pledge:delete" && payload.Data.Attributes.PatronStatus == "active_patron" {
		tierIDs := make([]string, 0, len(payload.Data.Relationships.CurrentlyEntitledTiers.Data))
		for _, t := range payload.Data.Relationships.CurrentlyEntitledTiers.Data {
			tierIDs = append(tierIDs, t.ID)
		}
		tier = h.classifyPatreonTier(tierIDs, payload.Data.Attributes.CurrentlyEntitledAmountCents)
	}

	_, _ = h.pool.Exec(c.Request.Context(), `
		UPDATE users
		SET patreon_tier = $2, updated_at = NOW()
		WHERE patreon_user_id = $1
	`, patreonUserID, tier)

	c.JSON(http.StatusOK, gin.H{"ok": true, "tier": tier})
}

func (h *Handler) exchangePatreonCode(ctx context.Context, code string) (string, error) {
	form := url.Values{}
	form.Set("code", code)
	form.Set("grant_type", "authorization_code")
	form.Set("client_id", h.patreon.ClientID)
	form.Set("client_secret", h.patreon.ClientSecret)
	form.Set("redirect_uri", h.patreon.RedirectURI)

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, h.patreon.endpoint("https://www.patreon.com/api/oauth2/token", "/patreon/api/oauth2/token"), strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return "", fmt.Errorf("patreon token status %d", resp.StatusCode)
	}
	var tok struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&tok); err != nil {
		return "", err
	}
	if tok.AccessToken == "" {
		return "", errors.New("empty access token")
	}
	return tok.AccessToken, nil
}

type patreonIdentityResponse struct {
	Data struct {
		ID string `json:"id"`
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

type patreonWebhookPayload struct {
	Data struct {
		Attributes struct {
			PatronStatus                 string `json:"patron_status"`
			CurrentlyEntitledAmountCents int    `json:"currently_entitled_amount_cents"`
		} `json:"attributes"`
		Relationships struct {
			User struct {
				Data struct {
					ID string `json:"id"`
				} `json:"data"`
			} `json:"user"`
			CurrentlyEntitledTiers struct {
				Data []struct {
					ID string `json:"id"`
				} `json:"data"`
			} `json:"currently_entitled_tiers"`
		} `json:"relationships"`
	} `json:"data"`
}

func (h *Handler) fetchPatreonIdentityAndTier(ctx context.Context, accessToken string) (string, string, error) {
	endpoint := h.patreon.endpoint("https://www.patreon.com/api/oauth2/v2/identity", "/patreon/api/oauth2/v2/identity") + "?include=memberships,memberships.currently_entitled_tiers&fields[member]=patron_status,currently_entitled_amount_cents"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return "", "none", err
	}
	req.Header.Set("Authorization", "Bearer "+accessToken)

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return "", "none", err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return "", "none", fmt.Errorf("patreon identity status %d", resp.StatusCode)
	}

	var idResp patreonIdentityResponse
	if err := json.NewDecoder(resp.Body).Decode(&idResp); err != nil {
		return "", "none", err
	}
	if idResp.Data.ID == "" {
		return "", "none", errors.New("missing patreon user id")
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
	return idResp.Data.ID, bestTier, nil
}

func (h *Handler) classifyPatreonTier(tierIDs []string, amountCents int) string {
	allowedIDs := splitCSVTrim(h.patreon.StorytellerTierID)
	allowedIDs = append(allowedIDs, splitCSVTrim(h.patreon.ProTierID)...)
	if len(allowedIDs) > 0 {
		for _, id := range tierIDs {
			for _, allowed := range allowedIDs {
				if id == allowed {
					return "storyteller"
				}
			}
		}
		return "none"
	}
	// Fallback by pledge amount when explicit tier IDs aren't configured:
	// Single $4/mo Supporter tier (and grandfathered $3/mo patrons) unlocks all features including hosting.
	if amountCents >= 300 {
		return "storyteller"
	}
	return "none"
}

func splitCSVTrim(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}
