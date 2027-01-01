package room

import (
	"encoding/json"
	"strings"
	"time"

	"github.com/google/uuid"
)

type VoiceAccessResult struct {
	RoomExists          bool
	Member              bool
	Banned              bool
	IsStoryteller       bool
	IsSpectator         bool
	CanSeeGrim          bool
	WhisperCurfewActive bool
	CanJoinSubroom      bool
}

func (r *Room) isStorytellerIDLocked(id string) bool {
	if id == "" {
		return false
	}
	if (r.State.HostUserID != "" && id == r.State.HostUserID) ||
		r.State.FindCoHost(id) != nil {
		return true
	}
	for cl := range r.clients {
		if cl.ID == id && cl.IsStoryteller {
			return true
		}
	}
	return false
}

func (r *Room) hasOtherNonSTInRoomLocked(subroom, excludeID string) bool {
	for uid, rid := range r.State.VoicePresence {
		if rid == subroom && uid != excludeID && !r.isStorytellerIDLocked(uid) {
			return true
		}
	}
	return false
}

func (r *Room) grantPrivateSubroomLocked(subroom, userID string) {
	if (!strings.HasPrefix(subroom, "private-") && subroom != "sanctum") || userID == "" {
		return
	}
	if r.privateRoomAccess == nil {
		r.privateRoomAccess = make(map[string]map[string]bool)
	}
	if r.privateRoomAccess[subroom] == nil {
		r.privateRoomAccess[subroom] = make(map[string]bool)
	}
	r.privateRoomAccess[subroom][userID] = true
}

func (r *Room) prunePrivateRoomAccessLocked() {
	if len(r.privateRoomAccess) == 0 {
		return
	}
	active := make(map[string]bool)
	for _, rid := range r.State.VoicePresence {
		if strings.HasPrefix(rid, "private-") || rid == "sanctum" {
			active[rid] = true
		}
	}
	for _, inv := range r.State.VoiceInvites {
		if strings.HasPrefix(inv.RoomID, "private-") || inv.RoomID == "sanctum" {
			active[inv.RoomID] = true
		}
	}
	for rid := range r.privateRoomAccess {
		if !active[rid] {
			delete(r.privateRoomAccess, rid)
		}
	}
}

// CheckVoiceAccess evaluates whether the given identity is allowed to mint a LiveKit
// token for the requested subroom in this game.
func (r *Room) CheckVoiceAccess(identity, subroom string) (res VoiceAccessResult) {
	res = VoiceAccessResult{RoomExists: true}
	if identity == "" {
		return res
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	defer func() {
		if res.Member && !res.Banned && res.CanJoinSubroom {
			r.voiceTokenIssued = true
			r.lastActivity = time.Now()
			if r.voiceIdleWarned {
				r.voiceIdleWarned = false
				r.broadcastEventLocked(map[string]any{
					"type": "voice_idle_extended",
				})
			}
		}
	}()

	res.WhisperCurfewActive = r.State.WhisperCurfewActive

	for _, id := range r.State.BannedIDs {
		if id == identity && identity != r.State.HostUserID {
			res.Banned = true
			return res
		}
	}

	isST := (r.State.HostUserID != "" && identity == r.State.HostUserID) ||
		r.State.FindCoHost(identity) != nil
	res.IsStoryteller = isST

	isSeated := false
	for _, p := range r.State.Players {
		if !p.IsEmpty && p.ID == identity {
			isSeated = true
			break
		}
	}
	isConnected := false
	for cl := range r.clients {
		if cl.ID == identity {
			isConnected = true
			if cl.IsStoryteller {
				isST = true
				res.IsStoryteller = true
			}
			break
		}
	}
	isSpec := false
	if !isST && !isSeated {
		for _, sp := range r.State.Spectators {
			if sp.ID == identity {
				isSpec = true
				break
			}
		}
	}

	res.IsSpectator = isSpec
	res.CanSeeGrim = isST || r.State.SpectatorCanSeeGrim(identity)
	res.Member = isST || isSeated || isSpec || isConnected
	if !res.Member {
		return res
	}

	// Storyteller Sanctum: always open Day & Night for Storytellers and Grimoire-approved spectators.
	// Regular players may only enter if discreetly invited by a Storyteller.
	if subroom == "sanctum" {
		if isST || res.CanSeeGrim {
			res.CanJoinSubroom = true
			return res
		}
		if isSpec {
			return res
		}
		if r.State.Phase == "night" && r.hasOtherNonSTInRoomLocked("sanctum", identity) {
			return res
		}
		if r.State.VoicePresence[identity] == "sanctum" || r.privateRoomAccess["sanctum"][identity] {
			res.CanJoinSubroom = true
			return res
		}
		for _, inv := range r.State.VoiceInvites {
			if inv.RoomID == "sanctum" && inv.TargetID == identity && r.isStorytellerIDLocked(inv.SenderID) {
				r.grantPrivateSubroomLocked("sanctum", identity)
				res.CanJoinSubroom = true
				return res
			}
		}
		return res
	}

	// Standard rooms (town-square, whisper-1..3)
	if !strings.HasPrefix(subroom, "private-") {
		// At night, fixed side rooms (whisper-1..3) are closed; only town-square is open.
		if r.State.Phase == "night" && subroom != "town-square" {
			res.CanJoinSubroom = false
			return res
		}
		res.CanJoinSubroom = true
		return res
	}

	// Storytellers and Grimoire-approved spectators can enter any private subroom.
	if isST || res.CanSeeGrim {
		res.CanJoinSubroom = true
		return res
	}

	// At night, only a single seated player with Storyteller(s) may occupy a private room,
	// and only when explicitly authorized via a Storyteller <-> player invite.
	if r.State.Phase == "night" {
		if isSpec || r.hasOtherNonSTInRoomLocked(subroom, identity) {
			return res
		}
		if r.State.VoicePresence[identity] == subroom || r.privateRoomAccess[subroom][identity] {
			res.CanJoinSubroom = true
			return res
		}
		for _, inv := range r.State.VoiceInvites {
			if inv.RoomID == subroom &&
				((inv.TargetID == identity && r.isStorytellerIDLocked(inv.SenderID)) ||
					(inv.SenderID == identity && r.isStorytellerIDLocked(inv.TargetID))) {
				r.grantPrivateSubroomLocked(subroom, identity)
				res.CanJoinSubroom = true
				return res
			}
		}
		return res
	}

	// Already in the room, previously granted access, or holding an active invite.
	if r.State.VoicePresence[identity] == subroom {
		res.CanJoinSubroom = true
		return res
	}
	if r.privateRoomAccess[subroom][identity] {
		res.CanJoinSubroom = true
		return res
	}
	for _, inv := range r.State.VoiceInvites {
		if inv.RoomID == subroom && (inv.TargetID == identity || inv.SenderID == identity) {
			r.grantPrivateSubroomLocked(subroom, identity)
			res.CanJoinSubroom = true
			return res
		}
	}

	// If no one occupies this private subroom yet, allow a non-spectator member to open it.
	occupied := false
	for _, rid := range r.State.VoicePresence {
		if rid == subroom {
			occupied = true
			break
		}
	}
	if !occupied && !isSpec {
		r.grantPrivateSubroomLocked(subroom, identity)
		res.CanJoinSubroom = true
		return res
	}

	return res
}

func (r *Room) triggerVoiceKickLocked(targetID string) {
	if targetID == "" {
		return
	}
	var subrooms []string
	if r.State.VoicePresence != nil {
		if sr, ok := r.State.VoicePresence[targetID]; ok {
			if sr != "" {
				subrooms = append(subrooms, sr)
			}
			delete(r.State.VoicePresence, targetID)
		}
		for _, sr := range r.State.VoicePresence {
			if strings.HasPrefix(sr, "private-") {
				subrooms = append(subrooms, sr)
			}
		}
		if len(r.State.VoicePresence) == 0 {
			r.State.VoicePresence = nil
		}
	}
	hook := r.onVoiceKick
	code := r.State.Code
	if hook != nil && code != "" {
		go hook(code, targetID, subrooms)
	}
}

func (r *Room) handleVoiceActionLocked(c *Client, msg ActionMessage) (bool, bool) {
	dirty := false
	switch msg.Type {
	case "invite_voice_room":
		if c.IsSpectator || msg.TargetID == "" || msg.TargetID == c.ID {
			return false, true
		}
		roomID := strings.ToLower(strings.TrimSpace(msg.RoomID))
		if !isValidVoiceRoomID(roomID) {
			return false, true
		}
		if !c.IsStoryteller && r.State.WhisperCurfewActive && roomID != "town-square" {
			return false, true
		}
		// Ensure target is either a Storyteller or a seated player.
		targetIsHost := r.isStorytellerIDLocked(msg.TargetID)
		targetPlayer := r.findPlayer(msg.TargetID)
		if !targetIsHost && targetPlayer == nil {
			return false, true
		}
		// Only Storytellers may invite someone into the Storyteller Sanctum.
		if roomID == "sanctum" && !c.IsStoryteller {
			return false, true
		}
		// At night, fixed whisper rooms are closed; private rooms and Storyteller Sanctum
		// are strictly between a single player and Storyteller(s).
		if r.State.Phase == "night" {
			if !strings.HasPrefix(roomID, "private-") && roomID != "sanctum" {
				return false, true
			}
			if !c.IsStoryteller && !targetIsHost {
				return false, true
			}
			if !targetIsHost && r.hasOtherNonSTInRoomLocked(roomID, msg.TargetID) {
				return false, true
			}
		}
		senderName := r.displayNameForLocked(c.ID, c.Name)
		targetName := r.displayNameForLocked(msg.TargetID, "")
		roomLabel := strings.TrimSpace(msg.Label)
		if roomLabel == "" {
			roomLabel = defaultVoiceRoomLabel(roomID)
		}
		if len(roomLabel) > 48 {
			roomLabel = roomLabel[:48]
		}
		// Replace any existing invite from this sender to this target so re-ringing stays tidy.
		next := make([]VoiceInvite, 0, len(r.State.VoiceInvites)+1)
		for _, existing := range r.State.VoiceInvites {
			if existing.SenderID == c.ID && existing.TargetID == msg.TargetID {
				continue
			}
			next = append(next, existing)
		}
		next = append(next, VoiceInvite{
			ID:         uuid.NewString(),
			RoomID:     roomID,
			RoomLabel:  roomLabel,
			SenderID:   c.ID,
			SenderName: senderName,
			TargetID:   msg.TargetID,
			TargetName: targetName,
			Timestamp:  time.Now().UnixMilli(),
		})
		if len(next) > 40 {
			next = next[len(next)-40:]
		}
		r.State.VoiceInvites = next
		r.grantPrivateSubroomLocked(roomID, c.ID)
		r.grantPrivateSubroomLocked(roomID, msg.TargetID)
		dirty = true

	case "accept_voice_invite":
		if msg.TargetID == "" || c.ID == "" {
			return false, true
		}
		var matched *VoiceInvite
		for i := range r.State.VoiceInvites {
			inv := &r.State.VoiceInvites[i]
			if inv.ID == msg.TargetID && inv.TargetID == c.ID {
				cp := *inv
				matched = &cp
				break
			}
		}
		if matched == nil {
			return false, true
		}
		senderAlreadyInRoom := r.State.VoicePresence != nil && r.State.VoicePresence[matched.SenderID] == matched.RoomID
		next := make([]VoiceInvite, 0, len(r.State.VoiceInvites))
		for _, inv := range r.State.VoiceInvites {
			if inv.ID == matched.ID {
				continue
			}
			// If the sender was waiting in Town Square and pinged multiple people,
			// only pull the first person to accept into the room and cancel all other pending invites from that sender.
			if !senderAlreadyInRoom && inv.SenderID == matched.SenderID {
				continue
			}
			next = append(next, inv)
		}
		r.State.VoiceInvites = next
		r.grantPrivateSubroomLocked(matched.RoomID, matched.SenderID)
		r.grantPrivateSubroomLocked(matched.RoomID, c.ID)
		if r.State.VoicePresence == nil {
			r.State.VoicePresence = make(map[string]string)
		}
		if !c.IsSpectator {
			r.State.VoicePresence[c.ID] = matched.RoomID
		}
		if !senderAlreadyInRoom {
			r.State.VoicePresence[matched.SenderID] = matched.RoomID
		}
		r.prunePrivateRoomAccessLocked()

		payload, _ := json.Marshal(map[string]any{
			"type":       "voice_invite_accepted",
			"roomId":     matched.RoomID,
			"roomLabel":  matched.RoomLabel,
			"senderId":   matched.SenderID,
			"accepterId": c.ID,
		})
		for cl := range r.clients {
			if cl.ID == c.ID || (!senderAlreadyInRoom && cl.ID == matched.SenderID) {
				select {
				case cl.Send <- payload:
				default:
				}
			}
		}
		dirty = true

	case "dismiss_voice_invite":
		if msg.TargetID == "" {
			return false, true
		}
		next := make([]VoiceInvite, 0, len(r.State.VoiceInvites))
		removed := false
		for _, inv := range r.State.VoiceInvites {
			if inv.ID == msg.TargetID && (c.IsStoryteller || inv.TargetID == c.ID || inv.SenderID == c.ID) {
				removed = true
				continue
			}
			next = append(next, inv)
		}
		if removed {
			r.State.VoiceInvites = next
			dirty = true
		}

	case "set_voice_room":
		if c.ID == "" {
			return false, true
		}
		roomID := strings.ToLower(strings.TrimSpace(msg.RoomID))
		// Hidden spectators never broadcast voice room presence.
		if c.IsSpectator {
			roomID = ""
		}
		if roomID == "" {
			if r.State.VoicePresence != nil {
				if _, exists := r.State.VoicePresence[c.ID]; exists {
					delete(r.State.VoicePresence, c.ID)
					if len(r.State.VoicePresence) == 0 {
						r.State.VoicePresence = nil
					}
					r.pruneVoiceJoinRequestsLocked()
					r.prunePrivateRoomAccessLocked()
					dirty = true
				}
			}
			break
		}
		if !isValidVoiceRoomID(roomID) {
			return false, true
		}
		if !c.IsStoryteller && r.State.WhisperCurfewActive && roomID != "town-square" && !(roomID == "sanctum" && r.privateRoomAccess["sanctum"][c.ID]) {
			return false, true
		}
		if roomID == "sanctum" && !c.IsStoryteller {
			if !r.privateRoomAccess["sanctum"][c.ID] {
				return false, true
			}
			if r.State.Phase == "night" && r.hasOtherNonSTInRoomLocked("sanctum", c.ID) {
				return false, true
			}
		}
		if r.State.Phase == "night" && roomID != "town-square" && roomID != "sanctum" {
			if !strings.HasPrefix(roomID, "private-") {
				return false, true
			}
			if !c.IsStoryteller {
				if !r.privateRoomAccess[roomID][c.ID] || r.hasOtherNonSTInRoomLocked(roomID, c.ID) {
					return false, true
				}
			}
		}
		if r.State.VoicePresence == nil {
			r.State.VoicePresence = make(map[string]string)
		}
		r.voiceTokenIssued = true
		if r.State.VoicePresence[c.ID] != roomID {
			r.State.VoicePresence[c.ID] = roomID
			// Clear any pending join request from this user for the room they just entered.
			if len(r.State.VoiceJoinRequests) > 0 {
				next := make([]VoiceJoinRequest, 0, len(r.State.VoiceJoinRequests))
				for _, req := range r.State.VoiceJoinRequests {
					if req.RequesterID == c.ID && req.RoomID == roomID {
						continue
					}
					next = append(next, req)
				}
				r.State.VoiceJoinRequests = next
			}
			r.pruneVoiceJoinRequestsLocked()
			r.prunePrivateRoomAccessLocked()
			dirty = true
		}

	case "send_room_chat":
		if c.ID == "" || c.IsSpectator {
			return false, true
		}
		roomID := strings.ToLower(strings.TrimSpace(msg.RoomID))
		if !isValidVoiceRoomID(roomID) {
			return false, true
		}
		if r.State.VoicePresence[c.ID] != roomID {
			return false, true
		}
		body := strings.TrimSpace(msg.Body)
		if body == "" {
			return false, true
		}
		if len(body) > 500 {
			body = body[:500]
		}
		r.State.RoomChat = append(r.State.RoomChat, RoomChatMessage{
			ID:         uuid.NewString(),
			RoomID:     roomID,
			SenderID:   c.ID,
			SenderName: r.displayNameForLocked(c.ID, c.Name),
			Body:       body,
			Timestamp:  time.Now().UnixMilli(),
		})
		if len(r.State.RoomChat) > 200 {
			r.State.RoomChat = r.State.RoomChat[len(r.State.RoomChat)-200:]
		}
		dirty = true

	case "kick_from_voice_room":
		if !c.IsStoryteller || msg.TargetID == "" || msg.TargetID == c.ID {
			return false, true
		}
		if r.isStorytellerIDLocked(msg.TargetID) {
			return false, true
		}
		currentRoom := r.State.VoicePresence[msg.TargetID]
		if currentRoom == "" || currentRoom == "town-square" {
			return false, true
		}
		// Revoke access to private rooms / Sanctum so the removed player cannot immediately re-enter.
		if r.privateRoomAccess != nil && r.privateRoomAccess[currentRoom] != nil {
			delete(r.privateRoomAccess[currentRoom], msg.TargetID)
		}
		if len(r.State.VoiceInvites) > 0 {
			nextInvites := make([]VoiceInvite, 0, len(r.State.VoiceInvites))
			for _, inv := range r.State.VoiceInvites {
				if inv.RoomID == currentRoom && inv.TargetID == msg.TargetID {
					continue
				}
				nextInvites = append(nextInvites, inv)
			}
			r.State.VoiceInvites = nextInvites
		}
		r.State.VoicePresence[msg.TargetID] = "town-square"
		r.pruneVoiceJoinRequestsLocked()
		r.prunePrivateRoomAccessLocked()

		payload, _ := json.Marshal(map[string]any{
			"type":      "voice_room_removed",
			"roomId":    currentRoom,
			"roomLabel": defaultVoiceRoomLabel(currentRoom),
			"by":        r.displayNameForLocked(c.ID, c.Name),
		})
		for cl := range r.clients {
			if cl.ID == msg.TargetID {
				select {
				case cl.Send <- payload:
				default:
				}
			}
		}
		dirty = true

	case "request_voice_join":
		if c.IsSpectator || c.ID == "" {
			return false, true
		}
		roomID := strings.ToLower(strings.TrimSpace(msg.RoomID))
		if !strings.HasPrefix(roomID, "private-") || !isValidVoiceRoomID(roomID) {
			return false, true
		}
		if !c.IsStoryteller && (r.State.WhisperCurfewActive || r.State.Phase == "night") {
			return false, true
		}
		// Must not already be in the target room, and someone else must currently occupy it.
		if r.State.VoicePresence[c.ID] == roomID {
			return false, true
		}
		occupiedByOther := false
		for uid, rid := range r.State.VoicePresence {
			if uid != c.ID && rid == roomID {
				occupiedByOther = true
				break
			}
		}
		if !occupiedByOther {
			return false, true
		}
		requesterName := r.displayNameForLocked(c.ID, c.Name)
		roomLabel := strings.TrimSpace(msg.Label)
		if roomLabel == "" {
			roomLabel = defaultVoiceRoomLabel(roomID)
		}
		if len(roomLabel) > 48 {
			roomLabel = roomLabel[:48]
		}
		next := make([]VoiceJoinRequest, 0, len(r.State.VoiceJoinRequests)+1)
		for _, existing := range r.State.VoiceJoinRequests {
			if existing.RequesterID == c.ID && existing.RoomID == roomID {
				continue
			}
			next = append(next, existing)
		}
		next = append(next, VoiceJoinRequest{
			ID:            uuid.NewString(),
			RoomID:        roomID,
			RoomLabel:     roomLabel,
			RequesterID:   c.ID,
			RequesterName: requesterName,
			Timestamp:     time.Now().UnixMilli(),
		})
		if len(next) > 40 {
			next = next[len(next)-40:]
		}
		r.State.VoiceJoinRequests = next
		dirty = true

	case "respond_voice_join":
		if msg.TargetID == "" {
			return false, true
		}
		choice := strings.ToLower(strings.TrimSpace(msg.Choice))
		if choice != "accept" && choice != "decline" && choice != "cancel" {
			return false, true
		}
		var matched *VoiceJoinRequest
		next := make([]VoiceJoinRequest, 0, len(r.State.VoiceJoinRequests))
		for _, req := range r.State.VoiceJoinRequests {
			if req.ID == msg.TargetID && matched == nil {
				reqCopy := req
				matched = &reqCopy
				continue
			}
			next = append(next, req)
		}
		if matched == nil {
			return false, true
		}
		if choice == "cancel" {
			if !c.IsStoryteller && matched.RequesterID != c.ID {
				return false, true
			}
		} else {
			inRoom := r.State.VoicePresence[c.ID] == matched.RoomID
			if !c.IsStoryteller && !inRoom {
				return false, true
			}
		}
		r.State.VoiceJoinRequests = next
		if choice == "accept" {
			senderName := r.displayNameForLocked(c.ID, c.Name)
			targetName := r.displayNameForLocked(matched.RequesterID, matched.RequesterName)
			invites := make([]VoiceInvite, 0, len(r.State.VoiceInvites)+1)
			for _, existing := range r.State.VoiceInvites {
				if existing.SenderID == c.ID && existing.TargetID == matched.RequesterID {
					continue
				}
				invites = append(invites, existing)
			}
			invites = append(invites, VoiceInvite{
				ID:         uuid.NewString(),
				RoomID:     matched.RoomID,
				RoomLabel:  matched.RoomLabel,
				SenderID:   c.ID,
				SenderName: senderName,
				TargetID:   matched.RequesterID,
				TargetName: targetName,
				Timestamp:  time.Now().UnixMilli(),
			})
			if len(invites) > 40 {
				invites = invites[len(invites)-40:]
			}
			r.State.VoiceInvites = invites
			r.grantPrivateSubroomLocked(matched.RoomID, matched.RequesterID)
		}
		dirty = true

	case "recall_to_town":
		if !c.IsStoryteller {
			return false, true
		}
		r.State.TownRecallAt = time.Now().UnixMilli()
		r.State.VoiceInvites = nil
		r.privateRoomAccess = make(map[string]map[string]bool)
		r.State.VoiceJoinRequests = nil
		dirty = true

	case "set_voice_provider":
		if !c.IsStoryteller {
			return false, true
		}
		provider := strings.ToLower(strings.TrimSpace(msg.VoiceProvider))
		if provider != "cloudflare" {
			provider = "livekit"
		}
		current := strings.ToLower(strings.TrimSpace(r.State.VoiceProvider))
		if current == "" {
			current = "livekit"
		}
		if current == provider {
			return false, true
		}
		r.State.VoiceProvider = provider
		r.broadcastEventLocked(map[string]any{
			"type":     "voice_provider_changed",
			"provider": provider,
			"by":       r.displayNameForLocked(c.ID, c.Name),
		})
		dirty = true

	case "extend_voice_session":
		r.lastActivity = time.Now()
		r.voiceIdleWarned = false
		r.broadcastEventLocked(map[string]any{
			"type": "voice_idle_extended",
			"by":   r.displayNameForLocked(c.ID, c.Name),
		})
		return false, true

	default:
		return false, false
	}
	return dirty, true
}

func (r *Room) pruneVoiceJoinRequestsLocked() {
	if len(r.State.VoiceJoinRequests) == 0 {
		return
	}
	occupied := make(map[string]bool)
	for _, rid := range r.State.VoicePresence {
		if rid != "" {
			occupied[rid] = true
		}
	}
	next := make([]VoiceJoinRequest, 0, len(r.State.VoiceJoinRequests))
	for _, req := range r.State.VoiceJoinRequests {
		if occupied[req.RoomID] {
			next = append(next, req)
		}
	}
	if len(next) == 0 {
		r.State.VoiceJoinRequests = nil
	} else {
		r.State.VoiceJoinRequests = next
	}
}

func isValidVoiceRoomID(id string) bool {
	switch id {
	case "town-square", "whisper-1", "whisper-2", "whisper-3", "sanctum":
		return true
	}
	if !strings.HasPrefix(id, "private-") {
		return false
	}
	suffix := strings.TrimPrefix(id, "private-")
	if len(suffix) < 4 || len(suffix) > 16 {
		return false
	}
	for _, ch := range suffix {
		if !((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) {
			return false
		}
	}
	return true
}

func defaultVoiceRoomLabel(id string) string {
	switch id {
	case "town-square":
		return "Town Square"
	case "whisper-1":
		return "The Tavern"
	case "whisper-2":
		return "The Library"
	case "whisper-3":
		return "The Courtyard"
	case "sanctum":
		return "Storyteller Sanctum"
	default:
		return "Private Room"
	}
}

// BroadcastCFVoiceUpdate notifies connected clients in the room that Cloudveil peer tracks changed.
// Clients currently in that subroom will re-fetch the authorized peer list via /api/voice/cf/peers.
func (r *Room) BroadcastCFVoiceUpdate(subroom string) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	r.broadcastEventLocked(map[string]any{
		"type":   "cf_voice_update",
		"roomId": subroom,
	})
}
