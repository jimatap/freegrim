package auth

import (
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
)

type StatBucket struct {
	Games   int `json:"games"`
	Wins    int `json:"wins"`
	Losses  int `json:"losses"`
	WinRate int `json:"winRate"`
}

type RoleStat struct {
	RoleID    string `json:"roleId"`
	RoleName  string `json:"roleName"`
	Team      string `json:"team"`
	Alignment string `json:"alignment"`
	Games     int    `json:"games"`
	Wins      int    `json:"wins"`
	Losses    int    `json:"losses"`
	WinRate   int    `json:"winRate"`
}

type PersonalStatsResponse struct {
	Unlocked  bool       `json:"unlocked"`
	Range     string     `json:"range"`
	Overall   StatBucket `json:"overall"`
	Alignment struct {
		Good StatBucket `json:"good"`
		Evil StatBucket `json:"evil"`
	} `json:"alignment"`
	Roles []RoleStat `json:"roles"`
}

// parseStatsRange normalizes the requested timeframe ("today", "7d", "30d", "all")
// and returns the lower-bound timestamp (nil for "all"). tzOffsetMinutes matches
// JavaScript's Date.prototype.getTimezoneOffset() (UTC - local, in minutes).
func parseStatsRange(raw string, tzOffsetMinutes int, now time.Time) (string, *time.Time) {
	if tzOffsetMinutes < -840 || tzOffsetMinutes > 840 {
		tzOffsetMinutes = 0
	}
	utcNow := now.UTC()
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "today":
		loc := time.FixedZone("client", -tzOffsetMinutes*60)
		localNow := utcNow.In(loc)
		startOfDay := time.Date(localNow.Year(), localNow.Month(), localNow.Day(), 0, 0, 0, 0, loc).UTC()
		return "today", &startOfDay
	case "7d":
		since := utcNow.Add(-7 * 24 * time.Hour)
		return "7d", &since
	case "30d":
		since := utcNow.Add(-30 * 24 * time.Hour)
		return "30d", &since
	default:
		return "all", nil
	}
}

type rawStatRow struct {
	RoleID    string
	RoleName  string
	Team      string
	Alignment string
	Won       bool
}

func computeWinRate(wins, games int) int {
	if games <= 0 {
		return 0
	}
	return int(math.Round(float64(wins) * 100.0 / float64(games)))
}

func aggregatePersonalStats(rows []rawStatRow) PersonalStatsResponse {
	var resp PersonalStatsResponse
	resp.Unlocked = true
	resp.Roles = make([]RoleStat, 0)

	roleMap := make(map[string]*RoleStat)
	for _, r := range rows {
		resp.Overall.Games++
		if r.Won {
			resp.Overall.Wins++
		} else {
			resp.Overall.Losses++
		}

		if r.Alignment == "evil" {
			resp.Alignment.Evil.Games++
			if r.Won {
				resp.Alignment.Evil.Wins++
			} else {
				resp.Alignment.Evil.Losses++
			}
		} else {
			resp.Alignment.Good.Games++
			if r.Won {
				resp.Alignment.Good.Wins++
			} else {
				resp.Alignment.Good.Losses++
			}
		}

		key := r.RoleID + "|" + r.Alignment
		rs, ok := roleMap[key]
		if !ok {
			rs = &RoleStat{
				RoleID:    r.RoleID,
				RoleName:  r.RoleName,
				Team:      r.Team,
				Alignment: r.Alignment,
			}
			roleMap[key] = rs
		}
		if rs.RoleName == "" && r.RoleName != "" {
			rs.RoleName = r.RoleName
		}
		rs.Games++
		if r.Won {
			rs.Wins++
		} else {
			rs.Losses++
		}
	}

	resp.Overall.WinRate = computeWinRate(resp.Overall.Wins, resp.Overall.Games)
	resp.Alignment.Good.WinRate = computeWinRate(resp.Alignment.Good.Wins, resp.Alignment.Good.Games)
	resp.Alignment.Evil.WinRate = computeWinRate(resp.Alignment.Evil.Wins, resp.Alignment.Evil.Games)

	for _, rs := range roleMap {
		rs.WinRate = computeWinRate(rs.Wins, rs.Games)
		resp.Roles = append(resp.Roles, *rs)
	}

	sort.Slice(resp.Roles, func(i, j int) bool {
		if resp.Roles[i].Games != resp.Roles[j].Games {
			return resp.Roles[i].Games > resp.Roles[j].Games
		}
		if resp.Roles[i].Wins != resp.Roles[j].Wins {
			return resp.Roles[i].Wins > resp.Roles[j].Wins
		}
		return resp.Roles[i].RoleName < resp.Roles[j].RoleName
	})

	return resp
}

// GetMyStats returns personal win/loss stats by alignment and role for paid supporters.
func (h *Handler) GetMyStats(c *gin.Context) {
	claims := GetClaims(c)
	if claims == nil || claims.IsGuest {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "account sign-in required"})
		return
	}
	tzOffset, _ := strconv.Atoi(strings.TrimSpace(c.Query("tzOffset")))
	rangeKey, since := parseStatsRange(c.Query("range"), tzOffset, time.Now())

	if h.pool == nil {
		c.JSON(http.StatusOK, PersonalStatsResponse{Unlocked: true, Range: rangeKey, Roles: []RoleStat{}})
		return
	}

	var role, patreonTier, gratisTier string
	err := h.pool.QueryRow(c.Request.Context(), `
		SELECT role, COALESCE(patreon_tier, 'none'), COALESCE(gratis_tier, 'none')
		FROM users WHERE id = $1
	`, claims.UserID).Scan(&role, &patreonTier, &gratisTier)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "account not found"})
		return
	}

	_, _, hasPro := EffectiveTierForClaims(claims, role, patreonTier, gratisTier)
	if !hasPro {
		c.JSON(http.StatusOK, PersonalStatsResponse{
			Unlocked: false,
			Range:    rangeKey,
			Roles:    []RoleStat{},
		})
		return
	}

	var dbRows pgx.Rows
	if since != nil {
		dbRows, err = h.pool.Query(c.Request.Context(), `
			SELECT role_id, role_name, team, alignment, won
			FROM player_game_stats
			WHERE user_id = $1 AND recorded_at >= $2
		`, claims.UserID, *since)
	} else {
		dbRows, err = h.pool.Query(c.Request.Context(), `
			SELECT role_id, role_name, team, alignment, won
			FROM player_game_stats
			WHERE user_id = $1
		`, claims.UserID)
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load stats"})
		return
	}
	defer dbRows.Close()

	rows := make([]rawStatRow, 0)
	for dbRows.Next() {
		var r rawStatRow
		if err := dbRows.Scan(&r.RoleID, &r.RoleName, &r.Team, &r.Alignment, &r.Won); err == nil {
			rows = append(rows, r)
		}
	}

	resp := aggregatePersonalStats(rows)
	resp.Range = rangeKey
	c.JSON(http.StatusOK, resp)
}
