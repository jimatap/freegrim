package game

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"freegrim/backend/internal/auth"
	"freegrim/backend/internal/game/room"
	"freegrim/backend/internal/scripts"
)

type Room = room.Room
type State = room.State
type Player = room.Player
type Client = room.Client
type LiveRoomSummary = room.LiveRoomSummary
type VoiceAccessResult = room.VoiceAccessResult
type GameStatRecord = room.GameStatRecord

var ErrScriptRequired = errors.New("a script is required to open a table; upload or select one first")

type Hub struct {
	mu                    sync.RWMutex
	rooms                 map[string]*Room
	pool                  *pgxpool.Pool
	scripts               *scripts.Service
	onVoiceKick           func(gameCode, identity string, activeSubrooms []string)
	onVoiceDisconnectRoom func(gameCode string, activeSubrooms []string)
}

func NewHub(pool *pgxpool.Pool, scriptSvc *scripts.Service) *Hub {
	return &Hub{
		rooms:   make(map[string]*Room),
		pool:    pool,
		scripts: scriptSvc,
	}
}

func (h *Hub) SetVoiceKickHook(fn func(gameCode, identity string, activeSubrooms []string)) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.onVoiceKick = fn
}

func (h *Hub) SetVoiceDisconnectRoomHook(fn func(gameCode string, activeSubrooms []string)) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.onVoiceDisconnectRoom = fn
}

func (h *Hub) kickFromVoice(gameCode, identity string, activeSubrooms []string) {
	h.mu.RLock()
	fn := h.onVoiceKick
	h.mu.RUnlock()
	if fn != nil {
		fn(gameCode, identity, activeSubrooms)
	}
}

func (h *Hub) disconnectRoomFromVoice(gameCode string, activeSubrooms []string) {
	h.mu.RLock()
	fn := h.onVoiceDisconnectRoom
	h.mu.RUnlock()
	if fn != nil {
		fn(gameCode, activeSubrooms)
	}
}

func (h *Hub) closeRoom(gameCode string) {
	code := strings.ToUpper(strings.TrimSpace(gameCode))
	if code == "" {
		return
	}
	h.mu.Lock()
	delete(h.rooms, code)
	h.mu.Unlock()
	if h.pool != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, _ = h.pool.Exec(ctx, `UPDATE games SET is_active = FALSE, updated_at = NOW() WHERE code = $1`, code)
	}
}

// StartVoiceIdleLoop periodically checks loaded rooms for voice/video inactivity.
// After warnAfter without table actions, connected voice participants receive a
// prompt allowing any user to extend the session. After disconnectAfter, LiveKit
// rooms are torn down while the game table itself stays open.
func (h *Hub) StartVoiceIdleLoop(ctx context.Context, interval, warnAfter, disconnectAfter time.Duration) {
	if interval <= 0 {
		interval = 30 * time.Second
	}
	if disconnectAfter <= 0 {
		disconnectAfter = 30 * time.Minute
	}
	if warnAfter <= 0 || warnAfter >= disconnectAfter {
		warnAfter = disconnectAfter - 5*time.Minute
		if warnAfter < 0 {
			warnAfter = 0
		}
	}
	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				h.CheckVoiceIdleRooms(warnAfter, disconnectAfter)
			}
		}
	}()
}

// CheckVoiceIdleRooms runs one pass of voice inactivity checks across all loaded rooms.
func (h *Hub) CheckVoiceIdleRooms(warnAfter, disconnectAfter time.Duration) (warned, disconnected int) {
	h.mu.RLock()
	rooms := make([]*Room, 0, len(h.rooms))
	for _, rm := range h.rooms {
		rooms = append(rooms, rm)
	}
	h.mu.RUnlock()

	for _, rm := range rooms {
		switch rm.CheckVoiceIdle(warnAfter, disconnectAfter) {
		case "warned":
			warned++
		case "disconnected":
			disconnected++
		}
	}
	return warned, disconnected
}

func (h *Hub) CheckVoiceAccess(ctx context.Context, gameCode, identity, subroom string) VoiceAccessResult {
	rm, ok := h.GetRoom(ctx, gameCode)
	if !ok {
		return VoiceAccessResult{RoomExists: false}
	}
	return rm.CheckVoiceAccess(identity, subroom)
}

func (h *Hub) BroadcastCFVoiceUpdate(gameCode, subroom string) {
	code := strings.ToUpper(strings.TrimSpace(gameCode))
	h.mu.RLock()
	rm := h.rooms[code]
	h.mu.RUnlock()
	if rm != nil {
		rm.BroadcastCFVoiceUpdate(subroom)
	}
}

// StartEvictionLoop periodically flushes and evicts idle rooms with zero connected
// clients from in-memory storage to prevent unbounded memory growth.
// Evicted rooms are reloaded transparently from PostgreSQL if someone rejoins later.
func (h *Hub) StartEvictionLoop(ctx context.Context, interval, idleTTL time.Duration) {
	if interval <= 0 {
		interval = 5 * time.Minute
	}
	if idleTTL <= 0 {
		idleTTL = 30 * time.Minute
	}
	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				h.EvictIdleRooms(idleTTL)
			}
		}
	}()
}

// EvictIdleRooms removes rooms with zero connected clients that have been idle for idleTTL.
func (h *Hub) EvictIdleRooms(idleTTL time.Duration) int {
	h.mu.RLock()
	candidates := make(map[string]*Room)
	for code, rm := range h.rooms {
		if rm.IsIdle(idleTTL) {
			candidates[code] = rm
		}
	}
	h.mu.RUnlock()
	if len(candidates) == 0 {
		return 0
	}

	evicted := 0
	for code, rm := range candidates {
		// Flush latest state before dropping from memory.
		snap, stillIdle := rm.SnapshotIfIdle(idleTTL)
		if !stillIdle {
			continue
		}
		h.persistState(&snap)

		h.mu.Lock()
		if cur, ok := h.rooms[code]; ok && cur == rm && cur.IsIdle(idleTTL) {
			delete(h.rooms, code)
			evicted++
		}
		h.mu.Unlock()
	}
	return evicted
}

func (h *Hub) CanHost(ctx context.Context, userID string) (bool, error) {
	if h.pool == nil {
		// In memory-only dev mode without Postgres, allow signed-in accounts to host.
		return strings.TrimSpace(userID) != "", nil
	}
	var role, patreonTier, gratisTier string
	err := h.pool.QueryRow(ctx, `
		SELECT role, COALESCE(patreon_tier, 'none'), COALESCE(gratis_tier, 'none')
		FROM users WHERE id = $1
	`, userID).Scan(&role, &patreonTier, &gratisTier)
	if err != nil {
		return false, err
	}
	_, canHost, _ := auth.EffectiveTier(role, patreonTier, gratisTier)
	return canHost, nil
}

func (h *Hub) CreateGame(ctx context.Context, hostID, hostName, gameName, scriptID string, customScript *scripts.Script, secretKnock, secretKnockScope string) (*Room, error) {
	var sc scripts.Script
	hasScript := false
	if customScript != nil && len(customScript.Roles) > 0 {
		sc = *customScript
		hasScript = true
	} else if strings.TrimSpace(scriptID) != "" {
		if saved, ok, err := h.scripts.GetForUser(ctx, hostID, scriptID); err == nil && ok && len(saved.Roles) > 0 {
			sc = saved
			hasScript = true
		}
	}
	if !hasScript {
		return nil, ErrScriptRequired
	}
	if strings.TrimSpace(gameName) == "" {
		gameName = sc.Name + " Table"
	}

	pointerStyle := "clock_hand"
	hostAvatar := ""
	hostSpeakingColor := "amber"
	hostSupporterTier := ""
	tableVisibility := room.DefaultTableVisibility()
	var hostRoleAliases map[string]string
	if h.pool != nil {
		var ps, av, spk, role, patreonTier, gratisTier string
		var visRaw, aliasesRaw []byte
		if err := h.pool.QueryRow(ctx, `
			SELECT COALESCE(nomination_pointer, 'clock_hand'), COALESCE(avatar_url, ''),
			       COALESCE(speaking_color, 'amber'), table_visibility, role_aliases,
			       role, COALESCE(patreon_tier, 'none'), COALESCE(gratis_tier, 'none')
			FROM users WHERE id = $1
		`, hostID).Scan(&ps, &av, &spk, &visRaw, &aliasesRaw, &role, &patreonTier, &gratisTier); err == nil {
			if ps != "" {
				pointerStyle = room.NormalizePointerStyle(ps)
			}
			if len(visRaw) > 0 {
				_ = json.Unmarshal(visRaw, &tableVisibility)
			}
			if parsed := auth.ParseRoleAliases(aliasesRaw); len(parsed) > 0 {
				hostRoleAliases = parsed
			}
			eff, _, hasPro := auth.EffectiveTier(role, patreonTier, gratisTier)
			hostAvatar = auth.NormalizeAvatarURL(av, hasPro)
			if hasPro {
				hostSpeakingColor = room.NormalizeSpeakingColor(spk)
				hostSupporterTier = eff
			}
		}
	}

	cleanedKnock := room.NormalizeSecretKnock(secretKnock)
	cleanedKnockScope := ""
	if cleanedKnock != "" {
		cleanedKnockScope = room.NormalizeSecretKnockScope(secretKnockScope)
	}

	code := generateCode()
	state := &State{
		Code:              code,
		Name:              strings.TrimSpace(gameName),
		HostUserID:        hostID,
		HostName:          hostName,
		HostAvatarURL:     hostAvatar,
		HostSpeakingColor: hostSpeakingColor,
		HostSupporterTier: hostSupporterTier,
		CoHostInviteToken: generateCoHostToken(),
		SecretKnock:       cleanedKnock,
		SecretKnockScope:  cleanedKnockScope,
		Script:            sc,
		Phase:             "day",
		DayNumber:         0,
		Players:           []*Player{},
		VoteHistory:       []room.VoteRecord{},
		Bluffs:            []string{},
		PointerStyle:      pointerStyle,
		Visibility:        &tableVisibility,
		RoleAliases:       hostRoleAliases,
	}

	rm := room.NewRoom(state, func(s *State) {
		h.persistState(s)
	})
	rm.SetResultRecorder(h.recordGameStats)
	rm.SetVoiceKickHook(h.kickFromVoice)
	rm.SetVoiceDisconnectRoomHook(h.disconnectRoomFromVoice)
	rm.SetCloseRoomHook(h.closeRoom)

	h.mu.Lock()
	h.rooms[code] = rm
	h.mu.Unlock()

	if h.pool != nil {
		payload, _ := json.Marshal(state)
		var hostUUID any
		if _, err := uuid.Parse(hostID); err == nil {
			hostUUID = hostID
		}
		_, _ = h.pool.Exec(ctx, `
			INSERT INTO games (id, code, host_user_id, host_name, script_id, script_name, state)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
		`, uuid.New(), code, hostUUID, hostName, sc.ID, sc.Name, payload)
	}

	return rm, nil
}

func (h *Hub) GetRoom(ctx context.Context, code string) (*Room, bool) {
	code = strings.ToUpper(strings.TrimSpace(code))
	h.mu.RLock()
	rm, ok := h.rooms[code]
	h.mu.RUnlock()
	if ok {
		return rm, true
	}

	if h.pool == nil {
		return nil, false
	}
	var raw []byte
	err := h.pool.QueryRow(ctx, `
		SELECT state FROM games WHERE code = $1 AND is_active = TRUE
	`, code).Scan(&raw)
	if err != nil {
		return nil, false
	}
	var state State
	if err := json.Unmarshal(raw, &state); err != nil {
		return nil, false
	}
	if strings.TrimSpace(state.CoHostInviteToken) == "" {
		state.CoHostInviteToken = generateCoHostToken()
	}
	if state.HostUserID != "" {
		var ps, av, spk, role, patreonTier, gratisTier string
		if err := h.pool.QueryRow(ctx, `
			SELECT COALESCE(nomination_pointer, 'clock_hand'), COALESCE(avatar_url, ''),
			       COALESCE(speaking_color, 'amber'),
			       role, COALESCE(patreon_tier, 'none'), COALESCE(gratis_tier, 'none')
			FROM users WHERE id = $1
		`, state.HostUserID).Scan(&ps, &av, &spk, &role, &patreonTier, &gratisTier); err == nil {
			if ps != "" {
				state.PointerStyle = room.NormalizePointerStyle(ps)
			}
			eff, _, hasPro := auth.EffectiveTier(role, patreonTier, gratisTier)
			state.HostAvatarURL = auth.NormalizeAvatarURL(av, hasPro)
			if hasPro {
				state.HostSpeakingColor = room.NormalizeSpeakingColor(spk)
				state.HostSupporterTier = eff
			} else {
				state.HostSpeakingColor = "amber"
				state.HostSupporterTier = ""
			}
		}
	}
	rm = room.NewRoom(&state, func(s *State) {
		h.persistState(s)
	})
	rm.SetResultRecorder(h.recordGameStats)
	rm.SetVoiceKickHook(h.kickFromVoice)
	rm.SetVoiceDisconnectRoomHook(h.disconnectRoomFromVoice)
	rm.SetCloseRoomHook(h.closeRoom)
	h.mu.Lock()
	h.rooms[code] = rm
	h.mu.Unlock()
	return rm, true
}

// GetUserCosmetics returns a signed-in user's profile cosmetics
// (supporter-gated portrait, wax seal color, speaking glow color, supporter tier badge,
// plus free nameplate theme and style).
func (h *Hub) GetUserCosmetics(ctx context.Context, userID string, claims ...*auth.Claims) (avatarURL, waxSealColor, speakingColor, nameplateTheme, nameplateStyle, supporterTier, pronouns string) {
	if h.pool == nil || strings.TrimSpace(userID) == "" {
		return "", "crimson", "amber", "none", "halo", "", ""
	}
	var activeClaims *auth.Claims
	if len(claims) > 0 {
		activeClaims = claims[0]
	}
	var av, wax, spk, npTheme, npStyle, role, patreonTier, gratisTier, dbPronouns string
	err := h.pool.QueryRow(ctx, `
		SELECT COALESCE(avatar_url, ''), COALESCE(wax_seal_color, 'crimson'),
		       COALESCE(speaking_color, 'amber'),
		       COALESCE(nameplate_theme, 'none'), COALESCE(nameplate_style, 'halo'),
		       role, COALESCE(patreon_tier, 'none'), COALESCE(gratis_tier, 'none'),
		       COALESCE(pronouns, '')
		FROM users WHERE id = $1
	`, userID).Scan(&av, &wax, &spk, &npTheme, &npStyle, &role, &patreonTier, &gratisTier, &dbPronouns)
	if err != nil {
		return "", "crimson", "amber", "none", "halo", "", ""
	}
	cleanPronouns := strings.TrimSpace(dbPronouns)
	if len(cleanPronouns) > 32 {
		cleanPronouns = cleanPronouns[:32]
	}
	cleanNPTheme := room.NormalizeNameplateTheme(npTheme)
	cleanNPStyle := room.NormalizeNameplateStyle(npStyle)
	eff, _, hasPro := auth.EffectiveTierForClaims(activeClaims, role, patreonTier, gratisTier)
	cleanAvatar := auth.NormalizeAvatarURL(av, hasPro)
	if !hasPro {
		return cleanAvatar, "crimson", "amber", cleanNPTheme, cleanNPStyle, "", cleanPronouns
	}
	return cleanAvatar, room.NormalizeWaxSealColor(wax), room.NormalizeSpeakingColor(spk), cleanNPTheme, cleanNPStyle, eff, cleanPronouns
}

// ApplyUserProfileUpdate propagates a user's updated preferences (display name,
// pronouns, Storyteller nomination pointer, custom portrait, wax seal color,
// speaking glow color, nameplate theme/style, and supporter flair) into every active room they host or participate in.
func (h *Hub) ApplyUserProfileUpdate(userID, displayName, pronouns, pointerStyle, avatarURL, waxSealColor, speakingColor, nameplateTheme, nameplateStyle, supporterTier string) {
	if strings.TrimSpace(userID) == "" {
		return
	}
	h.mu.RLock()
	rooms := make([]*Room, 0, len(h.rooms))
	for _, r := range h.rooms {
		rooms = append(rooms, r)
	}
	h.mu.RUnlock()

	for _, r := range rooms {
		r.ApplyUserProfileUpdate(userID, displayName, pronouns, pointerStyle, avatarURL, waxSealColor, speakingColor, nameplateTheme, nameplateStyle, supporterTier)
	}
}

func (h *Hub) FlushAll(ctx context.Context) {
	if h.pool == nil {
		return
	}
	h.mu.RLock()
	rooms := make([]*Room, 0, len(h.rooms))
	for _, r := range h.rooms {
		rooms = append(rooms, r)
	}
	h.mu.RUnlock()

	for _, r := range rooms {
		cp := r.SnapshotFor("", true)
		payload, err := json.Marshal(&cp)
		if err != nil {
			continue
		}
		_, _ = h.pool.Exec(ctx, `
			UPDATE games
			SET script_id = $2, script_name = $3, state = $4, updated_at = NOW()
			WHERE code = $1
		`, cp.Code, cp.Script.ID, cp.Script.Name, payload)
	}
}

func (h *Hub) recordGameStats(records []GameStatRecord) {
	if h.pool == nil || len(records) == 0 {
		return
	}
	ctx := context.Background()
	for _, rec := range records {
		_, _ = h.pool.Exec(ctx, `
			INSERT INTO player_game_stats (id, user_id, game_code, script_name, role_id, role_name, team, alignment, won)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		`, uuid.New(), rec.UserID, rec.GameCode, rec.ScriptName, rec.RoleID, rec.RoleName, rec.Team, rec.Alignment, rec.Won)
	}
}

func (h *Hub) persistState(s *State) {
	if h.pool == nil {
		return
	}
	payload, err := json.Marshal(s)
	if err != nil {
		return
	}
	_, _ = h.pool.Exec(context.Background(), `
		UPDATE games
		SET script_id = $2, script_name = $3, state = $4, updated_at = NOW()
		WHERE code = $1
	`, s.Code, s.Script.ID, s.Script.Name, payload)
}

const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

func generateCode() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	for i := range b {
		b[i] = codeAlphabet[int(b[i])%len(codeAlphabet)]
	}
	return string(b)
}

func generateCoHostToken() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return strings.ReplaceAll(uuid.NewString(), "-", "")
	}
	return hex.EncodeToString(b)
}

type HubStatsSnapshot struct {
	ActiveRooms        int               `json:"activeRooms"`
	LoadedRooms        int               `json:"loadedRooms"`
	ActiveConnections  int               `json:"activeConnections"`
	ActivePlayers      int               `json:"activePlayers"`
	ActiveStorytellers int               `json:"activeStorytellers"`
	ActiveSpectators   int               `json:"activeSpectators"`
	Rooms              []LiveRoomSummary `json:"rooms"`
}

func (h *Hub) StatsSnapshot() HubStatsSnapshot {
	h.mu.RLock()
	rooms := make([]*Room, 0, len(h.rooms))
	for _, rm := range h.rooms {
		rooms = append(rooms, rm)
	}
	h.mu.RUnlock()

	snap := HubStatsSnapshot{
		LoadedRooms: len(rooms),
		Rooms:       make([]LiveRoomSummary, 0),
	}
	for _, rm := range rooms {
		summary := rm.SummarySnapshot()
		if summary.ConnectedClients > 0 {
			snap.ActiveRooms++
			snap.ActiveConnections += summary.ConnectedClients
			snap.ActivePlayers += summary.ConnectedPlayers
			snap.ActiveStorytellers += summary.Storytellers
			snap.ActiveSpectators += summary.Spectators
			snap.Rooms = append(snap.Rooms, summary)
		}
	}
	sort.Slice(snap.Rooms, func(i, j int) bool {
		if snap.Rooms[i].ConnectedClients != snap.Rooms[j].ConnectedClients {
			return snap.Rooms[i].ConnectedClients > snap.Rooms[j].ConnectedClients
		}
		return snap.Rooms[i].Code < snap.Rooms[j].Code
	})
	return snap
}
