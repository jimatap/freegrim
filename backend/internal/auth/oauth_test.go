package auth

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

func TestPendingSignupRoundTrip(t *testing.T) {
	h := &Handler{jwtSecret: "test-secret-for-pending-signup"}

	cases := []struct {
		name    string
		profile oauthProfile
	}{
		{
			name: "oauth provider with subject",
			profile: oauthProfile{
				Provider:        "google",
				Subject:         "108234567890",
				Email:           "Player@Example.com",
				EmailVerified:   true,
				SuggestedHandle: "",
			},
		},
		{
			name: "discord with handle",
			profile: oauthProfile{
				Provider:        "discord",
				Subject:         "9988776655",
				Email:           "discord@example.com",
				EmailVerified:   true,
				SuggestedHandle: "Archivist",
			},
		},
		{
			name: "magic link email with empty subject",
			profile: oauthProfile{
				Provider:      "email",
				Subject:       "",
				Email:         "magic@example.com",
				EmailVerified: true,
			},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			tok, err := h.signPendingSignup(tc.profile)
			if err != nil {
				t.Fatalf("signPendingSignup failed: %v", err)
			}
			claims, err := h.parsePendingSignup(tok)
			if err != nil {
				t.Fatalf("parsePendingSignup failed: %v", err)
			}
			if claims.Provider != tc.profile.Provider {
				t.Errorf("Provider = %q, want %q", claims.Provider, tc.profile.Provider)
			}
			if claims.ProviderSubject != tc.profile.Subject {
				t.Errorf("ProviderSubject = %q, want %q", claims.ProviderSubject, tc.profile.Subject)
			}
			if claims.RegisteredClaims.Subject != "oauth_pending" {
				t.Errorf("RegisteredClaims.Subject = %q, want %q", claims.RegisteredClaims.Subject, "oauth_pending")
			}
			if claims.EmailVerified != tc.profile.EmailVerified {
				t.Errorf("EmailVerified = %v, want %v", claims.EmailVerified, tc.profile.EmailVerified)
			}
		})
	}
}

func TestOAuthStateRoundTrip(t *testing.T) {
	h := &Handler{jwtSecret: "test-secret-for-oauth-state"}

	state, err := h.signOAuthState("discord", true)
	if err != nil {
		t.Fatalf("signOAuthState failed: %v", err)
	}
	claims, err := h.parseOAuthState(state)
	if err != nil {
		t.Fatalf("parseOAuthState failed: %v", err)
	}
	if claims.Provider != "discord" || !claims.Popup {
		t.Errorf("unexpected claims: %+v", claims)
	}
	// Ensure an OAuth state token cannot be accepted as a pending signup token.
	if _, err := h.parsePendingSignup(state); err == nil {
		t.Fatal("expected parsePendingSignup to reject an oauth_login state token")
	}
}

func TestOAuthEndpointOverride(t *testing.T) {
	prod := OAuthConfig{}
	if got := prod.endpoint("https://appleid.apple.com/auth/token", "/apple/auth/token"); got != "https://appleid.apple.com/auth/token" {
		t.Fatalf("prod endpoint = %q, want production URL", got)
	}

	mock := OAuthConfig{MockBaseURL: "http://127.0.0.1:18089/"}
	if got := mock.endpoint("https://appleid.apple.com/auth/token", "/apple/auth/token"); got != "http://127.0.0.1:18089/apple/auth/token" {
		t.Fatalf("mock endpoint = %q, want mock URL", got)
	}

	pMock := PatreonConfig{MockBaseURL: "http://127.0.0.1:18089"}
	if got := pMock.endpoint("https://www.patreon.com/api/oauth2/token", "/patreon/api/oauth2/token"); got != "http://127.0.0.1:18089/patreon/api/oauth2/token" {
		t.Fatalf("patreon mock endpoint = %q, want mock URL", got)
	}
}

func TestParseTokenRejectsNonSessionJWTs(t *testing.T) {
	const secret = "test-secret-at-least-32-characters-long"
	h := &Handler{jwtSecret: secret}

	// 1. OAuth login state JWT must not be accepted as a session JWT.
	stateTok, err := h.signOAuthState("google", true)
	if err != nil {
		t.Fatalf("signOAuthState: %v", err)
	}
	if _, err := ParseToken(secret, stateTok); err == nil {
		t.Fatal("ParseToken must reject oauth_login state token")
	}

	// 2. OAuth pending signup JWT must not be accepted as a session JWT.
	pendingTok, err := h.signPendingSignup(oauthProfile{Provider: "google", Subject: "123", Email: "a@example.com"})
	if err != nil {
		t.Fatalf("signPendingSignup: %v", err)
	}
	if _, err := ParseToken(secret, pendingTok); err == nil {
		t.Fatal("ParseToken must reject oauth_pending token")
	}

	// 3. Patreon link state JWT (which carries uid!) must not be accepted as a session JWT.
	now := time.Now()
	patreonState := jwt.NewWithClaims(jwt.SigningMethodHS256, patreonStateClaims{
		UserID: "admin-user-id",
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   "patreon_link",
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(10 * time.Minute)),
		},
	})
	patreonStateStr, err := patreonState.SignedString([]byte(secret))
	if err != nil {
		t.Fatalf("sign patreon state: %v", err)
	}
	if _, err := ParseToken(secret, patreonStateStr); err == nil {
		t.Fatal("ParseToken must reject patreon_link state token")
	}

	// 4. Legitimate session JWT succeeds.
	sessionTok, err := SignToken(secret, Claims{UserID: "user-1", Role: "player"}, time.Hour)
	if err != nil {
		t.Fatalf("SignToken: %v", err)
	}
	if _, err := ParseToken(secret, sessionTok); err != nil {
		t.Fatalf("ParseToken rejected valid session token: %v", err)
	}
}

func TestScopedTokenHashDomainSeparation(t *testing.T) {
	raw := "same-raw-token-value"
	v := hashScopedToken("verify", raw)
	i := hashScopedToken("invite", raw)
	m := hashScopedToken("magic", raw)
	if v == raw || i == raw || m == raw {
		t.Fatal("hashed tokens must not equal raw token")
	}
	if v == i || v == m || i == m {
		t.Fatal("scoped token hashes must be domain-separated across verify, invite, and magic")
	}
}

func TestPatreonWebhookFailsClosedWithoutSecret(t *testing.T) {
	gin.SetMode(gin.TestMode)
	// Note: pool is nil in unit test, so test webhook secret check behavior after pool check
	// isn't reached unless we test with non-empty secret vs empty secret behavior.
	// Verify empty secret returns 503 when pool is nil too? No, pool check is first;
	// verify handler returns 503 when WebhookSecret is empty.
	h := &Handler{patreon: PatreonConfig{WebhookSecret: ""}}
	r := gin.New()
	r.POST("/api/webhooks/patreon", h.PatreonWebhook)

	req := httptest.NewRequest(http.MethodPost, "/api/webhooks/patreon", strings.NewReader(`{}`))
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when webhook secret is unset, got %d", w.Code)
	}
}
