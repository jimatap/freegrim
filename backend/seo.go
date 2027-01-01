package main

import (
	"encoding/json"
	"encoding/xml"
	"html"
	"net/http"
	"regexp"
	"strings"

	"freegrim/backend/internal/config"
)

type seoRouteMeta struct {
	StatusCode    int
	CanonicalPath string
	Title         string
	Description   string
	NoIndex       bool
	IncludeJSONLD bool
}

var (
	gameRouteRe   = regexp.MustCompile(`^/game/([A-Za-z0-9]{4,12})$`)
	titleTagRe    = regexp.MustCompile(`(?is)<title>.*?</title>`)
	metaDescRe    = regexp.MustCompile(`(?is)<meta\s+name="description"\s+content="[^"]*"\s*/?>`)
	ogTitleRe     = regexp.MustCompile(`(?is)<meta\s+property="og:title"\s+content="[^"]*"\s*/?>`)
	ogDescRe      = regexp.MustCompile(`(?is)<meta\s+property="og:description"\s+content="[^"]*"\s*/?>`)
	ogURLRe       = regexp.MustCompile(`(?is)<meta\s+property="og:url"\s+content="[^"]*"\s*/?>`)
	twitterTitRe  = regexp.MustCompile(`(?is)<meta\s+name="twitter:title"\s+content="[^"]*"\s*/?>`)
	twitterDescRe = regexp.MustCompile(`(?is)<meta\s+name="twitter:description"\s+content="[^"]*"\s*/?>`)
)

func resolveSEORouteMeta(reqPath, appName string, showHostedPages bool) seoRouteMeta {
	if strings.TrimSpace(appName) == "" {
		appName = "FreeGrim"
	}

	trimmed := strings.TrimRight(reqPath, "/")
	if trimmed == "" {
		trimmed = "/"
	}
	lower := strings.ToLower(trimmed)

	switch {
	case lower == "/":
		return seoRouteMeta{
			StatusCode:    http.StatusOK,
			CanonicalPath: "/",
			Title:         appName + " - Online Social Deduction Tabletop & Virtual Grimoire",
			Description:   "Gather the Circle. Keep Your Secrets. Play online social deduction with a candlelit Town Circle, live Storyteller Grimoire, built-in voice and video, private whispers, and custom scripts.",
			IncludeJSONLD: true,
		}
	case lower == "/join" || lower == "/lobby":
		return seoRouteMeta{
			StatusCode:    http.StatusOK,
			CanonicalPath: "/join",
			Title:         "Join or Host a Table | " + appName,
			Description:   "Create a new candlelit social deduction table or join a live Town Circle by invite code on " + appName + ".",
			IncludeJSONLD: !showHostedPages,
		}
	case lower == "/editor" || lower == "/script-editor":
		return seoRouteMeta{
			StatusCode:    http.StatusOK,
			CanonicalPath: "/editor",
			Title:         "Script Editor & Script Forge | " + appName,
			Description:   "Design custom social deduction scripts, balance roles and night order, import ParlorSpec JSON, and craft new tales for your circle on " + appName + ".",
		}
	case lower == "/building-scripts" || lower == "/scripts-guide":
		return seoRouteMeta{
			StatusCode:    http.StatusOK,
			CanonicalPath: "/building-scripts",
			Title:         "Building Custom Scripts Guide | " + appName,
			Description:   "Learn how to build, import, and share custom ParlorSpec social deduction scripts for " + appName + ".",
		}
	case lower == "/contact" && showHostedPages:
		return seoRouteMeta{
			StatusCode:    http.StatusOK,
			CanonicalPath: "/contact",
			Title:         "Contact | " + appName,
			Description:   "Get in touch with the " + appName + " team for support, feedback, or questions.",
		}
	case (lower == "/privacy" || lower == "/privacy-policy") && showHostedPages:
		return seoRouteMeta{
			StatusCode:    http.StatusOK,
			CanonicalPath: "/privacy",
			Title:         "Privacy Policy | " + appName,
			Description:   "Read the " + appName + " Privacy Policy to learn how account, voice, and table data are handled.",
		}
	case (lower == "/terms" || lower == "/terms-of-service") && showHostedPages:
		return seoRouteMeta{
			StatusCode:    http.StatusOK,
			CanonicalPath: "/terms",
			Title:         "Terms of Service | " + appName,
			Description:   "Read the " + appName + " Terms of Service for hosting and joining social deduction tables.",
		}
	case lower == "/admin" || strings.HasPrefix(lower, "/admin/"):
		return seoRouteMeta{
			StatusCode:    http.StatusOK,
			CanonicalPath: "/admin",
			Title:         "Admin | " + appName,
			Description:   appName + " administration dashboard.",
			NoIndex:       true,
		}
	default:
		if m := gameRouteRe.FindStringSubmatch(trimmed); len(m) == 2 {
			code := strings.ToUpper(m[1])
			return seoRouteMeta{
				StatusCode:  http.StatusOK,
				Title:       "Table " + code + " | " + appName,
				Description: "Join live social deduction table " + code + " on " + appName + ".",
				NoIndex:     true,
			}
		}
		return seoRouteMeta{
			StatusCode:  http.StatusNotFound,
			Title:       "Page Not Found | " + appName,
			Description: "The page you were looking for could not be found on " + appName + ".",
			NoIndex:     true,
		}
	}
}

func buildHomepageJSONLD(appName, origin, description string) string {
	siteURL := origin
	if siteURL != "" && !strings.HasSuffix(siteURL, "/") {
		siteURL += "/"
	}
	graph := map[string]any{
		"@context": "https://schema.org",
		"@graph": []map[string]any{
			{
				"@type": "WebSite",
				"name":  appName,
				"url":   siteURL,
			},
			{
				"@type":               "WebApplication",
				"name":                appName,
				"url":                 siteURL,
				"description":         description,
				"applicationCategory": "GameApplication",
				"operatingSystem":     "Web Browser",
				"offers": map[string]any{
					"@type":         "Offer",
					"price":         "0",
					"priceCurrency": "USD",
				},
			},
		},
	}
	raw, err := json.Marshal(graph)
	if err != nil {
		return ""
	}
	// Prevent any accidental </script> breakout inside an HTML script tag.
	safe := strings.ReplaceAll(string(raw), "</", `<\/`)
	return `<script type="application/ld+json">` + safe + `</script>`
}

func renderIndexHTML(indexBytes []byte, reqPath string, cfg config.Config, umamiWebsiteID, umamiScriptURL string) ([]byte, seoRouteMeta) {
	appName := strings.TrimSpace(cfg.AppName)
	if appName == "" {
		appName = "FreeGrim"
	}
	meta := resolveSEORouteMeta(reqPath, appName, cfg.ShowHostedPages)
	origin := resolvePublicOrigin(cfg.FrontendURL)

	htmlBody := string(indexBytes)
	if appName != "FreeGrim" {
		htmlBody = strings.ReplaceAll(htmlBody, "FreeGrim", html.EscapeString(appName))
	}

	safeTitle := html.EscapeString(meta.Title)
	safeDesc := html.EscapeString(meta.Description)

	htmlBody = titleTagRe.ReplaceAllString(htmlBody, "<title>"+safeTitle+"</title>")
	htmlBody = metaDescRe.ReplaceAllString(htmlBody, `<meta name="description" content="`+safeDesc+`" />`)
	htmlBody = ogTitleRe.ReplaceAllString(htmlBody, `<meta property="og:title" content="`+safeTitle+`" />`)
	htmlBody = ogDescRe.ReplaceAllString(htmlBody, `<meta property="og:description" content="`+safeDesc+`" />`)
	htmlBody = twitterTitRe.ReplaceAllString(htmlBody, `<meta name="twitter:title" content="`+safeTitle+`" />`)
	htmlBody = twitterDescRe.ReplaceAllString(htmlBody, `<meta name="twitter:description" content="`+safeDesc+`" />`)

	if origin != "" {
		safeOrigin := html.EscapeString(origin)
		ogPath := meta.CanonicalPath
		if ogPath == "" {
			ogPath = reqPath
		}
		if !strings.HasPrefix(ogPath, "/") {
			ogPath = "/" + ogPath
		}
		safeOGURL := html.EscapeString(origin + ogPath)
		htmlBody = strings.ReplaceAll(htmlBody, `content="/og-image.jpg"`, `content="`+safeOrigin+`/og-image.jpg"`)
		htmlBody = ogURLRe.ReplaceAllString(htmlBody, `<meta property="og:url" content="`+safeOGURL+`" />`)
	}

	var headInjections []string
	if meta.NoIndex {
		headInjections = append(headInjections, `<meta name="robots" content="noindex, nofollow" />`)
	} else if origin != "" && meta.CanonicalPath != "" {
		canonicalURL := origin + meta.CanonicalPath
		headInjections = append(headInjections, `<link rel="canonical" href="`+html.EscapeString(canonicalURL)+`" />`)
	}

	if meta.IncludeJSONLD && origin != "" {
		if ld := buildHomepageJSONLD(appName, origin, meta.Description); ld != "" {
			headInjections = append(headInjections, ld)
		}
	}

	if umamiWebsiteID != "" && umamiScriptURL != "" {
		tag := `<script defer src="` + html.EscapeString(umamiScriptURL) + `" data-website-id="` + html.EscapeString(umamiWebsiteID) + `"></script>`
		headInjections = append(headInjections, tag)
	}

	if len(headInjections) > 0 {
		htmlBody = strings.Replace(htmlBody, "</head>", "    "+strings.Join(headInjections, "\n    ")+"\n  </head>", 1)
	}

	return []byte(htmlBody), meta
}

func renderRobotsTxt(cfg config.Config) string {
	lines := []string{
		"User-agent: *",
		"Allow: /",
		"Disallow: /api/",
		"Disallow: /ws/",
		"Disallow: /admin",
		"Disallow: /game/",
	}
	if origin := resolvePublicOrigin(cfg.FrontendURL); origin != "" {
		lines = append(lines, "Sitemap: "+origin+"/sitemap.xml")
	}
	return strings.Join(lines, "\n") + "\n"
}

type xmlSitemapURLSet struct {
	XMLName xml.Name        `xml:"urlset"`
	Xmlns   string          `xml:"xmlns,attr"`
	URLs    []xmlSitemapURL `xml:"url"`
}

type xmlSitemapURL struct {
	Loc        string `xml:"loc"`
	ChangeFreq string `xml:"changefreq,omitempty"`
	Priority   string `xml:"priority,omitempty"`
}

func renderSitemapXML(cfg config.Config) ([]byte, error) {
	origin := resolvePublicOrigin(cfg.FrontendURL)
	if origin == "" {
		origin = "http://localhost:5173"
	}
	var urls []xmlSitemapURL
	if cfg.ShowHostedPages {
		urls = []xmlSitemapURL{
			{Loc: origin + "/", ChangeFreq: "weekly", Priority: "1.0"},
			{Loc: origin + "/join", ChangeFreq: "weekly", Priority: "0.8"},
			{Loc: origin + "/editor", ChangeFreq: "weekly", Priority: "0.8"},
			{Loc: origin + "/building-scripts", ChangeFreq: "monthly", Priority: "0.7"},
			{Loc: origin + "/contact", ChangeFreq: "monthly", Priority: "0.5"},
			{Loc: origin + "/privacy", ChangeFreq: "monthly", Priority: "0.3"},
			{Loc: origin + "/terms", ChangeFreq: "monthly", Priority: "0.3"},
		}
	} else {
		urls = []xmlSitemapURL{
			{Loc: origin + "/join", ChangeFreq: "weekly", Priority: "1.0"},
			{Loc: origin + "/editor", ChangeFreq: "weekly", Priority: "0.8"},
			{Loc: origin + "/building-scripts", ChangeFreq: "monthly", Priority: "0.7"},
		}
	}
	doc := xmlSitemapURLSet{
		Xmlns: "http://www.sitemaps.org/schemas/sitemap/0.9",
		URLs:  urls,
	}
	out, err := xml.MarshalIndent(doc, "", "  ")
	if err != nil {
		return nil, err
	}
	return append([]byte(xml.Header), append(out, '\n')...), nil
}

func renderWebManifest(staticManifest []byte, cfg config.Config) []byte {
	appName := strings.TrimSpace(cfg.AppName)
	if appName == "" || appName == "FreeGrim" {
		return staticManifest
	}
	var payload map[string]any
	if err := json.Unmarshal(staticManifest, &payload); err != nil {
		return staticManifest
	}
	payload["name"] = appName
	payload["short_name"] = appName
	out, err := json.MarshalIndent(payload, "", "  ")
	if err != nil {
		return staticManifest
	}
	return append(out, '\n')
}
