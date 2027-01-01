package scripts

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"sort"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"freegrim/backend/internal/auth"
)

const (
	MaxCustomCharactersPerUser = 250
	maxCustomCharacterBytes    = 32 * 1024
)

var ErrCustomCharacterLimitReached = errors.New("custom character library limit reached (maximum 250 saved characters per account)")

func SanitizeRole(r Role) (Role, error) {
	r.Name = strings.TrimSpace(r.Name)
	if r.Name == "" {
		return Role{}, errors.New("character name is required")
	}
	if len(r.Name) > 64 {
		r.Name = strings.TrimSpace(r.Name[:64])
	}
	r.Team = strings.ToLower(strings.TrimSpace(r.Team))
	switch r.Team {
	case "citizen", "stranger", "accomplice", "fiend", "wanderer", "myth":
	default:
		r.Team = "citizen"
	}
	r.Ability = strings.TrimSpace(r.Ability)
	if len(r.Ability) > 1000 {
		r.Ability = strings.TrimSpace(r.Ability[:1000])
	}
	r.FirstNightReminder = strings.TrimSpace(r.FirstNightReminder)
	if len(r.FirstNightReminder) > 1000 {
		r.FirstNightReminder = strings.TrimSpace(r.FirstNightReminder[:1000])
	}
	r.OtherNightReminder = strings.TrimSpace(r.OtherNightReminder)
	if len(r.OtherNightReminder) > 1000 {
		r.OtherNightReminder = strings.TrimSpace(r.OtherNightReminder[:1000])
	}
	if r.FirstNight < 0 {
		r.FirstNight = 0
	}
	if r.FirstNight > 999 {
		r.FirstNight = 999
	}
	if r.OtherNight < 0 {
		r.OtherNight = 0
	}
	if r.OtherNight > 999 {
		r.OtherNight = 999
	}
	r.IconKey = strings.TrimSpace(r.IconKey)
	if r.IconKey == "" {
		r.IconKey = "eye"
	}
	r.ImageURL = strings.TrimSpace(r.ImageURL)
	if len(r.ImageURL) > 512 {
		r.ImageURL = ""
	}
	if r.ImageURL != "" && !strings.HasPrefix(r.ImageURL, "https://") && !strings.HasPrefix(r.ImageURL, "http://") {
		r.ImageURL = ""
	}
	if r.Reminders == nil {
		r.Reminders = []string{}
	} else {
		cleaned := make([]string, 0, len(r.Reminders))
		seen := make(map[string]bool, len(r.Reminders))
		for _, rem := range r.Reminders {
			rem = strings.TrimSpace(rem)
			if rem == "" || len(cleaned) >= 12 {
				continue
			}
			if len(rem) > 40 {
				rem = strings.TrimSpace(rem[:40])
			}
			key := strings.ToLower(rem)
			if seen[key] {
				continue
			}
			seen[key] = true
			cleaned = append(cleaned, rem)
		}
		r.Reminders = cleaned
	}
	r.ID = strings.TrimSpace(r.ID)
	if r.ID == "" {
		r.ID = "custom_" + uuid.NewString()[:8]
	} else if len(r.ID) > 80 {
		r.ID = r.ID[:80]
	}
	return r, nil
}

func (s *Service) ListCustomCharactersForUser(ctx context.Context, userID string) ([]Role, error) {
	if strings.TrimSpace(userID) == "" {
		return []Role{}, nil
	}

	if s.pool != nil {
		if _, err := uuid.Parse(userID); err == nil {
			rows, err := s.pool.Query(ctx, `
				SELECT role_json
				FROM user_custom_characters
				WHERE owner_user_id = $1
				ORDER BY updated_at DESC
			`, userID)
			if err != nil {
				return nil, err
			}
			defer rows.Close()

			out := make([]Role, 0)
			for rows.Next() {
				var raw []byte
				if err := rows.Scan(&raw); err != nil {
					continue
				}
				var role Role
				if err := json.Unmarshal(raw, &role); err != nil {
					continue
				}
				if role.Reminders == nil {
					role.Reminders = []string{}
				}
				out = append(out, role)
			}
			return out, nil
		}
	}

	s.mu.RLock()
	defer s.mu.RUnlock()
	userMap := s.customChars[userID]
	out := make([]Role, 0, len(userMap))
	for _, r := range userMap {
		out = append(out, r)
	}
	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
	return out, nil
}

func (s *Service) SaveCustomCharacterForUser(ctx context.Context, userID string, role Role, overwrite bool) (Role, error) {
	if strings.TrimSpace(userID) == "" {
		return Role{}, errors.New("user ID is required")
	}
	clean, err := SanitizeRole(role)
	if err != nil {
		return Role{}, err
	}
	if !overwrite {
		// Always generate a fresh ID when saving as a new copy so we never collide with an existing entry.
		clean.ID = "custom_" + uuid.NewString()[:8]
	}

	if s.pool != nil {
		if _, err := uuid.Parse(userID); err == nil {
			var existingOwner string
			err := s.pool.QueryRow(ctx, `
				SELECT owner_user_id::text FROM user_custom_characters WHERE id = $1
			`, clean.ID).Scan(&existingOwner)
			if err == nil && existingOwner != userID {
				// Avoid colliding with another user's primary key.
				clean.ID = "custom_" + uuid.NewString()[:8]
				err = errors.New("not found")
			}

			if err != nil {
				var count int
				if cntErr := s.pool.QueryRow(ctx, `
					SELECT COUNT(*) FROM user_custom_characters WHERE owner_user_id = $1
				`, userID).Scan(&count); cntErr == nil && count >= MaxCustomCharactersPerUser {
					return Role{}, ErrCustomCharacterLimitReached
				}
			}

			raw, err := json.Marshal(clean)
			if err != nil {
				return Role{}, err
			}
			_, err = s.pool.Exec(ctx, `
				INSERT INTO user_custom_characters (id, owner_user_id, name, team, role_json, created_at, updated_at)
				VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
				ON CONFLICT (id) DO UPDATE SET
					name = EXCLUDED.name,
					team = EXCLUDED.team,
					role_json = EXCLUDED.role_json,
					updated_at = NOW()
				WHERE user_custom_characters.owner_user_id = EXCLUDED.owner_user_id
			`, clean.ID, userID, clean.Name, clean.Team, raw)
			if err != nil {
				return Role{}, err
			}
			return clean, nil
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.customChars[userID] == nil {
		s.customChars[userID] = make(map[string]Role)
	}
	if _, exists := s.customChars[userID][clean.ID]; !exists && len(s.customChars[userID]) >= MaxCustomCharactersPerUser {
		return Role{}, ErrCustomCharacterLimitReached
	}
	s.customChars[userID][clean.ID] = clean
	return clean, nil
}

func (s *Service) DeleteCustomCharacterForUser(ctx context.Context, userID, roleID string) error {
	if strings.TrimSpace(userID) == "" || strings.TrimSpace(roleID) == "" {
		return nil
	}
	if s.pool != nil {
		if _, err := uuid.Parse(userID); err == nil {
			_, err := s.pool.Exec(ctx, `
				DELETE FROM user_custom_characters WHERE owner_user_id = $1 AND id = $2
			`, userID, roleID)
			return err
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.customChars[userID] != nil {
		delete(s.customChars[userID], roleID)
	}
	return nil
}

type saveCustomCharacterRequest struct {
	Role      Role `json:"role"`
	Overwrite bool `json:"overwrite"`
}

func (h *Handler) ListCustomCharacters(c *gin.Context) {
	claims := auth.GetClaims(c)
	if claims == nil || claims.IsGuest || claims.Role == "guest" {
		c.JSON(http.StatusOK, gin.H{"characters": []Role{}})
		return
	}
	list, err := h.service.ListCustomCharactersForUser(c.Request.Context(), claims.UserID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load custom characters"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"characters": list})
}

func (h *Handler) SaveCustomCharacter(c *gin.Context) {
	claims := auth.GetClaims(c)
	if claims == nil || claims.IsGuest || claims.Role == "guest" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "sign in to sync custom characters to your account"})
		return
	}
	var req saveCustomCharacterRequest
	dec := json.NewDecoder(io.LimitReader(c.Request.Body, maxCustomCharacterBytes))
	if err := dec.Decode(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid custom character payload"})
		return
	}
	stored, err := h.service.SaveCustomCharacterForUser(c.Request.Context(), claims.UserID, req.Role, req.Overwrite)
	if err != nil {
		if errors.Is(err, ErrCustomCharacterLimitReached) {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"character": stored})
}

func (h *Handler) DeleteCustomCharacter(c *gin.Context) {
	claims := auth.GetClaims(c)
	if claims == nil || claims.IsGuest || claims.Role == "guest" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "sign in to manage custom characters"})
		return
	}
	id := c.Param("id")
	if err := h.service.DeleteCustomCharacterForUser(c.Request.Context(), claims.UserID, id); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to delete custom character"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"deleted": true})
}
