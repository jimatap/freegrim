package admin

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"

	"freegrim/backend/internal/config"
	"freegrim/backend/internal/game"
	"freegrim/backend/internal/version"
	"freegrim/backend/internal/voice"
)

type Handler struct {
	pool         *pgxpool.Pool
	hub          *game.Hub
	voiceHandler *voice.Handler
	cfg          config.Config
	startedAt    time.Time
	httpClient   *http.Client
}

func NewHandler(pool *pgxpool.Pool, hub *game.Hub, voiceHandler *voice.Handler, cfg config.Config) *Handler {
	return &Handler{
		pool:         pool,
		hub:          hub,
		voiceHandler: voiceHandler,
		cfg:          cfg,
		startedAt:    time.Now(),
		httpClient:   &http.Client{Timeout: 4 * time.Second},
	}
}

type UserMetrics struct {
	Total         int `json:"total"`
	Admins        int `json:"admins"`
	Verified      int `json:"verified"`
	PatreonLinked int `json:"patreonLinked"`
	Supporters    int `json:"supporters"`
	NewLast24h    int `json:"newLast24h"`
	NewLast7d     int `json:"newLast7d"`
	NewLast30d    int `json:"newLast30d"`
}

type GameMetrics struct {
	TotalCreated    int `json:"totalCreated"`
	CreatedLast24h  int `json:"createdLast24h"`
	CreatedLast7d   int `json:"createdLast7d"`
	CompletedRounds int `json:"completedRounds"`
	StatRecords     int `json:"statRecords"`
	CustomScripts   int `json:"customScripts"`
}

type OpenRouterStats struct {
	Configured     bool     `json:"configured"`
	Model          string   `json:"model,omitempty"`
	Reachable      bool     `json:"reachable"`
	Error          string   `json:"error,omitempty"`
	Label          string   `json:"label,omitempty"`
	Usage          float64  `json:"usage"`
	UsageDaily     float64  `json:"usageDaily"`
	UsageWeekly    float64  `json:"usageWeekly"`
	UsageMonthly   float64  `json:"usageMonthly"`
	Limit          *float64 `json:"limit,omitempty"`
	LimitRemaining *float64 `json:"limitRemaining,omitempty"`
	TotalCredits   *float64 `json:"totalCredits,omitempty"`
	TotalUsage     *float64 `json:"totalUsage,omitempty"`
	IsFreeTier     bool     `json:"isFreeTier"`
}

type DBPoolStats struct {
	TotalConns    int32 `json:"totalConns"`
	AcquiredConns int32 `json:"acquiredConns"`
	IdleConns     int32 `json:"idleConns"`
	MaxConns      int32 `json:"maxConns"`
}

type IntegrationsStatus struct {
	Patreon      bool `json:"patreon"`
	ResendEmail  bool `json:"resendEmail"`
	LiveKit      bool `json:"livekit"`
	OpenRouter   bool `json:"openRouter"`
	GoogleOAuth  bool `json:"googleOAuth"`
	DiscordOAuth bool `json:"discordOAuth"`
	TwitchOAuth  bool `json:"twitchOAuth"`
	AppleOAuth   bool `json:"appleOAuth"`
}

type RuntimeStats struct {
	Version       string             `json:"version"`
	UptimeSeconds int64              `json:"uptimeSeconds"`
	GoVersion     string             `json:"goVersion"`
	Goroutines    int                `json:"goroutines"`
	MemAllocMB    float64            `json:"memAllocMB"`
	DBConnected   bool               `json:"dbConnected"`
	DBPool        *DBPoolStats       `json:"dbPool,omitempty"`
	Integrations  IntegrationsStatus `json:"integrations"`
}

type OverviewResponse struct {
	GeneratedAt string                   `json:"generatedAt"`
	Live        game.HubStatsSnapshot    `json:"live"`
	Users       UserMetrics              `json:"users"`
	Games       GameMetrics              `json:"games"`
	LiveKit     voice.LiveKitAdminStats  `json:"livekit"`
	OpenRouter  OpenRouterStats          `json:"openRouter"`
	Runtime     RuntimeStats             `json:"runtime"`
}

func (h *Handler) Overview(c *gin.Context) {
	ctx := c.Request.Context()

	var (
		liveSnap game.HubStatsSnapshot
		users    UserMetrics
		games    GameMetrics
		lkStats  voice.LiveKitAdminStats
		orStats  OpenRouterStats
	)

	if h.hub != nil {
		liveSnap = h.hub.StatsSnapshot()
	} else {
		liveSnap = game.HubStatsSnapshot{Rooms: make([]game.LiveRoomSummary, 0)}
	}

	var wg sync.WaitGroup
	wg.Add(3)

	go func() {
		defer wg.Done()
		users, games = h.queryDBMetrics(ctx)
	}()

	go func() {
		defer wg.Done()
		if h.voiceHandler != nil {
			lkStats = h.voiceHandler.AdminStats(ctx)
		} else {
			lkStats = voice.LiveKitAdminStats{Rooms: make([]voice.LiveKitRoomStat, 0)}
		}
	}()

	go func() {
		defer wg.Done()
		orStats = h.fetchOpenRouterStats(ctx)
	}()

	wg.Wait()

	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	memMB := math.Round((float64(mem.Alloc)/(1024*1024))*10) / 10

	var dbPool *DBPoolStats
	if h.pool != nil {
		st := h.pool.Stat()
		dbPool = &DBPoolStats{
			TotalConns:    st.TotalConns(),
			AcquiredConns: st.AcquiredConns(),
			IdleConns:     st.IdleConns(),
			MaxConns:      st.MaxConns(),
		}
	}

	resp := OverviewResponse{
		GeneratedAt: time.Now().UTC().Format(time.RFC3339),
		Live:        liveSnap,
		Users:       users,
		Games:       games,
		LiveKit:     lkStats,
		OpenRouter:  orStats,
		Runtime: RuntimeStats{
			Version:       version.Version,
			UptimeSeconds: int64(time.Since(h.startedAt).Seconds()),
			GoVersion:     runtime.Version(),
			Goroutines:    runtime.NumGoroutine(),
			MemAllocMB:    memMB,
			DBConnected:   h.pool != nil,
			DBPool:        dbPool,
			Integrations: IntegrationsStatus{
				Patreon:      h.cfg.PatreonConfigured(),
				ResendEmail:  strings.TrimSpace(h.cfg.ResendAPIKey) != "",
				LiveKit:      h.voiceHandler != nil && h.voiceHandler.Configured(),
				OpenRouter:   strings.TrimSpace(h.cfg.OpenRouterAPIKey) != "",
				GoogleOAuth:  strings.TrimSpace(h.cfg.GoogleClientID) != "" && strings.TrimSpace(h.cfg.GoogleClientSecret) != "",
				DiscordOAuth: strings.TrimSpace(h.cfg.DiscordClientID) != "" && strings.TrimSpace(h.cfg.DiscordClientSecret) != "",
				TwitchOAuth:  strings.TrimSpace(h.cfg.TwitchClientID) != "" && strings.TrimSpace(h.cfg.TwitchClientSecret) != "",
				AppleOAuth:   strings.TrimSpace(h.cfg.AppleClientID) != "" && strings.TrimSpace(h.cfg.AppleTeamID) != "",
			},
		},
	}

	c.JSON(http.StatusOK, resp)
}

func (h *Handler) queryDBMetrics(ctx context.Context) (UserMetrics, GameMetrics) {
	var u UserMetrics
	var g GameMetrics
	if h.pool == nil {
		return u, g
	}
	qCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()

	_ = h.pool.QueryRow(qCtx, `
		SELECT
			COUNT(*)::int,
			COUNT(*) FILTER (WHERE role = 'admin')::int,
			COUNT(*) FILTER (WHERE COALESCE(email_verified, FALSE))::int,
			COUNT(*) FILTER (WHERE patreon_user_id IS NOT NULL)::int,
			COUNT(*) FILTER (
				WHERE COALESCE(patreon_tier, 'none') <> 'none'
				   OR COALESCE(gratis_tier, 'none') <> 'none'
			)::int,
			COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int,
			COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int,
			COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int
		FROM users
	`).Scan(
		&u.Total,
		&u.Admins,
		&u.Verified,
		&u.PatreonLinked,
		&u.Supporters,
		&u.NewLast24h,
		&u.NewLast7d,
		&u.NewLast30d,
	)

	_ = h.pool.QueryRow(qCtx, `
		SELECT
			COUNT(*)::int,
			COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '24 hours')::int,
			COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int
		FROM games
	`).Scan(&g.TotalCreated, &g.CreatedLast24h, &g.CreatedLast7d)

	_ = h.pool.QueryRow(qCtx, `
		SELECT
			COUNT(DISTINCT game_code)::int,
			COUNT(*)::int
		FROM player_game_stats
	`).Scan(&g.CompletedRounds, &g.StatRecords)

	_ = h.pool.QueryRow(qCtx, `SELECT COUNT(*)::int FROM user_scripts`).Scan(&g.CustomScripts)

	return u, g
}

type openRouterKeyPayload struct {
	Data struct {
		Label          string   `json:"label"`
		Usage          float64  `json:"usage"`
		UsageDaily     float64  `json:"usage_daily"`
		UsageWeekly    float64  `json:"usage_weekly"`
		UsageMonthly   float64  `json:"usage_monthly"`
		Limit          *float64 `json:"limit"`
		LimitRemaining *float64 `json:"limit_remaining"`
		IsFreeTier     bool     `json:"is_free_tier"`
	} `json:"data"`
}

type openRouterCreditsPayload struct {
	Data struct {
		TotalCredits float64 `json:"total_credits"`
		TotalUsage   float64 `json:"total_usage"`
	} `json:"data"`
}

func (h *Handler) fetchOpenRouterStats(ctx context.Context) OpenRouterStats {
	apiKey := strings.TrimSpace(h.cfg.OpenRouterAPIKey)
	stats := OpenRouterStats{
		Configured: apiKey != "",
		Model:      strings.TrimSpace(h.cfg.OpenRouterModel),
	}
	if !stats.Configured {
		return stats
	}

	baseURL := strings.TrimRight(strings.TrimSpace(h.cfg.OpenRouterBaseURL), "/")
	if baseURL == "" {
		baseURL = "https://openrouter.ai/api/v1"
	}

	reqCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()

	// Fetch key-level usage and limits from GET /key
	keyReq, err := http.NewRequestWithContext(reqCtx, http.MethodGet, baseURL+"/key", nil)
	if err != nil {
		stats.Error = err.Error()
		return stats
	}
	keyReq.Header.Set("Authorization", "Bearer "+apiKey)
	keyResp, err := h.httpClient.Do(keyReq)
	if err != nil {
		stats.Error = err.Error()
		return stats
	}
	defer keyResp.Body.Close()

	keyBody, _ := io.ReadAll(io.LimitReader(keyResp.Body, 1<<18))
	if keyResp.StatusCode != http.StatusOK {
		stats.Error = fmt.Sprintf("OpenRouter /key returned HTTP %d", keyResp.StatusCode)
		return stats
	}

	var parsed openRouterKeyPayload
	if err := json.Unmarshal(keyBody, &parsed); err != nil {
		stats.Error = "failed to parse OpenRouter /key response"
		return stats
	}

	stats.Reachable = true
	stats.Label = parsed.Data.Label
	stats.Usage = parsed.Data.Usage
	stats.UsageDaily = parsed.Data.UsageDaily
	stats.UsageWeekly = parsed.Data.UsageWeekly
	stats.UsageMonthly = parsed.Data.UsageMonthly
	stats.Limit = parsed.Data.Limit
	stats.LimitRemaining = parsed.Data.LimitRemaining
	stats.IsFreeTier = parsed.Data.IsFreeTier

	// Best-effort fetch of account-level credits from GET /credits
	credReq, err := http.NewRequestWithContext(reqCtx, http.MethodGet, baseURL+"/credits", nil)
	if err == nil {
		credReq.Header.Set("Authorization", "Bearer "+apiKey)
		if credResp, err := h.httpClient.Do(credReq); err == nil {
			defer credResp.Body.Close()
			if credResp.StatusCode == http.StatusOK {
				credBody, _ := io.ReadAll(io.LimitReader(credResp.Body, 1<<18))
				var cp openRouterCreditsPayload
				if err := json.Unmarshal(credBody, &cp); err == nil {
					tc := cp.Data.TotalCredits
					tu := cp.Data.TotalUsage
					stats.TotalCredits = &tc
					stats.TotalUsage = &tu
				}
			}
		}
	}

	return stats
}
