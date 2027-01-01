package room

import (
	"crypto/subtle"
	"encoding/json"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

const (
	MaxPlayers        = 15
	MaxWanderers      = 5
	MaxTotalSeats     = MaxPlayers + MaxWanderers
	DefaultVoteStepMs = int64(1000)
	MinVoteStepMs     = int64(250)
	MaxVoteStepMs     = int64(1500)
)

type Client struct {
	ID             string
	Name           string
	Pronouns       string
	AvatarURL      string
	WaxSealColor   string
	SpeakingColor  string
	NameplateTheme string
	NameplateStyle string
	SupporterTier  string
	IsStoryteller  bool
	IsSpectator    bool
	Conn           *websocket.Conn
	Send           chan []byte
}

type GameStatRecord struct {
	UserID     string
	GameCode   string
	ScriptName string
	RoleID     string
	RoleName   string
	Team       string
	Alignment  string
	Won        bool
}

type Room struct {
	mu                sync.RWMutex
	State             *State
	clients           map[*Client]bool
	privateRoomAccess map[string]map[string]bool
	knockVerified     map[string]bool
	lastActivity      time.Time
	onSave            func(*State)
	onRecordResult        func([]GameStatRecord)
	onVoiceKick           func(gameCode, identity string, activeSubrooms []string)
	onVoiceDisconnectRoom func(gameCode string, activeSubrooms []string)
	onCloseRoom           func(gameCode string)
	voiceTokenIssued      bool
	voiceIdleWarned       bool
	voteTimerGen          uint64
	voteTimer             *time.Timer
}

func NewRoom(state *State, onSave func(*State)) *Room {
	if state != nil && state.Visibility == nil {
		vis := DefaultTableVisibility()
		state.Visibility = &vis
	}
	return &Room{
		State:             state,
		clients:           make(map[*Client]bool),
		privateRoomAccess: make(map[string]map[string]bool),
		knockVerified:     make(map[string]bool),
		lastActivity:      time.Now(),
		onSave:            onSave,
	}
}

// IsIdle reports whether the room has no active WebSocket connections and has been
// untouched for at least idleTTL.
func (r *Room) IsIdle(idleTTL time.Duration) bool {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return len(r.clients) == 0 && time.Since(r.lastActivity) >= idleTTL
}

// VoiceAccessResult describes a user's voice-room permissions for a table.

// SetLastActivity updates the room's last activity timestamp (used by tests and lifecycle hooks).
func (r *Room) SetLastActivity(t time.Time) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.lastActivity = t
}

func (r *Room) hasSpectatorLocked(userID string) bool {
	if userID == "" {
		return false
	}
	for _, sp := range r.State.Spectators {
		if sp != nil && sp.ID == userID {
			return true
		}
	}
	return false
}

func (r *Room) isKnockVerifiedLocked(userID string) bool {
	if r.State.SecretKnock == "" {
		return true
	}
	if userID == "" {
		return false
	}
	if r.knockVerified != nil && r.knockVerified[userID] {
		return true
	}
	if p := r.findPlayer(userID); p != nil && !p.IsEmpty {
		return true
	}
	return false
}

// SecretKnockScope returns the normalized Secret Knock scope ("players" or "all", or "" when disabled).
func (r *Room) SecretKnockScope() string {
	r.mu.RLock()
	defer r.mu.RUnlock()
	if r.State.SecretKnock == "" {
		return ""
	}
	return NormalizeSecretKnockScope(r.State.SecretKnockScope)
}

// VerifySecretKnock reports whether the caller is allowed to enter the room without mutating state.
func (r *Room) VerifySecretKnock(userID string, isStoryteller, isSpectator bool, knock string) bool {
	r.mu.RLock()
	defer r.mu.RUnlock()
	if r.State.SecretKnock == "" || isStoryteller {
		return true
	}
	if r.isKnockVerifiedLocked(userID) {
		return true
	}
	scope := NormalizeSecretKnockScope(r.State.SecretKnockScope)
	if isSpectator && scope == "players" {
		return true
	}
	if isSpectator && userID != "" && r.hasSpectatorLocked(userID) {
		return true
	}
	cleaned := strings.TrimSpace(knock)
	return secretKnockMatches(cleaned, r.State.SecretKnock)
}

func secretKnockMatches(candidate, expected string) bool {
	if candidate == "" || expected == "" {
		return false
	}
	a := []byte(strings.ToLower(candidate))
	b := []byte(strings.ToLower(expected))
	if len(a) != len(b) {
		return false
	}
	return subtle.ConstantTimeCompare(a, b) == 1
}

// CheckAndRecordSecretKnock validates the Secret Knock for a connecting client and records
// verification so refreshes and seat claims work seamlessly.
func (r *Room) CheckAndRecordSecretKnock(userID string, isStoryteller, isSpectator bool, knock string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.State.SecretKnock == "" || isStoryteller {
		if userID != "" {
			if r.knockVerified == nil {
				r.knockVerified = make(map[string]bool)
			}
			r.knockVerified[userID] = true
		}
		return true
	}
	if r.isKnockVerifiedLocked(userID) {
		return true
	}
	cleaned := strings.TrimSpace(knock)
	if secretKnockMatches(cleaned, r.State.SecretKnock) {
		if userID != "" {
			if r.knockVerified == nil {
				r.knockVerified = make(map[string]bool)
			}
			r.knockVerified[userID] = true
		}
		return true
	}
	scope := NormalizeSecretKnockScope(r.State.SecretKnockScope)
	if isSpectator && (scope == "players" || (userID != "" && r.hasSpectatorLocked(userID))) {
		return true
	}
	return false
}

// SnapshotFor returns a thread-safe state view for the given viewer.
func (r *Room) SnapshotFor(viewerID string, isStoryteller bool, isSpectator ...bool) State {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.State.ViewFor(viewerID, isStoryteller, isSpectator...)
}

// SnapshotIfIdle returns a full state snapshot if the room currently has zero connected
// clients and has been idle for at least idleTTL.
func (r *Room) SnapshotIfIdle(idleTTL time.Duration) (State, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	if len(r.clients) > 0 || time.Since(r.lastActivity) < idleTTL {
		return State{}, false
	}
	return r.State.ViewFor("", true), true
}

type LiveRoomSummary struct {
	Code              string   `json:"code"`
	Name              string   `json:"name"`
	HostName          string   `json:"hostName"`
	ScriptName        string   `json:"scriptName"`
	Phase             string   `json:"phase"`
	DayNumber         int      `json:"dayNumber"`
	ConnectedClients  int      `json:"connectedClients"`
	SeatedPlayers     int      `json:"seatedPlayers"`
	ConnectedPlayers  int      `json:"connectedPlayers"`
	Storytellers      int      `json:"storytellers"`
	Spectators        int      `json:"spectators"`
	VoiceParticipants int      `json:"voiceParticipants"`
	ActiveMyths       []string `json:"activeMyths,omitempty"`
}

func (r *Room) SummarySnapshot() LiveRoomSummary {
	r.mu.RLock()
	defer r.mu.RUnlock()

	connectedClients := len(r.clients)
	storytellers := 0
	spectators := 0
	connectedPlayers := 0
	for c := range r.clients {
		switch {
		case c.IsStoryteller:
			storytellers++
		case c.IsSpectator:
			spectators++
		default:
			connectedPlayers++
		}
	}
	seated := 0
	for _, p := range r.State.Players {
		if !p.IsEmpty {
			seated++
		}
	}
	myths := make([]string, len(r.State.ActiveMyths))
	copy(myths, r.State.ActiveMyths)

	return LiveRoomSummary{
		Code:              r.State.Code,
		Name:              r.State.Name,
		HostName:          r.State.HostName,
		ScriptName:        r.State.Script.Name,
		Phase:             r.State.Phase,
		DayNumber:         r.State.DayNumber,
		ConnectedClients:  connectedClients,
		SeatedPlayers:     seated,
		ConnectedPlayers:  connectedPlayers,
		Storytellers:      storytellers,
		Spectators:        spectators,
		VoiceParticipants: len(r.State.VoicePresence),
		ActiveMyths:       myths,
	}
}

func (r *Room) SetResultRecorder(fn func([]GameStatRecord)) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.onRecordResult = fn
}

func (r *Room) SetVoiceKickHook(fn func(gameCode, identity string, activeSubrooms []string)) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.onVoiceKick = fn
}

func (r *Room) SetVoiceDisconnectRoomHook(fn func(gameCode string, activeSubrooms []string)) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.onVoiceDisconnectRoom = fn
}

func (r *Room) SetCloseRoomHook(fn func(gameCode string)) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.onCloseRoom = fn
}

// CheckVoiceIdle evaluates whether active voice/video participants in this room
// should receive an inactivity warning or be disconnected from LiveKit.
// The game table itself remains open and intact.
// Returns "warned", "disconnected", or "".
func (r *Room) CheckVoiceIdle(warnAfter, disconnectAfter time.Duration) string {
	r.mu.Lock()
	defer r.mu.Unlock()

	hasVoice := len(r.State.VoicePresence) > 0 || r.voiceTokenIssued
	if !hasVoice {
		r.voiceIdleWarned = false
		return ""
	}

	idle := time.Since(r.lastActivity)
	if disconnectAfter > 0 && idle >= disconnectAfter {
		seen := make(map[string]struct{})
		var subrooms []string
		addSubroom := func(sr string) {
			if sr == "" {
				return
			}
			if _, ok := seen[sr]; ok {
				return
			}
			seen[sr] = struct{}{}
			subrooms = append(subrooms, sr)
		}
		for _, sr := range r.State.VoicePresence {
			addSubroom(sr)
		}
		for sr := range r.privateRoomAccess {
			addSubroom(sr)
		}

		r.State.VoicePresence = nil
		r.State.VoiceJoinRequests = nil
		r.State.VoiceInvites = nil
		r.privateRoomAccess = make(map[string]map[string]bool)
		r.voiceTokenIssued = false
		r.voiceIdleWarned = false

		r.broadcastEventLocked(map[string]any{
			"type": "voice_idle_disconnect",
		})
		r.broadcastLocked()
		r.saveLocked()

		hook := r.onVoiceDisconnectRoom
		code := r.State.Code
		if hook != nil && code != "" {
			go hook(code, subrooms)
		}
		return "disconnected"
	}

	if warnAfter > 0 && idle >= warnAfter && !r.voiceIdleWarned {
		r.voiceIdleWarned = true
		r.broadcastEventLocked(map[string]any{
			"type": "voice_idle_warning",
		})
		return "warned"
	}

	return ""
}

// IsSpectator reports whether the given identity is currently a spectator in this room
// (and not a Storyteller, Co-Storyteller, or seated player).
func (r *Room) IsSpectator(identity string) bool {
	if identity == "" {
		return false
	}
	r.mu.RLock()
	defer r.mu.RUnlock()
	if identity == r.State.HostUserID {
		return false
	}
	if r.State.FindCoHost(identity) != nil {
		return false
	}
	for _, p := range r.State.Players {
		if !p.IsEmpty && p.ID == identity {
			return false
		}
	}
	for _, sp := range r.State.Spectators {
		if sp.ID == identity {
			return true
		}
	}
	return false
}

// SpectatorCanSeeGrim reports whether the given identity currently has Grimoire access
// (true for Storytellers/Co-Storytellers and Grim-approved spectators).
func (r *Room) SpectatorCanSeeGrim(identity string) bool {
	if identity == "" {
		return false
	}
	r.mu.RLock()
	defer r.mu.RUnlock()
	if identity == r.State.HostUserID {
		return true
	}
	if r.State.FindCoHost(identity) != nil {
		return true
	}
	return r.State.SpectatorCanSeeGrim(identity)
}

func (r *Room) IsBanned(playerID string) bool {
	if playerID == "" {
		return false
	}
	r.mu.RLock()
	defer r.mu.RUnlock()
	for _, id := range r.State.BannedIDs {
		if id == playerID {
			return true
		}
	}
	return false
}

func (r *Room) AddClient(c *Client) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.lastActivity = time.Now()
	for _, id := range r.State.BannedIDs {
		if id == c.ID && c.ID != r.State.HostUserID {
			if c.Conn != nil {
				_ = c.Conn.Close()
			}
			return
		}
	}
	r.clients[c] = true

	// Ensure player exists or mark connected.
	found := false
	for _, p := range r.State.Players {
		if p.ID == c.ID {
			p.Connected = true
			if c.Name != "" {
				p.Name = c.Name
			}
			if c.Pronouns != "" {
				p.Pronouns = c.Pronouns
			}
			p.AvatarURL = c.AvatarURL
			p.WaxSealColor = normalizeWaxSealColor(c.WaxSealColor)
			p.SpeakingColor = normalizeSpeakingColor(c.SpeakingColor)
			p.NameplateTheme = normalizeNameplateTheme(c.NameplateTheme)
			p.NameplateStyle = normalizeNameplateStyle(c.NameplateStyle)
			p.SupporterTier = c.SupporterTier
			if p.IsStoryteller {
				c.IsStoryteller = true
			}
			found = true
			break
		}
	}
	if !found {
		isST := (r.State.HostUserID != "" && c.ID == r.State.HostUserID) || c.IsStoryteller || r.State.FindCoHost(c.ID) != nil
		c.IsStoryteller = isST
		if isST {
			c.IsSpectator = false
		} else {
			// Everyone who is not the Storyteller and not already occupying a seat enters
			// as an unspoiled Spectator. They can sit down via take_seat / claim_seat or
			// be seated by the Storyteller as a Wanderer (up to MaxTotalSeats).
			c.IsSpectator = true
			specFound := false
			for _, sp := range r.State.Spectators {
				if sp.ID == c.ID {
					sp.Connected = true
					if c.Name != "" {
						sp.Name = c.Name
					}
					specFound = true
					break
				}
			}
			if !specFound {
				r.State.Spectators = append(r.State.Spectators, &Spectator{
					ID:        c.ID,
					Name:      c.Name,
					Connected: true,
				})
			}
		}
	}
	r.updateHostConnectedLocked()
	r.broadcastLocked()
	r.saveLocked()
}

func (r *Room) RemoveClient(c *Client) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.lastActivity = time.Now()
	delete(r.clients, c)
	stillConnected := false
	for other := range r.clients {
		if other.ID == c.ID {
			stillConnected = true
			break
		}
	}
	if !stillConnected && r.State.VoicePresence != nil {
		if _, exists := r.State.VoicePresence[c.ID]; exists {
			delete(r.State.VoicePresence, c.ID)
			if len(r.State.VoicePresence) == 0 {
				r.State.VoicePresence = nil
			}
			r.pruneVoiceJoinRequestsLocked()
		}
	}
	for _, p := range r.State.Players {
		if p.ID == c.ID {
			p.Connected = false
			break
		}
	}
	if !stillConnected && c.IsSpectator && len(r.State.Spectators) > 0 {
		next := make([]*Spectator, 0, len(r.State.Spectators))
		for _, sp := range r.State.Spectators {
			if sp.ID == c.ID {
				// Keep spectator record across page refreshes if they have Grim access/state or spoiled-chat opt-in.
				if sp.GrimApproved || sp.GrimSeen || sp.GrimRequested || sp.SpoiledChatOptIn {
					sp.Connected = false
					next = append(next, sp)
				}
				continue
			}
			next = append(next, sp)
		}
		r.State.Spectators = next
	}
	close(c.Send)
	r.updateHostConnectedLocked()
	r.broadcastLocked()
	r.saveLocked()
}

func (r *Room) IsCoHost(userID string) bool {
	if strings.TrimSpace(userID) == "" {
		return false
	}
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.State.FindCoHost(userID) != nil
}

func (r *Room) AcceptCoHostInvite(userID, name, avatarURL, speakingColor, supporterTier, token string) bool {
	if strings.TrimSpace(userID) == "" || strings.TrimSpace(token) == "" {
		return false
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.State.CoHostInviteToken == "" || r.State.CoHostInviteToken != token {
		return false
	}
	if userID == r.State.HostUserID {
		return false
	}
	r.State.NormalizeCoHosts()
	display := strings.TrimSpace(name)
	if display == "" {
		display = "Storyteller"
	}
	// If already a Co-ST, allow reconnecting via the invite link and refresh profile.
	if existing := r.State.FindCoHost(userID); existing != nil {
		existing.Name = display
		existing.AvatarURL = avatarURL
		existing.SpeakingColor = normalizeSpeakingColor(speakingColor)
		existing.SupporterTier = supporterTier
		existing.Connected = true
		r.State.NormalizeCoHosts()
		r.saveLocked()
		return true
	}
	if len(r.State.CoHosts) >= MaxCoHosts {
		return false
	}
	r.removeFromPlayersOrSpectatorsLocked(userID)
	r.State.CoHosts = append(r.State.CoHosts, &CoStoryteller{
		ID:            userID,
		Name:          display,
		AvatarURL:     avatarURL,
		SpeakingColor: normalizeSpeakingColor(speakingColor),
		SupporterTier: supporterTier,
		Connected:     true,
	})
	r.State.NormalizeCoHosts()
	r.saveLocked()
	return true
}

func (r *Room) updateHostConnectedLocked() {
	r.State.NormalizeCoHosts()
	hostConnected := false
	coConnected := make(map[string]bool, len(r.State.CoHosts))
	for cl := range r.clients {
		if r.State.HostUserID != "" && cl.ID == r.State.HostUserID {
			hostConnected = true
			if cl.Name != "" {
				r.State.HostName = cl.Name
			}
			r.State.HostPronouns = cl.Pronouns
			r.State.HostAvatarURL = cl.AvatarURL
			r.State.HostSpeakingColor = normalizeSpeakingColor(cl.SpeakingColor)
			r.State.HostNameplateTheme = normalizeNameplateTheme(cl.NameplateTheme)
			r.State.HostNameplateStyle = normalizeNameplateStyle(cl.NameplateStyle)
			r.State.HostSupporterTier = cl.SupporterTier
		} else if ch := r.State.FindCoHost(cl.ID); ch != nil {
			coConnected[ch.ID] = true
			if cl.Name != "" {
				ch.Name = cl.Name
			}
			ch.Pronouns = cl.Pronouns
			ch.AvatarURL = cl.AvatarURL
			ch.SpeakingColor = normalizeSpeakingColor(cl.SpeakingColor)
			ch.NameplateTheme = normalizeNameplateTheme(cl.NameplateTheme)
			ch.NameplateStyle = normalizeNameplateStyle(cl.NameplateStyle)
			ch.SupporterTier = cl.SupporterTier
		} else if cl.IsStoryteller && r.State.HostUserID == "" {
			hostConnected = true
			if cl.Name != "" {
				r.State.HostName = cl.Name
			}
			r.State.HostPronouns = cl.Pronouns
			r.State.HostAvatarURL = cl.AvatarURL
			r.State.HostSpeakingColor = normalizeSpeakingColor(cl.SpeakingColor)
			r.State.HostNameplateTheme = normalizeNameplateTheme(cl.NameplateTheme)
			r.State.HostNameplateStyle = normalizeNameplateStyle(cl.NameplateStyle)
			r.State.HostSupporterTier = cl.SupporterTier
		}
	}
	r.State.HostConnected = hostConnected
	for _, ch := range r.State.CoHosts {
		ch.Connected = coConnected[ch.ID]
	}
	r.State.NormalizeCoHosts()
}

func (r *Room) saveLocked() {
	if r.onSave != nil {
		cp := r.State.ViewFor("", true)
		go r.onSave(&cp)
	}
}

func (r *Room) ApplyUserProfileUpdate(userID, displayName, pronouns, pointerStyle, avatarURL, waxSealColor, speakingColor, nameplateTheme, nameplateStyle, supporterTier string) {
	if strings.TrimSpace(userID) == "" {
		return
	}
	name := strings.TrimSpace(displayName)
	if len(name) > 40 {
		name = name[:40]
	}
	cleanPronouns := strings.TrimSpace(pronouns)
	if len(cleanPronouns) > 32 {
		cleanPronouns = cleanPronouns[:32]
	}
	cleanPointer := normalizePointerStyle(pointerStyle)
	cleanAvatar := strings.TrimSpace(avatarURL)
	cleanWax := normalizeWaxSealColor(waxSealColor)
	cleanSpeaking := normalizeSpeakingColor(speakingColor)
	cleanNPTheme := normalizeNameplateTheme(nameplateTheme)
	cleanNPStyle := normalizeNameplateStyle(nameplateStyle)
	cleanSupporter := strings.TrimSpace(supporterTier)

	r.mu.Lock()
	defer r.mu.Unlock()

	dirty := false

	for cl := range r.clients {
		if cl.ID == userID {
			if name != "" {
				cl.Name = name
			}
			cl.Pronouns = cleanPronouns
			cl.AvatarURL = cleanAvatar
			cl.WaxSealColor = cleanWax
			cl.SpeakingColor = cleanSpeaking
			cl.NameplateTheme = cleanNPTheme
			cl.NameplateStyle = cleanNPStyle
			cl.SupporterTier = cleanSupporter
		}
	}

	if r.State.HostUserID == userID {
		if name != "" && r.State.HostName != name {
			r.State.HostName = name
			dirty = true
		}
		if r.State.PointerStyle != cleanPointer {
			r.State.PointerStyle = cleanPointer
			dirty = true
		}
		if r.State.HostAvatarURL != cleanAvatar {
			r.State.HostAvatarURL = cleanAvatar
			dirty = true
		}
		if r.State.HostPronouns != cleanPronouns {
			r.State.HostPronouns = cleanPronouns
			dirty = true
		}
		if r.State.HostSpeakingColor != cleanSpeaking {
			r.State.HostSpeakingColor = cleanSpeaking
			dirty = true
		}
		if r.State.HostNameplateTheme != cleanNPTheme {
			r.State.HostNameplateTheme = cleanNPTheme
			dirty = true
		}
		if r.State.HostNameplateStyle != cleanNPStyle {
			r.State.HostNameplateStyle = cleanNPStyle
			dirty = true
		}
		if r.State.HostSupporterTier != cleanSupporter {
			r.State.HostSupporterTier = cleanSupporter
			dirty = true
		}
	}

	if ch := r.State.FindCoHost(userID); ch != nil {
		if name != "" && ch.Name != name {
			ch.Name = name
			dirty = true
		}
		if ch.Pronouns != cleanPronouns {
			ch.Pronouns = cleanPronouns
			dirty = true
		}
		if ch.AvatarURL != cleanAvatar {
			ch.AvatarURL = cleanAvatar
			dirty = true
		}
		if ch.SpeakingColor != cleanSpeaking {
			ch.SpeakingColor = cleanSpeaking
			dirty = true
		}
		if ch.NameplateTheme != cleanNPTheme {
			ch.NameplateTheme = cleanNPTheme
			dirty = true
		}
		if ch.NameplateStyle != cleanNPStyle {
			ch.NameplateStyle = cleanNPStyle
			dirty = true
		}
		if ch.SupporterTier != cleanSupporter {
			ch.SupporterTier = cleanSupporter
			dirty = true
		}
		r.State.NormalizeCoHosts()
	}

	if p := r.findPlayer(userID); p != nil {
		if name != "" && p.Name != name {
			p.Name = name
			dirty = true
		}
		if p.Pronouns != cleanPronouns {
			p.Pronouns = cleanPronouns
			dirty = true
		}
		if p.AvatarURL != cleanAvatar {
			p.AvatarURL = cleanAvatar
			dirty = true
		}
		if p.WaxSealColor != cleanWax {
			p.WaxSealColor = cleanWax
			dirty = true
		}
		if p.SpeakingColor != cleanSpeaking {
			p.SpeakingColor = cleanSpeaking
			dirty = true
		}
		if p.NameplateTheme != cleanNPTheme {
			p.NameplateTheme = cleanNPTheme
			dirty = true
		}
		if p.NameplateStyle != cleanNPStyle {
			p.NameplateStyle = cleanNPStyle
			dirty = true
		}
		if p.SupporterTier != cleanSupporter {
			p.SupporterTier = cleanSupporter
			dirty = true
		}
	}

	for _, sp := range r.State.Spectators {
		if sp.ID == userID && name != "" && sp.Name != name {
			sp.Name = name
			dirty = true
		}
	}

	if dirty {
		r.broadcastLocked()
		r.saveLocked()
	}
}

func (r *Room) broadcastEventLocked(event map[string]any) {
	payload, err := json.Marshal(event)
	if err != nil {
		return
	}
	for client := range r.clients {
		select {
		case client.Send <- payload:
		default:
			// Drop slow message instead of blocking hub.
		}
	}
}

func (r *Room) sendClientEventLocked(client *Client, event map[string]any) {
	if client == nil {
		return
	}
	payload, err := json.Marshal(event)
	if err != nil {
		return
	}
	select {
	case client.Send <- payload:
	default:
		// Drop slow message instead of blocking hub.
	}
}

func (r *Room) tryVerifySecretKnockForSeatLocked(c *Client, providedKnock string) (verified bool, wrongKnock bool) {
	if r.State.SecretKnock == "" || c.IsStoryteller || r.isKnockVerifiedLocked(c.ID) {
		return true, false
	}
	cleaned := strings.TrimSpace(providedKnock)
	if cleaned == "" {
		return false, false
	}
	if secretKnockMatches(cleaned, r.State.SecretKnock) {
		if c.ID != "" {
			if r.knockVerified == nil {
				r.knockVerified = make(map[string]bool)
			}
			r.knockVerified[c.ID] = true
		}
		return true, false
	}
	r.sendClientEventLocked(c, map[string]any{
		"type":    "secret_knock_error",
		"message": "Incorrect Secret Knock. Check the passcode with the Storyteller.",
	})
	return false, true
}

func (r *Room) broadcastLocked() {
	for client := range r.clients {
		view := r.State.ViewFor(client.ID, client.IsStoryteller, client.IsSpectator)
		view.NeedsSecretKnockForSeat = !client.IsStoryteller && r.State.SecretKnock != "" && !r.isKnockVerifiedLocked(client.ID)
		payload, err := json.Marshal(map[string]any{
			"type":          "state",
			"state":         view,
			"isStoryteller": client.IsStoryteller,
			"isSpectator":   client.IsSpectator,
			"you":           client.ID,
		})
		if err != nil {
			continue
		}
		select {
		case client.Send <- payload:
		default:
			// Drop slow message instead of blocking hub.
		}
	}
}
