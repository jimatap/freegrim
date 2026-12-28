package scripts

import (
	"context"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"time"
)

const (
	// MaxScriptBytes caps script JSON payloads (both uploaded and fetched over HTTPS)
	// at 512 KiB (roughly 40x the size of a full 25-role script) while preventing multi-MB payloads.
	MaxScriptBytes = 512 << 10 // 512 KiB

	maxScriptURLLength = 2048
	maxURLRequestBytes = 4096
	fetchTimeout       = 10 * time.Second
	maxFetchRedirects  = 5
)

var (
	ErrScriptTooLarge = fmt.Errorf("script exceeds maximum allowed size of %d KB", MaxScriptBytes>>10)
	ErrInvalidURL     = errors.New("script URL must be a valid https:// URL")
	ErrBlockedHost    = errors.New("script URL host is not allowed")
	ErrNotJSON        = errors.New("script URL must return JSON")
	ErrUpstreamFetch  = errors.New("failed to fetch script from URL")
)

// URLFetcher safely retrieves GrimCircle JSON scripts over HTTPS.
type URLFetcher struct {
	client            *http.Client
	maxBytes          int64
	allowPrivateHosts bool
}

// NewURLFetcher constructs a hardened HTTPS script fetcher with SSRF protection,
// strict HTTPS redirect validation, timeouts, and a hard response size cap.
func NewURLFetcher() *URLFetcher {
	f := &URLFetcher{
		maxBytes: MaxScriptBytes,
	}
	dialer := &net.Dialer{
		Timeout:   5 * time.Second,
		KeepAlive: 0,
	}
	transport := &http.Transport{
		Proxy:                 nil, // prevent bypassing SSRF checks via ambient HTTP(S)_PROXY
		DialContext:           f.safeDialContext(dialer),
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          10,
		IdleConnTimeout:       30 * time.Second,
		TLSHandshakeTimeout:   5 * time.Second,
		ResponseHeaderTimeout: 8 * time.Second,
		DisableKeepAlives:     true,
	}
	f.client = &http.Client{
		Transport:     transport,
		Timeout:       fetchTimeout,
		CheckRedirect: f.checkRedirect,
	}
	return f
}

func (f *URLFetcher) checkRedirect(req *http.Request, via []*http.Request) error {
	if len(via) >= maxFetchRedirects {
		return fmt.Errorf("%w: too many redirects", ErrUpstreamFetch)
	}
	u, err := validateHTTPSURL(req.URL.String())
	if err != nil {
		return err
	}
	if !f.allowPrivateHosts {
		if err := checkHostNotObviouslyPrivate(u.Hostname()); err != nil {
			return err
		}
	}
	return nil
}

func (f *URLFetcher) safeDialContext(dialer *net.Dialer) func(ctx context.Context, network, addr string) (net.Conn, error) {
	return func(ctx context.Context, network, addr string) (net.Conn, error) {
		host, port, err := net.SplitHostPort(addr)
		if err != nil {
			return nil, fmt.Errorf("%w: invalid address", ErrInvalidURL)
		}

		if f.allowPrivateHosts {
			return dialer.DialContext(ctx, network, addr)
		}

		// If host is already an IP literal, validate it directly.
		if ip, err := netip.ParseAddr(host); err == nil {
			if !isPublicAddr(ip) {
				return nil, fmt.Errorf("%w: restricted IP address", ErrBlockedHost)
			}
			return dialer.DialContext(ctx, network, net.JoinHostPort(ip.Unmap().String(), port))
		}

		ips, err := net.DefaultResolver.LookupNetIP(ctx, "ip", host)
		if err != nil || len(ips) == 0 {
			return nil, fmt.Errorf("%w: could not resolve host", ErrUpstreamFetch)
		}

		// Require every resolved IP to be public so dual-record DNS cannot target internal hosts.
		publicIPs := make([]netip.Addr, 0, len(ips))
		for _, ip := range ips {
			if !isPublicAddr(ip) {
				return nil, fmt.Errorf("%w: host resolves to a restricted network address", ErrBlockedHost)
			}
			publicIPs = append(publicIPs, ip.Unmap())
		}

		var lastErr error
		for _, ip := range publicIPs {
			conn, dialErr := dialer.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
			if dialErr == nil {
				return conn, nil
			}
			lastErr = dialErr
		}
		return nil, fmt.Errorf("%w: %v", ErrUpstreamFetch, lastErr)
	}
}

// FetchScript downloads, verifies, and parses a JSON script from an HTTPS URL.
func (f *URLFetcher) FetchScript(ctx context.Context, rawURL string) (Script, error) {
	u, err := validateHTTPSURL(rawURL)
	if err != nil {
		return Script{}, err
	}
	if !f.allowPrivateHosts {
		if err := checkHostNotObviouslyPrivate(u.Hostname()); err != nil {
			return Script{}, err
		}
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return Script{}, fmt.Errorf("%w: %v", ErrInvalidURL, err)
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "GrimCircle-ScriptFetcher/1.0")

	resp, err := f.client.Do(req)
	if err != nil {
		var urlErr *url.Error
		if errors.As(err, &urlErr) && urlErr.Err != nil {
			err = urlErr.Err
		}
		if errors.Is(err, ErrInvalidURL) || errors.Is(err, ErrBlockedHost) || errors.Is(err, ErrUpstreamFetch) {
			return Script{}, err
		}
		if errors.Is(err, context.DeadlineExceeded) {
			return Script{}, fmt.Errorf("%w: request timed out", ErrUpstreamFetch)
		}
		return Script{}, fmt.Errorf("%w: could not reach remote server", ErrUpstreamFetch)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return Script{}, fmt.Errorf("%w: remote server returned HTTP %d", ErrUpstreamFetch, resp.StatusCode)
	}

	if err := validateJSONContentType(resp.Header.Get("Content-Type"), resp.Request.URL); err != nil {
		return Script{}, err
	}

	maxBytes := f.maxBytes
	if maxBytes <= 0 {
		maxBytes = MaxScriptBytes
	}

	if resp.ContentLength > maxBytes {
		return Script{}, ErrScriptTooLarge
	}

	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxBytes+1))
	if err != nil {
		return Script{}, fmt.Errorf("%w: failed to read response body", ErrUpstreamFetch)
	}
	if int64(len(raw)) > maxBytes {
		return Script{}, ErrScriptTooLarge
	}

	return ParseScript(raw)
}

func validateHTTPSURL(raw string) (*url.URL, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, fmt.Errorf("%w: URL is required", ErrInvalidURL)
	}
	if len(trimmed) > maxScriptURLLength {
		return nil, fmt.Errorf("%w: URL is too long", ErrInvalidURL)
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return nil, fmt.Errorf("%w: malformed URL", ErrInvalidURL)
	}
	if !strings.EqualFold(u.Scheme, "https") {
		return nil, fmt.Errorf("%w: only https:// URLs are supported", ErrInvalidURL)
	}
	if u.User != nil {
		return nil, fmt.Errorf("%w: embedded credentials are not allowed", ErrInvalidURL)
	}
	if strings.TrimSpace(u.Hostname()) == "" {
		return nil, fmt.Errorf("%w: missing host", ErrInvalidURL)
	}
	return u, nil
}

func checkHostNotObviouslyPrivate(hostname string) error {
	lower := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(hostname), "."))
	if lower == "" || lower == "localhost" || strings.HasSuffix(lower, ".localhost") || strings.HasSuffix(lower, ".local") || strings.HasSuffix(lower, ".internal") {
		return fmt.Errorf("%w: private or local hosts are not allowed", ErrBlockedHost)
	}
	if ip, err := netip.ParseAddr(lower); err == nil {
		if !isPublicAddr(ip) {
			return fmt.Errorf("%w: restricted IP address", ErrBlockedHost)
		}
	}
	return nil
}

func isPublicAddr(addr netip.Addr) bool {
	addr = addr.Unmap()
	if !addr.IsValid() {
		return false
	}
	if addr.IsLoopback() ||
		addr.IsPrivate() ||
		addr.IsLinkLocalUnicast() ||
		addr.IsLinkLocalMulticast() ||
		addr.IsMulticast() ||
		addr.IsUnspecified() ||
		!addr.IsGlobalUnicast() {
		return false
	}
	if addr.Is4() {
		b := addr.As4()
		// 0.0.0.0/8 ("this network")
		if b[0] == 0 {
			return false
		}
		// 100.64.0.0/10 (RFC 6598 CGNAT / internal cloud VPC meshes)
		if b[0] == 100 && b[1] >= 64 && b[1] <= 127 {
			return false
		}
		// 192.0.0.0/24 (IETF protocol assignments)
		if b[0] == 192 && b[1] == 0 && b[2] == 0 {
			return false
		}
		// 198.18.0.0/15 (benchmarking)
		if b[0] == 198 && (b[1] == 18 || b[1] == 19) {
			return false
		}
		// 240.0.0.0/4 (reserved / broadcast)
		if b[0] >= 240 {
			return false
		}
	}
	if addr.Is6() {
		b := addr.As16()
		// 64:ff9b::/96 (NAT64 well-known prefix)
		if b[0] == 0x00 && b[1] == 0x64 && b[2] == 0xff && b[3] == 0x9b {
			return false
		}
		// 100::/64 (discard-only)
		if b[0] == 0x01 && b[1] == 0x00 && b[2] == 0x00 && b[3] == 0x00 {
			return false
		}
	}
	return true
}

func validateJSONContentType(contentType string, finalURL *url.URL) error {
	trimmed := strings.TrimSpace(contentType)
	if trimmed == "" {
		return fmt.Errorf("%w: response missing Content-Type header", ErrNotJSON)
	}
	mediaType, _, err := mime.ParseMediaType(trimmed)
	if err != nil {
		return fmt.Errorf("%w: invalid Content-Type header", ErrNotJSON)
	}
	mediaType = strings.ToLower(strings.TrimSpace(mediaType))
	if mediaType == "application/json" ||
		mediaType == "text/json" ||
		(strings.HasPrefix(mediaType, "application/") && strings.HasSuffix(mediaType, "+json")) {
		return nil
	}
	// Raw code hosts (such as raw.githubusercontent.com and gist.githubusercontent.com)
	// serve .json files with Content-Type: text/plain. Allow text/plain only when the
	// final URL path explicitly ends with .json; body parsing still enforces strict JSON.
	if mediaType == "text/plain" && finalURL != nil && strings.HasSuffix(strings.ToLower(finalURL.Path), ".json") {
		return nil
	}
	return fmt.Errorf("%w: received Content-Type %q", ErrNotJSON, mediaType)
}
