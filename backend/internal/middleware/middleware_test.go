package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestRateLimiterBlocksAfterLimit(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	rl := NewRateLimiter(ctx, 2, time.Minute)
	r := gin.New()
	r.GET("/ping", rl.Middleware(), func(c *gin.Context) {
		c.Status(http.StatusOK)
	})

	for i := 0; i < 2; i++ {
		req := httptest.NewRequest(http.MethodGet, "/ping", nil)
		req.RemoteAddr = "198.51.100.10:1234"
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("request %d expected 200, got %d", i+1, w.Code)
		}
	}

	req := httptest.NewRequest(http.MethodGet, "/ping", nil)
	req.RemoteAddr = "198.51.100.10:1234"
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 on 3rd request, got %d", w.Code)
	}
	if w.Header().Get("Retry-After") == "" {
		t.Fatal("expected Retry-After header on 429 response")
	}
}

func TestSecurityHeadersMiddleware(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(SecurityHeaders(SecurityHeadersConfig{
		LiveKitURL:     "wss://voice.example.com",
		ContactFormURL: "https://formspree.io/f/example",
	}))
	r.GET("/", func(c *gin.Context) {
		c.Status(http.StatusOK)
	})

	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("X-Forwarded-Proto", "https")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("missing X-Content-Type-Options")
	}
	if w.Header().Get("X-Frame-Options") != "DENY" {
		t.Fatalf("missing X-Frame-Options")
	}
	if !strings.Contains(w.Header().Get("Strict-Transport-Security"), "max-age=") {
		t.Fatalf("missing HSTS header for HTTPS request")
	}
	csp := w.Header().Get("Content-Security-Policy")
	if !strings.Contains(csp, "https://voice.example.com") || !strings.Contains(csp, "https://formspree.io") {
		t.Fatalf("expected CSP connect-src to include configured origins, got %q", csp)
	}
	for _, expected := range []string{
		"https://www.gstatic.com",
		"https://tfhub.dev",
		"https://www.kaggle.com",
	} {
		if !strings.Contains(csp, expected) {
			t.Fatalf("expected CSP to include %q for video effects, got %q", expected, csp)
		}
	}
	if strings.Contains(csp, "umami") {
		t.Fatalf("expected CSP to omit umami origins when UmamiScriptURL is empty, got %q", csp)
	}
}

func TestSecurityHeadersUmamiCSP(t *testing.T) {
	cloudCSP := buildCSP(SecurityHeadersConfig{
		UmamiScriptURL: "https://cloud.umami.is/script.js",
	})
	if !strings.Contains(cloudCSP, "script-src 'self' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net https://www.gstatic.com https://cloud.umami.is;") {
		t.Fatalf("expected Umami Cloud origin in script-src, got %q", cloudCSP)
	}
	for _, expected := range []string{
		"https://cloud.umami.is",
		"https://gateway.umami.is",
		"https://api-gateway.umami.dev",
		"https://*.umami.dev",
	} {
		if !strings.Contains(cloudCSP, expected) {
			t.Fatalf("expected %q in Umami Cloud CSP, got %q", expected, cloudCSP)
		}
	}

	selfHostedCSP := buildCSP(SecurityHeadersConfig{
		UmamiScriptURL: "https://analytics.example.com/script.js",
	})
	if !strings.Contains(selfHostedCSP, "https://analytics.example.com") {
		t.Fatalf("expected self-hosted Umami origin in CSP, got %q", selfHostedCSP)
	}
	if strings.Contains(selfHostedCSP, "cloud.umami.is") || strings.Contains(selfHostedCSP, "api-gateway.umami.dev") {
		t.Fatalf("expected self-hosted Umami CSP to omit Umami Cloud gateways, got %q", selfHostedCSP)
	}
}

func TestSecurityHeadersLiveKitCloudCSP(t *testing.T) {
	cloudCSP := buildCSP(SecurityHeadersConfig{
		LiveKitURL: "wss://grimcircle-h4dsudbu.livekit.cloud",
	})
	for _, expected := range []string{
		"wss://grimcircle-h4dsudbu.livekit.cloud",
		"https://grimcircle-h4dsudbu.livekit.cloud",
		"https://*.livekit.cloud",
		"wss://*.livekit.cloud",
	} {
		if !strings.Contains(cloudCSP, expected) {
			t.Fatalf("expected %q in LiveKit Cloud CSP, got %q", expected, cloudCSP)
		}
	}

	selfHostedCSP := buildCSP(SecurityHeadersConfig{
		LiveKitURL: "wss://voice.example.com",
	})
	if strings.Contains(selfHostedCSP, "livekit.cloud") {
		t.Fatalf("expected self-hosted LiveKit CSP to omit livekit.cloud wildcards, got %q", selfHostedCSP)
	}
}
