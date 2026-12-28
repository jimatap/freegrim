package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type requestMagicLinkPayload struct {
	Email string `json:"email" binding:"required,email"`
}

type verifyMagicLinkPayload struct {
	Token string `json:"token" binding:"required"`
}

// RequestMagicLink creates a one-time 15-minute sign-in token and emails it via Resend (or logs it in dev).
func (h *Handler) RequestMagicLink(c *gin.Context) {
	if h.pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
		return
	}
	var req requestMagicLinkPayload
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "please enter a valid email address"})
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))

	token, err := generateVerificationToken()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create sign-in link"})
		return
	}
	expiresAt := time.Now().Add(15 * time.Minute)

	_, err = h.pool.Exec(c.Request.Context(), `
		INSERT INTO magic_login_tokens (token, email, expires_at)
		VALUES ($1, $2, $3)
	`, hashScopedToken("magic", token), email, expiresAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to store sign-in link"})
		return
	}

	if err := h.sendMagicLinkEmail(c.Request.Context(), email, token); err != nil {
		log.Printf("[email] magic link send failed for %s: %v", email, err)
		c.JSON(http.StatusBadGateway, gin.H{"error": "could not send sign-in email"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"sent":    true,
		"devMode": !h.email.Configured(),
	})
}

// VerifyMagicLink redeems a one-time magic link token. Existing accounts sign straight in;
// new emails receive a pendingToken so they can pick their own Display Name & Pronouns first.
func (h *Handler) VerifyMagicLink(c *gin.Context) {
	if h.pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
		return
	}
	var req verifyMagicLinkPayload
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "magic link token is required"})
		return
	}
	token := strings.TrimSpace(req.Token)
	if token == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "magic link token is required"})
		return
	}

	ctx := c.Request.Context()
	var email string
	err := h.pool.QueryRow(ctx, `
		UPDATE magic_login_tokens
		SET used_at = NOW()
		WHERE token = $1 AND used_at IS NULL AND expires_at > NOW()
		RETURNING email
	`, hashScopedToken("magic", token)).Scan(&email)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "sign-in link is invalid or has expired"})
		return
	}
	email = strings.ToLower(strings.TrimSpace(email))

	var userID uuid.UUID
	err = h.pool.QueryRow(ctx, `SELECT id FROM users WHERE LOWER(email) = $1`, email).Scan(&userID)
	if err == nil {
		_, _ = h.pool.Exec(ctx, `
			UPDATE users SET email_verified = TRUE, updated_at = NOW()
			WHERE id = $1 AND email_verified = FALSE
		`, userID)

		jwtToken, userResp, uerr := h.issueSessionForUserID(ctx, userID.String())
		if uerr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to issue session"})
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"mode":  "signed_in",
			"token": jwtToken,
			"user":  userResp,
		})
		return
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to look up account"})
		return
	}

	pendingToken, err := h.signPendingSignup(oauthProfile{
		Provider:      "email",
		Subject:       "",
		Email:         email,
		EmailVerified: true,
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to start account setup"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"mode":         "needs_onboarding",
		"provider":     "email",
		"email":        email,
		"pendingToken": pendingToken,
	})
}

func (h *Handler) sendMagicLinkEmail(ctx context.Context, toEmail, token string) error {
	base := strings.TrimRight(strings.TrimSpace(h.email.FrontendURL), "/")
	if base == "" {
		base = "http://localhost:5173"
	}
	magicURL := base + "/?magic=" + url.QueryEscape(token)

	if !h.email.Configured() {
		log.Printf("[email] RESEND_API_KEY not set; magic sign-in link for %s: %s", toEmail, magicURL)
		return nil
	}

	appName := h.email.appName()
	safeAppName := html.EscapeString(appName)
	from := strings.TrimSpace(h.email.FromEmail)
	if from == "" {
		from = appName + " <noreply@freegrim.local>"
	}
	safeURL := html.EscapeString(magicURL)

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
              Click below to sign in to <strong>%s</strong> without a password. This one-time link expires in 15 minutes.
            </td>
          </tr>
          <tr>
            <td align="center" style="padding-bottom:24px;">
              <a href="%s" style="display:inline-block;background-color:#992626;color:#fbf1df;text-decoration:none;font-family:-apple-system,BlinkMacSystemFont,sans-serif;font-size:14px;font-weight:600;padding:12px 26px;border-radius:6px;border:1px solid #d48977;">
                Sign In to %s
              </a>
            </td>
          </tr>
          <tr>
            <td style="font-size:12px;line-height:1.5;color:#867764;border-top:1px solid #322720;padding-top:16px;">
              If you didn't request this email, you can safely ignore it.<br/><br/>
              Or paste this link into your browser:<br/>
              <a href="%s" style="color:#c49852;word-break:break-all;">%s</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`, safeAppName, safeAppName, safeURL, safeAppName, safeURL, safeURL)

	textBody := fmt.Sprintf(
		"Sign in to %s using this one-time link (expires in 15 minutes):\n%s\n\nIf you didn't request this, you can safely ignore this email.",
		appName,
		magicURL,
	)

	payload := map[string]any{
		"from":    from,
		"to":      []string{toEmail},
		"subject": "Your " + appName + " sign-in link",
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
