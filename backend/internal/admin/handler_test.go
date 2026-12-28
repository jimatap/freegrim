package admin

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"freegrim/backend/internal/config"
	"freegrim/backend/internal/game"
	"freegrim/backend/internal/voice"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func TestAdminOverview_OpenRouterAndRuntime(t *testing.T) {
	gin.SetMode(gin.TestMode)

	hub := game.NewHub(nil, nil)
	voiceH := voice.NewHandler("", "", "")
	cfg := config.Config{
		OpenRouterAPIKey:  "test-or-key",
		OpenRouterModel:   "anthropic/claude-haiku-5.5",
		OpenRouterBaseURL: "https://openrouter.test/api/v1",
		ResendAPIKey:      "re_test",
	}

	h := NewHandler(nil, hub, voiceH, cfg)
	h.httpClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			if r.Header.Get("Authorization") != "Bearer test-or-key" {
				return &http.Response{
					StatusCode: http.StatusUnauthorized,
					Body:       io.NopCloser(strings.NewReader("")),
					Header:     make(http.Header),
				}, nil
			}
			var body string
			switch r.URL.Path {
			case "/api/v1/key":
				body = `{
					"data": {
						"label": "prod-forge",
						"usage": 12.34,
						"usage_daily": 0.42,
						"usage_weekly": 2.10,
						"usage_monthly": 5.55,
						"limit": 50.0,
						"limit_remaining": 37.66,
						"is_free_tier": false
					}
				}`
			case "/api/v1/credits":
				body = `{
					"data": {
						"total_credits": 100.0,
						"total_usage": 12.34
					}
				}`
			default:
				return &http.Response{
					StatusCode: http.StatusNotFound,
					Body:       io.NopCloser(strings.NewReader("")),
					Header:     make(http.Header),
				}, nil
			}
			return &http.Response{
				StatusCode: http.StatusOK,
				Body:       io.NopCloser(strings.NewReader(body)),
				Header:     http.Header{"Content-Type": []string{"application/json"}},
			}, nil
		}),
	}

	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/admin/overview", nil)

	h.Overview(c)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected HTTP 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var resp OverviewResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("failed to decode overview response: %v", err)
	}

	if !resp.OpenRouter.Configured || !resp.OpenRouter.Reachable {
		t.Fatalf("expected OpenRouter configured & reachable, got %+v", resp.OpenRouter)
	}
	if resp.OpenRouter.Label != "prod-forge" || resp.OpenRouter.UsageMonthly != 5.55 {
		t.Fatalf("unexpected OpenRouter stats: %+v", resp.OpenRouter)
	}
	if resp.OpenRouter.TotalCredits == nil || *resp.OpenRouter.TotalCredits != 100.0 {
		t.Fatalf("expected totalCredits=100, got %+v", resp.OpenRouter.TotalCredits)
	}
	if resp.LiveKit.Configured {
		t.Fatalf("expected LiveKit configured=false")
	}
	if !resp.Runtime.Integrations.OpenRouter || !resp.Runtime.Integrations.ResendEmail {
		t.Fatalf("expected OpenRouter and ResendEmail integrations=true, got %+v", resp.Runtime.Integrations)
	}
}
