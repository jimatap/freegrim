package auth

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"html"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
)

type EmailConfig struct {
	AppName      string
	ResendAPIKey string
	FromEmail    string
	FrontendURL  string
}

func (e EmailConfig) appName() string {
	if name := strings.TrimSpace(e.AppName); name != "" {
		return name
	}
	return "FreeGrim"
}

func (e EmailConfig) Configured() bool {
	key := strings.TrimSpace(e.ResendAPIKey)
	if key == "" {
		return false
	}
	switch strings.ToLower(key) {
	case "disabled", "off", "false", "none":
		return false
	}
	return true
}

func generateVerificationToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

// hashScopedToken returns a SHA-256 hex digest domain-separated by purpose ("verify", "invite", "magic")
// so tokens stored in Postgres are never plaintext and tokens from one flow cannot be replayed in another.
func hashScopedToken(scope, rawToken string) string {
	sum := sha256.Sum256([]byte(scope + ":" + rawToken))
	return hex.EncodeToString(sum[:])
}

// SendVerificationEmail sends a Parchment & Wax verification email through Resend's REST API.
// If RESEND_API_KEY is unset (local dev), it logs the verification link instead of failing.
func (h *Handler) SendVerificationEmail(ctx context.Context, toEmail, displayName, token string) error {
	base := strings.TrimRight(strings.TrimSpace(h.email.FrontendURL), "/")
	if base == "" {
		base = "http://localhost:5173"
	}
	verifyURL := base + "/?verify=" + url.QueryEscape(token)

	if !h.email.Configured() {
		log.Printf("[email] RESEND_API_KEY not set; verification link for %s: %s", toEmail, verifyURL)
		return nil
	}

	appName := h.email.appName()
	safeAppName := html.EscapeString(appName)
	from := strings.TrimSpace(h.email.FromEmail)
	if from == "" {
		from = appName + " <noreply@freegrim.local>"
	}

	safeName := html.EscapeString(displayName)
	safeURL := html.EscapeString(verifyURL)

	htmlBody := fmt.Sprintf(`<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background-color:#15100d;font-family:Georgia,'Times New Roman',serif;color:#efe5d1;">
  <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="background-color:#15100d;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#1d1612;border:1px solid #594635;border-radius:10px;padding:32px;">
          <tr>
            <td align="center" style="padding-bottom:18px;">
              <div style="font-size:22px;font-weight:700;letter-spacing:2px;color:#f2e6cf;text-transform:uppercase;">%s</div>
              <div style="font-size:12px;color:#b9aa92;margin-top:4px;letter-spacing:1px;">Gather the Circle. Keep Your Secrets.</div>
            </td>
          </tr>
          <tr>
            <td style="font-size:16px;line-height:1.55;color:#efe5d1;padding-bottom:22px;">
              Welcome, <strong>%s</strong>.<br/><br/>
              Confirm your email address to verify your %s account. This link expires in 24 hours.
            </td>
          </tr>
          <tr>
            <td align="center" style="padding-bottom:24px;">
              <a href="%s" style="display:inline-block;background-color:#992626;color:#fbf1df;text-decoration:none;font-family:-apple-system,BlinkMacSystemFont,sans-serif;font-size:14px;font-weight:600;padding:12px 26px;border-radius:6px;border:1px solid #d48977;">
                Verify Email Address
              </a>
            </td>
          </tr>
          <tr>
            <td style="font-size:12px;line-height:1.5;color:#867764;border-top:1px solid #322720;padding-top:16px;">
              If the button doesn't work, paste this link into your browser:<br/>
              <a href="%s" style="color:#c49852;word-break:break-all;">%s</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`, safeAppName, safeName, safeAppName, safeURL, safeURL, safeURL)

	textBody := fmt.Sprintf(
		"Welcome to %s, %s!\n\nVerify your email address by visiting:\n%s\n\nThis link expires in 24 hours.",
		appName,
		displayName,
		verifyURL,
	)

	payload := map[string]any{
		"from":    from,
		"to":      []string{toEmail},
		"subject": "Verify your " + appName + " email",
		"html":    htmlBody,
		"text":    textBody,
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+h.email.ResendAPIKey)
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		var errBody bytes.Buffer
		_, _ = errBody.ReadFrom(resp.Body)
		return fmt.Errorf("resend API error (%d): %s", resp.StatusCode, strings.TrimSpace(errBody.String()))
	}
	return nil
}

type verifyEmailRequest struct {
	Token string `json:"token" binding:"required"`
}

func (h *Handler) VerifyEmail(c *gin.Context) {
	if h.pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
		return
	}
	var req verifyEmailRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "verification token is required"})
		return
	}
	token := strings.TrimSpace(req.Token)
	if token == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "verification token is required"})
		return
	}

	tokenHash := hashScopedToken("verify", token)
	tag, err := h.pool.Exec(c.Request.Context(), `
		UPDATE users
		SET email_verified = TRUE,
		    email_verification_token = NULL,
		    email_verification_expires_at = NULL,
		    updated_at = NOW()
		WHERE email_verification_token = $1
		  AND email_verification_expires_at > NOW()
	`, tokenHash)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to verify email"})
		return
	}
	if tag.RowsAffected() == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "verification link is invalid or has expired"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"verified": true})
}

func (h *Handler) ResendVerification(c *gin.Context) {
	if h.pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
		return
	}
	claims := GetClaims(c)
	if claims == nil || claims.IsGuest {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "account sign-in required"})
		return
	}

	var email, displayName string
	var verified bool
	err := h.pool.QueryRow(c.Request.Context(), `
		SELECT COALESCE(email, ''), display_name, COALESCE(email_verified, FALSE)
		FROM users WHERE id = $1
	`, claims.UserID).Scan(&email, &displayName, &verified)
	if err != nil || email == "" {
		c.JSON(http.StatusNotFound, gin.H{"error": "account not found"})
		return
	}
	if verified {
		c.JSON(http.StatusOK, gin.H{"alreadyVerified": true})
		return
	}

	token, err := generateVerificationToken()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate verification token"})
		return
	}
	expiresAt := time.Now().Add(24 * time.Hour)
	_, err = h.pool.Exec(c.Request.Context(), `
		UPDATE users
		SET email_verification_token = $2,
		    email_verification_expires_at = $3,
		    updated_at = NOW()
		WHERE id = $1
	`, claims.UserID, hashScopedToken("verify", token), expiresAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to save verification token"})
		return
	}

	if err := h.SendVerificationEmail(c.Request.Context(), email, displayName, token); err != nil {
		log.Printf("[email] failed to send verification email to %s: %v", email, err)
		c.JSON(http.StatusBadGateway, gin.H{"error": "failed to send verification email"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"sent": true})
}

func (h *Handler) BuildInviteURL(token string) string {
	base := strings.TrimRight(strings.TrimSpace(h.email.FrontendURL), "/")
	if base == "" {
		base = "http://localhost:5173"
	}
	return base + "/?invite=" + url.QueryEscape(token)
}

// SendInviteEmail sends a Parchment & Wax account-setup invite email via Resend.
func (h *Handler) SendInviteEmail(ctx context.Context, toEmail, inviterName, gratisTier, token string) error {
	inviteURL := h.BuildInviteURL(token)
	if !h.email.Configured() {
		log.Printf("[email] RESEND_API_KEY not set; invite link for %s: %s", toEmail, inviteURL)
		return nil
	}

	appName := h.email.appName()
	safeAppName := html.EscapeString(appName)
	from := strings.TrimSpace(h.email.FromEmail)
	if from == "" {
		from = appName + " <noreply@freegrim.local>"
	}

	tierNote := "You can choose your display name and password to activate your " + safeAppName + " account."
	if gratisTier == "storyteller" {
		tierNote = "Your account includes complimentary <strong>Storyteller</strong> hosting access. Choose your display name and password to activate your account."
	} else if gratisTier == "player_pro" {
		tierNote = "Your account includes complimentary <strong>Inner Circle</strong> access. Choose your display name and password to activate your account."
	}

	safeInviter := html.EscapeString(strings.TrimSpace(inviterName))
	if safeInviter == "" {
		safeInviter = "An administrator"
	}
	safeURL := html.EscapeString(inviteURL)

	htmlBody := fmt.Sprintf(`<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background-color:#15100d;font-family:Georgia,'Times New Roman',serif;color:#efe5d1;">
  <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="background-color:#15100d;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#1d1612;border:1px solid #594635;border-radius:10px;padding:32px;">
          <tr>
            <td align="center" style="padding-bottom:18px;">
              <div style="font-size:22px;font-weight:700;letter-spacing:2px;color:#f2e6cf;text-transform:uppercase;">%s</div>
              <div style="font-size:12px;color:#b9aa92;margin-top:4px;letter-spacing:1px;">Gather the Circle. Keep Your Secrets.</div>
            </td>
          </tr>
          <tr>
            <td style="font-size:16px;line-height:1.55;color:#efe5d1;padding-bottom:22px;">
              <strong>%s</strong> has invited you to join <strong>%s</strong>.<br/><br/>
              %s<br/><br/>
              This invitation link expires in 7 days.
            </td>
          </tr>
          <tr>
            <td align="center" style="padding-bottom:24px;">
              <a href="%s" style="display:inline-block;background-color:#992626;color:#fbf1df;text-decoration:none;font-family:-apple-system,BlinkMacSystemFont,sans-serif;font-size:14px;font-weight:600;padding:12px 26px;border-radius:6px;border:1px solid #d48977;">
                Set Up Your Account
              </a>
            </td>
          </tr>
          <tr>
            <td style="font-size:12px;line-height:1.5;color:#867764;border-top:1px solid #322720;padding-top:16px;">
              If the button doesn't work, paste this link into your browser:<br/>
              <a href="%s" style="color:#c49852;word-break:break-all;">%s</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`, safeAppName, safeInviter, safeAppName, tierNote, safeURL, safeURL, safeURL)

	textBody := fmt.Sprintf(
		"%s has invited you to join %s!\n\nSet your display name and password here (expires in 7 days):\n%s",
		inviterName,
		appName,
		inviteURL,
	)

	payload := map[string]any{
		"from":    from,
		"to":      []string{toEmail},
		"subject": "You're invited to " + appName,
		"html":    htmlBody,
		"text":    textBody,
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+h.email.ResendAPIKey)
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		var errBody bytes.Buffer
		_, _ = errBody.ReadFrom(resp.Body)
		return fmt.Errorf("resend API error (%d): %s", resp.StatusCode, strings.TrimSpace(errBody.String()))
	}
	return nil
}

// GetInviteInfo returns the email and granted tier for a valid invite token so the setup modal can prefill them.
func (h *Handler) GetInviteInfo(c *gin.Context) {
	if h.pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
		return
	}
	token := strings.TrimSpace(c.Param("token"))
	if token == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invite token is required"})
		return
	}

	var email, displayName, gratisTier string
	err := h.pool.QueryRow(c.Request.Context(), `
		SELECT COALESCE(email, ''), display_name, COALESCE(gratis_tier, 'none')
		FROM users
		WHERE email_verification_token = $1
		  AND email_verification_expires_at > NOW()
		  AND password_hash IS NULL
	`, hashScopedToken("invite", token)).Scan(&email, &displayName, &gratisTier)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "invitation link is invalid or has expired"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"email":       email,
		"displayName": displayName,
		"gratisTier":  gratisTier,
	})
}

type acceptInviteRequest struct {
	Token       string `json:"token" binding:"required"`
	DisplayName string `json:"displayName" binding:"required,min=2,max=40"`
	Password    string `json:"password" binding:"required,min=8"`
	Pronouns    string `json:"pronouns"`
	PttKey      string `json:"pttKey"`
}

// AcceptInvite lets an invited user set their display name, optional pronouns, PTT key, and password,
// marks their email verified, and signs them straight in with a JWT.
func (h *Handler) AcceptInvite(c *gin.Context) {
	if h.pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
		return
	}
	var req acceptInviteRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	token := strings.TrimSpace(req.Token)
	name := strings.TrimSpace(req.DisplayName)
	pronouns := strings.TrimSpace(req.Pronouns)
	if len(pronouns) > 32 {
		pronouns = pronouns[:32]
	}
	pttKey := normalizePttKey(req.PttKey)

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to hash password"})
		return
	}

	var (
		id                 uuid.UUID
		email              string
		role               string
		planTier           string
		subscriptionStatus string
		patreonLinked      bool
		patreonTier        string
		gratisTier         string
	)
	err = h.pool.QueryRow(c.Request.Context(), `
		UPDATE users
		SET display_name = $2,
		    password_hash = $3,
		    pronouns = $4,
		    ptt_key = $5,
		    email_verified = TRUE,
		    email_verification_token = NULL,
		    email_verification_expires_at = NULL,
		    updated_at = NOW()
		WHERE email_verification_token = $1
		  AND email_verification_expires_at > NOW()
		  AND password_hash IS NULL
		RETURNING id, COALESCE(email, ''), role, plan_tier, subscription_status,
		          (patreon_user_id IS NOT NULL), COALESCE(patreon_tier, 'none'), COALESCE(gratis_tier, 'none')
	`, hashScopedToken("invite", token), name, string(hash), pronouns, pttKey).Scan(
		&id, &email, &role, &planTier, &subscriptionStatus, &patreonLinked, &patreonTier, &gratisTier,
	)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invitation link is invalid or has expired"})
		return
	}

	claims := Claims{
		UserID:      id.String(),
		DisplayName: name,
		Role:        role,
		PlanTier:    planTier,
		IsGuest:     false,
	}
	jwtToken, err := SignToken(h.jwtSecret, claims, 7*24*time.Hour)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to issue token"})
		return
	}

	resp := buildUserResponse(id.String(), email, name, role, planTier, subscriptionStatus, false, true, patreonLinked, patreonTier, gratisTier)
	resp.Pronouns = pronouns
	resp.PttKey = pttKey
	c.JSON(http.StatusOK, gin.H{
		"token": jwtToken,
		"user":  resp,
	})
}
