package scripts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"freegrim/backend/internal/auth"
)

const MaxScriptsPerUser = 200

var ErrScriptLimitReached = errors.New("script library limit reached (maximum 200 saved scripts per account)")

type Service struct {
	pool        *pgxpool.Pool
	mu          sync.RWMutex
	mem         map[string]map[string]Script // fallback when PostgreSQL is unavailable: userID -> scriptID -> Script
	seededUsers map[string]bool              // fallback starter-script tracking when PostgreSQL is unavailable
	customChars map[string]map[string]Role   // fallback when PostgreSQL is unavailable: userID -> roleID -> Role
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{
		pool:        pool,
		mem:         make(map[string]map[string]Script),
		seededUsers: make(map[string]bool),
		customChars: make(map[string]map[string]Role),
	}
}

func EmptyScript() Script {
	return Script{
		ID:          "",
		Name:        "No Script Loaded",
		Description: "Upload or select a script from the Script menu.",
		AccentColor: "#8a2323",
		Roles:       []Role{},
	}
}

// ParseScript parses and validates either a ParlorSpec v0.2 JSON object
// or a legacy flat GrimCircle script JSON object (via the removable legacy shim).
func ParseScript(raw []byte) (Script, error) {
	if len(raw) > MaxScriptBytes {
		return Script{}, ErrScriptTooLarge
	}
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return Script{}, errors.New("script JSON is empty")
	}
	if trimmed[0] != '{' {
		return Script{}, errors.New("script must be a valid JSON object")
	}

	var (
		sc  Script
		err error
	)
	if isParlorSpecPayload(trimmed) {
		sc, err = parseParlorSpec(trimmed)
	} else {
		sc, err = parseLegacyScript(trimmed)
	}
	if err != nil {
		return Script{}, err
	}

	sc.Name = strings.TrimSpace(sc.Name)
	if sc.Name == "" {
		return Script{}, errors.New("script JSON must include a non-empty \"name\"")
	}
	if len(sc.Roles) == 0 {
		return Script{}, errors.New("script JSON must include at least one role in \"roles\"")
	}
	if strings.TrimSpace(sc.ID) == "" {
		sc.ID = "script-" + uuid.NewString()[:8]
	}
	if strings.TrimSpace(sc.AccentColor) == "" {
		sc.AccentColor = "#8a2323"
	}
	if sc.VotingRule != "" && !isValidVotingRule(sc.VotingRule) {
		sc.VotingRule = ""
	}
	for i := range sc.Roles {
		if strings.TrimSpace(sc.Roles[i].ID) == "" {
			sc.Roles[i].ID = fmt.Sprintf("role-%d", i+1)
		}
		if sc.Roles[i].Reminders == nil {
			sc.Roles[i].Reminders = []string{}
		}
	}
	return sc, nil
}

// EnsureStarterScript seeds the default Midnight Vigil script once for a user
// so every player has a playable script without uploading JSON first. Because
// seeding is tracked per user, deleting Midnight Vigil keeps it removed.
func (s *Service) EnsureStarterScript(ctx context.Context, userID string) {
	if strings.TrimSpace(userID) == "" {
		return
	}

	if s.pool != nil {
		if _, err := uuid.Parse(userID); err == nil {
			var markedID string
			err := s.pool.QueryRow(ctx, `
				UPDATE users
				SET starter_script_seeded = TRUE
				WHERE id = $1 AND starter_script_seeded = FALSE
				RETURNING id
			`, userID).Scan(&markedID)
			if err != nil {
				// Either already seeded (pgx.ErrNoRows) or user row not found.
				return
			}
			_, _ = s.SaveForUser(ctx, userID, StarterMidnightVigilScript())
			return
		}
	}

	s.mu.Lock()
	if s.seededUsers[userID] {
		s.mu.Unlock()
		return
	}
	s.seededUsers[userID] = true
	s.mu.Unlock()

	_, _ = s.SaveForUser(ctx, userID, StarterMidnightVigilScript())
}

func (s *Service) ListForUser(ctx context.Context, userID string) ([]Summary, error) {
	if strings.TrimSpace(userID) == "" {
		return []Summary{}, nil
	}

	s.EnsureStarterScript(ctx, userID)

	if s.pool != nil {
		if _, err := uuid.Parse(userID); err == nil {
			rows, err := s.pool.Query(ctx, `
				SELECT script_json
				FROM user_scripts
				WHERE owner_user_id = $1
				ORDER BY updated_at DESC
			`, userID)
			if err != nil {
				return nil, err
			}
			defer rows.Close()

			out := make([]Summary, 0)
			for rows.Next() {
				var raw []byte
				if err := rows.Scan(&raw); err != nil {
					continue
				}
				sc, err := ParseScript(raw)
				if err != nil {
					continue
				}
				out = append(out, toSummary(sc))
			}
			return out, nil
		}
	}

	s.mu.RLock()
	defer s.mu.RUnlock()
	userMap := s.mem[userID]
	out := make([]Summary, 0, len(userMap))
	for _, sc := range userMap {
		out = append(out, toSummary(sc))
	}
	return out, nil
}

func (s *Service) GetForUser(ctx context.Context, userID, scriptID string) (Script, bool, error) {
	if strings.TrimSpace(userID) == "" || strings.TrimSpace(scriptID) == "" {
		return Script{}, false, nil
	}

	if s.pool != nil {
		if _, err := uuid.Parse(userID); err == nil {
			var raw []byte
			err := s.pool.QueryRow(ctx, `
				SELECT script_json
				FROM user_scripts
				WHERE owner_user_id = $1 AND id = $2
			`, userID, scriptID).Scan(&raw)
			if err != nil {
				return Script{}, false, nil
			}
			sc, err := ParseScript(raw)
			if err != nil {
				return Script{}, false, err
			}
			return sc, true, nil
		}
	}

	s.mu.RLock()
	defer s.mu.RUnlock()
	if userMap, ok := s.mem[userID]; ok {
		if sc, exists := userMap[scriptID]; exists {
			return sc, true, nil
		}
	}
	return Script{}, false, nil
}

func (s *Service) SaveForUser(ctx context.Context, userID string, sc Script) (Script, error) {
	if strings.TrimSpace(userID) == "" {
		return sc, errors.New("user must be signed in to save scripts")
	}

	// Scope the stored ID per user so two accounts uploading the same filename/id don't collide in DB.
	prefix := userID
	if len(prefix) > 8 {
		prefix = prefix[:8]
	}
	if !strings.HasPrefix(sc.ID, prefix+"_") {
		sc.ID = prefix + "_" + sc.ID
	}

	if s.pool != nil {
		if _, err := uuid.Parse(userID); err == nil {
			var alreadyOwned bool
			_ = s.pool.QueryRow(ctx, `
				SELECT EXISTS(SELECT 1 FROM user_scripts WHERE owner_user_id = $1 AND id = $2)
			`, userID, sc.ID).Scan(&alreadyOwned)
			if !alreadyOwned {
				var count int
				if err := s.pool.QueryRow(ctx, `
					SELECT COUNT(*) FROM user_scripts WHERE owner_user_id = $1
				`, userID).Scan(&count); err == nil && count >= MaxScriptsPerUser {
					return sc, ErrScriptLimitReached
				}
			}

			raw, err := json.Marshal(sc)
			if err != nil {
				return sc, err
			}
			tag, err := s.pool.Exec(ctx, `
				INSERT INTO user_scripts (id, owner_user_id, name, author, difficulty, description, accent_color, script_json)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
				ON CONFLICT (id) DO UPDATE SET
					name = EXCLUDED.name,
					author = EXCLUDED.author,
					difficulty = EXCLUDED.difficulty,
					description = EXCLUDED.description,
					accent_color = EXCLUDED.accent_color,
					script_json = EXCLUDED.script_json,
					updated_at = NOW()
				WHERE user_scripts.owner_user_id = EXCLUDED.owner_user_id
			`, sc.ID, userID, sc.Name, sc.Author, sc.Difficulty, sc.Description, sc.AccentColor, raw)
			if err != nil {
				return sc, err
			}
			if tag.RowsAffected() == 0 {
				return sc, errors.New("script ID conflict; please rename the script ID and try again")
			}
			return sc, nil
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.mem[userID] == nil {
		s.mem[userID] = make(map[string]Script)
	}
	if _, exists := s.mem[userID][sc.ID]; !exists && len(s.mem[userID]) >= MaxScriptsPerUser {
		return sc, ErrScriptLimitReached
	}
	s.mem[userID][sc.ID] = sc
	return sc, nil
}

func (s *Service) DeleteForUser(ctx context.Context, userID, scriptID string) error {
	if strings.TrimSpace(userID) == "" || strings.TrimSpace(scriptID) == "" {
		return nil
	}
	if s.pool != nil {
		if _, err := uuid.Parse(userID); err == nil {
			_, err := s.pool.Exec(ctx, `
				DELETE FROM user_scripts WHERE owner_user_id = $1 AND id = $2
			`, userID, scriptID)
			return err
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.mem[userID] != nil {
		delete(s.mem[userID], scriptID)
	}
	return nil
}

// HasPro reports whether the user holds a paid supporter tier (Inner Circle or Storyteller),
// an admin role, a gratis tester grant, or is on a self-hosted instance with all features unlocked.
func (s *Service) HasPro(ctx context.Context, userID string) (bool, error) {
	if strings.TrimSpace(userID) == "" {
		return false, nil
	}
	if auth.SelfHostedUnlockAll() {
		return true, nil
	}
	if s.pool == nil {
		// In memory-only dev mode without Postgres, allow signed-in accounts.
		return true, nil
	}
	var role, patreonTier, gratisTier string
	err := s.pool.QueryRow(ctx, `
		SELECT role, COALESCE(patreon_tier, 'none'), COALESCE(gratis_tier, 'none')
		FROM users WHERE id = $1
	`, userID).Scan(&role, &patreonTier, &gratisTier)
	if err != nil {
		return false, err
	}
	_, _, hasPro := auth.EffectiveTier(role, patreonTier, gratisTier)
	return hasPro, nil
}

func toSummary(sc Script) Summary {
	return Summary{
		ID:          sc.ID,
		Name:        sc.Name,
		Author:      sc.Author,
		Difficulty:  sc.Difficulty,
		Description: sc.Description,
		AccentColor: sc.AccentColor,
		RoleCount:   len(sc.Roles),
	}
}
