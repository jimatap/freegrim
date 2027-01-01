package middleware

import (
	"net/url"
	"strings"

	"github.com/gin-gonic/gin"
)

type SecurityHeadersConfig struct {
	LiveKitURL     string
	ContactFormURL string
	UmamiScriptURL string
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
		"https://www.gstatic.com",
		"https://tfhub.dev",
		"https://www.kaggle.com",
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
		if u, err := url.Parse(lk); err == nil {
			host := strings.ToLower(u.Hostname())
			if host == "livekit.cloud" || strings.HasSuffix(host, ".livekit.cloud") {
				for _, lkWild := range []string{
					"https://*.livekit.cloud",
					"wss://*.livekit.cloud",
				} {
					if !seen[lkWild] {
						seen[lkWild] = true
						connectSources = append(connectSources, lkWild)
					}
				}
			}
		}
	}
	if cf := strings.TrimSpace(cfg.ContactFormURL); cf != "" {
		addConnect(cf)
	}

	scriptSources := []string{
		"'self'",
		"'wasm-unsafe-eval'",
		"blob:",
		"https://cdn.jsdelivr.net",
		"https://www.gstatic.com",
	}
	seenScript := make(map[string]bool, len(scriptSources)+2)
	for _, s := range scriptSources {
		seenScript[s] = true
	}
	addScript := func(raw string) {
		if orig := extractOrigin(raw); orig != "" && !seenScript[orig] {
			seenScript[orig] = true
			scriptSources = append(scriptSources, orig)
		}
	}
	if umamiRaw := strings.TrimSpace(cfg.UmamiScriptURL); umamiRaw != "" {
		if u, err := url.Parse(umamiRaw); err == nil && (strings.EqualFold(u.Scheme, "https") || strings.EqualFold(u.Scheme, "http")) && u.Host != "" {
			addScript(umamiRaw)
			addConnect(umamiRaw)
			host := strings.ToLower(u.Hostname())
			if host == "cloud.umami.is" || strings.HasSuffix(host, ".umami.is") {
				for _, gateway := range []string{
					"https://gateway.umami.is",
					"https://api-gateway.umami.dev",
					"https://*.umami.dev",
				} {
					if !seen[gateway] {
						seen[gateway] = true
						connectSources = append(connectSources, gateway)
					}
				}
			}
		}
	}

	directives := []string{
		"default-src 'self'",
		"script-src " + strings.Join(scriptSources, " "),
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
