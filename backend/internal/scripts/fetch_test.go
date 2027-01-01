package scripts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"freegrim/backend/internal/auth"
)

const validSampleScriptJSON = `{
	"id": "lantern-watch",
	"name": "Lantern Watch",
	"author": "Tester",
	"difficulty": "Custom",
	"description": "Loaded over HTTPS.",
	"accentColor": "#8a2323",
	"roles": [
		{"id": "watchman", "name": "Watchman", "team": "citizen", "ability": "Learn something."}
	]
}`

type roundTripFunc func(*http.Request) (*http.Response, error)

func (fn roundTripFunc) RoundTrip(req *http.Request) (*http.Response, error) {
	return fn(req)
}

func newTestFetcherForHandler(handler http.HandlerFunc, maxBytes int64) *URLFetcher {
	f := &URLFetcher{
		maxBytes:          maxBytes,
		allowPrivateHosts: true,
	}
	f.client = &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			rec := httptest.NewRecorder()
			handler(rec, req)
			resp := rec.Result()
			resp.Request = req
			return resp, nil
		}),
		CheckRedirect: f.checkRedirect,
	}
	return f
}

func TestValidateHTTPSURL(t *testing.T) {
	cases := []struct {
		name    string
		url     string
		wantErr bool
	}{
		{"valid https", "https://example.com/script.json", false},
		{"valid https uppercase scheme", "HTTPS://example.com/path/to/script.json?v=1", false},
		{"reject http", "http://example.com/script.json", true},
		{"reject file", "file:///etc/passwd", true},
		{"reject ftp", "ftp://example.com/script.json", true},
		{"reject empty", "   ", true},
		{"reject missing host", "https:///script.json", true},
		{"reject userinfo", "https://user:pass@example.com/script.json", true},
		{"reject too long", "https://example.com/" + strings.Repeat("a", maxScriptURLLength), true},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := validateHTTPSURL(tc.url)
			if tc.wantErr && err == nil {
				t.Fatalf("expected error for %q, got nil", tc.url)
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("unexpected error for %q: %v", tc.url, err)
			}
		})
	}
}

func TestIsPublicAddrAndSSRFBlocking(t *testing.T) {
	blocked := []string{
		"127.0.0.1",
		"10.0.0.5",
		"172.16.0.1",
		"192.168.1.1",
		"169.254.169.254",
		"100.64.0.1",
		"0.0.0.0",
		"224.0.0.1",
		"255.255.255.255",
		"::1",
		"fc00::1",
		"fe80::1",
		"::ffff:127.0.0.1",
		"::ffff:169.254.169.254",
	}
	for _, raw := range blocked {
		ip := netip.MustParseAddr(raw)
		if isPublicAddr(ip) {
			t.Errorf("expected %s to be blocked, but isPublicAddr returned true", raw)
		}
	}

	allowed := []string{
		"1.1.1.1",
		"8.8.8.8",
		"140.82.121.4",
		"2606:4700:4700::1111",
	}
	for _, raw := range allowed {
		ip := netip.MustParseAddr(raw)
		if !isPublicAddr(ip) {
			t.Errorf("expected %s to be allowed, but isPublicAddr returned false", raw)
		}
	}

	// Production URLFetcher must block loopback/private targets before connecting.
	prod := NewURLFetcher()
	for _, target := range []string{
		"https://127.0.0.1/script.json",
		"https://localhost/script.json",
		"https://169.254.169.254/latest/meta-data/",
		"https://10.0.0.1/script.json",
		"https://[::1]/script.json",
	} {
		_, err := prod.FetchScript(context.Background(), target)
		if !errors.Is(err, ErrBlockedHost) {
			t.Errorf("expected ErrBlockedHost for %s, got %v", target, err)
		}
	}
}

func TestFetchScriptSuccessAndContentTypes(t *testing.T) {
	const baseURL = "https://scripts.example.com"
	fetcher := newTestFetcherForHandler(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/app-json":
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			_, _ = w.Write([]byte(validSampleScriptJSON))
		case "/vendor-json":
			w.Header().Set("Content-Type", "application/vnd.grimcircle+json")
			_, _ = w.Write([]byte(validSampleScriptJSON))
		case "/raw-github/script.json":
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			_, _ = w.Write([]byte(validSampleScriptJSON))
		case "/raw-github/notes.txt":
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			_, _ = w.Write([]byte(validSampleScriptJSON))
		case "/html":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte("<html><body>Not JSON</body></html>"))
		case "/octet":
			w.Header().Set("Content-Type", "application/octet-stream")
			_, _ = w.Write([]byte(validSampleScriptJSON))
		case "/missing-ct":
			w.Header()["Content-Type"] = nil
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(validSampleScriptJSON))
		case "/bad-json":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"name": "Broken"`))
		case "/trailing-json":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(validSampleScriptJSON + ` {"extra":true}`))
		case "/array-json":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[{"id":"meta"}]`))
		case "/not-found":
			w.WriteHeader(http.StatusNotFound)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}, MaxScriptBytes)

	ctx := context.Background()

	for _, path := range []string{"/app-json", "/vendor-json", "/raw-github/script.json"} {
		sc, err := fetcher.FetchScript(ctx, baseURL+path)
		if err != nil {
			t.Fatalf("expected %s to succeed, got %v", path, err)
		}
		if sc.Name != "Lantern Watch" || len(sc.Roles) != 1 {
			t.Fatalf("unexpected parsed script for %s: %+v", path, sc)
		}
	}

	for _, path := range []string{"/raw-github/notes.txt", "/html", "/octet", "/missing-ct"} {
		_, err := fetcher.FetchScript(ctx, baseURL+path)
		if !errors.Is(err, ErrNotJSON) {
			t.Errorf("expected ErrNotJSON for %s, got %v", path, err)
		}
	}

	for _, path := range []string{"/bad-json", "/trailing-json", "/array-json"} {
		_, err := fetcher.FetchScript(ctx, baseURL+path)
		if err == nil {
			t.Errorf("expected parse error for %s, got nil", path)
		}
	}

	if _, err := fetcher.FetchScript(ctx, baseURL+"/not-found"); !errors.Is(err, ErrUpstreamFetch) {
		t.Errorf("expected ErrUpstreamFetch for 404, got %v", err)
	}
}

type trackingBody struct {
	r    io.Reader
	read int64
}

func (b *trackingBody) Read(p []byte) (int, error) {
	n, err := b.r.Read(p)
	b.read += int64(n)
	return n, err
}

func (b *trackingBody) Close() error { return nil }

func TestFetchScriptSizeLimits(t *testing.T) {
	const testLimit = 1024 // 1 KiB for fast, deterministic size-limit tests
	const baseURL = "https://scripts.example.com"

	var declaredBody *trackingBody
	var streamedBody *trackingBody

	f := &URLFetcher{
		maxBytes:          testLimit,
		allowPrivateHosts: true,
	}
	f.client = &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			hdr := make(http.Header)
			hdr.Set("Content-Type", "application/json")
			switch req.URL.Path {
			case "/content-length-too-large":
				payload := fmt.Sprintf(`{"name":"Huge","description":%q,"roles":[{"id":"a","name":"A","team":"citizen"}]}`, strings.Repeat("x", testLimit*10))
				declaredBody = &trackingBody{r: strings.NewReader(payload)}
				return &http.Response{
					StatusCode:    http.StatusOK,
					Header:        hdr,
					ContentLength: int64(len(payload)),
					Body:          declaredBody,
					Request:       req,
				}, nil
			case "/streamed-too-large":
				// Simulate a multi-MB chunked response (ContentLength == -1).
				payload := fmt.Sprintf(`{"name":"HugeStream","description":%q,"roles":[{"id":"a","name":"A","team":"citizen"}]}`, strings.Repeat("y", testLimit*10))
				streamedBody = &trackingBody{r: strings.NewReader(payload)}
				return &http.Response{
					StatusCode:    http.StatusOK,
					Header:        hdr,
					ContentLength: -1,
					Body:          streamedBody,
					Request:       req,
				}, nil
			case "/just-under":
				return &http.Response{
					StatusCode:    http.StatusOK,
					Header:        hdr,
					ContentLength: int64(len(validSampleScriptJSON)),
					Body:          io.NopCloser(strings.NewReader(validSampleScriptJSON)),
					Request:       req,
				}, nil
			default:
				return &http.Response{
					StatusCode: http.StatusNotFound,
					Header:     hdr,
					Body:       io.NopCloser(strings.NewReader("")),
					Request:    req,
				}, nil
			}
		}),
		CheckRedirect: f.checkRedirect,
	}

	ctx := context.Background()

	if _, err := f.FetchScript(ctx, baseURL+"/content-length-too-large"); !errors.Is(err, ErrScriptTooLarge) {
		t.Fatalf("expected ErrScriptTooLarge for large Content-Length, got %v", err)
	}
	if declaredBody.read != 0 {
		t.Fatalf("expected zero bytes read when Content-Length exceeds limit, read %d", declaredBody.read)
	}

	if _, err := f.FetchScript(ctx, baseURL+"/streamed-too-large"); !errors.Is(err, ErrScriptTooLarge) {
		t.Fatalf("expected ErrScriptTooLarge for oversized chunked stream, got %v", err)
	}
	if streamedBody.read > testLimit+1 {
		t.Fatalf("expected reader to stop at %d bytes, read %d", testLimit+1, streamedBody.read)
	}

	sc, err := f.FetchScript(ctx, baseURL+"/just-under")
	if err != nil || sc.Name != "Lantern Watch" {
		t.Fatalf("expected small script to succeed, got %+v err=%v", sc, err)
	}
}

func TestFetchScriptRedirects(t *testing.T) {
	const baseURL = "https://scripts.example.com"
	fetcher := newTestFetcherForHandler(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/redirect-ok":
			http.Redirect(w, r, baseURL+"/final.json", http.StatusFound)
		case "/final.json":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(validSampleScriptJSON))
		case "/downgrade":
			http.Redirect(w, r, "http://scripts.example.com/final.json", http.StatusFound)
		case "/loop":
			http.Redirect(w, r, baseURL+"/loop", http.StatusFound)
		}
	}, MaxScriptBytes)

	ctx := context.Background()

	sc, err := fetcher.FetchScript(ctx, baseURL+"/redirect-ok")
	if err != nil || sc.Name != "Lantern Watch" {
		t.Fatalf("expected HTTPS->HTTPS redirect to succeed, got %+v err=%v", sc, err)
	}
	if _, err := fetcher.FetchScript(ctx, baseURL+"/downgrade"); !errors.Is(err, ErrInvalidURL) {
		t.Fatalf("expected HTTPS->HTTP redirect downgrade to return ErrInvalidURL, got %v", err)
	}
	if _, err := fetcher.FetchScript(ctx, baseURL+"/loop"); !errors.Is(err, ErrUpstreamFetch) {
		t.Fatalf("expected redirect loop to return ErrUpstreamFetch, got %v", err)
	}
}

func TestLoadFromURLAndUploadHandlers(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const baseURL = "https://scripts.example.com"

	svc := NewService(nil)
	h := NewHandler(svc)
	h.fetcher = newTestFetcherForHandler(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/ok.json":
			_, _ = w.Write([]byte(validSampleScriptJSON))
		case "/huge.json":
			_, _ = w.Write([]byte(`{"name":"Big","description":"` + strings.Repeat("z", MaxScriptBytes+50) + `","roles":[{"id":"a","name":"A","team":"citizen"}]}`))
		}
	}, MaxScriptBytes)

	setupRouter := func(claims *auth.Claims) *gin.Engine {
		r := gin.New()
		r.Use(func(c *gin.Context) {
			if claims != nil {
				c.Set(auth.ContextClaimsKey, claims)
			}
			c.Next()
		})
		r.POST("/api/scripts/from-url", h.LoadFromURL)
		r.POST("/api/scripts/upload", h.Upload)
		return r
	}

	// 1. Unauthenticated / guest rejected on from-url.
	{
		r := setupRouter(nil)
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/api/scripts/from-url", strings.NewReader(`{"url":"`+baseURL+`/ok.json"}`))
		r.ServeHTTP(w, req)
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401 for unauthenticated from-url, got %d", w.Code)
		}
	}

	userClaims := &auth.Claims{UserID: "user-abc", Role: "storyteller", IsGuest: false}
	r := setupRouter(userClaims)

	// 2. Signed-in user loads valid HTTPS JSON script and saves it to library.
	{
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/api/scripts/from-url", strings.NewReader(`{"url":"`+baseURL+`/ok.json"}`))
		r.ServeHTTP(w, req)
		if w.Code != http.StatusCreated {
			t.Fatalf("expected 201 for valid from-url, got %d: %s", w.Code, w.Body.String())
		}
		var body struct {
			Script Script `json:"script"`
			Saved  bool   `json:"saved"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
			t.Fatalf("failed to decode response: %v", err)
		}
		if !body.Saved || body.Script.Name != "Lantern Watch" {
			t.Fatalf("unexpected response body: %+v", body)
		}
		list, _ := svc.ListForUser(context.Background(), userClaims.UserID)
		foundLantern := false
		for _, item := range list {
			if item.Name == "Lantern Watch" {
				foundLantern = true
				break
			}
		}
		if !foundLantern {
			t.Fatalf("expected Lantern Watch saved in library, got %+v", list)
		}
	}

	// 3. Oversized HTTPS script returns 413.
	{
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/api/scripts/from-url", strings.NewReader(`{"url":"`+baseURL+`/huge.json"}`))
		r.ServeHTTP(w, req)
		if w.Code != http.StatusRequestEntityTooLarge {
			t.Fatalf("expected 413 for oversized remote script, got %d: %s", w.Code, w.Body.String())
		}
	}

	// 4. Non-HTTPS URL returns 400.
	{
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/api/scripts/from-url", strings.NewReader(`{"url":"http://example.com/script.json"}`))
		r.ServeHTTP(w, req)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("expected 400 for http:// URL, got %d: %s", w.Code, w.Body.String())
		}
	}

	// 5. Oversized direct upload returns 413.
	{
		big := bytes.Repeat([]byte("a"), MaxScriptBytes+10)
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/api/scripts/upload", bytes.NewReader(big))
		r.ServeHTTP(w, req)
		if w.Code != http.StatusRequestEntityTooLarge {
			t.Fatalf("expected 413 for oversized upload, got %d: %s", w.Code, w.Body.String())
		}
	}
}
