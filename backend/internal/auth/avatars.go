package auth

import (
	"errors"
	"io"
	"net/http"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const maxHostedAvatarBytes = 3 << 20 // 3 MB

var hostedAvatarIDRe = regexp.MustCompile(`^[a-f0-9]{8,32}$`)

// IsHostedAvatarURL reports whether raw is a valid server-hosted avatar path (/api/avatars/<hex>).
func IsHostedAvatarURL(raw string) bool {
	trimmed := strings.TrimSpace(raw)
	if !strings.HasPrefix(trimmed, "/api/avatars/") {
		return false
	}
	id := strings.TrimPrefix(trimmed, "/api/avatars/")
	return hostedAvatarIDRe.MatchString(id)
}

func isAllowedAvatarContentType(ct string) bool {
	switch ct {
	case "image/jpeg", "image/png", "image/webp", "image/gif":
		return true
	default:
		return false
	}
}

// UploadAvatar handles POST /api/auth/me/avatar for Supporter accounts.
// Stores static or animated (GIF/WebP) portraits up to 3 MB in Postgres and returns a cacheable URL.
func (h *Handler) UploadAvatar(c *gin.Context) {
	claims := GetClaims(c)
	if claims == nil || claims.IsGuest {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "account required"})
		return
	}
	if h.pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
		return
	}

	var role, patreonTier, gratisTier string
	if err := h.pool.QueryRow(c.Request.Context(), `
		SELECT role, COALESCE(patreon_tier, 'none'), COALESCE(gratis_tier, 'none')
		FROM users WHERE id = $1
	`, claims.UserID).Scan(&role, &patreonTier, &gratisTier); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "account not found"})
		return
	}
	_, _, hasPro := EffectiveTierForClaims(claims, role, patreonTier, gratisTier)
	if !hasPro {
		c.JSON(http.StatusForbidden, gin.H{"error": "custom uploaded portraits require a Supporter ($4/mo) Patreon membership"})
		return
	}

	fileHeader, err := c.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "missing image file"})
		return
	}
	if fileHeader.Size > maxHostedAvatarBytes {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "portrait file must be 3 MB or smaller"})
		return
	}

	f, err := fileHeader.Open()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "could not read uploaded file"})
		return
	}
	defer func() { _ = f.Close() }()

	data, err := io.ReadAll(io.LimitReader(f, maxHostedAvatarBytes+1))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "could not read uploaded file"})
		return
	}
	if len(data) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "uploaded file is empty"})
		return
	}
	if len(data) > maxHostedAvatarBytes {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "portrait file must be 3 MB or smaller"})
		return
	}

	detectedType := http.DetectContentType(data)
	if !isAllowedAvatarContentType(detectedType) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "portrait must be a JPEG, PNG, WebP, or GIF image"})
		return
	}

	avatarID := strings.ReplaceAll(uuid.NewString(), "-", "")[:16]
	ctx := c.Request.Context()
	if _, err := h.pool.Exec(ctx, `
		INSERT INTO user_avatars (id, user_id, content_type, data)
		VALUES ($1, $2, $3, $4)
	`, avatarID, claims.UserID, detectedType, data); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to store portrait"})
		return
	}

	// Keep at most the 2 most recent uploads per user so live preview + saved portrait never collide while avoiding unbounded growth.
	_, _ = h.pool.Exec(ctx, `
		DELETE FROM user_avatars
		WHERE user_id = $1
		  AND id NOT IN (
		      SELECT id FROM user_avatars
		      WHERE user_id = $1
		      ORDER BY created_at DESC
		      LIMIT 2
		  )
	`, claims.UserID)

	c.JSON(http.StatusOK, gin.H{
		"avatarUrl": "/api/avatars/" + avatarID,
	})
}

// ServeAvatar handles GET /api/avatars/:id and streams immutable cached image bytes.
func (h *Handler) ServeAvatar(c *gin.Context) {
	id := strings.TrimSpace(c.Param("id"))
	if !hostedAvatarIDRe.MatchString(id) || h.pool == nil {
		c.Status(http.StatusNotFound)
		return
	}

	var contentType string
	var data []byte
	err := h.pool.QueryRow(c.Request.Context(), `
		SELECT content_type, data FROM user_avatars WHERE id = $1
	`, id).Scan(&contentType, &data)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			c.Status(http.StatusNotFound)
			return
		}
		c.Status(http.StatusInternalServerError)
		return
	}
	if !isAllowedAvatarContentType(contentType) {
		c.Status(http.StatusNotFound)
		return
	}

	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Cache-Control", "public, max-age=31536000, immutable")
	c.Data(http.StatusOK, contentType, data)
}
