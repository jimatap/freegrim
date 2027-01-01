package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"freegrim/backend/internal/config"
)

const sampleIndexHTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>FreeGrim - Online Social Deduction Tabletop &amp; Virtual Grimoire</title>
    <meta name="description" content="Default description." />
    <meta name="apple-mobile-web-app-title" content="FreeGrim" />
    <meta name="application-name" content="FreeGrim" />
    <meta property="og:site_name" content="FreeGrim" />
    <meta property="og:title" content="FreeGrim" />
    <meta property="og:description" content="Default og description." />
    <meta property="og:url" content="/" />
    <meta property="og:image" content="/og-image.jpg" />
    <meta name="twitter:title" content="FreeGrim" />
    <meta name="twitter:description" content="Default twitter description." />
    <meta name="twitter:image" content="/og-image.jpg" />
  </head>
  <body><div id="root"></div></body>
</html>`

func TestResolveSEORouteMeta(t *testing.T) {
	tests := []struct {
		path            string
		showHostedPages bool
		wantStatus      int
		wantCanonical   string
		wantNoIndex     bool
		wantJSONLD      bool
		wantTitleSubstr string
	}{
		{"/", true, http.StatusOK, "/", false, true, "GrimCircle - Online Social Deduction Tabletop"},
		{"/join", true, http.StatusOK, "/join", false, false, "Join or Host a Table | GrimCircle"},
		{"/join", false, http.StatusOK, "/join", false, true, "Join or Host a Table | GrimCircle"},
		{"/lobby", true, http.StatusOK, "/join", false, false, "Join or Host a Table | GrimCircle"},
		{"/editor", true, http.StatusOK, "/editor", false, false, "Script Editor & Script Forge | GrimCircle"},
		{"/script-editor/", true, http.StatusOK, "/editor", false, false, "Script Editor & Script Forge | GrimCircle"},
		{"/building-scripts", true, http.StatusOK, "/building-scripts", false, false, "Building Custom Scripts Guide | GrimCircle"},
		{"/scripts-guide", true, http.StatusOK, "/building-scripts", false, false, "Building Custom Scripts Guide | GrimCircle"},
		{"/contact", true, http.StatusOK, "/contact", false, false, "Contact | GrimCircle"},
		{"/contact", false, http.StatusNotFound, "", true, false, "Page Not Found | GrimCircle"},
		{"/privacy", true, http.StatusOK, "/privacy", false, false, "Privacy Policy | GrimCircle"},
		{"/privacy-policy", true, http.StatusOK, "/privacy", false, false, "Privacy Policy | GrimCircle"},
		{"/privacy", false, http.StatusNotFound, "", true, false, "Page Not Found | GrimCircle"},
		{"/terms", true, http.StatusOK, "/terms", false, false, "Terms of Service | GrimCircle"},
		{"/terms-of-service", true, http.StatusOK, "/terms", false, false, "Terms of Service | GrimCircle"},
		{"/admin", true, http.StatusOK, "/admin", true, false, "Admin | GrimCircle"},
		{"/game/abc123", true, http.StatusOK, "", true, false, "Table ABC123 | GrimCircle"},
		{"/does-not-exist", true, http.StatusNotFound, "", true, false, "Page Not Found | GrimCircle"},
		{"/game/not-a-valid-room-code-at-all", true, http.StatusNotFound, "", true, false, "Page Not Found | GrimCircle"},
	}

	for _, tc := range tests {
		meta := resolveSEORouteMeta(tc.path, "GrimCircle", tc.showHostedPages)
		if meta.StatusCode != tc.wantStatus {
			t.Errorf("path=%q hosted=%v: status=%d, want %d", tc.path, tc.showHostedPages, meta.StatusCode, tc.wantStatus)
		}
		if meta.CanonicalPath != tc.wantCanonical {
			t.Errorf("path=%q: canonical=%q, want %q", tc.path, meta.CanonicalPath, tc.wantCanonical)
		}
		if meta.NoIndex != tc.wantNoIndex {
			t.Errorf("path=%q: noindex=%v, want %v", tc.path, meta.NoIndex, tc.wantNoIndex)
		}
		if meta.IncludeJSONLD != tc.wantJSONLD {
			t.Errorf("path=%q: jsonld=%v, want %v", tc.path, meta.IncludeJSONLD, tc.wantJSONLD)
		}
		if !strings.Contains(meta.Title, tc.wantTitleSubstr) {
			t.Errorf("path=%q: title=%q, want substring %q", tc.path, meta.Title, tc.wantTitleSubstr)
		}
	}
}

func TestRenderIndexHTMLHomepage(t *testing.T) {
	cfg := config.Config{
		AppName:         "GrimCircle",
		FrontendURL:     "https://grimcircle.com",
		ShowHostedPages: true,
	}
	outBytes, meta := renderIndexHTML([]byte(sampleIndexHTML), "/", cfg, "", "")
	out := string(outBytes)

	if meta.StatusCode != http.StatusOK {
		t.Fatalf("status=%d, want 200", meta.StatusCode)
	}
	if strings.Contains(out, "FreeGrim") {
		t.Errorf("expected all FreeGrim references to be replaced with GrimCircle, got:\n%s", out)
	}
	if !strings.Contains(out, `<meta property="og:site_name" content="GrimCircle" />`) {
		t.Errorf("missing GrimCircle og:site_name")
	}
	if !strings.Contains(out, `<link rel="canonical" href="https://grimcircle.com/" />`) {
		t.Errorf("missing canonical link for homepage")
	}
	if !strings.Contains(out, `content="https://grimcircle.com/og-image.jpg"`) {
		t.Errorf("expected absolute og:image URL")
	}
	if !strings.Contains(out, `<script type="application/ld+json">`) || !strings.Contains(out, `"@type":"WebSite"`) || !strings.Contains(out, `"name":"GrimCircle"`) {
		t.Errorf("missing WebSite JSON-LD structured data")
	}
	if strings.Contains(out, `name="robots"`) {
		t.Errorf("homepage should not have noindex robots tag")
	}
}

func TestRenderIndexHTMLNotFound(t *testing.T) {
	cfg := config.Config{
		AppName:         "GrimCircle",
		FrontendURL:     "https://grimcircle.com",
		ShowHostedPages: true,
	}
	outBytes, meta := renderIndexHTML([]byte(sampleIndexHTML), "/missing-page", cfg, "", "")
	out := string(outBytes)

	if meta.StatusCode != http.StatusNotFound {
		t.Fatalf("status=%d, want 404", meta.StatusCode)
	}
	if !strings.Contains(out, `<title>Page Not Found | GrimCircle</title>`) {
		t.Errorf("unexpected 404 title: %s", out)
	}
	if !strings.Contains(out, `<meta name="robots" content="noindex, nofollow" />`) {
		t.Errorf("expected noindex meta tag on 404")
	}
	if strings.Contains(out, `rel="canonical"`) {
		t.Errorf("404 should not emit a canonical link")
	}
}

func TestRenderSitemapAndRobotsAndManifest(t *testing.T) {
	cfg := config.Config{
		AppName:         "GrimCircle",
		FrontendURL:     "https://grimcircle.com",
		ShowHostedPages: true,
	}

	robots := renderRobotsTxt(cfg)
	if !strings.Contains(robots, "Disallow: /game/") {
		t.Errorf("robots.txt missing Disallow: /game/")
	}
	if !strings.Contains(robots, "Sitemap: https://grimcircle.com/sitemap.xml") {
		t.Errorf("robots.txt missing Sitemap directive")
	}

	sitemapBytes, err := renderSitemapXML(cfg)
	if err != nil {
		t.Fatalf("renderSitemapXML failed: %v", err)
	}
	sitemap := string(sitemapBytes)
	for _, want := range []string{
		"<loc>https://grimcircle.com/</loc>",
		"<loc>https://grimcircle.com/join</loc>",
		"<loc>https://grimcircle.com/editor</loc>",
		"<loc>https://grimcircle.com/building-scripts</loc>",
		"<loc>https://grimcircle.com/contact</loc>",
		"<loc>https://grimcircle.com/privacy</loc>",
		"<loc>https://grimcircle.com/terms</loc>",
	} {
		if !strings.Contains(sitemap, want) {
			t.Errorf("sitemap missing %s", want)
		}
	}

	selfHostedCfg := config.Config{
		AppName:         "FreeGrim",
		FrontendURL:     "https://example.org",
		ShowHostedPages: false,
	}
	shSitemapBytes, err := renderSitemapXML(selfHostedCfg)
	if err != nil {
		t.Fatalf("renderSitemapXML self-hosted failed: %v", err)
	}
	shSitemap := string(shSitemapBytes)
	if strings.Contains(shSitemap, "<loc>https://example.org/</loc>") {
		t.Errorf("self-hosted sitemap should omit / since it redirects to /join")
	}
	if !strings.Contains(shSitemap, "<loc>https://example.org/join</loc>") {
		t.Errorf("self-hosted sitemap should include /join")
	}
	if strings.Contains(shSitemap, "/privacy") || strings.Contains(shSitemap, "/contact") {
		t.Errorf("self-hosted sitemap should not include hosted-only pages")
	}

	staticManifest := []byte(`{"name":"FreeGrim","short_name":"FreeGrim","start_url":"/"}`)
	rewritten := renderWebManifest(staticManifest, cfg)
	var parsed map[string]any
	if err := json.Unmarshal(rewritten, &parsed); err != nil {
		t.Fatalf("rewritten manifest invalid JSON: %v", err)
	}
	if parsed["name"] != "GrimCircle" || parsed["short_name"] != "GrimCircle" {
		t.Errorf("manifest name/short_name not rewritten: %+v", parsed)
	}
}
