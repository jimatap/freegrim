package scripts

import (
	"bytes"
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

	t.Run("prose with embedded fenced envelope JSON", func(t *testing.T) {
		raw := "Here is your converted script:\n\n```json\n{\"reply\":\"Converted 2 roles.\",\"script\":" + validSampleScriptJSON + "}\n```\nLet me know if you want changes."
		reply, sc := parseForgeContent(raw)
		if reply != "Converted 2 roles." {
			t.Fatalf("expected envelope reply, got %q", reply)
		}
		if sc == nil || sc.Name != "Lantern Watch" {
			t.Fatalf("expected Lantern Watch script extracted from fenced envelope, got %+v", sc)
		}
	})

	t.Run("unfenced envelope surrounded by prose", func(t *testing.T) {
		raw := "Sure, here is the JSON:\n{\"reply\":\"Converted cleanly.\",\"script\":" + validSampleScriptJSON + "}\nEnjoy!"
		reply, sc := parseForgeContent(raw)
		if reply != "Converted cleanly." {
			t.Fatalf("expected envelope reply, got %q", reply)
		}
		if sc == nil || sc.Name != "Lantern Watch" {
			t.Fatalf("expected Lantern Watch script extracted from unfenced envelope, got %+v", sc)
		}
	})

	t.Run("envelope missing outer braces", func(t *testing.T) {
		raw := "\"reply\": \"Converted without outer braces.\",\n  \"script\": " + validSampleScriptJSON
		reply, sc := parseForgeContent(raw)
		if reply != "Converted without outer braces." {
			t.Fatalf("expected envelope reply, got %q", reply)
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

func TestScriptForgeProviderPinning(t *testing.T) {
	t.Run("omits provider when ProviderOnly is empty", func(t *testing.T) {
		var rawBody string
		forge := NewScriptForge(ScriptForgeConfig{
			APIKey:  "or-test-key",
			Model:   "mistralai/mistral-5-flash",
			BaseURL: "https://openrouter.example.test/api/v1",
		})
		forge.client = &http.Client{
			Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
				b, _ := io.ReadAll(req.Body)
				rawBody = string(b)
				return &http.Response{
					StatusCode: http.StatusOK,
					Header:     http.Header{"Content-Type": []string{"application/json"}},
					Body:       io.NopCloser(strings.NewReader(`{"choices":[{"message":{"content":"{\"reply\":\"ok\",\"script\":null}"}}]}`)),
					Request:    req,
				}, nil
			}),
		}

		if _, err := forge.Chat(context.Background(), "user-1", ScriptForgeRequest{
			Messages: []ScriptForgeMessage{{Role: "user", Content: "Hi"}},
		}); err != nil {
			t.Fatalf("Chat failed: %v", err)
		}
		if strings.Contains(rawBody, `"provider"`) {
			t.Fatalf("expected provider field to be omitted when ProviderOnly is empty, got %s", rawBody)
		}
	})

	t.Run("pins provider and disables fallbacks when ProviderOnly is set", func(t *testing.T) {
		var captured openRouterRequest
		forge := NewScriptForge(ScriptForgeConfig{
			APIKey:       "or-test-key",
			Model:        "mistralai/mistral-5-flash",
			BaseURL:      "https://openrouter.example.test/api/v1",
			ProviderOnly: "Mistral, ",
		})
		forge.client = &http.Client{
			Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
				b, _ := io.ReadAll(req.Body)
				_ = json.Unmarshal(b, &captured)
				return &http.Response{
					StatusCode: http.StatusOK,
					Header:     http.Header{"Content-Type": []string{"application/json"}},
					Body:       io.NopCloser(strings.NewReader(`{"choices":[{"message":{"content":"{\"reply\":\"ok\",\"script\":null}"}}]}`)),
					Request:    req,
				}, nil
			}),
		}

		if _, err := forge.Chat(context.Background(), "user-1", ScriptForgeRequest{
			Messages: []ScriptForgeMessage{{Role: "user", Content: "Hi"}},
		}); err != nil {
			t.Fatalf("Chat failed: %v", err)
		}
		if captured.Provider == nil {
			t.Fatalf("expected provider routing object to be set")
		}
		if len(captured.Provider.Only) != 1 || captured.Provider.Only[0] != "Mistral" {
			t.Fatalf("expected provider.only=[Mistral], got %+v", captured.Provider.Only)
		}
		if captured.Provider.AllowFallbacks {
			t.Fatalf("expected provider.allow_fallbacks=false")
		}
	})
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

func TestScriptForgeImport(t *testing.T) {
	gin.SetMode(gin.TestMode)
	svc := NewService(nil)

	var capturedSystem string
	var capturedUser string
	var capturedMaxTokens int

	h := NewHandler(svc, ScriptForgeConfig{
		APIKey:  "or-import-key",
		Model:   "anthropic/claude-haiku-5.5",
		BaseURL: "https://openrouter.example.test/api/v1",
	})
	h.forge.client = &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			body, _ := io.ReadAll(req.Body)
			var orReq openRouterRequest
			_ = json.Unmarshal(body, &orReq)
			capturedMaxTokens = orReq.MaxTokens
			if len(orReq.Messages) >= 2 {
				capturedSystem = orReq.Messages[0].Content
				capturedUser = orReq.Messages[1].Content
			}

			parlorResp := `{
				"reply": "Converted External Night into ParlorSpec v0.3 with 2 roles.",
				"script": {
					"parlorspec": "0.3.0",
					"meta": {
						"id": "external-night",
						"name": "External Night",
						"difficulty": "intermediate",
						"description": "Converted from external script."
					},
					"x-grimcircle": { "accentColor": "#24629c" },
					"roles": [
						{
							"id": "watch_owl",
							"name": "Watch Owl",
							"team": "townsfolk",
							"ability": "Learn a clue each night.",
							"night": { "first": { "order": 12, "reminder": "Show clue." } },
							"x-grimcircle": { "iconKey": "owl" }
						},
						{
							"id": "shadow_lord",
							"name": "Shadow Lord",
							"team": "demon",
							"ability": "Each night*, choose a player: they die.",
							"night": { "other": { "order": 30, "reminder": "Mark slain." } },
							"x-grimcircle": { "iconKey": "wolf" }
						}
					]
				}
			}`
			envelope, _ := json.Marshal(map[string]any{
				"choices": []map[string]any{
					{"message": map[string]string{"content": parlorResp}},
				},
			})
			return &http.Response{
				StatusCode: http.StatusOK,
				Header:     http.Header{"Content-Type": []string{"application/json"}},
				Body:       io.NopCloser(bytes.NewReader(envelope)),
				Request:    req,
			}, nil
		}),
	}

	makeRouter := func(claims *auth.Claims) *gin.Engine {
		r := gin.New()
		r.Use(func(c *gin.Context) {
			if claims != nil {
				c.Set(auth.ContextClaimsKey, claims)
			}
			c.Next()
		})
		r.POST("/api/scripts/forge-import", h.ScriptForgeImport)
		return r
	}

	// Unauthenticated -> 401
	{
		r := makeRouter(nil)
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/api/scripts/forge-import", strings.NewReader(`{"source":"[{\"id\":\"_meta\"}]"}`))
		r.ServeHTTP(w, req)
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401 for unauthenticated forge-import, got %d", w.Code)
		}
	}

	// Empty source -> 400
	{
		r := makeRouter(&auth.Claims{UserID: "sub-import-1", Role: "storyteller"})
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/api/scripts/forge-import", strings.NewReader(`{"source":"   "}`))
		r.ServeHTTP(w, req)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for empty source, got %d", w.Code)
		}
	}

	// Valid external script conversion -> 200 with ParlorSpec-parsed Script and normalized teams
	{
		r := makeRouter(&auth.Claims{UserID: "sub-import-1", Role: "storyteller"})
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/api/scripts/forge-import", strings.NewReader(`{"filename":"external.json","source":"[{\"id\":\"watch_owl\"},{\"id\":\"shadow_lord\"}]","notes":"Keep names"}`))
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("expected 200 for forge-import, got %d: %s", w.Code, w.Body.String())
		}
		var out ScriptForgeResponse
		if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
			t.Fatalf("failed to decode forge-import response: %v", err)
		}
		if out.Script == nil || out.Script.Name != "External Night" || len(out.Script.Roles) != 2 {
			t.Fatalf("unexpected converted script: %+v", out.Script)
		}
		if out.Script.Roles[0].Team != "citizen" || out.Script.Roles[0].IconKey != "owl" {
			t.Fatalf("expected townsfolk->citizen and owl icon, got %+v", out.Script.Roles[0])
		}
		if out.Script.Roles[1].Team != "fiend" || out.Script.Roles[1].OtherNight != 30 {
			t.Fatalf("expected demon->fiend and otherNight=30, got %+v", out.Script.Roles[1])
		}
		if capturedMaxTokens != forgeImportMaxTokens {
			t.Fatalf("expected maxTokens=%d, got %d", forgeImportMaxTokens, capturedMaxTokens)
		}
		if !strings.Contains(capturedSystem, "ParlorSpec v0.3") || !strings.Contains(capturedUser, "external.json") || !strings.Contains(capturedUser, "Keep names") {
			t.Fatalf("expected import prompts to include ParlorSpec v0.3, filename, and notes")
		}
	}
}
