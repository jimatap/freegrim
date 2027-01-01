package auth

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const userProfileColumns = `
	id, COALESCE(email, ''), COALESCE(password_hash, ''), display_name, COALESCE(pronouns, ''),
	COALESCE(ptt_key, 'KeyV'), COALESCE(nomination_pointer, 'clock_hand'),
	COALESCE(pointer_preference, 'storyteller'),
	COALESCE(table_theme, 'parchment_wax'), COALESCE(token_art_style, 'woodcut'), COALESCE(avatar_url, ''),
	COALESCE(wax_seal_color, 'crimson'), COALESCE(speaking_color, 'amber'),
	COALESCE(nameplate_theme, 'none'), COALESCE(nameplate_style, 'halo'), table_visibility, keybinds, role_aliases,
	COALESCE(compact_script_drawer, FALSE),
	role, plan_tier, subscription_status,
	COALESCE(email_verified, FALSE), (patreon_user_id IS NOT NULL), COALESCE(patreon_tier, 'none'), COALESCE(gratis_tier, 'none')
`

type userRow struct {
	ID                 uuid.UUID
	Email              string
	PasswordHash       string
	DisplayName        string
	Pronouns           string
	PttKey             string
	NominationPointer  string
	PointerPreference  string
	TableTheme         string
	TokenArtStyle      string
	AvatarURL          string
	WaxSealColor       string
	SpeakingColor      string
	NameplateTheme     string
	NameplateStyle     string
	TableVisibilityRaw  []byte
	KeybindsRaw         []byte
	RoleAliasesRaw      []byte
	CompactScriptDrawer bool
	Role                string
	PlanTier           string
	SubscriptionStatus string
	EmailVerified      bool
	PatreonLinked      bool
	PatreonTier        string
	GratisTier         string
}

func scanUserRow(row pgx.Row) (userRow, error) {
	var u userRow
	err := row.Scan(
		&u.ID, &u.Email, &u.PasswordHash, &u.DisplayName, &u.Pronouns,
		&u.PttKey, &u.NominationPointer, &u.PointerPreference,
		&u.TableTheme, &u.TokenArtStyle, &u.AvatarURL,
		&u.WaxSealColor, &u.SpeakingColor,
		&u.NameplateTheme, &u.NameplateStyle, &u.TableVisibilityRaw, &u.KeybindsRaw, &u.RoleAliasesRaw,
		&u.CompactScriptDrawer,
		&u.Role, &u.PlanTier, &u.SubscriptionStatus,
		&u.EmailVerified, &u.PatreonLinked, &u.PatreonTier, &u.GratisTier,
	)
	return u, err
}

func (h *Handler) loadUserByID(ctx context.Context, userID string) (userRow, error) {
	row := h.pool.QueryRow(ctx, `SELECT `+userProfileColumns+` FROM users WHERE id = $1`, userID)
	return scanUserRow(row)
}

func (h *Handler) loadUserByEmail(ctx context.Context, email string) (userRow, error) {
	row := h.pool.QueryRow(ctx, `SELECT `+userProfileColumns+` FROM users WHERE email = $1`, email)
	return scanUserRow(row)
}

func (u userRow) toUserResponse(viewAs string) userResponse {
	resp := buildUserResponse(
		u.ID.String(), u.Email, u.DisplayName, u.Role, u.PlanTier, u.SubscriptionStatus,
		false, u.EmailVerified, u.PatreonLinked, u.PatreonTier, u.GratisTier,
	)
	resp = applyViewAsToUserResponse(resp, viewAs)
	resp.Pronouns = u.Pronouns
	resp.PttKey = normalizePttKey(u.PttKey)
	resp.NominationPointer = normalizeNominationPointer(u.NominationPointer)
	resp.PointerPreference = normalizePointerPreference(u.PointerPreference)
	resp.TableTheme = normalizeTableTheme(u.TableTheme, resp.HasPro)
	resp.TokenArtStyle = normalizeTokenArtStyle(u.TokenArtStyle)
	resp.AvatarURL = normalizeAvatarURL(u.AvatarURL, resp.HasPro)
	resp.WaxSealColor = normalizeWaxSealColor(u.WaxSealColor, resp.HasPro)
	resp.SpeakingColor = normalizeSpeakingColor(u.SpeakingColor, resp.HasPro)
	resp.NameplateTheme = normalizeNameplateTheme(u.NameplateTheme)
	resp.NameplateStyle = normalizeNameplateStyle(u.NameplateStyle)
	resp.TableVisibility = parseTableVisibility(u.TableVisibilityRaw)
	resp.Keybinds = parseKeybinds(u.KeybindsRaw)
	resp.RoleAliases = ParseRoleAliases(u.RoleAliasesRaw)
	resp.CompactScriptDrawer = u.CompactScriptDrawer
	return resp
}
