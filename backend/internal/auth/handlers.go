package auth

import (
	"context"
	"encoding/base64"
	"encoding/json"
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

type Handler struct {
	pool             *pgxpool.Pool
	jwtSecret        string
	patreon          PatreonConfig
	email            EmailConfig
	oauth            OAuthConfig
	onProfileUpdated func(userID, displayName, pronouns, pointerStyle, avatarURL, waxSealColor, speakingColor, nameplateTheme, nameplateStyle, supporterTier string)
}

func NewHandler(pool *pgxpool.Pool, jwtSecret string, patreon PatreonConfig, email EmailConfig, oauth OAuthConfig) *Handler {
	return &Handler{pool: pool, jwtSecret: jwtSecret, patreon: patreon, email: email, oauth: oauth}
}

func (h *Handler) SetProfileUpdateHook(fn func(userID, displayName, pronouns, pointerStyle, avatarURL, waxSealColor, speakingColor, nameplateTheme, nameplateStyle, supporterTier string)) {
	h.onProfileUpdated = fn
}

type registerRequest struct {
	Email       string `json:"email" binding:"required,email"`
	Password    string `json:"password" binding:"required,min=8"`
	DisplayName string `json:"displayName" binding:"required,min=2,max=40"`
	PttKey      string `json:"pttKey"`
}

type loginRequest struct {
	Email    string `json:"email" binding:"required,email"`
	Password string `json:"password" binding:"required"`
}

type guestRequest struct {
	DisplayName string `json:"displayName" binding:"required,min=1,max=32"`
}

type TableVisibility struct {
	ShowVoteHistory          bool `json:"showVoteHistory"`
	ShowVoterNames           bool `json:"showVoterNames"`
	HideNightDeathsUntilDawn bool `json:"hideNightDeathsUntilDawn"`
	ShowNightOrder           bool `json:"showNightOrder"`
	AllowNightWhispers       bool `json:"allowNightWhispers"`
	BlockSpoiledSeatClaim    bool `json:"blockSpoiledSeatClaim"`
	AllowPlayerBluffs        bool `json:"allowPlayerBluffs"`
	AllowPlayerNotebook      bool `json:"allowPlayerNotebook"`
}

func DefaultTableVisibility() TableVisibility {
	return TableVisibility{
		ShowVoteHistory:          false,
		ShowVoterNames:           true,
		HideNightDeathsUntilDawn: true,
		ShowNightOrder:           true,
		AllowNightWhispers:       true,
		BlockSpoiledSeatClaim:    true,
		AllowPlayerBluffs:        true,
		AllowPlayerNotebook:      true,
	}
}

func parseTableVisibility(raw []byte) TableVisibility {
	vis := DefaultTableVisibility()
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &vis)
	}
	return vis
}

var allowedKeybindActions = map[string]bool{
	"raiseHand":        true,
	"pushToTalk":       true,
	"toggleCamera":     true,
	"leaveVoiceRoom":   true,
	"focusChat":        true,
	"toggleScript":     true,
	"toggleNightOrder": true,
	"toggleVoteHistory": true,
	"openPreferences":  true,
	"toggleFullscreen": true,
	"toggleNightPhase": true,
	"callToTown":       true,
	"revealGrimoire":   true,
	"openScriptLoader": true,
	"openCustomBag":    true,
}

func normalizeKeybinds(in map[string]string) map[string]string {
	out := make(map[string]string)
	for action, code := range in {
		if !allowedKeybindActions[action] {
			continue
		}
		trimmed := strings.TrimSpace(code)
		if len(trimmed) > 24 {
			continue
		}
		if action == "pushToTalk" && trimmed == "Space" {
			trimmed = "KeyV"
		}
		out[action] = trimmed
	}
	return out
}

func parseKeybinds(raw []byte) map[string]string {
	if len(raw) == 0 {
		return map[string]string{}
	}
	var parsed map[string]string
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return map[string]string{}
	}
	return normalizeKeybinds(parsed)
}

// NormalizeRoleAliases trims and bounds a user's custom role display-name aliases.
func NormalizeRoleAliases(in map[string]string) map[string]string {
	out := make(map[string]string)
	for rawID, rawAlias := range in {
		id := strings.TrimSpace(rawID)
		alias := strings.TrimSpace(rawAlias)
		if id == "" || alias == "" || len(id) > 80 {
			continue
		}
		if len(alias) > 48 {
			alias = strings.TrimSpace(alias[:48])
		}
		if alias == "" {
			continue
		}
		out[id] = alias
		if len(out) >= 300 {
			break
		}
	}
	return out
}

// ParseRoleAliases unmarshals and normalizes a JSONB role_aliases column.
func ParseRoleAliases(raw []byte) map[string]string {
	if len(raw) == 0 {
		return map[string]string{}
	}
	var parsed map[string]string
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return map[string]string{}
	}
	return NormalizeRoleAliases(parsed)
}

type userResponse struct {
	ID                 string          `json:"id"`
	Email              string          `json:"email,omitempty"`
	DisplayName        string          `json:"displayName"`
	Pronouns           string          `json:"pronouns,omitempty"`
	PttKey             string          `json:"pttKey"`
	NominationPointer  string          `json:"nominationPointer"`
	PointerPreference  string          `json:"pointerPreference"`
	TableTheme         string          `json:"tableTheme"`
	TokenArtStyle      string          `json:"tokenArtStyle"`
	AvatarURL          string            `json:"avatarUrl,omitempty"`
	WaxSealColor       string            `json:"waxSealColor"`
	SpeakingColor      string            `json:"speakingColor"`
	NameplateTheme     string            `json:"nameplateTheme"`
	NameplateStyle     string            `json:"nameplateStyle"`
	TableVisibility     TableVisibility   `json:"tableVisibility"`
	Keybinds            map[string]string `json:"keybinds,omitempty"`
	RoleAliases         map[string]string `json:"roleAliases,omitempty"`
	CompactScriptDrawer bool              `json:"compactScriptDrawer"`
	Role                string            `json:"role"`
	PlanTier           string `json:"planTier"`
	SubscriptionStatus string `json:"subscriptionStatus"`
	IsGuest            bool   `json:"isGuest"`
	EmailVerified      bool   `json:"emailVerified"`
	PatreonLinked      bool   `json:"patreonLinked"`
	PatreonTier        string `json:"patreonTier"`
	GratisTier         string `json:"gratisTier"`
	EffectiveTier      string `json:"effectiveTier"`
	CanHost            bool   `json:"canHost"`
	HasPro             bool   `json:"hasPro"`
	ViewAs             string `json:"viewAs,omitempty"`
}

func applyViewAsToUserResponse(resp userResponse, viewAs string) userResponse {
	if viewAs == "" {
		return resp
	}
	resp.ViewAs = viewAs
	switch viewAs {
	case "guest":
		resp.Email = ""
		resp.Role = "guest"
		resp.PlanTier = "free"
		resp.SubscriptionStatus = "none"
		resp.IsGuest = true
		resp.EmailVerified = false
		resp.PatreonLinked = false
		resp.PatreonTier = "none"
		resp.GratisTier = "none"
		resp.EffectiveTier = "none"
		resp.CanHost = false
		resp.HasPro = false
	case "free":
		resp.Role = "player"
		resp.PlanTier = "free"
		resp.SubscriptionStatus = "none"
		resp.IsGuest = false
		resp.PatreonLinked = false
		resp.PatreonTier = "none"
		resp.GratisTier = "none"
		resp.EffectiveTier = "none"
		resp.CanHost = false
		resp.HasPro = false
	case "player_pro":
		resp.Role = "player"
		resp.PlanTier = "storyteller_pro"
		resp.SubscriptionStatus = "active"
		resp.IsGuest = false
		resp.PatreonLinked = true
		resp.PatreonTier = "player_pro"
		resp.GratisTier = "none"
		resp.EffectiveTier = "player_pro"
		resp.CanHost = false
		resp.HasPro = true
	case "storyteller":
		resp.Role = "player"
		resp.PlanTier = "storyteller_pro"
		resp.SubscriptionStatus = "active"
		resp.IsGuest = false
		resp.PatreonLinked = true
		resp.PatreonTier = "storyteller"
		resp.GratisTier = "none"
		resp.EffectiveTier = "storyteller"
		resp.CanHost = true
		resp.HasPro = true
	}
	return resp
}

func buildUserResponse(id, email, name, role, planTier, subStatus string, isGuest, emailVerified, patreonLinked bool, patreonTier, gratisTier string) userResponse {
	eff, canHost, hasPro := EffectiveTier(role, patreonTier, gratisTier)
	if isGuest {
		eff, canHost, hasPro = "none", false, false
	}
	return userResponse{
		ID:                 id,
		Email:              email,
		DisplayName:        name,
		PttKey:             "KeyV",
		NominationPointer:  "clock_hand",
		PointerPreference:  "storyteller",
		TableTheme:         "parchment_wax",
		TokenArtStyle:      "woodcut",
		WaxSealColor:       "crimson",
		SpeakingColor:      "amber",
		NameplateTheme:     "none",
		NameplateStyle:     "halo",
		TableVisibility:    DefaultTableVisibility(),
		Role:               role,
		PlanTier:           planTier,
		SubscriptionStatus: subStatus,
		IsGuest:            isGuest,
		EmailVerified:      emailVerified,
		PatreonLinked:      patreonLinked,
		PatreonTier:        NormalizeTier(patreonTier, "none"),
		GratisTier:         NormalizeTier(gratisTier, "none"),
		EffectiveTier:      eff,
		CanHost:            canHost,
		HasPro:             hasPro,
	}
}

func (h *Handler) Register(c *gin.Context) {
	if h.pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
		return
	}
	var req registerRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	name := strings.TrimSpace(req.DisplayName)

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to hash password"})
		return
	}

	id := uuid.New()
	verifyToken, _ := generateVerificationToken()
	var verifyTokenHash any
	if verifyToken != "" {
		verifyTokenHash = hashScopedToken("verify", verifyToken)
	}
	verifyExpires := time.Now().Add(24 * time.Hour)
	pttKey := normalizePttKey(req.PttKey)
	_, err = h.pool.Exec(c.Request.Context(), `
		INSERT INTO users (
			id, email, password_hash, display_name, ptt_key, role, plan_tier, subscription_status,
			patreon_tier, gratis_tier, email_verified, email_verification_token, email_verification_expires_at
		)
		VALUES ($1, $2, $3, $4, $5, 'player', 'free', 'none', 'none', 'none', FALSE, $6, $7)
	`, id, email, string(hash), name, pttKey, verifyTokenHash, verifyExpires)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "duplicate") || strings.Contains(strings.ToLower(err.Error()), "unique") {
			c.JSON(http.StatusConflict, gin.H{"error": "an account with that email already exists"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to create account"})
		return
	}

	if verifyToken != "" {
		go func() {
			bgCtx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
			defer cancel()
			if serr := h.SendVerificationEmail(bgCtx, email, name, verifyToken); serr != nil {
				log.Printf("[email] signup verification email failed for %s: %v", email, serr)
			}
		}()
	}

	claims := Claims{
		UserID:      id.String(),
		DisplayName: name,
		Role:        "player",
		PlanTier:    "free",
		IsGuest:     false,
	}
	token, err := SignToken(h.jwtSecret, claims, 7*24*time.Hour)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to issue token"})
		return
	}

	regResp := buildUserResponse(id.String(), email, name, "player", "free", "none", false, false, false, "none", "none")
	regResp.PttKey = pttKey
	c.JSON(http.StatusCreated, gin.H{
		"token": token,
		"user":  regResp,
	})
}

func (h *Handler) Login(c *gin.Context) {
	if h.pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
		return
	}
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))

	u, err := h.loadUserByEmail(c.Request.Context(), email)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid email or password"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to query user"})
		return
	}

	if u.PasswordHash == "" {
		if u.EmailVerified {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "this account has no password - sign in with your linked provider or email magic link"})
			return
		}
		c.JSON(http.StatusUnauthorized, gin.H{"error": "please finish setting up your account using your invite email link"})
		return
	}
	if err := bcrypt.CompareHashAndPassword([]byte(u.PasswordHash), []byte(req.Password)); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid email or password"})
		return
	}

	claims := Claims{
		UserID:      u.ID.String(),
		DisplayName: u.DisplayName,
		Role:        u.Role,
		PlanTier:    u.PlanTier,
		IsGuest:     false,
	}
	token, err := SignToken(h.jwtSecret, claims, 7*24*time.Hour)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to issue token"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"token": token,
		"user":  u.toUserResponse(""),
	})
}

func (h *Handler) Guest(c *gin.Context) {
	var req guestRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	name := strings.TrimSpace(req.DisplayName)
	guestID := "guest_" + uuid.NewString()

	claims := Claims{
		UserID:      guestID,
		DisplayName: name,
		Role:        "guest",
		PlanTier:    "free",
		IsGuest:     true,
	}
	token, err := SignToken(h.jwtSecret, claims, 24*time.Hour)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to issue guest token"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"token": token,
		"user":  buildUserResponse(guestID, "", name, "guest", "free", "none", true, false, false, "none", "none"),
	})
}

func (h *Handler) Me(c *gin.Context) {
	claims := GetClaims(c)
	if claims == nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "not signed in"})
		return
	}
	if claims.IsGuest || h.pool == nil {
		resp := buildUserResponse(claims.UserID, "", claims.DisplayName, claims.Role, claims.PlanTier, "none", claims.IsGuest, false, false, "none", "none")
		resp = applyViewAsToUserResponse(resp, claims.ViewAs)
		c.JSON(http.StatusOK, gin.H{
			"user": resp,
		})
		return
	}
	u, err := h.loadUserByID(c.Request.Context(), claims.UserID)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "account not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"user": u.toUserResponse(claims.ViewAs),
	})
}

type updateProfileRequest struct {
	DisplayName       *string          `json:"displayName"`
	Pronouns          *string          `json:"pronouns"`
	PttKey            *string          `json:"pttKey"`
	NominationPointer *string          `json:"nominationPointer"`
	PointerPreference *string          `json:"pointerPreference"`
	TableTheme        *string          `json:"tableTheme"`
	TokenArtStyle     *string          `json:"tokenArtStyle"`
	AvatarURL         *string          `json:"avatarUrl"`
	WaxSealColor      *string           `json:"waxSealColor"`
	SpeakingColor     *string           `json:"speakingColor"`
	NameplateTheme    *string           `json:"nameplateTheme"`
	NameplateStyle    *string           `json:"nameplateStyle"`
	TableVisibility     *TableVisibility  `json:"tableVisibility"`
	Keybinds            map[string]string `json:"keybinds"`
	RoleAliases         map[string]string `json:"roleAliases"`
	CompactScriptDrawer *bool             `json:"compactScriptDrawer"`
}

func normalizePttKey(k string) string {
	k = strings.TrimSpace(k)
	if k == "" || k == "Space" || len(k) > 24 {
		return "KeyV"
	}
	return k
}

func normalizeNominationPointer(p string) string {
	switch strings.ToLower(strings.TrimSpace(p)) {
	case "clock_hand", "axe", "dagger":
		return strings.ToLower(strings.TrimSpace(p))
	default:
		return "clock_hand"
	}
}

func normalizePointerPreference(p string) string {
	switch strings.ToLower(strings.TrimSpace(p)) {
	case "storyteller", "personal":
		return strings.ToLower(strings.TrimSpace(p))
	default:
		return "storyteller"
	}
}

func normalizeTokenArtStyle(s string) string {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "engraved_svg", "woodcut", "painted":
		return strings.ToLower(strings.TrimSpace(s))
	default:
		return "woodcut"
	}
}

func parseTableTheme(t string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(t)) {
	case "parchment_wax", "brass_slate", "woodcut_soot", "velvet_silver":
		return strings.ToLower(strings.TrimSpace(t)), true
	default:
		return "parchment_wax", false
	}
}

func normalizeTableTheme(t string, hasPro bool) string {
	parsed, ok := parseTableTheme(t)
	if !ok {
		return "parchment_wax"
	}
	if parsed != "parchment_wax" && !hasPro {
		return "parchment_wax"
	}
	return parsed
}

const maxAvatarDataURLLen = 120000

var baseAvatarPaths = map[string]bool{
	"/images/avatars/fox_lantern.webp":      true,
	"/images/avatars/owl_keys.webp":         true,
	"/images/avatars/black_cat_glass.webp":  true,
	"/images/avatars/raven_seal.webp":       true,
	"/images/avatars/badger_watchman.webp":  true,
	"/images/avatars/squirrel_scroll.webp":  true,
	"/images/avatars/hound_alchemist.webp":  true,
	"/images/avatars/hourglass_seal.webp":   true,
	"/images/avatars/stag_mist.webp":        true,
	"/images/avatars/plague_herbalist.webp": true,
	"/images/avatars/crow_magnifier.webp":   true,
	"/images/avatars/tarot_stranger.webp":   true,
	"/images/avatars/tuxedo_cat_cloak.webp": true,
	"/images/avatars/wolf_tavern.webp":      true,
	"/images/avatars/hare_bell.webp":        true,
	"/images/avatars/toad_vial.webp":        true,
}

// IsBaseAvatarURL reports whether raw is one of the 16 free built-in illustrated portraits.
func IsBaseAvatarURL(raw string) bool {
	return baseAvatarPaths[strings.TrimSpace(raw)]
}

func validateAvatarURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", nil
	}
	if IsBaseAvatarURL(trimmed) || IsHostedAvatarURL(trimmed) {
		return trimmed, nil
	}
	if len(trimmed) > maxAvatarDataURLLen {
		return "", errors.New("portrait image is too large; please choose a smaller image")
	}
	allowedPrefixes := []string{
		"data:image/jpeg;base64,",
		"data:image/png;base64,",
		"data:image/webp;base64,",
	}
	matchedPrefix := ""
	for _, p := range allowedPrefixes {
		if strings.HasPrefix(trimmed, p) {
			matchedPrefix = p
			break
		}
	}
	if matchedPrefix == "" {
		return "", errors.New("portrait must be a built-in avatar or a JPEG, PNG, or WebP image")
	}
	encoded := trimmed[len(matchedPrefix):]
	if len(encoded) == 0 {
		return "", errors.New("portrait image data is empty")
	}
	if _, err := base64.StdEncoding.DecodeString(encoded); err != nil {
		return "", errors.New("invalid portrait image encoding")
	}
	return trimmed, nil
}

// NormalizeAvatarURL returns raw if it is a free built-in portrait, or a valid custom upload when hasPro is true.
func NormalizeAvatarURL(raw string, hasPro bool) string {
	trimmed := strings.TrimSpace(raw)
	if IsBaseAvatarURL(trimmed) {
		return trimmed
	}
	if !hasPro {
		return ""
	}
	cleaned, err := validateAvatarURL(trimmed)
	if err != nil {
		return ""
	}
	return cleaned
}

func normalizeAvatarURL(raw string, hasPro bool) string {
	return NormalizeAvatarURL(raw, hasPro)
}

func parseWaxSealColor(c string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(c)) {
	case "crimson", "royal_purple", "emerald", "midnight_blue", "antique_gold", "obsidian":
		return strings.ToLower(strings.TrimSpace(c)), true
	default:
		return "crimson", false
	}
}

func normalizeWaxSealColor(c string, hasPro bool) string {
	parsed, ok := parseWaxSealColor(c)
	if !ok {
		return "crimson"
	}
	if parsed != "crimson" && !hasPro {
		return "crimson"
	}
	return parsed
}

func parseSpeakingColor(c string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(c)) {
	case "amber", "crimson", "amethyst", "sapphire", "rose", "emerald":
		return strings.ToLower(strings.TrimSpace(c)), true
	default:
		return "amber", false
	}
}

func normalizeSpeakingColor(c string, hasPro bool) string {
	parsed, ok := parseSpeakingColor(c)
	if !ok {
		return "amber"
	}
	if parsed != "amber" && !hasPro {
		return "amber"
	}
	return parsed
}

func parseNameplateTheme(t string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(t)) {
	case "", "none":
		return "none", true
	case "progress", "philadelphia", "rainbow", "trans", "nonbinary", "bi", "pan", "ace", "lesbian", "aromantic", "genderfluid", "intersex", "aboriginal", "juneteenth", "disability", "neurodiversity", "mentalhealth", "pollinators", "monarch", "oceans", "forest", "aurora", "wildflower", "darkskies", "hearth", "moonlit", "autumn":
		return strings.ToLower(strings.TrimSpace(t)), true
	default:
		return "none", false
	}
}

func normalizeNameplateTheme(t string) string {
	parsed, ok := parseNameplateTheme(t)
	if !ok {
		return "none"
	}
	return parsed
}

func parseNameplateStyle(s string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "pod", "halo", "bar":
		return strings.ToLower(strings.TrimSpace(s)), true
	default:
		return "halo", false
	}
}

func normalizeNameplateStyle(s string) string {
	parsed, ok := parseNameplateStyle(s)
	if !ok {
		return "halo"
	}
	return parsed
}

func (h *Handler) UpdateProfile(c *gin.Context) {
	if h.pool == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "database unavailable"})
		return
	}
	claims := GetClaims(c)
	if claims == nil || claims.IsGuest {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "account sign-in required"})
		return
	}

	var req updateProfileRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	u, err := h.loadUserByID(c.Request.Context(), claims.UserID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "account not found"})
		return
	}
	email := u.Email
	curName := u.DisplayName
	curPronouns := u.Pronouns
	curPttKey := u.PttKey
	curPointer := u.NominationPointer
	curPointerPref := u.PointerPreference
	curTheme := u.TableTheme
	curTokenArtStyle := u.TokenArtStyle
	curAvatar := u.AvatarURL
	curWaxSeal := u.WaxSealColor
	curSpeakingColor := u.SpeakingColor
	curNameplateTheme := u.NameplateTheme
	curNameplateStyle := u.NameplateStyle
	curVisibilityRaw := u.TableVisibilityRaw
	curKeybindsRaw := u.KeybindsRaw
	curRoleAliasesRaw := u.RoleAliasesRaw
	curCompactScriptDrawer := u.CompactScriptDrawer
	role := u.Role
	planTier := u.PlanTier
	subscriptionStatus := u.SubscriptionStatus
	emailVerified := u.EmailVerified
	patreonLinked := u.PatreonLinked
	patreonTier := u.PatreonTier
	gratisTier := u.GratisTier

	nextName := curName
	if req.DisplayName != nil {
		trimmed := strings.TrimSpace(*req.DisplayName)
		if len(trimmed) < 2 || len(trimmed) > 40 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "display name must be 2–40 characters"})
			return
		}
		nextName = trimmed
	}

	nextPronouns := curPronouns
	if req.Pronouns != nil {
		trimmed := strings.TrimSpace(*req.Pronouns)
		if len(trimmed) > 32 {
			trimmed = trimmed[:32]
		}
		nextPronouns = trimmed
	}

	nextPttKey := normalizePttKey(curPttKey)
	if req.PttKey != nil {
		nextPttKey = normalizePttKey(*req.PttKey)
	}

	effectiveTier, _, hasPro := EffectiveTierForClaims(claims, role, patreonTier, gratisTier)

	nextPointer := normalizeNominationPointer(curPointer)
	if req.NominationPointer != nil {
		nextPointer = normalizeNominationPointer(*req.NominationPointer)
	}

	nextPointerPref := normalizePointerPreference(curPointerPref)
	if req.PointerPreference != nil {
		nextPointerPref = normalizePointerPreference(*req.PointerPreference)
	}

	nextTokenArtStyle := normalizeTokenArtStyle(curTokenArtStyle)
	if req.TokenArtStyle != nil {
		nextTokenArtStyle = normalizeTokenArtStyle(*req.TokenArtStyle)
	}

	storedTheme := curTheme
	nextTheme := normalizeTableTheme(curTheme, hasPro)
	if req.TableTheme != nil {
		parsedTheme, valid := parseTableTheme(*req.TableTheme)
		if !valid {
			c.JSON(http.StatusBadRequest, gin.H{"error": "unknown table theme"})
			return
		}
		if parsedTheme != "parchment_wax" && !hasPro {
			c.JSON(http.StatusForbidden, gin.H{"error": "alternate table themes require a Supporter ($4/mo) Patreon membership"})
			return
		}
		nextTheme = parsedTheme
		storedTheme = parsedTheme
	}

	nextAvatar := curAvatar
	if req.AvatarURL != nil {
		cleanedAvatar, avatarErr := validateAvatarURL(*req.AvatarURL)
		if avatarErr != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": avatarErr.Error()})
			return
		}
		if cleanedAvatar != "" && !IsBaseAvatarURL(cleanedAvatar) && !hasPro {
			c.JSON(http.StatusForbidden, gin.H{"error": "custom uploaded portraits require a Supporter ($4/mo) Patreon membership"})
			return
		}
		nextAvatar = cleanedAvatar
	}
	effectiveAvatar := normalizeAvatarURL(nextAvatar, hasPro)

	storedWaxSeal := curWaxSeal
	nextWaxSeal := normalizeWaxSealColor(curWaxSeal, hasPro)
	if req.WaxSealColor != nil {
		parsedWax, valid := parseWaxSealColor(*req.WaxSealColor)
		if !valid {
			c.JSON(http.StatusBadRequest, gin.H{"error": "unknown wax seal color"})
			return
		}
		if parsedWax != "crimson" && !hasPro {
			c.JSON(http.StatusForbidden, gin.H{"error": "custom wax seal colors require a Supporter ($4/mo) Patreon membership"})
			return
		}
		nextWaxSeal = parsedWax
		storedWaxSeal = parsedWax
	}

	storedSpeakingColor := curSpeakingColor
	nextSpeakingColor := normalizeSpeakingColor(curSpeakingColor, hasPro)
	if req.SpeakingColor != nil {
		parsedSpeaking, valid := parseSpeakingColor(*req.SpeakingColor)
		if !valid {
			c.JSON(http.StatusBadRequest, gin.H{"error": "unknown speaking glow color"})
			return
		}
		if parsedSpeaking != "amber" && !hasPro {
			c.JSON(http.StatusForbidden, gin.H{"error": "custom speaking glow colors require a Supporter ($4/mo) Patreon membership"})
			return
		}
		nextSpeakingColor = parsedSpeaking
		storedSpeakingColor = parsedSpeaking
	}

	nextNameplateTheme := normalizeNameplateTheme(curNameplateTheme)
	if req.NameplateTheme != nil {
		parsedNP, valid := parseNameplateTheme(*req.NameplateTheme)
		if !valid {
			c.JSON(http.StatusBadRequest, gin.H{"error": "unknown nameplate theme"})
			return
		}
		nextNameplateTheme = parsedNP
	}

	nextNameplateStyle := normalizeNameplateStyle(curNameplateStyle)
	if req.NameplateStyle != nil {
		parsedStyle, valid := parseNameplateStyle(*req.NameplateStyle)
		if !valid {
			c.JSON(http.StatusBadRequest, gin.H{"error": "unknown nameplate style"})
			return
		}
		nextNameplateStyle = parsedStyle
	}

	nextVisibility := parseTableVisibility(curVisibilityRaw)
	if req.TableVisibility != nil {
		nextVisibility = *req.TableVisibility
	}
	nextVisibilityJSON, err := json.Marshal(nextVisibility)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to encode visibility preferences"})
		return
	}

	nextKeybinds := parseKeybinds(curKeybindsRaw)
	if req.Keybinds != nil {
		nextKeybinds = normalizeKeybinds(req.Keybinds)
		if ptt, ok := nextKeybinds["pushToTalk"]; ok && ptt != "" {
			nextPttKey = normalizePttKey(ptt)
		}
	} else if req.PttKey != nil && len(nextKeybinds) > 0 {
		nextKeybinds["pushToTalk"] = nextPttKey
	}
	nextKeybindsJSON, err := json.Marshal(nextKeybinds)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to encode keybind preferences"})
		return
	}

	nextRoleAliases := ParseRoleAliases(curRoleAliasesRaw)
	if req.RoleAliases != nil {
		nextRoleAliases = NormalizeRoleAliases(req.RoleAliases)
	}
	nextRoleAliasesJSON, err := json.Marshal(nextRoleAliases)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to encode role alias preferences"})
		return
	}

	nextCompactScriptDrawer := curCompactScriptDrawer
	if req.CompactScriptDrawer != nil {
		nextCompactScriptDrawer = *req.CompactScriptDrawer
	}

	_, err = h.pool.Exec(c.Request.Context(), `
		UPDATE users
		SET display_name = $2, pronouns = $3, ptt_key = $4, nomination_pointer = $5, pointer_preference = $6, table_theme = $7, token_art_style = $8, avatar_url = $9, wax_seal_color = $10, speaking_color = $11, nameplate_theme = $12, nameplate_style = $13, table_visibility = $14, keybinds = $15, role_aliases = $16, compact_script_drawer = $17, updated_at = NOW()
		WHERE id = $1
	`, claims.UserID, nextName, nextPronouns, nextPttKey, nextPointer, nextPointerPref, storedTheme, nextTokenArtStyle, nextAvatar, storedWaxSeal, storedSpeakingColor, nextNameplateTheme, nextNameplateStyle, nextVisibilityJSON, nextKeybindsJSON, nextRoleAliasesJSON, nextCompactScriptDrawer)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update profile"})
		return
	}

	supporterTier := ""
	if hasPro {
		supporterTier = effectiveTier
	}
	if h.onProfileUpdated != nil {
		h.onProfileUpdated(claims.UserID, nextName, nextPronouns, nextPointer, effectiveAvatar, nextWaxSeal, nextSpeakingColor, nextNameplateTheme, nextNameplateStyle, supporterTier)
	}

	newClaims := Claims{
		UserID:      claims.UserID,
		DisplayName: nextName,
		Role:        role,
		PlanTier:    planTier,
		IsGuest:     false,
		ViewAs:      claims.ViewAs,
	}
	ttl := 7 * 24 * time.Hour
	if claims.ViewAs != "" {
		newClaims.Role = claims.Role
		newClaims.PlanTier = claims.PlanTier
		ttl = 4 * time.Hour
	}
	token, err := SignToken(h.jwtSecret, newClaims, ttl)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to refresh token"})
		return
	}

	resp := buildUserResponse(claims.UserID, email, nextName, role, planTier, subscriptionStatus, false, emailVerified, patreonLinked, patreonTier, gratisTier)
	resp = applyViewAsToUserResponse(resp, claims.ViewAs)
	resp.Pronouns = nextPronouns
	resp.PttKey = nextPttKey
	resp.NominationPointer = nextPointer
	resp.PointerPreference = nextPointerPref
	resp.TableTheme = nextTheme
	resp.TokenArtStyle = nextTokenArtStyle
	resp.AvatarURL = effectiveAvatar
	resp.WaxSealColor = nextWaxSeal
	resp.SpeakingColor = nextSpeakingColor
	resp.NameplateTheme = nextNameplateTheme
	resp.NameplateStyle = nextNameplateStyle
	resp.TableVisibility = nextVisibility
	resp.Keybinds = nextKeybinds
	resp.RoleAliases = nextRoleAliases
	resp.CompactScriptDrawer = nextCompactScriptDrawer
	c.JSON(http.StatusOK, gin.H{
		"token": token,
		"user":  resp,
	})
}
