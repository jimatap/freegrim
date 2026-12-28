package auth

import (
	"context"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

// EnsureBootstrapAdmin seeds or promotes an initial admin account from env vars on startup.
func EnsureBootstrapAdmin(ctx context.Context, pool *pgxpool.Pool, email, password, displayName string) {
	if pool == nil {
		return
	}
	email = strings.ToLower(strings.TrimSpace(email))
	if email == "" {
		var adminCount int
		if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM users WHERE role = 'admin'`).Scan(&adminCount); err == nil && adminCount == 0 {
			log.Println("[auth] no admin account found; set ADMIN_EMAIL and ADMIN_PASSWORD in .env to bootstrap one")
		}
		return
	}

	var existingID uuid.UUID
	var existingRole string
	err := pool.QueryRow(ctx, `SELECT id, role FROM users WHERE email = $1`, email).Scan(&existingID, &existingRole)
	if err == nil {
		if existingRole != "admin" {
			if _, uerr := pool.Exec(ctx, `UPDATE users SET role = 'admin', updated_at = NOW() WHERE id = $1`, existingID); uerr != nil {
				log.Printf("[auth] failed to promote bootstrap admin %s: %v", email, uerr)
				return
			}
			log.Printf("[auth] promoted existing user %s to admin", email)
		}
		return
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		log.Printf("[auth] bootstrap admin lookup error: %v", err)
		return
	}

	if len(password) < 8 {
		log.Printf("[auth] ADMIN_EMAIL=%s set, but ADMIN_PASSWORD must be at least 8 characters to create a new admin", email)
		return
	}
	name := strings.TrimSpace(displayName)
	if name == "" {
		name = "Admin"
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		log.Printf("[auth] failed to hash bootstrap admin password: %v", err)
		return
	}
	_, err = pool.Exec(ctx, `
		INSERT INTO users (id, email, password_hash, display_name, role, plan_tier, subscription_status, email_verified)
		VALUES ($1, $2, $3, $4, 'admin', 'storyteller_pro', 'active', TRUE)
	`, uuid.New(), email, string(hash), name)
	if err != nil {
		log.Printf("[auth] failed to create bootstrap admin %s: %v", email, err)
		return
	}
	log.Printf("[auth] bootstrapped admin user: %s", email)
}

// RequireAdmin verifies a valid account JWT and confirms the user still has role='admin' in PostgreSQL.
func RequireAdmin(jwtSecret string, pool *pgxpool.Pool) gin.HandlerFunc {
	return func(c *gin.Context) {
		tokenStr := ExtractToken(c)
		if tokenStr == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
			return
		}
		claims, err := ParseToken(jwtSecret, tokenStr)
		if err != nil || claims.IsGuest || claims.ViewAs != "" {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "admin access required"})
			return
		}
		if pool == nil {
			c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
			return
		}
		var role string
		if err := pool.QueryRow(c.Request.Context(), `SELECT role FROM users WHERE id = $1`, claims.UserID).Scan(&role); err != nil || role != "admin" {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "admin access required"})
			return
		}
		claims.Role = role
		c.Set(ContextClaimsKey, claims)
		c.Next()
	}
}

type adminUserView struct {
	ID                 string `json:"id"`
	Email              string `json:"email"`
	DisplayName        string `json:"displayName"`
	Role               string `json:"role"`
	PlanTier           string `json:"planTier"`
	SubscriptionStatus string `json:"subscriptionStatus"`
	EmailVerified      bool   `json:"emailVerified"`
	PatreonLinked      bool   `json:"patreonLinked"`
	PatreonTier        string `json:"patreonTier"`
	GratisTier         string `json:"gratisTier"`
	EffectiveTier      string `json:"effectiveTier"`
	CanHost            bool   `json:"canHost"`
	HasPro             bool   `json:"hasPro"`
	ScriptCount        int    `json:"scriptCount"`
	CreatedAt          string `json:"createdAt"`
}

func (h *Handler) AdminListUsers(c *gin.Context) {
	rows, err := h.pool.Query(c.Request.Context(), `
		SELECT
			u.id,
			COALESCE(u.email, ''),
			u.display_name,
			u.role,
			u.plan_tier,
			u.subscription_status,
			COALESCE(u.email_verified, FALSE) AS email_verified,
			(u.patreon_user_id IS NOT NULL) AS patreon_linked,
			COALESCE(u.patreon_tier, 'none') AS patreon_tier,
			COALESCE(u.gratis_tier, 'none') AS gratis_tier,
			COUNT(s.id)::int AS script_count,
			u.created_at
		FROM users u
		LEFT JOIN user_scripts s ON s.owner_user_id = u.id
		GROUP BY u.id
		ORDER BY u.created_at DESC
	`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to list users"})
		return
	}
	defer rows.Close()

	users := make([]adminUserView, 0)
	for rows.Next() {
		var (
			id        uuid.UUID
			createdAt time.Time
			u         adminUserView
		)
		if err := rows.Scan(
			&id, &u.Email, &u.DisplayName, &u.Role, &u.PlanTier, &u.SubscriptionStatus,
			&u.EmailVerified, &u.PatreonLinked, &u.PatreonTier, &u.GratisTier, &u.ScriptCount, &createdAt,
		); err != nil {
			continue
		}
		u.ID = id.String()
		u.EffectiveTier, u.CanHost, u.HasPro = EffectiveTier(u.Role, u.PatreonTier, u.GratisTier)
		u.CreatedAt = createdAt.UTC().Format(time.RFC3339)
		users = append(users, u)
	}
	c.JSON(http.StatusOK, gin.H{"users": users})
}

type adminCreateUserRequest struct {
	Email       string `json:"email" binding:"required,email"`
	Password    string `json:"password"`
	DisplayName string `json:"displayName"`
	Role        string `json:"role"`
	PlanTier    string `json:"planTier"`
	GratisTier  string `json:"gratisTier"`
}

func (h *Handler) AdminCreateUser(c *gin.Context) {
	var req adminCreateUserRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	name := strings.TrimSpace(req.DisplayName)
	if name == "" {
		if local, _, ok := strings.Cut(email, "@"); ok && local != "" {
			name = local
		} else {
			name = "Invited User"
		}
	}
	if len(name) > 40 {
		name = name[:40]
	}
	role := normalizeRole(req.Role, "player")
	planTier := normalizePlan(req.PlanTier, "free")
	gratisTier := NormalizeTier(req.GratisTier, "none")

	id := uuid.New()
	now := time.Now().UTC()

	// If password is empty, create an invited account and send a setup/verification email via Resend.
	if strings.TrimSpace(req.Password) == "" {
		inviteToken, err := generateVerificationToken()
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate invite token"})
			return
		}
		expiresAt := now.Add(7 * 24 * time.Hour)
		_, err = h.pool.Exec(c.Request.Context(), `
			INSERT INTO users (
				id, email, password_hash, display_name, role, plan_tier, subscription_status,
				patreon_tier, gratis_tier, email_verified, email_verification_token, email_verification_expires_at
			)
			VALUES ($1, $2, NULL, $3, $4, $5, 'none', 'none', $6, FALSE, $7, $8)
		`, id, email, name, role, planTier, gratisTier, hashScopedToken("invite", inviteToken), expiresAt)
		if err != nil {
			if strings.Contains(strings.ToLower(err.Error()), "duplicate") || strings.Contains(strings.ToLower(err.Error()), "unique") {
				c.JSON(http.StatusConflict, gin.H{"error": "an account with that email already exists"})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create invited user"})
			return
		}

		inviterName := "An administrator"
		if claims := GetClaims(c); claims != nil && claims.DisplayName != "" {
			inviterName = claims.DisplayName
		}
		emailSent := true
		if err := h.SendInviteEmail(c.Request.Context(), email, inviterName, gratisTier, inviteToken); err != nil {
			log.Printf("[email] failed to send invite email to %s: %v", email, err)
			emailSent = false
		}

		eff, canHost, hasPro := EffectiveTier(role, "none", gratisTier)
		c.JSON(http.StatusCreated, gin.H{
			"user": adminUserView{
				ID:                 id.String(),
				Email:              email,
				DisplayName:        name,
				Role:               role,
				PlanTier:           planTier,
				SubscriptionStatus: "none",
				EmailVerified:      false,
				PatreonLinked:      false,
				PatreonTier:        "none",
				GratisTier:         gratisTier,
				EffectiveTier:      eff,
				CanHost:            canHost,
				HasPro:             hasPro,
				ScriptCount:        0,
				CreatedAt:          now.Format(time.RFC3339),
			},
			"inviteUrl": h.BuildInviteURL(inviteToken),
			"emailSent": emailSent && h.email.Configured(),
		})
		return
	}

	if len(req.Password) < 8 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "password must be at least 8 characters"})
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to hash password"})
		return
	}

	_, err = h.pool.Exec(c.Request.Context(), `
		INSERT INTO users (id, email, password_hash, display_name, role, plan_tier, subscription_status, patreon_tier, gratis_tier, email_verified)
		VALUES ($1, $2, $3, $4, $5, $6, 'none', 'none', $7, TRUE)
	`, id, email, string(hash), name, role, planTier, gratisTier)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "duplicate") || strings.Contains(strings.ToLower(err.Error()), "unique") {
			c.JSON(http.StatusConflict, gin.H{"error": "an account with that email already exists"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create user"})
		return
	}

	eff, canHost, hasPro := EffectiveTier(role, "none", gratisTier)
	c.JSON(http.StatusCreated, gin.H{
		"user": adminUserView{
			ID:                 id.String(),
			Email:              email,
			DisplayName:        name,
			Role:               role,
			PlanTier:           planTier,
			SubscriptionStatus: "none",
			EmailVerified:      true,
			PatreonLinked:      false,
			PatreonTier:        "none",
			GratisTier:         gratisTier,
			EffectiveTier:      eff,
			CanHost:            canHost,
			HasPro:             hasPro,
			ScriptCount:        0,
			CreatedAt:          now.Format(time.RFC3339),
		},
	})
}

func (h *Handler) AdminResendInvite(c *gin.Context) {
	targetID := strings.TrimSpace(c.Param("id"))
	if _, err := uuid.Parse(targetID); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid user id"})
		return
	}
	var email, gratisTier, passwordHash string
	err := h.pool.QueryRow(c.Request.Context(), `
		SELECT COALESCE(email, ''), COALESCE(gratis_tier, 'none'), COALESCE(password_hash, '')
		FROM users WHERE id = $1
	`, targetID).Scan(&email, &gratisTier, &passwordHash)
	if err != nil || email == "" {
		c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
		return
	}
	if passwordHash != "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "user already has a password configured; use password reset instead of an invite link"})
		return
	}

	inviteToken, err := generateVerificationToken()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate invite token"})
		return
	}
	expiresAt := time.Now().Add(7 * 24 * time.Hour)
	_, err = h.pool.Exec(c.Request.Context(), `
		UPDATE users
		SET email_verification_token = $2,
		    email_verification_expires_at = $3,
		    updated_at = NOW()
		WHERE id = $1
	`, targetID, hashScopedToken("invite", inviteToken), expiresAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update invite token"})
		return
	}

	inviterName := "An administrator"
	if claims := GetClaims(c); claims != nil && claims.DisplayName != "" {
		inviterName = claims.DisplayName
	}
	emailSent := true
	if err := h.SendInviteEmail(c.Request.Context(), email, inviterName, gratisTier, inviteToken); err != nil {
		log.Printf("[email] failed to resend invite to %s: %v", email, err)
		emailSent = false
	}

	c.JSON(http.StatusOK, gin.H{
		"inviteUrl": h.BuildInviteURL(inviteToken),
		"emailSent": emailSent && h.email.Configured(),
	})
}

type adminUpdateUserRequest struct {
	DisplayName *string `json:"displayName"`
	Role        *string `json:"role"`
	PlanTier    *string `json:"planTier"`
	GratisTier  *string `json:"gratisTier"`
	Password    *string `json:"password"`
}

func (h *Handler) AdminUpdateUser(c *gin.Context) {
	targetID := strings.TrimSpace(c.Param("id"))
	if _, err := uuid.Parse(targetID); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid user id"})
		return
	}
	var req adminUpdateUserRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var curName, curRole, curPlan, curEmail, curSub, curPatreonTier, curGratisTier string
	var emailVerified, patreonLinked bool
	var createdAt time.Time
	err := h.pool.QueryRow(c.Request.Context(), `
		SELECT COALESCE(email, ''), display_name, role, plan_tier, subscription_status,
		       COALESCE(email_verified, FALSE), (patreon_user_id IS NOT NULL), COALESCE(patreon_tier, 'none'), COALESCE(gratis_tier, 'none'), created_at
		FROM users WHERE id = $1
	`, targetID).Scan(&curEmail, &curName, &curRole, &curPlan, &curSub, &emailVerified, &patreonLinked, &curPatreonTier, &curGratisTier, &createdAt)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
		return
	}

	nextName := curName
	if req.DisplayName != nil {
		trimmed := strings.TrimSpace(*req.DisplayName)
		if len(trimmed) < 2 || len(trimmed) > 40 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "display name must be 2–40 characters"})
			return
		}
		nextName = trimmed
	}

	nextRole := curRole
	if req.Role != nil {
		nextRole = normalizeRole(*req.Role, curRole)
		// Prevent demoting the last remaining admin.
		if curRole == "admin" && nextRole != "admin" {
			var adminCount int
			if err := h.pool.QueryRow(c.Request.Context(), `SELECT COUNT(*) FROM users WHERE role = 'admin'`).Scan(&adminCount); err == nil && adminCount <= 1 {
				c.JSON(http.StatusBadRequest, gin.H{"error": "cannot demote the last admin account"})
				return
			}
		}
	}

	nextPlan := curPlan
	if req.PlanTier != nil {
		nextPlan = normalizePlan(*req.PlanTier, curPlan)
	}

	nextGratis := curGratisTier
	if req.GratisTier != nil {
		nextGratis = NormalizeTier(*req.GratisTier, curGratisTier)
	}

	if req.Password != nil && strings.TrimSpace(*req.Password) != "" {
		pw := *req.Password
		if len(pw) < 8 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "password must be at least 8 characters"})
			return
		}
		hash, err := bcrypt.GenerateFromPassword([]byte(pw), bcrypt.DefaultCost)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to hash password"})
			return
		}
		_, err = h.pool.Exec(c.Request.Context(), `
			UPDATE users
			SET display_name = $2, role = $3, plan_tier = $4, gratis_tier = $5, password_hash = $6, updated_at = NOW()
			WHERE id = $1
		`, targetID, nextName, nextRole, nextPlan, nextGratis, string(hash))
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update user"})
			return
		}
	} else {
		_, err = h.pool.Exec(c.Request.Context(), `
			UPDATE users
			SET display_name = $2, role = $3, plan_tier = $4, gratis_tier = $5, updated_at = NOW()
			WHERE id = $1
		`, targetID, nextName, nextRole, nextPlan, nextGratis)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update user"})
			return
		}
	}

	var scriptCount int
	_ = h.pool.QueryRow(c.Request.Context(), `SELECT COUNT(*)::int FROM user_scripts WHERE owner_user_id = $1`, targetID).Scan(&scriptCount)

	eff, canHost, hasPro := EffectiveTier(nextRole, curPatreonTier, nextGratis)
	c.JSON(http.StatusOK, gin.H{
		"user": adminUserView{
			ID:                 targetID,
			Email:              curEmail,
			DisplayName:        nextName,
			Role:               nextRole,
			PlanTier:           nextPlan,
			SubscriptionStatus: curSub,
			EmailVerified:      emailVerified,
			PatreonLinked:      patreonLinked,
			PatreonTier:        curPatreonTier,
			GratisTier:         nextGratis,
			EffectiveTier:      eff,
			CanHost:            canHost,
			HasPro:             hasPro,
			ScriptCount:        scriptCount,
			CreatedAt:          createdAt.UTC().Format(time.RFC3339),
		},
	})
}

func (h *Handler) AdminDeleteUser(c *gin.Context) {
	claims := GetClaims(c)
	targetID := strings.TrimSpace(c.Param("id"))
	if _, err := uuid.Parse(targetID); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid user id"})
		return
	}
	if claims != nil && claims.UserID == targetID {
		c.JSON(http.StatusBadRequest, gin.H{"error": "cannot delete your own admin account"})
		return
	}
	var targetRole string
	if err := h.pool.QueryRow(c.Request.Context(), `SELECT role FROM users WHERE id = $1`, targetID).Scan(&targetRole); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "user not found"})
		return
	}
	if targetRole == "admin" {
		var adminCount int
		if err := h.pool.QueryRow(c.Request.Context(), `SELECT COUNT(*) FROM users WHERE role = 'admin'`).Scan(&adminCount); err == nil && adminCount <= 1 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "cannot delete the last admin account"})
			return
		}
	}
	if _, err := h.pool.Exec(c.Request.Context(), `DELETE FROM users WHERE id = $1`, targetID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to delete user"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"deleted": true})
}

func normalizeRole(r, fallback string) string {
	switch strings.ToLower(strings.TrimSpace(r)) {
	case "player", "storyteller", "admin":
		return strings.ToLower(strings.TrimSpace(r))
	default:
		return fallback
	}
}

func normalizePlan(p, fallback string) string {
	switch strings.ToLower(strings.TrimSpace(p)) {
	case "free", "storyteller_pro":
		return strings.ToLower(strings.TrimSpace(p))
	default:
		return fallback
	}
}

type viewAsRequest struct {
	ViewAs string `json:"viewAs"`
}

// SetViewAs lets a verified admin switch their JWT into a simulated account-type preview
// ("guest", "free", "player_pro", "storyteller") or exit preview ("").
// It always verifies against PostgreSQL that the underlying user still has role='admin'.
func (h *Handler) SetViewAs(c *gin.Context) {
	claims := GetClaims(c)
	if claims == nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}
	if h.pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
		return
	}
	if _, err := uuid.Parse(claims.UserID); err != nil {
		c.JSON(http.StatusForbidden, gin.H{"error": "admin access required"})
		return
	}

	var req viewAsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	viewAs, valid := NormalizeViewAs(req.ViewAs)
	if !valid {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid viewAs value (expected empty, guest, free, player_pro, or storyteller)"})
		return
	}

	u, err := h.loadUserByID(c.Request.Context(), claims.UserID)
	if err != nil || u.Role != "admin" {
		c.JSON(http.StatusForbidden, gin.H{"error": "admin access required"})
		return
	}

	newClaims := Claims{
		UserID:      claims.UserID,
		DisplayName: u.DisplayName,
		Role:        u.Role,
		PlanTier:    u.PlanTier,
		IsGuest:     false,
		ViewAs:      viewAs,
	}
	ttl := 7 * 24 * time.Hour
	if viewAs != "" {
		ttl = 4 * time.Hour
		if viewAs == "guest" {
			newClaims.Role = "guest"
			newClaims.IsGuest = true
			newClaims.PlanTier = "free"
		} else {
			newClaims.Role = "player"
			if viewAs == "free" {
				newClaims.PlanTier = "free"
			} else {
				newClaims.PlanTier = "storyteller_pro"
			}
		}
	}

	token, err := SignToken(h.jwtSecret, newClaims, ttl)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to sign token"})
		return
	}

	var resp userResponse
	if viewAs == "guest" {
		resp = buildUserResponse(claims.UserID, "", u.DisplayName, "guest", "free", "none", true, false, false, "none", "none")
		resp.ViewAs = "guest"
	} else {
		resp = u.toUserResponse(viewAs)
	}

	c.JSON(http.StatusOK, gin.H{
		"token": token,
		"user":  resp,
	})
}
