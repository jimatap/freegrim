package room

import (
	"encoding/json"
	"fmt"
	"math/rand"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

func (r *Room) handleSeatActionLocked(c *Client, msg ActionMessage) (bool, bool) {
	dirty := false
	switch msg.Type {
	case "add_demo_players":
		if c.IsStoryteller {
			sampleNames := []string{
				"Clara", "Rowan", "Maren", "Theo", "Elias",
				"Nadia", "Bram", "Sora", "Wren", "Gideon",
				"Iris", "Callum", "Freya", "Dorian", "Tessa",
				"Orin", "Lyra", "Caleb", "Mina", "Silas",
			}
			samplePronouns := []string{
				"she/her", "they/them", "she/her", "he/him", "he/him",
				"she/they", "he/him", "they/them", "they/she", "he/him",
				"she/her", "he/they", "she/her", "he/him", "she/her",
				"they/them", "she/her", "he/him", "she/they", "he/him",
			}
			count := msg.SeedCount
			if count <= 0 {
				count = MaxPlayers
			}
			if count > MaxPlayers {
				count = MaxPlayers
			}
			existing := len(r.State.Players)
			for i := 0; i < count && len(r.State.Players) < MaxPlayers; i++ {
				idx := (existing + i) % len(sampleNames)
				id := "demo_" + uuid.NewString()[:8]
				r.State.Players = append(r.State.Players, &Player{
					ID:           id,
					Name:         sampleNames[idx],
					Pronouns:     samplePronouns[idx],
					Seat:         len(r.State.Players),
					HasGhostVote: true,
					Connected:    true,
					Reminders:    []ReminderToken{},
				})
				r.ensureShadowPlayerLocked(id)
			}
			dirty = true
		}

	case "add_seat":
		if c.IsStoryteller && len(r.State.Players) < MaxTotalSeats {
			seatIdx := len(r.State.Players)
			id := "seat_" + uuid.NewString()[:8]
			r.State.Players = append(r.State.Players, &Player{
				ID:           id,
				Name:         fmt.Sprintf("Seat %d", seatIdx+1),
				Seat:         seatIdx,
				IsEmpty:      true,
				HasGhostVote: true,
				Connected:    false,
				Reminders:    []ReminderToken{},
			})
			r.ensureShadowPlayerLocked(id)
			dirty = true
		}

	case "remove_empty_seat":
		// Removes the last empty seat in the circle without touching seated players.
		if c.IsStoryteller {
			lastEmptyIdx := -1
			for i := len(r.State.Players) - 1; i >= 0; i-- {
				if r.State.Players[i].IsEmpty {
					lastEmptyIdx = i
					break
				}
			}
			if lastEmptyIdx >= 0 {
				removedID := r.State.Players[lastEmptyIdx].ID
				next := make([]*Player, 0, len(r.State.Players)-1)
				for i, p := range r.State.Players {
					if i == lastEmptyIdx {
						continue
					}
					p.Seat = len(next)
					if p.IsEmpty {
						p.Name = fmt.Sprintf("Seat %d", p.Seat+1)
					}
					next = append(next, p)
				}
				r.State.Players = next
				r.removeShadowPlayerLocked(removedID)
				if r.State.Nomination != nil && r.State.Nomination.VoteStepMs > 0 {
					r.State.Nomination.VoteTotalMs = int64(len(r.State.Players)) * r.State.Nomination.VoteStepMs
				}
				dirty = true
			}
		}

	case "toggle_brb":
		targetID := c.ID
		if c.IsStoryteller && strings.TrimSpace(msg.TargetID) != "" {
			targetID = strings.TrimSpace(msg.TargetID)
		}
		if c.IsStoryteller && r.State.HostUserID != "" && targetID == r.State.HostUserID {
			r.State.HostIsBRB = !r.State.HostIsBRB
			dirty = true
		} else if c.IsStoryteller && r.State.FindCoHost(targetID) != nil {
			ch := r.State.FindCoHost(targetID)
			ch.IsBRB = !ch.IsBRB
			r.State.NormalizeCoHosts()
			dirty = true
		} else if p := r.findPlayer(targetID); p != nil && !p.IsEmpty {
			p.IsBRB = !p.IsBRB
			dirty = true
		}

	case "set_secret_knock":
		if !c.IsStoryteller {
			return false, true
		}
		knock := NormalizeSecretKnock(msg.SecretKnock)
		r.State.SecretKnock = knock
		if knock == "" {
			r.State.SecretKnockScope = ""
		} else {
			r.State.SecretKnockScope = NormalizeSecretKnockScope(msg.SecretKnockScope)
		}
		dirty = true

	case "take_seat":
		// Allows an unseated spectator to sit in an existing open seat (never creates new seats;
		// only Storytellers may add seats). Once a game has started and before a winner is declared,
		// sitting down requires Storyteller approval.
		if !c.IsStoryteller && r.findPlayer(c.ID) == nil {
			if c.IsSpectator && r.State.IsSpoiledSeatClaimBlocked(c.ID) {
				return false, true
			}
			var vacant *Player
			for _, p := range r.State.Players {
				if p.IsEmpty {
					vacant = p
					break
				}
			}
			if vacant == nil {
				return false, true
			}
			knockOK, wrongKnock := r.tryVerifySecretKnockForSeatLocked(c, msg.SecretKnock)
			if wrongKnock {
				return false, true
			}
			if r.State.IsSeatApprovalRequired() || !knockOK {
				r.queueSeatRequestLocked(c.ID, c.Name, -1, true, vacant)
				dirty = true
				break
			}
			r.seatSpectatorInEmptySeatLocked(c.ID, c.Name, c.Pronouns, c.AvatarURL, c.WaxSealColor, c.SpeakingColor, c.NameplateTheme, c.NameplateStyle, c.SupporterTier, vacant)
			dirty = true
		}

	case "swap_seats":
		sweepActive := r.State.Nomination != nil &&
			r.State.Nomination.Active &&
			(r.State.Nomination.VoteStatus == "running" || r.State.Nomination.VoteStatus == "paused")
		if c.IsStoryteller && !sweepActive && msg.FromID != "" && msg.ToID != "" && msg.FromID != msg.ToID {
			fromIdx, toIdx := -1, -1
			for i, p := range r.State.Players {
				if p.ID == msg.FromID {
					fromIdx = i
				} else if p.ID == msg.ToID {
					toIdx = i
				}
			}
			if fromIdx >= 0 && toIdx >= 0 {
				r.State.Players[fromIdx], r.State.Players[toIdx] = r.State.Players[toIdx], r.State.Players[fromIdx]
				r.State.Players[fromIdx].Seat = fromIdx
				r.State.Players[toIdx].Seat = toIdx
				if r.State.Players[fromIdx].IsEmpty {
					r.State.Players[fromIdx].Name = fmt.Sprintf("Seat %d", fromIdx+1)
				}
				if r.State.Players[toIdx].IsEmpty {
					r.State.Players[toIdx].Name = fmt.Sprintf("Seat %d", toIdx+1)
				}
				dirty = true
			}
		}

	case "move_seat":
		sweepActive := r.State.Nomination != nil &&
			r.State.Nomination.Active &&
			(r.State.Nomination.VoteStatus == "running" || r.State.Nomination.VoteStatus == "paused")
		if c.IsStoryteller && !sweepActive && msg.FromID != "" && msg.TargetIndex != nil {
			fromIdx := -1
			for i, p := range r.State.Players {
				if p.ID == msg.FromID {
					fromIdx = i
					break
				}
			}
			toIdx := *msg.TargetIndex
			if fromIdx >= 0 && toIdx >= 0 && toIdx < len(r.State.Players) && fromIdx != toIdx {
				moved := r.State.Players[fromIdx]
				without := make([]*Player, 0, len(r.State.Players)-1)
				without = append(without, r.State.Players[:fromIdx]...)
				without = append(without, r.State.Players[fromIdx+1:]...)

				next := make([]*Player, 0, len(r.State.Players))
				next = append(next, without[:toIdx]...)
				next = append(next, moved)
				next = append(next, without[toIdx:]...)

				for i, p := range next {
					p.Seat = i
					if p.IsEmpty {
						p.Name = fmt.Sprintf("Seat %d", i+1)
					}
				}
				r.State.Players = next
			r.removeShadowPlayerLocked(msg.TargetID)
				dirty = true
			}
		}

	case "vacate_seat":
		if !c.IsStoryteller && !c.IsSpectator {
			// Seated player voluntarily vacates their own seat and moves to Spectator,
			// leaving the seat open (with role, death state, ghost vote, and reminders intact)
			// so another player or spectator can claim it.
			if p := r.findPlayer(c.ID); p != nil && !p.IsEmpty {
				oldID := p.ID
				p.ID = "seat_" + uuid.NewString()[:8]
				r.remapShadowPlayerIDLocked(oldID, p.ID)
				p.Name = fmt.Sprintf("Seat %d", p.Seat+1)
				p.Pronouns = ""
				p.AvatarURL = ""
				p.WaxSealColor = ""
				p.SpeakingColor = ""
				p.NameplateTheme = ""
				p.NameplateStyle = ""
				p.SupporterTier = ""
				p.IsEmpty = true
				p.Connected = false
				p.HandRaised = false

				if r.State.Nomination != nil {
					if r.State.Nomination.NomineeID == oldID {
						r.stopVoteTimerLocked()
						r.State.Nomination = nil
						for _, pl := range r.State.Players {
							pl.HandRaised = false
						}
					} else if r.State.Nomination.Votes[oldID] {
						delete(r.State.Nomination.Votes, oldID)
						r.recountVotesLocked()
					}
				}

				for client := range r.clients {
					if client.ID == oldID {
						client.IsSpectator = true
					}
				}
				specFound := false
				for _, sp := range r.State.Spectators {
					if sp.ID == oldID {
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
						ID:        oldID,
						Name:      c.Name,
						Connected: true,
					})
				}
				dirty = true
			}
		} else if c.IsStoryteller && msg.TargetID != "" && msg.TargetID != r.State.HostUserID {
			if p := r.findPlayer(msg.TargetID); p != nil && !p.IsEmpty {
				oldID := p.ID
				p.ID = "seat_" + uuid.NewString()[:8]
				r.remapShadowPlayerIDLocked(oldID, p.ID)
				p.Name = fmt.Sprintf("Seat %d", p.Seat+1)
				p.Pronouns = ""
				p.AvatarURL = ""
				p.WaxSealColor = ""
				p.SpeakingColor = ""
				p.NameplateTheme = ""
				p.NameplateStyle = ""
				p.SupporterTier = ""
				p.IsEmpty = true
				p.Connected = false
				p.HandRaised = false

				// Clean up active nomination if the vacated player was nominated or had voted.
				if r.State.Nomination != nil {
					if r.State.Nomination.NomineeID == oldID {
						r.stopVoteTimerLocked()
						r.State.Nomination = nil
						for _, pl := range r.State.Players {
							pl.HandRaised = false
						}
					} else if r.State.Nomination.Votes[oldID] {
						delete(r.State.Nomination.Votes, oldID)
						r.recountVotesLocked()
					}
				}

				if msg.Ban {
					alreadyBanned := false
					for _, id := range r.State.BannedIDs {
						if id == oldID {
							alreadyBanned = true
							break
						}
					}
					if !alreadyBanned {
						r.State.BannedIDs = append(r.State.BannedIDs, oldID)
					}
				}

				reason := "You were removed from your seat by the Storyteller."
				if msg.Ban {
					reason = "You were removed and banned from this table by the Storyteller."
				}
				kickPayload, _ := json.Marshal(map[string]any{
					"type":   "kicked",
					"banned": msg.Ban,
					"reason": reason,
				})
				for client := range r.clients {
					if client.ID == oldID {
						select {
						case client.Send <- kickPayload:
						default:
						}
						if client.Conn != nil {
							go func(conn *websocket.Conn) {
								time.Sleep(150 * time.Millisecond)
								_ = conn.Close()
							}(client.Conn)
						}
					}
				}
				r.triggerVoiceKickLocked(oldID)
				dirty = true
			}
		}

	case "claim_seat":
		if !c.IsStoryteller && msg.TargetID != "" {
			if c.IsSpectator && r.State.IsSpoiledSeatClaimBlocked(c.ID) {
				return false, true
			}
			if target := r.findPlayer(msg.TargetID); target != nil && target.IsEmpty {
				current := r.findPlayer(c.ID)
				if current != nil && !current.IsEmpty && current.ID != target.ID {
					// After a game has started and before a winner is declared, moving seats requires ST approval.
					if r.State.IsSeatApprovalRequired() {
						r.queueSeatRequestLocked(c.ID, current.Name, current.Seat, false, target)
						dirty = true
						break
					}
					r.moveSeatedPlayerToEmptySeatLocked(current, target)
					dirty = true
					break
				}

				// Spectator claiming an open seat requires the Secret Knock (if set) and ST approval while a game is in progress.
				knockOK, wrongKnock := r.tryVerifySecretKnockForSeatLocked(c, msg.SecretKnock)
				if wrongKnock {
					return false, true
				}
				if r.State.IsSeatApprovalRequired() || !knockOK {
					r.queueSeatRequestLocked(c.ID, c.Name, -1, true, target)
					dirty = true
					break
				}

				r.seatSpectatorInEmptySeatLocked(c.ID, c.Name, c.Pronouns, c.AvatarURL, c.WaxSealColor, c.SpeakingColor, c.NameplateTheme, c.NameplateStyle, c.SupporterTier, target)
				dirty = true
			}
		}

	case "respond_seat_move":
		reqID := strings.TrimSpace(msg.TargetID)
		choice := strings.ToLower(strings.TrimSpace(msg.Choice))
		if reqID == "" {
			break
		}
		var matched *SeatMoveRequest
		next := make([]SeatMoveRequest, 0, len(r.State.SeatMoveRequests))
		for i := range r.State.SeatMoveRequests {
			req := r.State.SeatMoveRequests[i]
			if req.ID == reqID {
				copyReq := req
				matched = &copyReq
				continue
			}
			next = append(next, req)
		}
		if matched == nil {
			break
		}
		switch choice {
		case "cancel":
			if c.ID != matched.RequesterID && !c.IsStoryteller {
				break
			}
			r.State.SeatMoveRequests = next
			dirty = true
		case "decline":
			if !c.IsStoryteller {
				break
			}
			r.State.SeatMoveRequests = next
			dirty = true
		case "approve", "accept":
			if !c.IsStoryteller {
				break
			}
			r.State.SeatMoveRequests = next
			target := r.findPlayer(matched.TargetSeatID)
			if matched.FromSpectator || matched.FromSeat < 0 {
				if target != nil && target.IsEmpty && r.findPlayer(matched.RequesterID) == nil {
					r.seatSpectatorByIDLocked(matched.RequesterID, matched.RequesterName, target)
				}
			} else {
				current := r.findPlayer(matched.RequesterID)
				if current != nil && !current.IsEmpty && target != nil && target.IsEmpty && current.ID != target.ID {
					r.moveSeatedPlayerToEmptySeatLocked(current, target)
				}
			}
			dirty = true
		}

	case "remove_player", "remove_seat":
		if c.IsStoryteller && msg.TargetID != "" && msg.TargetID != r.State.HostUserID {
			var removed *Player
			next := make([]*Player, 0, len(r.State.Players))
			for _, p := range r.State.Players {
				if p.ID != msg.TargetID {
					p.Seat = len(next)
					if p.IsEmpty {
						p.Name = fmt.Sprintf("Seat %d", p.Seat+1)
					}
					next = append(next, p)
				} else {
					removed = p
				}
			}
			r.State.Players = next
			r.removeShadowPlayerLocked(msg.TargetID)

			// Clean up active nomination if the removed player was nominated or had voted.
			if r.State.Nomination != nil {
				if r.State.Nomination.NomineeID == msg.TargetID {
					r.stopVoteTimerLocked()
					r.State.Nomination = nil
					for _, p := range r.State.Players {
						p.HandRaised = false
					}
				} else {
					if r.State.Nomination.Votes[msg.TargetID] {
						delete(r.State.Nomination.Votes, msg.TargetID)
						r.recountVotesLocked()
					}
					if r.State.Nomination.Counted != nil {
						delete(r.State.Nomination.Counted, msg.TargetID)
					}
					if r.State.Nomination.VoteStepMs > 0 {
						r.State.Nomination.VoteTotalMs = int64(len(r.State.Players)) * r.State.Nomination.VoteStepMs
					}
				}
			}

			// Optionally ban hostile players from rejoining this table (only for occupied seats).
			if removed != nil && !removed.IsEmpty && msg.Ban {
				alreadyBanned := false
				for _, id := range r.State.BannedIDs {
					if id == msg.TargetID {
						alreadyBanned = true
						break
					}
				}
				if !alreadyBanned {
					r.State.BannedIDs = append(r.State.BannedIDs, msg.TargetID)
				}
			}

			// Notify and disconnect any active WebSocket connections for the removed player.
			if removed != nil && !removed.IsEmpty {
				reason := "You were removed from the table by the Storyteller."
				if msg.Ban {
					reason = "You were removed and banned from this table by the Storyteller."
				}
				kickPayload, _ := json.Marshal(map[string]any{
					"type":   "kicked",
					"banned": msg.Ban,
					"reason": reason,
				})
				for client := range r.clients {
					if client.ID == msg.TargetID {
						select {
						case client.Send <- kickPayload:
						default:
						}
						if client.Conn != nil {
							go func(conn *websocket.Conn) {
								time.Sleep(150 * time.Millisecond)
								_ = conn.Close()
							}(client.Conn)
						}
					}
				}
				r.triggerVoiceKickLocked(msg.TargetID)
			}
			dirty = true
		}

	case "unban_player":
		if c.IsStoryteller && msg.TargetID != "" {
			next := make([]string, 0, len(r.State.BannedIDs))
			for _, id := range r.State.BannedIDs {
				if id != msg.TargetID {
					next = append(next, id)
				}
			}
			r.State.BannedIDs = next
			dirty = true
		}

	case "rename_self":
		name := strings.TrimSpace(msg.Name)
		if len(name) > 40 {
			name = name[:40]
		}
		if name != "" {
			c.Name = name
			if ch := r.State.FindCoHost(c.ID); ch != nil {
				if ch.Name != name {
					ch.Name = name
					r.State.NormalizeCoHosts()
					dirty = true
				}
			} else if (r.State.HostUserID != "" && c.ID == r.State.HostUserID) || (r.State.HostUserID == "" && c.IsStoryteller) {
				if r.State.HostName != name {
					r.State.HostName = name
					dirty = true
				}
			}
			if p := r.findPlayer(c.ID); p != nil && p.Name != name {
				p.Name = name
				dirty = true
			}
			for _, sp := range r.State.Spectators {
				if sp.ID == c.ID && sp.Name != name {
					sp.Name = name
					dirty = true
				}
			}
		}

	case "set_pronouns":
		// Only a user themselves may change their own pronouns (never another player or Storyteller).
		if msg.TargetID != "" && msg.TargetID != c.ID {
			break
		}
		pronouns := strings.TrimSpace(msg.Pronouns)
		if len(pronouns) > 32 {
			pronouns = pronouns[:32]
		}
		c.Pronouns = pronouns
		if p := r.findPlayer(c.ID); p != nil {
			p.Pronouns = pronouns
			dirty = true
		}
		if c.IsStoryteller {
			if ch := r.State.FindCoHost(c.ID); ch != nil {
				ch.Pronouns = pronouns
				r.State.NormalizeCoHosts()
				dirty = true
			} else if r.State.HostUserID == "" || r.State.HostUserID == c.ID {
				r.State.HostPronouns = pronouns
				dirty = true
			}
		}

	case "set_nameplate":
		// Free Pride & Heritage nameplate theme/style: any player or Storyteller (including guests) may update their own.
		if msg.TargetID != "" && msg.TargetID != c.ID {
			break
		}
		theme := normalizeNameplateTheme(msg.NameplateTheme)
		style := normalizeNameplateStyle(msg.NameplateStyle)
		c.NameplateTheme = theme
		c.NameplateStyle = style
		if p := r.findPlayer(c.ID); p != nil {
			p.NameplateTheme = theme
			p.NameplateStyle = style
			dirty = true
		}
		if c.IsStoryteller {
			if ch := r.State.FindCoHost(c.ID); ch != nil {
				ch.NameplateTheme = theme
				ch.NameplateStyle = style
				r.State.NormalizeCoHosts()
				dirty = true
			} else if r.State.HostUserID == "" || r.State.HostUserID == c.ID {
				r.State.HostNameplateTheme = theme
				r.State.HostNameplateStyle = style
				dirty = true
			}
		}

	case "set_avatar":
		// Free built-in portraits: any player, Storyteller, or guest may pick one of the 16 base avatars or clear to initials.
		if msg.TargetID != "" && msg.TargetID != c.ID {
			break
		}
		avatar := normalizeBaseAvatarURL(msg.AvatarURL)
		c.AvatarURL = avatar
		if p := r.findPlayer(c.ID); p != nil {
			p.AvatarURL = avatar
			dirty = true
		}
		if c.IsStoryteller {
			if ch := r.State.FindCoHost(c.ID); ch != nil {
				ch.AvatarURL = avatar
				r.State.NormalizeCoHosts()
				dirty = true
			} else if r.State.HostUserID == "" || r.State.HostUserID == c.ID {
				r.State.HostAvatarURL = avatar
				dirty = true
			}
		}

	case "set_visibility":
		if c.IsStoryteller && msg.Visibility != nil {
			vis := *msg.Visibility
			r.State.Visibility = &vis
			dirty = true
		}

	case "set_pointer_style":
		if c.IsStoryteller {
			next := normalizePointerStyle(msg.PointerStyle)
			if r.State.PointerStyle != next {
				r.State.PointerStyle = next
				dirty = true
			}
		}

	case "vacate_storyteller":
		if !c.IsStoryteller || c.ID == "" {
			return false, true
		}
		if c.ID == r.State.HostUserID {
			coHosts := r.State.AllCoHosts()
			if len(coHosts) > 0 && coHosts[0] != nil {
				promoted := coHosts[0]
				r.State.HostUserID = promoted.ID
				r.State.HostName = promoted.Name
				r.State.HostAvatarURL = promoted.AvatarURL
				r.State.HostSpeakingColor = normalizeSpeakingColor(promoted.SpeakingColor)
				r.State.HostSupporterTier = promoted.SupporterTier
				r.State.HostConnected = promoted.Connected
				r.State.HostVacant = false
				r.State.CoHosts = coHosts[1:]
				r.State.NormalizeCoHosts()
			} else {
				r.State.HostUserID = ""
				r.State.HostName = ""
				r.State.HostAvatarURL = ""
				r.State.HostSpeakingColor = "amber"
				r.State.HostSupporterTier = ""
				r.State.HostConnected = false
				r.State.HostVacant = true
			}
		} else {
			coHosts := r.State.AllCoHosts()
			next := make([]*CoStoryteller, 0, len(coHosts))
			for _, ch := range coHosts {
				if ch != nil && ch.ID != c.ID {
					next = append(next, ch)
				}
			}
			r.State.CoHosts = next
			r.State.NormalizeCoHosts()
		}
		for cl := range r.clients {
			if cl.ID == c.ID {
				cl.IsStoryteller = false
				cl.IsSpectator = true
			}
		}
		specFound := false
		for _, sp := range r.State.Spectators {
			if sp.ID == c.ID {
				sp.Connected = true
				sp.GrimSeen = true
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
				GrimSeen:  true,
			})
		}
		r.updateHostConnectedLocked()
		dirty = true

	case "claim_storyteller":
		if c.ID == "" {
			return false, true
		}
		canClaim := r.State.HostVacant || r.State.HostUserID == "" || !r.State.HostConnected
		if !canClaim || c.ID == r.State.HostUserID {
			return false, true
		}
		// If claimant was a Co-Storyteller, remove from CoHosts; otherwise remove from seats/spectators.
		if r.State.FindCoHost(c.ID) != nil {
			coHosts := r.State.AllCoHosts()
			next := make([]*CoStoryteller, 0, len(coHosts))
			for _, ch := range coHosts {
				if ch != nil && ch.ID != c.ID {
					next = append(next, ch)
				}
			}
			r.State.CoHosts = next
			r.State.NormalizeCoHosts()
		} else {
			r.removeFromPlayersOrSpectatorsLocked(c.ID)
		}
		display := strings.TrimSpace(c.Name)
		if display == "" {
			display = "Storyteller"
		}
		r.State.HostUserID = c.ID
		r.State.HostName = display
		r.State.HostPronouns = c.Pronouns
		r.State.HostAvatarURL = c.AvatarURL
		r.State.HostSpeakingColor = normalizeSpeakingColor(c.SpeakingColor)
		r.State.HostSupporterTier = c.SupporterTier
		r.State.HostVacant = false
		r.State.HostConnected = true
		for cl := range r.clients {
			if cl.ID == c.ID {
				cl.IsStoryteller = true
				cl.IsSpectator = false
			}
		}
		r.updateHostConnectedLocked()
		dirty = true

	case "close_room":
		if !c.IsStoryteller {
			return false, true
		}
		r.stopVoteTimerLocked()
		closePayload, _ := json.Marshal(map[string]any{
			"type":   "room_closed",
			"reason": "The Storyteller closed this table.",
		})
		for cl := range r.clients {
			select {
			case cl.Send <- closePayload:
			default:
			}
			if cl.Conn != nil {
				go func(conn *websocket.Conn) {
					time.Sleep(150 * time.Millisecond)
					_ = conn.Close()
				}(cl.Conn)
			}
		}
		seen := make(map[string]struct{})
		var subrooms []string
		for _, sr := range r.State.VoicePresence {
			if sr != "" {
				if _, ok := seen[sr]; !ok {
					seen[sr] = struct{}{}
					subrooms = append(subrooms, sr)
				}
			}
		}
		for sr := range r.privateRoomAccess {
			if sr != "" {
				if _, ok := seen[sr]; !ok {
					seen[sr] = struct{}{}
					subrooms = append(subrooms, sr)
				}
			}
		}
		code := r.State.Code
		if r.onVoiceDisconnectRoom != nil && code != "" {
			fn := r.onVoiceDisconnectRoom
			go fn(code, subrooms)
		}
		if r.onCloseRoom != nil && code != "" {
			fn := r.onCloseRoom
			go fn(code)
		}
		return false, true

	case "shuffle_seats":
		if !c.IsStoryteller || len(r.State.Players) < 2 {
			return false, true
		}
		if r.State.Nomination != nil && r.State.Nomination.Active {
			return false, true
		}
		rand.Shuffle(len(r.State.Players), func(i, j int) {
			r.State.Players[i], r.State.Players[j] = r.State.Players[j], r.State.Players[i]
		})
		for i, p := range r.State.Players {
			p.Seat = i
		}
		dirty = true

	case "promote_co_storyteller":
		if !c.IsStoryteller || msg.TargetID == "" || msg.TargetID == r.State.HostUserID {
			return false, true
		}
		// Only the primary host Storyteller can promote a Co-Storyteller.
		if r.State.HostUserID != "" && c.ID != r.State.HostUserID {
			return false, true
		}
		r.State.NormalizeCoHosts()
		// Already a Co-ST: no-op.
		if r.State.FindCoHost(msg.TargetID) != nil {
			return false, true
		}
		// Enforce maximum of 4 Storytellers total (1 primary + MaxCoHosts co-hosts).
		if len(r.State.CoHosts) >= MaxCoHosts {
			return false, true
		}
		targetName := ""
		targetPronouns := ""
		targetAvatar := ""
		targetSpeaking := ""
		targetNPTheme := ""
		targetNPStyle := ""
		targetSupporter := ""
		targetConnected := false
		for _, sp := range r.State.Spectators {
			if sp.ID == msg.TargetID {
				targetName = sp.Name
				targetConnected = sp.Connected
				break
			}
		}
		if p := r.findPlayer(msg.TargetID); p != nil {
			targetName = p.Name
			targetPronouns = p.Pronouns
			targetAvatar = p.AvatarURL
			targetSpeaking = p.SpeakingColor
			targetNPTheme = p.NameplateTheme
			targetNPStyle = p.NameplateStyle
			targetSupporter = p.SupporterTier
			targetConnected = p.Connected
		}
		for cl := range r.clients {
			if cl.ID == msg.TargetID {
				if targetName == "" {
					targetName = cl.Name
				}
				if cl.Pronouns != "" {
					targetPronouns = cl.Pronouns
				}
				if cl.AvatarURL != "" {
					targetAvatar = cl.AvatarURL
				}
				if cl.SpeakingColor != "" {
					targetSpeaking = cl.SpeakingColor
				}
				if cl.NameplateTheme != "" {
					targetNPTheme = cl.NameplateTheme
				}
				if cl.NameplateStyle != "" {
					targetNPStyle = cl.NameplateStyle
				}
				if cl.SupporterTier != "" {
					targetSupporter = cl.SupporterTier
				}
				targetConnected = true
			}
		}
		if targetName == "" {
			return false, true
		}
		r.removeFromPlayersOrSpectatorsLocked(msg.TargetID)
		r.State.CoHosts = append(r.State.CoHosts, &CoStoryteller{
			ID:             msg.TargetID,
			Name:           targetName,
			Pronouns:       targetPronouns,
			AvatarURL:      targetAvatar,
			SpeakingColor:  normalizeSpeakingColor(targetSpeaking),
			NameplateTheme: normalizeNameplateTheme(targetNPTheme),
			NameplateStyle: normalizeNameplateStyle(targetNPStyle),
			SupporterTier:  targetSupporter,
			Connected:      targetConnected,
		})
		r.State.NormalizeCoHosts()
		for cl := range r.clients {
			if cl.ID == msg.TargetID {
				cl.IsStoryteller = true
				cl.IsSpectator = false
			}
		}
		r.updateHostConnectedLocked()
		dirty = true

	case "remove_co_storyteller":
		r.State.NormalizeCoHosts()
		if len(r.State.CoHosts) == 0 {
			return false, true
		}
		isPrimary := r.State.HostUserID == "" || c.ID == r.State.HostUserID
		targetID := strings.TrimSpace(msg.TargetID)
		if targetID == "" {
			if r.State.FindCoHost(c.ID) != nil {
				targetID = c.ID
			} else if isPrimary && len(r.State.CoHosts) == 1 {
				targetID = r.State.CoHosts[0].ID
			} else {
				return false, true
			}
		}
		targetCo := r.State.FindCoHost(targetID)
		if targetCo == nil {
			return false, true
		}
		// Primary host ST can remove any Co-ST, or a Co-ST can step down themselves.
		isCoSelf := c.ID == targetCo.ID
		if !isPrimary && !isCoSelf {
			return false, true
		}
		prevID := targetCo.ID
		prevName := targetCo.Name
		prevConn := false
		for cl := range r.clients {
			if cl.ID == prevID {
				cl.IsStoryteller = false
				cl.IsSpectator = true
				prevConn = true
			}
		}
		if prevConn {
			r.State.Spectators = append(r.State.Spectators, &Spectator{
				ID:           prevID,
				Name:         prevName,
				Connected:    true,
				GrimApproved: true,
				GrimSeen:     true,
			})
		}
		nextCoHosts := make([]*CoStoryteller, 0, len(r.State.CoHosts)-1)
		for _, ch := range r.State.CoHosts {
			if ch.ID != prevID {
				nextCoHosts = append(nextCoHosts, ch)
			}
		}
		r.State.CoHosts = nextCoHosts
		r.State.CoHost = nil
		r.State.NormalizeCoHosts()
		r.updateHostConnectedLocked()
		dirty = true

	case "request_grim":
		if !c.IsSpectator || c.IsStoryteller || c.ID == "" {
			return false, true
		}
		for _, sp := range r.State.Spectators {
			if sp.ID == c.ID {
				if !sp.GrimApproved && !sp.GrimRequested {
					sp.GrimRequested = true
					dirty = true
				}
				break
			}
		}

	case "set_spoiled_chat_opt_in":
		if !c.IsSpectator || c.IsStoryteller || c.ID == "" {
			return false, true
		}
		for _, sp := range r.State.Spectators {
			if sp.ID == c.ID {
				if sp.SpoiledChatOptIn != msg.OptIn {
					sp.SpoiledChatOptIn = msg.OptIn
					dirty = true
				}
				break
			}
		}

	case "set_spectator_grim":
		if !c.IsStoryteller || msg.TargetID == "" {
			return false, true
		}
		for _, sp := range r.State.Spectators {
			if sp.ID == msg.TargetID {
				if sp.GrimApproved != msg.Approved || sp.GrimRequested {
					sp.GrimApproved = msg.Approved
					if msg.Approved {
						sp.GrimSeen = true
					}
					sp.GrimRequested = false
					dirty = true
				}
				break
			}
		}
	default:
		return false, false
	}
	if dirty {
		r.pruneSeatMoveRequestsLocked()
	}
	return dirty, true
}

func (r *Room) moveSeatedPlayerToEmptySeatLocked(current, target *Player) {
	playerID := current.ID
	name := current.Name
	pronouns := current.Pronouns
	avatarURL := current.AvatarURL
	waxSeal := current.WaxSealColor
	speakingColor := current.SpeakingColor
	nameplateTheme := current.NameplateTheme
	nameplateStyle := current.NameplateStyle
	supporterTier := current.SupporterTier
	connected := current.Connected

	// Vacate the player's old seat first so Shadow player IDs remap cleanly without collision.
	newEmptyID := "seat_" + uuid.NewString()[:8]
	current.ID = newEmptyID
	r.remapShadowPlayerIDLocked(playerID, newEmptyID)
	current.Name = fmt.Sprintf("Seat %d", current.Seat+1)
	current.Pronouns = ""
	current.AvatarURL = ""
	current.WaxSealColor = ""
	current.SpeakingColor = ""
	current.NameplateTheme = ""
	current.NameplateStyle = ""
	current.SupporterTier = ""
	current.IsEmpty = true
	current.Connected = false
	current.HandRaised = false

	if r.State.Nomination != nil {
		if r.State.Nomination.NomineeID == playerID {
			r.stopVoteTimerLocked()
			r.State.Nomination = nil
			for _, pl := range r.State.Players {
				pl.HandRaised = false
			}
		} else if r.State.Nomination.Votes[playerID] {
			delete(r.State.Nomination.Votes, playerID)
			r.recountVotesLocked()
		}
	}

	// Fill the target open seat, preserving the target seat's role, death state, ghost vote, and reminders.
	oldTargetID := target.ID
	target.ID = playerID
	r.remapShadowPlayerIDLocked(oldTargetID, playerID)
	target.Name = name
	target.Pronouns = pronouns
	target.AvatarURL = avatarURL
	target.WaxSealColor = normalizeWaxSealColor(waxSeal)
	target.SpeakingColor = normalizeSpeakingColor(speakingColor)
	target.NameplateTheme = normalizeNameplateTheme(nameplateTheme)
	target.NameplateStyle = normalizeNameplateStyle(nameplateStyle)
	target.SupporterTier = supporterTier
	target.IsEmpty = false
	target.Connected = connected
	target.HandRaised = false
}

func (r *Room) queueSeatRequestLocked(requesterID, requesterName string, fromSeat int, fromSpectator bool, target *Player) {
	next := make([]SeatMoveRequest, 0, len(r.State.SeatMoveRequests)+1)
	for _, existing := range r.State.SeatMoveRequests {
		if existing.RequesterID != requesterID {
			next = append(next, existing)
		}
	}
	next = append(next, SeatMoveRequest{
		ID:            "sm_" + uuid.NewString()[:8],
		RequesterID:   requesterID,
		RequesterName: requesterName,
		FromSeat:      fromSeat,
		FromSpectator: fromSpectator,
		TargetSeatID:  target.ID,
		TargetSeat:    target.Seat,
		Timestamp:     time.Now().UnixMilli(),
	})
	r.State.SeatMoveRequests = next
}

func (r *Room) seatSpectatorInEmptySeatLocked(
	userID, name, pronouns, avatarURL, waxSeal, speakingColor, nameplateTheme, nameplateStyle, supporterTier string,
	target *Player,
) {
	oldTargetID := target.ID
	target.ID = userID
	r.remapShadowPlayerIDLocked(oldTargetID, userID)
	target.Name = name
	target.Pronouns = pronouns
	target.AvatarURL = avatarURL
	target.WaxSealColor = normalizeWaxSealColor(waxSeal)
	target.SpeakingColor = normalizeSpeakingColor(speakingColor)
	target.NameplateTheme = normalizeNameplateTheme(nameplateTheme)
	target.NameplateStyle = normalizeNameplateStyle(nameplateStyle)
	target.SupporterTier = supporterTier
	target.IsEmpty = false
	target.Connected = true
	target.HandRaised = false

	for client := range r.clients {
		if client.ID == userID {
			client.IsSpectator = false
		}
	}
	if len(r.State.Spectators) > 0 {
		nextSpecs := make([]*Spectator, 0, len(r.State.Spectators))
		for _, sp := range r.State.Spectators {
			if sp.ID != userID {
				nextSpecs = append(nextSpecs, sp)
			}
		}
		r.State.Spectators = nextSpecs
	}
}

func (r *Room) seatSpectatorByIDLocked(userID, fallbackName string, target *Player) {
	name := fallbackName
	var pronouns, avatarURL, waxSeal, speakingColor, nameplateTheme, nameplateStyle, supporterTier string
	connected := false
	for client := range r.clients {
		if client.ID == userID {
			if client.Name != "" {
				name = client.Name
			}
			pronouns = client.Pronouns
			avatarURL = client.AvatarURL
			waxSeal = client.WaxSealColor
			speakingColor = client.SpeakingColor
			nameplateTheme = client.NameplateTheme
			nameplateStyle = client.NameplateStyle
			supporterTier = client.SupporterTier
			connected = true
			break
		}
	}
	if name == "" {
		for _, sp := range r.State.Spectators {
			if sp.ID == userID && sp.Name != "" {
				name = sp.Name
				break
			}
		}
	}
	r.seatSpectatorInEmptySeatLocked(userID, name, pronouns, avatarURL, waxSeal, speakingColor, nameplateTheme, nameplateStyle, supporterTier, target)
	target.Connected = connected
}

func (r *Room) pruneSeatMoveRequestsLocked() {
	if len(r.State.SeatMoveRequests) == 0 {
		return
	}
	next := make([]SeatMoveRequest, 0, len(r.State.SeatMoveRequests))
	for _, req := range r.State.SeatMoveRequests {
		tgt := r.findPlayer(req.TargetSeatID)
		if tgt == nil || !tgt.IsEmpty {
			continue
		}
		if req.FromSpectator || req.FromSeat < 0 {
			if r.findPlayer(req.RequesterID) != nil {
				continue
			}
			req.FromSeat = -1
			req.FromSpectator = true
			req.TargetSeat = tgt.Seat
			next = append(next, req)
			continue
		}
		cur := r.findPlayer(req.RequesterID)
		if cur == nil || cur.IsEmpty || cur.ID == tgt.ID {
			continue
		}
		req.FromSeat = cur.Seat
		req.TargetSeat = tgt.Seat
		next = append(next, req)
	}
	if len(next) == 0 {
		r.State.SeatMoveRequests = nil
	} else {
		r.State.SeatMoveRequests = next
	}
}

func (r *Room) removeFromPlayersOrSpectatorsLocked(userID string) {
	if len(r.State.Spectators) > 0 {
		nextSpecs := make([]*Spectator, 0, len(r.State.Spectators))
		for _, sp := range r.State.Spectators {
			if sp.ID != userID {
				nextSpecs = append(nextSpecs, sp)
			}
		}
		r.State.Spectators = nextSpecs
	}
	for i, p := range r.State.Players {
		if p.ID == userID {
			hasShadowData := false
			if r.State.HearthShadowMode && r.State.Shadow != nil {
				if ps, ok := r.State.Shadow.Players[userID]; ok && ps != nil {
					hasShadowData = ps.RoleID != "" || ps.IsDead || len(ps.Reminders) > 0
				}
			}
			if p.RoleID == "" && !p.IsDead && len(p.Reminders) == 0 && !hasShadowData {
				r.State.Players = append(r.State.Players[:i], r.State.Players[i+1:]...)
				r.removeShadowPlayerLocked(userID)
				for idx := range r.State.Players {
					r.State.Players[idx].Seat = idx
				}
			} else {
				newID := "empty_" + uuid.NewString()[:8]
				p.ID = newID
				r.remapShadowPlayerIDLocked(userID, newID)
				p.Name = fmt.Sprintf("Seat %d", p.Seat+1)
				p.Pronouns = ""
				p.AvatarURL = ""
				p.WaxSealColor = "crimson"
				p.SpeakingColor = "amber"
				p.NameplateTheme = "none"
				p.NameplateStyle = "halo"
				p.SupporterTier = ""
				p.IsEmpty = true
				p.Connected = false
				p.HandRaised = false
			}
			break
		}
	}
}

func (r *Room) findPlayer(id string) *Player {
	for _, p := range r.State.Players {
		if p.ID == id {
			return p
		}
	}
	return nil
}

// neighborIDsLocked returns the immediate left (clockwise, +1) and right (counter-clockwise, -1)
// seated neighbors for playerID in the circle.
func (r *Room) neighborIDsLocked(playerID string) (leftID, rightID string) {
	n := len(r.State.Players)
	if n < 2 {
		return "", ""
	}
	idx := -1
	for i, p := range r.State.Players {
		if p.ID == playerID {
			idx = i
			break
		}
	}
	if idx == -1 {
		return "", ""
	}
	leftID = r.State.Players[(idx+1)%n].ID
	rightID = r.State.Players[(idx-1+n)%n].ID
	return leftID, rightID
}

func (r *Room) displayNameForLocked(id string, fallback string) string {
	if id == r.State.HostUserID {
		if r.State.HostName != "" {
			return r.State.HostName + " (ST)"
		}
		return "Storyteller"
	}
	if ch := r.State.FindCoHost(id); ch != nil {
		if ch.Name != "" {
			return ch.Name + " (ST)"
		}
		return "Storyteller"
	}
	if p := r.findPlayer(id); p != nil && p.Name != "" {
		return p.Name
	}
	if fallback != "" {
		return fallback
	}
	return "Player"
}
