package scripts

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"freegrim/backend/internal/auth"
)

func TestParseForgeContent(t *testing.T) {
	t.Run("structured JSON envelope with sanitization", func(t *testing.T) {
		raw := `{
			"reply": "Forged a moonlit hunting script.",
			"script": {
				"id": "moon-hunt",
				"name": "Moonlit Hunt",
				"difficulty": "Beginner",
				"roles": [
					{"id": "seer", "name": "Orb Seer", "team": "citizen", "ability": "Peer into the orb.", "iconKey": "crystal_orb"},
					{"id": "alpha", "name": "Alpha", "team": "unknown_team", "ability": "Hunt at night.", "iconKey": "nonexistent_icon"}
				]
			}
		}`
		reply, sc := parseForgeContent(raw)
		if reply != "Forged a moonlit hunting script." {
			t.Fatalf("unexpected reply: %q", reply)
		}
		if sc == nil || sc.Name != "Moonlit Hunt" || len(sc.Roles) != 2 {
			t.Fatalf("unexpected script: %+v", sc)
		}
		if sc.Roles[0].IconKey != "crystal_orb" {
			t.Fatalf("expected crystal_orb, got %q", sc.Roles[0].IconKey)
		}
		if sc.Roles[1].Team != "citizen" || sc.Roles[1].IconKey != "star" {
			t.Fatalf("expected sanitized team=citizen & iconKey=star, got team=%q iconKey=%q", sc.Roles[1].Team, sc.Roles[1].IconKey)
		}
	})

	t.Run("fenced JSON envelope", func(t *testing.T) {
		raw := "```json\n{\"reply\":\"Done!\",\"script\":null}\n```"
		reply, sc := parseForgeContent(raw)
		if reply != "Done!" || sc != nil {
			t.Fatalf("expected reply='Done!' and nil script, got %q %+v", reply, sc)
		}
	})

	t.Run("prose with embedded fenced script JSON", func(t *testing.T) {
		raw := "Here is a starter script for your circle:\n\n```json\n" + validSampleScriptJSON + "\n```"
		reply, sc := parseForgeContent(raw)
		if !strings.Contains(reply, "starter script") {
			t.Fatalf("expected prose preserved, got %q", reply)
		}
		if sc == nil || sc.Name != "Lantern Watch" {
			t.Fatalf("expected Lantern Watch script extracted, got %+v", sc)
		}
	})
}

func TestScriptForgeChatAndHeaders(t *testing.T) {
	var capturedAuth string
	var capturedTitle string
	var capturedModel string
	var capturedSystem string

	forge := NewScriptForge(ScriptForgeConfig{
		APIKey:      "or-test-key",
		Model:       "anthropic/claude-haiku-5.5",
		BaseURL:     "https://openrouter.example.test/api/v1",
		FrontendURL: "https://grimcircle.app",
	})
	forge.client = &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			capturedAuth = req.Header.Get("Authorization")
			capturedTitle = req.Header.Get("X-Title")
			body, _ := io.ReadAll(req.Body)
			var orReq openRouterRequest
			_ = json.Unmarshal(body, &orReq)
			capturedModel = orReq.Model
			if len(orReq.Messages) > 0 {
				capturedSystem = orReq.Messages[0].Content
			}

			respJSON := `{"choices":[{"message":{"content":"{\"reply\":\"Added a howling Night Wolf.\",\"script\":{\"id\":\"pack\",\"name\":\"Pack of Dusk\",\"roles\":[{\"id\":\"wolf1\",\"name\":\"Night Wolf\",\"team\":\"fiend\",\"ability\":\"Hunt at night.\",\"iconKey\":\"wolf\"}]}}"}}]}`
			return &http.Response{
				StatusCode: http.StatusOK,
				Header:     http.Header{"Content-Type": []string{"application/json"}},
				Body:       io.NopCloser(strings.NewReader(respJSON)),
				Request:    req,
			}, nil
		}),
	}

	draft := &Script{Name: "Draft One", Roles: []Role{{ID: "r1", Name: "Bellman", Team: "citizen"}}}
	res, err := forge.Chat(context.Background(), "user-1", ScriptForgeRequest{
		Messages: []ScriptForgeMessage{{Role: "user", Content: "Build a wolf script"}},
		Script:   draft,
	})
	if err != nil {
		t.Fatalf("Chat failed: %v", err)
	}
	if capturedAuth != "Bearer or-test-key" {
		t.Fatalf("unexpected Authorization header: %q", capturedAuth)
	}
	if capturedTitle != "GrimCircle Script Forge" {
		t.Fatalf("unexpected X-Title header: %q", capturedTitle)
	}
	if capturedModel != "anthropic/claude-haiku-5.5" {
		t.Fatalf("unexpected model: %q", capturedModel)
	}
	if !strings.Contains(capturedSystem, "Draft One") || !strings.Contains(capturedSystem, "crystal_orb") {
		t.Fatalf("expected system prompt to include draft script and icon keys")
	}
	if res.Script == nil || res.Script.Name != "Pack of Dusk" || res.Script.Roles[0].IconKey != "wolf" {
		t.Fatalf("unexpected Script Forge response: %+v", res)
	}
}

func TestScriptForgeRateLimiting(t *testing.T) {
	forge := NewScriptForge(ScriptForgeConfig{APIKey: "or-test-key"})
	now := time.Now()
	for i := 0; i < maxForgeRequestsPerWindow; i++ {
		if !forge.checkRateLimit("user-rate", now) {
			t.Fatalf("expected request %d to be allowed", i+1)
		}
	}
	if forge.checkRateLimit("user-rate", now) {
		t.Fatalf("expected request %d to be rate-limited", maxForgeRequestsPerWindow+1)
	}
	// After window elapses, requests are allowed again.
	if !forge.checkRateLimit("user-rate", now.Add(forgeRateWindow+time.Second)) {
		t.Fatalf("expected request after rate window to be allowed")
	}
}

func TestScriptForgeHandlers(t *testing.T) {
	gin.SetMode(gin.TestMode)
	svc := NewService(nil)

	makeRouter := func(h *Handler, claims *auth.Claims) *gin.Engine {
		r := gin.New()
		r.Use(func(c *gin.Context) {
			if claims != nil {
				c.Set(auth.ContextClaimsKey, claims)
			}
			c.Next()
		})
		r.GET("/api/scripts/forge-status", h.ScriptForgeStatus)
		r.POST("/api/scripts/forge-chat", h.ScriptForgeChat)
		return r
	}

	// 1. Unauthenticated -> 401
	{
		h := NewHandler(svc, ScriptForgeConfig{APIKey: "test-key"})
		r := makeRouter(h, nil)
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/api/scripts/forge-chat", strings.NewReader(`{"messages":[{"role":"user","content":"hi"}]}`))
		r.ServeHTTP(w, req)
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401 for unauthenticated forge-chat, got %d", w.Code)
		}
	}

	// 2. Guest -> 401
	{
		h := NewHandler(svc, ScriptForgeConfig{APIKey: "test-key"})
		r := makeRouter(h, &auth.Claims{UserID: "guest-1", Role: "guest", IsGuest: true})
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/api/scripts/forge-chat", strings.NewReader(`{"messages":[{"role":"user","content":"hi"}]}`))
		r.ServeHTTP(w, req)
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401 for guest forge-chat, got %d", w.Code)
		}
	}

	// 3. Signed-in user with unconfigured OpenRouter key -> 503
	{
		h := NewHandler(svc, ScriptForgeConfig{})
		r := makeRouter(h, &auth.Claims{UserID: "sub-1", Role: "storyteller"})
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/api/scripts/forge-chat", strings.NewReader(`{"messages":[{"role":"user","content":"hi"}]}`))
		r.ServeHTTP(w, req)
		if w.Code != http.StatusServiceUnavailable {
			t.Fatalf("expected 503 when OPENROUTER_API_KEY is unset, got %d: %s", w.Code, w.Body.String())
		}
	}

	// 4. Signed-in subscriber with configured Script Forge -> 200
	{
		h := NewHandler(svc, ScriptForgeConfig{APIKey: "test-key", Model: "anthropic/claude-haiku-5.5"})
		h.forge.client = &http.Client{
			Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
				respJSON := `{"choices":[{"message":{"content":"{\"reply\":\"Here you go!\",\"script\":null}"}}]}`
				return &http.Response{
					StatusCode: http.StatusOK,
					Header:     http.Header{"Content-Type": []string{"application/json"}},
					Body:       io.NopCloser(strings.NewReader(respJSON)),
					Request:    req,
				}, nil
			}),
		}
		r := makeRouter(h, &auth.Claims{UserID: "sub-1", Role: "storyteller"})

		// Check forge-status
		wStatus := httptest.NewRecorder()
		r.ServeHTTP(wStatus, httptest.NewRequest(http.MethodGet, "/api/scripts/forge-status", nil))
		if wStatus.Code != http.StatusOK || !strings.Contains(wStatus.Body.String(), `"configured":true`) || !strings.Contains(wStatus.Body.String(), `"allowed":true`) {
			t.Fatalf("unexpected forge-status response (%d): %s", wStatus.Code, wStatus.Body.String())
		}

		// Check forge-chat
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/api/scripts/forge-chat", strings.NewReader(`{"messages":[{"role":"user","content":"Give me tips"}]}`))
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("expected 200 for subscriber forge-chat, got %d: %s", w.Code, w.Body.String())
		}
		var out ScriptForgeResponse
		if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil || out.Reply != "Here you go!" {
			t.Fatalf("unexpected forge-chat body: %+v err=%v", out, err)
		}
	}

	// Sanity check errors.Is for ErrScriptForgeNotConfigured
	if !errors.Is(ErrScriptForgeNotConfigured, ErrScriptForgeNotConfigured) {
		t.Fatal("sentinel error mismatch")
	}
}
