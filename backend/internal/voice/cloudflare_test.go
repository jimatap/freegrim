package voice

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"freegrim/backend/internal/auth"
)

func jsonResponse(status int, body any) *http.Response {
	b, _ := json.Marshal(body)
	return &http.Response{
		StatusCode: status,
		Header:     http.Header{"Content-Type": []string{"application/json"}},
		Body:       io.NopCloser(bytes.NewReader(b)),
	}
}

func TestCloudflareSessionPushPeersAndLeave(t *testing.T) {
	gin.SetMode(gin.TestMode)

	var sessionSeq int32
	h := NewHandler("", "", "")
	h.httpClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			switch {
			case strings.HasPrefix(r.URL.String(), "https://mock-turn.local/"):
				if got := r.Header.Get("Authorization"); got != "Bearer turn-secret" {
					return jsonResponse(http.StatusUnauthorized, map[string]any{"error": "unauthorized"}), nil
				}
				return jsonResponse(http.StatusOK, map[string]any{
					"iceServers": []map[string]any{
						{"urls": []string{"turn:turn.cloudflare.com:3478"}, "username": "u", "credential": "p"},
					},
				}), nil
			case strings.HasPrefix(r.URL.String(), "https://mock-sfu.local/"):
				if got := r.Header.Get("Authorization"); got != "Bearer cf-secret-token" {
					return jsonResponse(http.StatusUnauthorized, map[string]any{"error": "unauthorized"}), nil
				}
				switch {
				case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/sessions/new"):
					n := atomic.AddInt32(&sessionSeq, 1)
					return jsonResponse(http.StatusOK, map[string]any{
						"sessionId": "cf-sess-" + string(rune('0'+n)),
					}), nil
				case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/tracks/new"):
					return jsonResponse(http.StatusOK, map[string]any{
						"sessionDescription": map[string]any{
							"type": "answer",
							"sdp":  "v=0\r\nmock-answer",
						},
						"tracks": []map[string]any{
							{"trackName": "audio-u1", "mid": "0"},
						},
					}), nil
				case r.Method == http.MethodPut && strings.HasSuffix(r.URL.Path, "/renegotiate"):
					return jsonResponse(http.StatusOK, map[string]any{"ok": true}), nil
				case r.Method == http.MethodPut && strings.HasSuffix(r.URL.Path, "/tracks/close"):
					return jsonResponse(http.StatusOK, map[string]any{"ok": true}), nil
				}
			}
			return jsonResponse(http.StatusNotFound, map[string]any{"error": "not found"}), nil
		}),
	}
	h.ConfigureCloudflare(CloudflareConfig{
		AppID:       "app-123",
		APIToken:    "cf-secret-token",
		TurnKeyID:   "turn-key-1",
		TurnToken:   "turn-secret",
		SFUBaseURL:  "https://mock-sfu.local",
		TurnBaseURL: "https://mock-turn.local",
	})
	h.SetAccessChecker(func(_ context.Context, _ string, identity, _ string) RoomAccess {
		return RoomAccess{
			RoomExists:     true,
			Member:         true,
			IsSpectator:    identity == "spec1",
			CanJoinSubroom: true,
		}
	})

	if !h.CloudflareConfigured() || !h.AnyConfigured() {
		t.Fatalf("expected CloudflareConfigured and AnyConfigured to be true")
	}

	jwtSecret := "test-jwt-secret-for-cf-voice-tests"
	router := gin.New()
	router.Use(auth.OptionalAuth(jwtSecret))
	router.POST("/api/voice/cf/session", h.CFSession)
	router.GET("/api/voice/cf/peers", h.CFPeers)
	router.POST("/api/voice/cf/tracks/push", h.CFTracksPush)
	router.POST("/api/voice/cf/leave", h.CFLeave)

	tokU1, err := auth.SignToken(jwtSecret, auth.Claims{UserID: "u1", DisplayName: "Alice"}, time.Hour)
	if err != nil {
		t.Fatalf("sign token u1: %v", err)
	}
	tokU2, err := auth.SignToken(jwtSecret, auth.Claims{UserID: "u2", DisplayName: "Bob"}, time.Hour)
	if err != nil {
		t.Fatalf("sign token u2: %v", err)
	}
	tokSpec, err := auth.SignToken(jwtSecret, auth.Claims{UserID: "spec1", DisplayName: "Ghost"}, time.Hour)
	if err != nil {
		t.Fatalf("sign token spec1: %v", err)
	}

	doJSON := func(method, path, token string, body any) *httptest.ResponseRecorder {
		var buf bytes.Buffer
		if body != nil {
			_ = json.NewEncoder(&buf).Encode(body)
		}
		req := httptest.NewRequest(method, path, &buf)
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	// 1. Alice joins town-square
	rec := doJSON(http.MethodPost, "/api/voice/cf/session", tokU1, map[string]any{
		"gameCode": "ABCD",
		"room":     "town-square",
		"name":     "Alice",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on session create, got %d: %s", rec.Code, rec.Body.String())
	}
	var s1 struct {
		Configured bool             `json:"configured"`
		SessionID  string           `json:"sessionId"`
		IceServers []iceServerEntry `json:"iceServers"`
		Peers      []CFParticipant  `json:"peers"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &s1); err != nil {
		t.Fatalf("unmarshal s1: %v", err)
	}
	if !s1.Configured || s1.SessionID != "cf-sess-1" || len(s1.IceServers) != 1 {
		t.Fatalf("unexpected session response: %+v", s1)
	}

	// 2. Alice pushes an audio track
	micOn := true
	rec = doJSON(http.MethodPost, "/api/voice/cf/tracks/push", tokU1, map[string]any{
		"gameCode":  "ABCD",
		"room":      "town-square",
		"sessionId": s1.SessionID,
		"sessionDescription": map[string]any{
			"type": "offer",
			"sdp":  "v=0\r\nmock-offer",
		},
		"tracks": []map[string]any{
			{"location": "local", "trackName": "audio-u1", "mid": "0", "kind": "audio"},
		},
		"micEnabled": micOn,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on push, got %d: %s", rec.Code, rec.Body.String())
	}

	// 3. Hidden spectator joins and must not be allowed to push tracks, nor appear in peers
	recSpec := doJSON(http.MethodPost, "/api/voice/cf/session", tokSpec, map[string]any{
		"gameCode":  "ABCD",
		"room":      "town-square",
		"name":      "Ghost",
		"spectator": true,
	})
	if recSpec.Code != http.StatusOK {
		t.Fatalf("expected 200 on spectator session, got %d", recSpec.Code)
	}
	recSpecPush := doJSON(http.MethodPost, "/api/voice/cf/tracks/push", tokSpec, map[string]any{
		"gameCode":  "ABCD",
		"room":      "town-square",
		"sessionId": "cf-sess-2",
		"tracks":    []map[string]any{{"location": "local", "trackName": "audio-spec1", "kind": "audio"}},
	})
	if recSpecPush.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when hidden spectator attempts to push tracks, got %d", recSpecPush.Code)
	}

	// 4. Bob joins and sees Alice (with her audio track) but NOT hidden spectator
	rec2 := doJSON(http.MethodPost, "/api/voice/cf/session", tokU2, map[string]any{
		"gameCode": "ABCD",
		"room":     "town-square",
		"name":     "Bob",
	})
	if rec2.Code != http.StatusOK {
		t.Fatalf("expected 200 on Bob session, got %d: %s", rec2.Code, rec2.Body.String())
	}
	var s2 struct {
		Peers []CFParticipant `json:"peers"`
	}
	_ = json.Unmarshal(rec2.Body.Bytes(), &s2)
	if len(s2.Peers) != 1 || s2.Peers[0].Identity != "u1" || len(s2.Peers[0].Tracks) != 1 || !s2.Peers[0].MicEnabled {
		t.Fatalf("expected Bob to see Alice with 1 mic-enabled track, got %+v", s2.Peers)
	}

	// 5. Alice leaves; Bob's peer query now sees 0 peers
	recLeave := doJSON(http.MethodPost, "/api/voice/cf/leave", tokU1, map[string]any{
		"gameCode":  "ABCD",
		"room":      "town-square",
		"sessionId": s1.SessionID,
	})
	if recLeave.Code != http.StatusOK {
		t.Fatalf("expected 200 on leave, got %d", recLeave.Code)
	}
	recPeers := doJSON(http.MethodGet, "/api/voice/cf/peers?gameCode=ABCD&room=town-square", tokU2, nil)
	if recPeers.Code != http.StatusOK {
		t.Fatalf("expected 200 on peers, got %d", recPeers.Code)
	}
	var peersResp struct {
		Peers []CFParticipant `json:"peers"`
	}
	_ = json.Unmarshal(recPeers.Body.Bytes(), &peersResp)
	if len(peersResp.Peers) != 0 {
		t.Fatalf("expected 0 peers after Alice left, got %+v", peersResp.Peers)
	}
}

func TestCloudflareTracksPushRetriesTransient500(t *testing.T) {
	gin.SetMode(gin.TestMode)

	var pushAttempts int32
	h := NewHandler("", "", "")
	h.httpClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			switch {
			case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/sessions/new"):
				return jsonResponse(http.StatusOK, map[string]any{"sessionId": "cf-retry-sess"}), nil
			case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/tracks/new"):
				if atomic.AddInt32(&pushAttempts, 1) == 1 {
					resp := jsonResponse(http.StatusInternalServerError, map[string]any{
						"errorCode":        "internal_error",
						"errorDescription": "Backend error",
					})
					resp.Header.Set("Cf-Ray", "test-ray-500")
					return resp, nil
				}
				return jsonResponse(http.StatusOK, map[string]any{
					"sessionDescription": map[string]any{"type": "answer", "sdp": "v=0\r\nmock-answer"},
					"tracks":             []map[string]any{{"location": "local", "trackName": "audio-u1", "mid": "0"}},
				}), nil
			default:
				return jsonResponse(http.StatusNotFound, map[string]any{"error": "not found"}), nil
			}
		}),
	}
	h.ConfigureCloudflare(CloudflareConfig{
		AppID:      "app-retry",
		APIToken:   "token-retry",
		SFUBaseURL: "https://mock-sfu.local/v1/apps",
	})
	h.SetAccessChecker(func(_ context.Context, _, _, _ string) RoomAccess {
		return RoomAccess{RoomExists: true, Member: true, CanJoinSubroom: true}
	})

	jwtSecret := "test-secret-key-for-cf-retry-tests"
	tok, err := auth.SignToken(jwtSecret, auth.Claims{UserID: "u1", DisplayName: "Alice", Role: "player"}, time.Hour)
	if err != nil {
		t.Fatalf("sign token: %v", err)
	}

	router := gin.New()
	authMW := auth.RequireAuth(jwtSecret)
	router.POST("/api/voice/cf/session", authMW, h.CFSession)
	router.POST("/api/voice/cf/tracks/push", authMW, h.CFTracksPush)

	doJSON := func(path string, body any) *httptest.ResponseRecorder {
		b, _ := json.Marshal(body)
		req := httptest.NewRequest(http.MethodPost, path, bytes.NewReader(b))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+tok)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	rec := doJSON("/api/voice/cf/session", map[string]any{"gameCode": "RTRY", "room": "town-square", "name": "Alice"})
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 on session, got %d: %s", rec.Code, rec.Body.String())
	}

	recPush := doJSON("/api/voice/cf/tracks/push", map[string]any{
		"gameCode":  "RTRY",
		"room":      "town-square",
		"sessionId": "cf-retry-sess",
		"sessionDescription": map[string]any{
			"type": "offer",
			"sdp":  "v=0\r\nmock-offer",
		},
		"tracks": []map[string]any{
			{"location": "local", "trackName": "audio-u1", "mid": "0", "kind": "audio"},
		},
	})
	if recPush.Code != http.StatusOK {
		t.Fatalf("expected 200 after retry on transient 500, got %d: %s", recPush.Code, recPush.Body.String())
	}
	if pushAttempts != 2 {
		t.Fatalf("expected 2 push attempts (1 transient 500 + 1 retry), got %d", pushAttempts)
	}
}
