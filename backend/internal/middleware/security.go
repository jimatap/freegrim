package middleware

import (
	"net/url"
	"strings"

	"github.com/gin-gonic/gin"
)

type SecurityHeadersConfig struct {
	LiveKitURL     string
	ContactFormURL string
}

func extractOrigin(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme == "" || u.Host == "" {
		return ""
	}
	return strings.ToLower(u.Scheme) + "://" + strings.ToLower(u.Host)
}

func buildCSP(cfg SecurityHeadersConfig) string {
	connectSources := []string{
		"'self'",
		"ws:",
		"wss:",
		"https://storage.googleapis.com",
		"https://cdn.jsdelivr.net",
	}
	seen := make(map[string]bool, len(connectSources)+4)
	for _, s := range connectSources {
		seen[s] = true
	}
	addConnect := func(raw string) {
		if orig := extractOrigin(raw); orig != "" && !seen[orig] {
			seen[orig] = true
			connectSources = append(connectSources, orig)
		}
	}
	if lk := strings.TrimSpace(cfg.LiveKitURL); lk != "" {
		addConnect(lk)
		if strings.HasPrefix(lk, "wss://") {
			addConnect("https://" + strings.TrimPrefix(lk, "wss://"))
		} else if strings.HasPrefix(lk, "ws://") {
			addConnect("http://" + strings.TrimPrefix(lk, "ws://"))
		}
	}
	if cf := strings.TrimSpace(cfg.ContactFormURL); cf != "" {
		addConnect(cf)
	}

	directives := []string{
		"default-src 'self'",
		"script-src 'self' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net",
		"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
		"font-src 'self' https://fonts.gstatic.com data:",
		"img-src 'self' data: blob:",
		"media-src 'self' blob: mediastream:",
		"worker-src 'self' blob:",
		"connect-src " + strings.Join(connectSources, " "),
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
		"frame-ancestors 'none'",
	}
	return strings.Join(directives, "; ")
}

// SecurityHeaders attaches baseline HTTP security headers to all responses.
// Individual handlers (such as the OAuth popup callback) may override CSP before writing.
func SecurityHeaders(cfg SecurityHeadersConfig) gin.HandlerFunc {
	csp := buildCSP(cfg)
	return func(c *gin.Context) {
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("X-Frame-Options", "DENY")
		c.Header("Referrer-Policy", "strict-origin-when-cross-origin")
		c.Header("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()")
		c.Header("Content-Security-Policy", csp)

		isHTTPS := c.Request.TLS != nil
		if !isHTTPS {
			proto := strings.TrimSpace(c.GetHeader("X-Forwarded-Proto"))
			if idx := strings.IndexByte(proto, ','); idx != -1 {
				proto = strings.TrimSpace(proto[:idx])
			}
			isHTTPS = strings.EqualFold(proto, "https")
		}
		if isHTTPS {
			c.Header("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		}
		c.Next()
	}
}
