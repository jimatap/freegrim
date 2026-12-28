package voice

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/gin-gonic/gin"
	lkauth "github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	"google.golang.org/protobuf/proto"

	"freegrim/backend/internal/auth"
)

func TestTokenHiddenSpectatorAndBan(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const apiKey = "devkey"
	const apiSecret = "secret_super_long_test_key_123456"
	const jwtSecret = "unit-test-jwt-secret-at-least-32-chars"

	h := NewHandler("ws://127.0.0.1:7880", apiKey, apiSecret)
	h.SetAccessChecker(func(_ context.Context, gameCode, identity, subroom string) RoomAccess {
		if gameCode != "ABCD" {
			return RoomAccess{RoomExists: false}
		}
		switch identity {
		case "banned-user":
			return RoomAccess{RoomExists: true, Member: true, Banned: true}
		case "outsider":
			return RoomAccess{RoomExists: true, Member: false}
		case "spec-1":
			return RoomAccess{RoomExists: true, Member: true, IsSpectator: true, CanSeeGrim: false, CanJoinSubroom: true}
		case "spec-grim":
			return RoomAccess{RoomExists: true, Member: true, IsSpectator: true, CanSeeGrim: true, CanJoinSubroom: true}
		case "player-uninvited":
			return RoomAccess{RoomExists: true, Member: true, CanJoinSubroom: !strings.HasPrefix(subroom, "private-")}
		default:
			return RoomAccess{RoomExists: true, Member: true, CanJoinSubroom: true}
		}
	})

	r := gin.New()
	r.Use(auth.OptionalAuth(jwtSecret))
	r.POST("/api/voice/token", h.Token)

	mintJWT := func(uid, name string) string {
		tok, err := auth.SignToken(jwtSecret, auth.Claims{
			UserID:      uid,
			DisplayName: name,
			Role:        "player",
		}, 1e12)
		if err != nil {
			t.Fatalf("sign jwt: %v", err)
		}
		return tok
	}

	// 0a. Unauthenticated requests are rejected with 401.
	{
		body := `{"gameCode":"ABCD","room":"town-square","identity":"player-1","name":"Alice"}`
		req := httptest.NewRequest(http.MethodPost, "/api/voice/token", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401 for unauthenticated request, got %d (%s)", w.Code, w.Body.String())
		}
	}

	// 0b. Missing game room returns 404.
	{
		body := `{"gameCode":"NOPE","room":"town-square"}`
		req := httptest.NewRequest(http.MethodPost, "/api/voice/token", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+mintJWT("player-1", "Alice"))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusNotFound {
			t.Fatalf("expected 404 for unknown game room, got %d (%s)", w.Code, w.Body.String())
		}
	}

	// 0c. Non-member of the game room is rejected with 403.
	{
		body := `{"gameCode":"ABCD","room":"town-square"}`
		req := httptest.NewRequest(http.MethodPost, "/api/voice/token", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+mintJWT("outsider", "Snooper"))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("expected 403 for non-member, got %d (%s)", w.Code, w.Body.String())
		}
	}

	// 1. Banned player is rejected with 403 even if they try to spoof identity in body.
	{
		body := `{"gameCode":"ABCD","room":"town-square","identity":"player-1","name":"Griefer"}`
		req := httptest.NewRequest(http.MethodPost, "/api/voice/token", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+mintJWT("banned-user", "Griefer"))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("expected 403 for banned user, got %d (%s)", w.Code, w.Body.String())
		}
	}

	// 2. Spectator gets Hidden: true, CanPublish: false, CanSubscribe: true.
	{
		body := `{"gameCode":"ABCD","room":"town-square","name":"Watcher"}`
		req := httptest.NewRequest(http.MethodPost, "/api/voice/token", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+mintJWT("spec-1", "Watcher"))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("expected 200 for spectator, got %d (%s)", w.Code, w.Body.String())
		}
		var resp struct {
			Token  string `json:"token"`
			Hidden bool   `json:"hidden"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
			t.Fatalf("unmarshal response: %v", err)
		}
		if !resp.Hidden {
			t.Fatalf("expected hidden=true in response")
		}
		verifier, err := lkauth.ParseAPIToken(resp.Token)
		if err != nil {
			t.Fatalf("parse token: %v", err)
		}
		claims, err := verifier.Verify(apiSecret)
		if err != nil {
			t.Fatalf("verify token: %v", err)
		}
		if !claims.Video.Hidden {
			t.Fatalf("expected VideoGrant.Hidden=true")
		}
		if claims.Video.GetCanPublish() {
			t.Fatalf("expected VideoGrant.CanPublish=false for spectator")
		}
		if !claims.Video.GetCanSubscribe() {
			t.Fatalf("expected VideoGrant.CanSubscribe=true for spectator")
		}
	}

	// 2b. Unapproved spectator is blocked from private/whisper voice rooms (403).
	{
		body := `{"gameCode":"ABCD","room":"private-abcd12","name":"Watcher"}`
		req := httptest.NewRequest(http.MethodPost, "/api/voice/token", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+mintJWT("spec-1", "Watcher"))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("expected 403 for unapproved spectator in private room, got %d (%s)", w.Code, w.Body.String())
		}
	}

	// 2c. Grimoire-approved spectator can join private voice rooms as hidden listen-only.
	{
		body := `{"gameCode":"ABCD","room":"private-abcd12","name":"ApprovedWatcher"}`
		req := httptest.NewRequest(http.MethodPost, "/api/voice/token", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+mintJWT("spec-grim", "ApprovedWatcher"))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("expected 200 for grim-approved spectator in private room, got %d (%s)", w.Code, w.Body.String())
		}
	}

	// 2d. Uninvited seated player is blocked from another group's private voice room (403).
	{
		body := `{"gameCode":"ABCD","room":"private-abcd12","name":"Nosy"}`
		req := httptest.NewRequest(http.MethodPost, "/api/voice/token", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+mintJWT("player-uninvited", "Nosy"))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusForbidden {
			t.Fatalf("expected 403 for uninvited player in private room, got %d (%s)", w.Code, w.Body.String())
		}
	}

	// 3. Regular player gets Hidden: false, CanPublish: true, and identity is bound to JWT uid.
	{
		body := `{"gameCode":"ABCD","room":"town-square","identity":"spoofed-id","name":"Alice"}`
		req := httptest.NewRequest(http.MethodPost, "/api/voice/token", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+mintJWT("player-1", "Alice"))
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("expected 200 for player, got %d", w.Code)
		}
		var resp struct {
			Token  string `json:"token"`
			Hidden bool   `json:"hidden"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
			t.Fatalf("unmarshal response: %v", err)
		}
		if resp.Hidden {
			t.Fatalf("expected hidden=false for player")
		}
		verifier, err := lkauth.ParseAPIToken(resp.Token)
		if err != nil {
			t.Fatalf("parse token: %v", err)
		}
		claims, err := verifier.Verify(apiSecret)
		if err != nil {
			t.Fatalf("verify token: %v", err)
		}
		if claims.Identity != "player-1" {
			t.Fatalf("expected LiveKit identity bound to JWT user player-1, got %q", claims.Identity)
		}
		if claims.Video.Hidden || !claims.Video.GetCanPublish() {
			t.Fatalf("expected regular player grant (hidden=%v, canPublish=%v)", claims.Video.Hidden, claims.Video.GetCanPublish())
		}
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func TestKickParticipantCallsRemoveParticipant(t *testing.T) {
	const apiKey = "devkey"
	const apiSecret = "secret_super_long_test_key_123456"

	var mu sync.Mutex
	removedRooms := make(map[string]string)

	h := NewHandler("wss://livekit.example.com", apiKey, apiSecret)
	h.httpClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			if !strings.HasSuffix(r.URL.Path, "/RemoveParticipant") {
				return &http.Response{StatusCode: http.StatusNotFound, Body: io.NopCloser(strings.NewReader(""))}, nil
			}
			authHeader := r.Header.Get("Authorization")
			if !strings.HasPrefix(authHeader, "Bearer ") {
				return &http.Response{StatusCode: http.StatusUnauthorized, Body: io.NopCloser(strings.NewReader(""))}, nil
			}
			rawJWT := strings.TrimPrefix(authHeader, "Bearer ")
			verifier, err := lkauth.ParseAPIToken(rawJWT)
			if err != nil {
				return &http.Response{StatusCode: http.StatusUnauthorized, Body: io.NopCloser(strings.NewReader(""))}, nil
			}
			claims, err := verifier.Verify(apiSecret)
			if err != nil || !claims.Video.RoomAdmin {
				return &http.Response{StatusCode: http.StatusForbidden, Body: io.NopCloser(strings.NewReader(""))}, nil
			}

			bodyBytes, _ := io.ReadAll(r.Body)
			var req livekit.RoomParticipantIdentity
			if err := proto.Unmarshal(bodyBytes, &req); err != nil {
				return &http.Response{StatusCode: http.StatusBadRequest, Body: io.NopCloser(strings.NewReader(""))}, nil
			}
			mu.Lock()
			removedRooms[req.Room] = req.Identity
			mu.Unlock()

			respBytes, _ := proto.Marshal(&livekit.RemoveParticipantResponse{})
			header := make(http.Header)
			header.Set("Content-Type", "application/protobuf")
			return &http.Response{
				StatusCode: http.StatusOK,
				Header:     header,
				Body:       io.NopCloser(bytes.NewReader(respBytes)),
			}, nil
		}),
	}

	h.KickParticipant("ABCD", "player-9", []string{"private-abc12345"})

	mu.Lock()
	defer mu.Unlock()
	expectedRooms := []string{
		"grimcircle_ABCD_town-square",
		"grimcircle_ABCD_whisper-1",
		"grimcircle_ABCD_whisper-2",
		"grimcircle_ABCD_whisper-3",
		"grimcircle_ABCD_sanctum",
		"grimcircle_ABCD_private-abc12345",
	}
	for _, rm := range expectedRooms {
		if got := removedRooms[rm]; got != "player-9" {
			t.Errorf("expected RemoveParticipant for room %s identity player-9, got %q", rm, got)
		}
	}
}
