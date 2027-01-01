package main

import (
	"context"
	"errors"
	"log"
	"mime"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"

	"freegrim/backend/internal/admin"
	"freegrim/backend/internal/auth"
	"freegrim/backend/internal/config"
	"freegrim/backend/internal/db"
	"freegrim/backend/internal/game"
	"freegrim/backend/internal/middleware"
	"freegrim/backend/internal/scripts"
	"freegrim/backend/internal/version"
	"freegrim/backend/internal/voice"
)

func main() {
	// Ensure media and PWA MIME types resolve even in minimal container images without /etc/mime.types.
	_ = mime.AddExtensionType(".mp3", "audio/mpeg")
	_ = mime.AddExtensionType(".ogg", "audio/ogg")
	_ = mime.AddExtensionType(".wav", "audio/wav")
	_ = mime.AddExtensionType(".m4a", "audio/mp4")
	_ = mime.AddExtensionType(".ico", "image/x-icon")
	_ = mime.AddExtensionType(".webmanifest", "application/manifest+json")
	_ = mime.AddExtensionType(".txt", "text/plain; charset=utf-8")

	cfg := config.Load()
	ephemeralSecret, err := cfg.ValidateOrInitJWTSecret()
	if err != nil {
		log.Fatalf("[security] %v", err)
	}
	if ephemeralSecret {
		log.Println("[security] JWT_SECRET not set; generated an ephemeral dev secret for this process")
	}
	auth.SetSelfHostedUnlockAll(!cfg.PatreonConfigured())

	bgCtx, bgCancel := context.WithCancel(context.Background())
	defer bgCancel()

	var pool *pgxpool.Pool
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	p, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Printf("[warn] postgres unavailable (%v) - running in memory-only mode until database is ready", err)
	} else {
		if err := db.Migrate(ctx, p); err != nil {
			log.Printf("[warn] failed to run migrations: %v", err)
		} else {
			log.Println("[db] connected and migrated PostgreSQL successfully")
		}
		pool = p
		defer pool.Close()
	}

	if pool != nil {
		auth.EnsureBootstrapAdmin(ctx, pool, cfg.AdminEmail, cfg.AdminPassword, cfg.AdminName)
	}

	scriptSvc := scripts.NewService(pool)
	hub := game.NewHub(pool, scriptSvc)
	hub.StartEvictionLoop(bgCtx, 5*time.Minute, 30*time.Minute)
	hub.StartVoiceIdleLoop(bgCtx, 30*time.Second, 25*time.Minute, 30*time.Minute)

	authHandler := auth.NewHandler(pool, cfg.JWTSecret, auth.PatreonConfig{
		AppName:           cfg.AppName,
		ClientID:          cfg.PatreonClientID,
		ClientSecret:      cfg.PatreonClientSecret,
		RedirectURI:       cfg.PatreonRedirectURI,
		WebhookSecret:     cfg.PatreonWebhookSecret,
		StorytellerTierID: cfg.PatreonStorytellerTierID,
		ProTierID:         cfg.PatreonProTierID,
		CampaignURL:       cfg.PatreonCampaignURL,
		FrontendURL:       cfg.FrontendURL,
		MockBaseURL:       cfg.OAuthMockBaseURL,
	}, auth.EmailConfig{
		AppName:      cfg.AppName,
		ResendAPIKey: cfg.ResendAPIKey,
		FromEmail:    cfg.ResendFromEmail,
		FrontendURL:  cfg.FrontendURL,
	}, auth.OAuthConfig{
		AppName:             cfg.AppName,
		FrontendURL:         cfg.FrontendURL,
		GoogleClientID:      cfg.GoogleClientID,
		GoogleClientSecret:  cfg.GoogleClientSecret,
		GoogleRedirectURI:   cfg.GoogleRedirectURI,
		DiscordClientID:     cfg.DiscordClientID,
		DiscordClientSecret: cfg.DiscordClientSecret,
		DiscordRedirectURI:  cfg.DiscordRedirectURI,
		TwitchClientID:      cfg.TwitchClientID,
		TwitchClientSecret:  cfg.TwitchClientSecret,
		TwitchRedirectURI:   cfg.TwitchRedirectURI,
		AppleClientID:       cfg.AppleClientID,
		AppleTeamID:         cfg.AppleTeamID,
		AppleKeyID:          cfg.AppleKeyID,
		ApplePrivateKey:     cfg.ApplePrivateKey,
		AppleRedirectURI:    cfg.AppleRedirectURI,
		MockBaseURL:         cfg.OAuthMockBaseURL,
	})
	authHandler.SetProfileUpdateHook(hub.ApplyUserProfileUpdate)
	scriptHandler := scripts.NewHandler(scriptSvc, scripts.ScriptForgeConfig{
		APIKey:       cfg.OpenRouterAPIKey,
		Model:        cfg.OpenRouterModel,
		BaseURL:      cfg.OpenRouterBaseURL,
		FrontendURL:  cfg.FrontendURL,
		ProviderOnly: cfg.OpenRouterProviderOnly,
	})
	allowedOrigins := buildAllowedOrigins(cfg)
	gameHandler := game.NewHandler(hub, allowedOrigins)
	voiceHandler := voice.NewHandler(cfg.LiveKitURL, cfg.LiveKitAPIKey, cfg.LiveKitAPISecret)
	voiceHandler.ConfigureCloudflare(voice.CloudflareConfig{
		AppID:     cfg.CFRealtimeAppID,
		APIToken:  cfg.CFRealtimeAPIToken,
		TurnKeyID: cfg.CFTurnKeyID,
		TurnToken: cfg.CFTurnAPIToken,
	})
	voiceHandler.SetCFUpdateNotifier(hub.BroadcastCFVoiceUpdate)
	voiceHandler.SetAccessChecker(func(reqCtx context.Context, gameCode, identity, subroom string) voice.RoomAccess {
		res := hub.CheckVoiceAccess(reqCtx, gameCode, identity, subroom)
		return voice.RoomAccess{
			RoomExists:          res.RoomExists,
			Member:              res.Member,
			Banned:              res.Banned,
			IsStoryteller:       res.IsStoryteller,
			IsSpectator:         res.IsSpectator,
			CanSeeGrim:          res.CanSeeGrim,
			WhisperCurfewActive: res.WhisperCurfewActive,
			CanJoinSubroom:      res.CanJoinSubroom,
		}
	})
	hub.SetVoiceKickHook(voiceHandler.KickParticipant)
	hub.SetVoiceDisconnectRoomHook(voiceHandler.DisconnectRoom)
	adminHandler := admin.NewHandler(pool, hub, voiceHandler, cfg)

	umamiScriptURL := ""
	umamiWebsiteID := ""
	if cfg.UmamiConfigured() {
		umamiScriptURL = strings.TrimSpace(cfg.UmamiScriptURL)
		umamiWebsiteID = strings.TrimSpace(cfg.UmamiWebsiteID)
	}

	r := gin.Default()
	r.Use(middleware.SecurityHeaders(middleware.SecurityHeadersConfig{
		LiveKitURL:     cfg.LiveKitURL,
		ContactFormURL: cfg.ContactFormURL,
		UmamiScriptURL: umamiScriptURL,
	}))
	corsMiddleware := cors.New(cors.Config{
		AllowOrigins:     allowedOrigins,
		AllowMethods:     []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Authorization"},
		ExposeHeaders:    []string{"Content-Length"},
		AllowCredentials: true,
		MaxAge:           12 * time.Hour,
	})
	r.Use(func(c *gin.Context) {
		// Apple Sign-In delivers its callback via cross-origin form_post (Origin: https://appleid.apple.com).
		// Skip CORS origin blocking on OAuth callback POSTs so Apple's form submission isn't rejected with 403.
		if c.Request.Method == http.MethodPost &&
			strings.HasPrefix(c.Request.URL.Path, "/api/auth/oauth/") &&
			strings.HasSuffix(c.Request.URL.Path, "/callback") {
			c.Next()
			return
		}
		corsMiddleware(c)
	})
	r.Use(auth.OptionalAuth(cfg.JWTSecret))

	r.GET("/api/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"status":     "ok",
			"version":    version.Version,
			"database":   pool != nil,
			"livekit":    voiceHandler.LiveKitConfigured(),
			"cloudflare": voiceHandler.CloudflareConfigured(),
		})
	})

	r.GET("/api/config", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"appName":               cfg.AppName,
			"baseProjectName":       "FreeGrim",
			"sourceUrl":             cfg.SourceURL,
			"copyrightHolder":       "Artist Point LLC",
			"license":               "AGPL-3.0",
			"version":               version.Version,
			"patreonEnabled":        cfg.PatreonConfigured(),
			"patreonCampaignUrl":    cfg.PatreonCampaignURL,
			"showHostedPages":       cfg.ShowHostedPages,
			"contactFormUrl":        cfg.ContactFormURL,
			"umamiWebsiteId":        umamiWebsiteID,
			"umamiScriptUrl":        umamiScriptURL,
			"selfHostedAllUnlocked": !cfg.PatreonConfigured(),
			"voiceConfigured":       voiceHandler.AnyConfigured(),
			"voiceProviders": gin.H{
				"livekit":    voiceHandler.LiveKitConfigured(),
				"cloudflare": voiceHandler.CloudflareConfigured(),
			},
		})
	})

	loginRL := middleware.NewRateLimiter(bgCtx, 30, time.Minute)
	registerRL := middleware.NewRateLimiter(bgCtx, 20, 10*time.Minute)
	guestRL := middleware.NewRateLimiter(bgCtx, 60, time.Minute)
	magicReqRL := middleware.NewRateLimiter(bgCtx, 5, 10*time.Minute)
	tokenRedeemRL := middleware.NewRateLimiter(bgCtx, 20, 10*time.Minute)
	scriptURLRL := middleware.NewRateLimiter(bgCtx, 20, 5*time.Minute)
	scriptUploadRL := middleware.NewRateLimiter(bgCtx, 40, 5*time.Minute)
	avatarUploadRL := middleware.NewRateLimiter(bgCtx, 20, 5*time.Minute)

	api := r.Group("/api")
	{
		api.GET("/avatars/:id", authHandler.ServeAvatar)

		authGroup := api.Group("/auth")
		{
			authGroup.POST("/register", registerRL.Middleware(), authHandler.Register)
			authGroup.POST("/login", loginRL.Middleware(), authHandler.Login)
			authGroup.POST("/guest", guestRL.Middleware(), authHandler.Guest)
			authGroup.GET("/me", auth.RequireAuth(cfg.JWTSecret), authHandler.Me)
			authGroup.PATCH("/me", auth.RequireAccount(cfg.JWTSecret), authHandler.UpdateProfile)
			authGroup.POST("/me/avatar", avatarUploadRL.Middleware(), auth.RequireAccount(cfg.JWTSecret), authHandler.UploadAvatar)
			authGroup.GET("/me/stats", auth.RequireAccount(cfg.JWTSecret), authHandler.GetMyStats)
			authGroup.POST("/view-as", auth.RequireAuth(cfg.JWTSecret), authHandler.SetViewAs)
			authGroup.POST("/verify-email", tokenRedeemRL.Middleware(), authHandler.VerifyEmail)
			authGroup.POST("/resend-verification", magicReqRL.Middleware(), auth.RequireAccount(cfg.JWTSecret), authHandler.ResendVerification)
			authGroup.GET("/invite/:token", tokenRedeemRL.Middleware(), authHandler.GetInviteInfo)
			authGroup.POST("/accept-invite", tokenRedeemRL.Middleware(), authHandler.AcceptInvite)

			authGroup.GET("/providers", authHandler.AuthProviders)
			authGroup.GET("/oauth/:provider/start", authHandler.OAuthStart)
			authGroup.GET("/oauth/:provider/callback", authHandler.OAuthCallback)
			authGroup.POST("/oauth/:provider/callback", authHandler.OAuthCallback)
			authGroup.POST("/oauth/complete", registerRL.Middleware(), authHandler.CompleteOAuthSignup)

			authGroup.POST("/magic-link/request", magicReqRL.Middleware(), authHandler.RequestMagicLink)
			authGroup.POST("/magic-link/verify", tokenRedeemRL.Middleware(), authHandler.VerifyMagicLink)

			authGroup.GET("/patreon/info", authHandler.PatreonInfo)
			authGroup.GET("/patreon/link", auth.RequireAccount(cfg.JWTSecret), authHandler.PatreonLinkURL)
			authGroup.GET("/patreon/callback", authHandler.PatreonCallback)
			authGroup.POST("/patreon/refresh", auth.RequireAccount(cfg.JWTSecret), authHandler.PatreonRefresh)
			authGroup.POST("/patreon/unlink", auth.RequireAccount(cfg.JWTSecret), authHandler.PatreonUnlink)
		}

		api.POST("/webhooks/patreon", authHandler.PatreonWebhook)

		api.GET("/scripts", scriptHandler.List)
		api.GET("/scripts/forge-status", scriptHandler.ScriptForgeStatus)
		api.POST("/scripts/forge-chat", scriptHandler.ScriptForgeChat)
		api.POST("/scripts/forge-import", scriptHandler.ScriptForgeImport)
		api.GET("/scripts/:id", scriptHandler.Get)
		api.POST("/scripts/upload", scriptUploadRL.Middleware(), scriptHandler.Upload)
		api.POST("/scripts/from-url", scriptURLRL.Middleware(), scriptHandler.LoadFromURL)
		api.DELETE("/scripts/:id", scriptHandler.Delete)

		api.GET("/custom-characters", scriptHandler.ListCustomCharacters)
		api.POST("/custom-characters", scriptHandler.SaveCustomCharacter)
		api.DELETE("/custom-characters/:id", scriptHandler.DeleteCustomCharacter)

		adminGroup := api.Group("/admin", auth.RequireAdmin(cfg.JWTSecret, pool))
		{
			adminGroup.GET("/overview", adminHandler.Overview)
			adminGroup.GET("/users", authHandler.AdminListUsers)
			adminGroup.POST("/users", authHandler.AdminCreateUser)
			adminGroup.POST("/users/:id/resend-invite", authHandler.AdminResendInvite)
			adminGroup.PATCH("/users/:id", authHandler.AdminUpdateUser)
			adminGroup.DELETE("/users/:id", authHandler.AdminDeleteUser)
		}

		api.POST("/games", gameHandler.Create)
		api.GET("/games/:code", gameHandler.Get)
		api.POST("/voice/token", voiceHandler.Token)
		api.POST("/voice/cf/session", voiceHandler.CFSession)
		api.GET("/voice/cf/peers", voiceHandler.CFPeers)
		api.POST("/voice/cf/tracks/push", voiceHandler.CFTracksPush)
		api.POST("/voice/cf/tracks/pull", voiceHandler.CFTracksPull)
		api.PUT("/voice/cf/renegotiate", voiceHandler.CFRenegotiate)
		api.POST("/voice/cf/tracks/close", voiceHandler.CFTracksClose)
		api.POST("/voice/cf/state", voiceHandler.CFState)
		api.POST("/voice/cf/leave", voiceHandler.CFLeave)
	}

	r.GET("/ws/games/:code", gameHandler.ServeWS)

	r.GET("/robots.txt", func(c *gin.Context) {
		c.Header("Cache-Control", "no-cache")
		c.Data(http.StatusOK, "text/plain; charset=utf-8", []byte(renderRobotsTxt(cfg)))
	})

	r.GET("/sitemap.xml", func(c *gin.Context) {
		xmlBytes, err := renderSitemapXML(cfg)
		if err != nil {
			c.Status(http.StatusInternalServerError)
			return
		}
		c.Header("Cache-Control", "no-cache")
		c.Data(http.StatusOK, "application/xml; charset=utf-8", xmlBytes)
	})

	if cfg.StaticDir != "" {
		if info, err := os.Stat(cfg.StaticDir); err == nil && info.IsDir() {
			absStatic, _ := filepath.Abs(cfg.StaticDir)
			indexPath := filepath.Join(absStatic, "index.html")
			manifestPath := filepath.Join(absStatic, "site.webmanifest")

			r.GET("/site.webmanifest", func(c *gin.Context) {
				c.Header("Cache-Control", "no-cache")
				raw, err := os.ReadFile(manifestPath)
				if err != nil {
					c.Status(http.StatusNotFound)
					return
				}
				c.Data(http.StatusOK, "application/manifest+json; charset=utf-8", renderWebManifest(raw, cfg))
			})

			serveIndex := func(c *gin.Context) {
				c.Header("Cache-Control", "no-cache")
				indexBytes, err := os.ReadFile(indexPath)
				if err != nil || len(indexBytes) == 0 {
					c.File(indexPath)
					return
				}
				rendered, meta := renderIndexHTML(indexBytes, c.Request.URL.Path, cfg, umamiWebsiteID, umamiScriptURL)
				if meta.NoIndex {
					c.Header("X-Robots-Tag", "noindex, nofollow")
				}
				c.Data(meta.StatusCode, "text/html; charset=utf-8", rendered)
			}

			r.NoRoute(func(c *gin.Context) {
				reqPath := c.Request.URL.Path
				if strings.HasPrefix(reqPath, "/api/") || strings.HasPrefix(reqPath, "/ws/") {
					c.JSON(http.StatusNotFound, gin.H{"error": "not found"})
					return
				}
				if !cfg.ShowHostedPages && reqPath == "/" {
					target := "/join"
					if c.Request.URL.RawQuery != "" {
						target += "?" + c.Request.URL.RawQuery
					}
					c.Redirect(http.StatusFound, target)
					return
				}
				if reqPath != "/" {
					cleaned := filepath.Clean(strings.TrimPrefix(reqPath, "/"))
					candidate := filepath.Join(absStatic, cleaned)
					if strings.HasPrefix(candidate, absStatic+string(filepath.Separator)) {
						if fi, err := os.Stat(candidate); err == nil && !fi.IsDir() {
							if !strings.HasPrefix(reqPath, "/assets/") {
								c.Header("Cache-Control", "no-cache")
							}
							c.File(candidate)
							return
						}
					}
					// Never serve index.html for missing hashed JS/CSS assets (causes MIME-type blank screens).
					if strings.HasPrefix(reqPath, "/assets/") {
						c.Status(http.StatusNotFound)
						return
					}
				}
				serveIndex(c)
			})
			log.Printf("[grimcircle] serving static frontend from %s", absStatic)
		}
	}

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           r,
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	go func() {
		log.Printf("[grimcircle] listening on :%s (db=%v)", cfg.Port, pool != nil)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server failed: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	bgCancel()
	log.Println("[grimcircle] shutting down - flushing active games to PostgreSQL...")
	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutdownCancel()
	hub.FlushAll(shutdownCtx)
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("[warn] graceful shutdown error: %v", err)
	}
	log.Println("[grimcircle] shutdown complete")
}

// buildAllowedOrigins constructs the CORS and WebSocket origin allowlist.
// Localhost dev origins are only added outside production mode.
func buildAllowedOrigins(cfg config.Config) []string {
	seen := make(map[string]bool)
	var origins []string
	add := func(raw string) {
		u, err := url.Parse(strings.TrimSpace(raw))
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
			return
		}
		orig := strings.ToLower(u.Scheme) + "://" + strings.ToLower(u.Host)
		if !seen[orig] {
			seen[orig] = true
			origins = append(origins, orig)
		}
	}
	add(cfg.CORSOrigin)
	add(cfg.FrontendURL)
	if !cfg.IsProduction() {
		add("http://localhost:5173")
		add("http://127.0.0.1:5173")
	}
	return origins
}

// resolvePublicOrigin returns the validated configured public scheme+host (without trailing slash)
// for absolute Open Graph URLs, avoiding untrusted Host / X-Forwarded-Proto header injection.
func resolvePublicOrigin(configuredFrontendURL string) string {
	u, err := url.Parse(strings.TrimSpace(configuredFrontendURL))
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return ""
	}
	return strings.ToLower(u.Scheme) + "://" + u.Host
}
