package room

import (
	"fmt"
	"math/rand"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"freegrim/backend/internal/scripts"
)

func (r *Room) handleRoleActionLocked(c *Client, msg ActionMessage) (bool, bool) {
	dirty := false
	isShadow := r.isShadowSlotLocked(msg.GameSlot)
	switch msg.Type {
	case "set_role_aliases":
		if !c.IsStoryteller {
			return false, true
		}
		cleaned := make(map[string]string)
		for rawID, rawAlias := range msg.RoleAliases {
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
			cleaned[id] = alias
			if len(cleaned) >= 300 {
				break
			}
		}
		if len(cleaned) == 0 {
			r.State.RoleAliases = nil
		} else {
			r.State.RoleAliases = cleaned
		}
		dirty = true

	case "set_hearth_shadow_mode":
		if !c.IsStoryteller || msg.Enabled == nil {
			return false, true
		}
		if *msg.Enabled {
			if !r.State.HearthShadowMode || r.State.Shadow == nil {
				r.State.HearthShadowMode = true
				sh := &ShadowGameState{
					DayNumber:   r.State.DayNumber,
					Players:     make(map[string]*PlayerGameState, len(r.State.Players)),
					VoteHistory: []VoteRecord{},
					Bluffs:      []string{},
				}
				if msg.Script != nil && len(msg.Script.Roles) > 0 {
					sh.Script = *msg.Script
				}
				r.State.Shadow = sh
				r.syncShadowPlayersLocked()
				if r.State.Phase == "night" {
					r.snapshotShadowNightMasksLocked()
				}
				dirty = true
			}
		} else {
			if !r.State.HearthShadowMode && r.State.Shadow == nil {
				return false, true
			}
			// Guard: do not disable while a Shadow nomination is actively running.
			if r.State.Nomination != nil && r.State.Nomination.Active && r.State.Nomination.GameSlot == "shadow" {
				return false, true
			}
			r.clearShadowStateLocked(false)
			r.State.HearthShadowMode = false
			dirty = true
		}

	case "set_phase":
		if c.IsStoryteller && (msg.Phase == "day" || msg.Phase == "night") {
			if r.State.Phase == msg.Phase {
				return false, true
			}
			if r.State.Phase != "night" && msg.Phase == "night" {
				r.State.DayNumber++
				r.snapshotNightMasksLocked()
				r.State.OpenGraveReveal = nil
				r.State.OnTheBlock = nil
				if r.State.HearthShadowMode && r.State.Shadow != nil {
					r.State.Shadow.DayNumber++
					r.snapshotShadowNightMasksLocked()
					r.State.Shadow.OpenGraveReveal = nil
					r.State.Shadow.OnTheBlock = nil
				}
				// Close daytime whisper/side rooms and clear stale daytime invites/requests.
				r.State.VoiceInvites = nil
				r.State.VoiceJoinRequests = nil
				r.privateRoomAccess = make(map[string]map[string]bool)
				if len(r.State.VoicePresence) > 0 {
					for uid, rid := range r.State.VoicePresence {
						if rid != "" && rid != "town-square" {
							if rid == "sanctum" && (r.isStorytellerIDLocked(uid) || r.State.SpectatorCanSeeGrim(uid)) {
								continue
							}
							r.State.VoicePresence[uid] = "town-square"
						}
					}
				}
			} else if r.State.Phase == "night" && msg.Phase == "day" {
				r.State.NightMasks = nil
				r.State.OnTheBlock = nil
				r.State.CustomNightSteps = pruneTonightCustomSteps(r.State.CustomNightSteps)
				if r.State.Shadow != nil {
					r.State.Shadow.NightMasks = nil
					r.State.Shadow.OnTheBlock = nil
					r.State.Shadow.CustomNightSteps = pruneTonightCustomSteps(r.State.Shadow.CustomNightSteps)
				}
				r.State.WhisperCurfewActive = false
			}
			r.State.Phase = msg.Phase
			dirty = true
		}

	case "set_day_number":
		if c.IsStoryteller && msg.DayNumber != nil {
			n := *msg.DayNumber
			if n < 0 {
				n = 0
			}
			if n > 99 {
				n = 99
			}
			if isShadow {
				r.State.Shadow.DayNumber = n
			} else {
				r.State.DayNumber = n
			}
			dirty = true
		}

	case "set_script":
		if c.IsStoryteller && msg.Script != nil && len(msg.Script.Roles) > 0 {
			if isShadow {
				r.State.Shadow.Script = *msg.Script
				r.State.Shadow.EditedBaseRoles = nil
				r.State.Shadow.CustomRoleIDs = nil
				if len(r.State.Shadow.ActiveMyths) > 0 {
					validMyths := make(map[string]bool)
					for _, role := range r.State.Shadow.Script.Roles {
						if role.Team == "myth" {
							validMyths[role.ID] = true
						}
					}
					next := make([]string, 0, len(r.State.Shadow.ActiveMyths))
					for _, id := range r.State.Shadow.ActiveMyths {
						if validMyths[id] {
							next = append(next, id)
						}
					}
					r.State.Shadow.ActiveMyths = next
				}
				dirty = true
				break
			}
			r.State.Script = *msg.Script
			r.State.EditedBaseRoles = nil
			r.State.CustomRoleIDs = nil
			// Prune script-specific active myths no longer present in the new script,
			// while preserving room-level platform/custom table modifiers.
			if len(r.State.ActiveMyths) > 0 {
				validMyths := make(map[string]bool)
				for _, role := range r.State.Script.Roles {
					if role.Team == "myth" {
						validMyths[role.ID] = true
					}
				}
				for _, role := range r.State.CustomMyths {
					if role.ID != "" {
						validMyths[role.ID] = true
					}
				}
				next := make([]string, 0, len(r.State.ActiveMyths))
				for _, id := range r.State.ActiveMyths {
					if validMyths[id] {
						next = append(next, id)
					}
				}
				r.State.ActiveMyths = next
			}
			dirty = true
		}

	case "upsert_game_role":
		if c.IsStoryteller && msg.Role != nil {
			clean, err := scripts.SanitizeRole(*msg.Role)
			if err != nil {
				break
			}
			var targetScript *scripts.Script
			var editedMap *map[string]scripts.Role
			var customIDs *[]string
			if isShadow {
				targetScript = &r.State.Shadow.Script
				editedMap = &r.State.Shadow.EditedBaseRoles
				customIDs = &r.State.Shadow.CustomRoleIDs
			} else {
				targetScript = &r.State.Script
				editedMap = &r.State.EditedBaseRoles
				customIDs = &r.State.CustomRoleIDs
			}

			isCustom := false
			for _, id := range *customIDs {
				if id == clean.ID {
					isCustom = true
					break
				}
			}

			foundIdx := -1
			for i, existing := range targetScript.Roles {
				if existing.ID == clean.ID {
					foundIdx = i
					break
				}
			}

			if foundIdx >= 0 {
				if !isCustom {
					if *editedMap == nil {
						*editedMap = make(map[string]scripts.Role)
					}
					if _, alreadySnapshotted := (*editedMap)[clean.ID]; !alreadySnapshotted {
						(*editedMap)[clean.ID] = targetScript.Roles[foundIdx]
					}
				}
				targetScript.Roles[foundIdx] = clean
			} else {
				targetScript.Roles = append(targetScript.Roles, clean)
				if !isCustom {
					*customIDs = append(*customIDs, clean.ID)
				}
			}
			dirty = true
		}

	case "revert_game_role":
		if c.IsStoryteller && strings.TrimSpace(msg.RoleID) != "" {
			var targetScript *scripts.Script
			var editedMap *map[string]scripts.Role
			var customIDs *[]string
			if isShadow {
				targetScript = &r.State.Shadow.Script
				editedMap = &r.State.Shadow.EditedBaseRoles
				customIDs = &r.State.Shadow.CustomRoleIDs
			} else {
				targetScript = &r.State.Script
				editedMap = &r.State.EditedBaseRoles
				customIDs = &r.State.CustomRoleIDs
			}

			if msg.RoleID == "__all__" {
				// Restore all edited base roles
				for id, orig := range *editedMap {
					for i, existing := range targetScript.Roles {
						if existing.ID == id {
							targetScript.Roles[i] = orig
							break
						}
					}
				}
				// Remove all custom roles added to this game
				if len(*customIDs) > 0 {
					removeSet := make(map[string]bool, len(*customIDs))
					for _, id := range *customIDs {
						removeSet[id] = true
					}
					kept := make([]scripts.Role, 0, len(targetScript.Roles))
					for _, role := range targetScript.Roles {
						if !removeSet[role.ID] {
							kept = append(kept, role)
						}
					}
					targetScript.Roles = kept
					r.clearRemovedRoleRefsLocked(isShadow, removeSet)
				}
				*editedMap = nil
				*customIDs = nil
				dirty = true
			} else if orig, ok := (*editedMap)[msg.RoleID]; ok {
				for i, existing := range targetScript.Roles {
					if existing.ID == msg.RoleID {
						targetScript.Roles[i] = orig
						break
					}
				}
				delete(*editedMap, msg.RoleID)
				if len(*editedMap) == 0 {
					*editedMap = nil
				}
				dirty = true
			}
		}

	case "delete_game_role":
		if c.IsStoryteller && strings.TrimSpace(msg.RoleID) != "" {
			var targetScript *scripts.Script
			var customIDs *[]string
			if isShadow {
				targetScript = &r.State.Shadow.Script
				customIDs = &r.State.Shadow.CustomRoleIDs
			} else {
				targetScript = &r.State.Script
				customIDs = &r.State.CustomRoleIDs
			}

			isCustom := false
			nextCustomIDs := make([]string, 0, len(*customIDs))
			for _, id := range *customIDs {
				if id == msg.RoleID {
					isCustom = true
				} else {
					nextCustomIDs = append(nextCustomIDs, id)
				}
			}
			if !isCustom {
				break
			}
			*customIDs = nextCustomIDs
			if len(*customIDs) == 0 {
				*customIDs = nil
			}
			kept := make([]scripts.Role, 0, len(targetScript.Roles))
			for _, role := range targetScript.Roles {
				if role.ID != msg.RoleID {
					kept = append(kept, role)
				}
			}
			targetScript.Roles = kept
			r.clearRemovedRoleRefsLocked(isShadow, map[string]bool{msg.RoleID: true})
			dirty = true
		}

	case "assign_role":
		if c.IsStoryteller {
			if p := r.findPlayer(msg.TargetID); p != nil {
				if isShadow {
					ps := r.ensureShadowPlayerLocked(p.ID)
					if msg.Role != nil && strings.EqualFold(strings.TrimSpace(msg.Role.Team), "wanderer") {
						r.ensureShadowCustomWandererLocked(msg.Role)
					}
					ps.RoleID = msg.RoleID
					if role, ok := r.findShadowAnyRoleLocked(msg.RoleID); ok && role.Team == "wanderer" {
						ps.RoleRevealed = true
						ps.PerceivedRoleID = ""
						align := strings.ToLower(strings.TrimSpace(msg.Alignment))
						if align == "good" || align == "evil" {
							ps.Alignment = align
						} else if ps.Alignment != "good" && ps.Alignment != "evil" {
							ps.Alignment = "good"
						}
					} else {
						align := strings.ToLower(strings.TrimSpace(msg.Alignment))
						if align == "good" || align == "evil" {
							ps.Alignment = align
						} else {
							ps.Alignment = ""
						}
						if rid := strings.TrimSpace(msg.PerceivedRoleID); rid != "" {
							if _, ok := r.findShadowScriptRoleLocked(rid); ok {
								ps.PerceivedRoleID = rid
							}
						} else if role, ok := r.findShadowScriptRoleLocked(msg.RoleID); ok && len(scripts.EffectiveDisguiseTeams(role)) > 0 {
							used := r.shadowInPlayRoleSetLocked(p.ID)
							ps.PerceivedRoleID = r.pickShadowPerceivedRoleLocked(role, used)
						} else {
							ps.PerceivedRoleID = ""
						}
					}
					dirty = true
					break
				}
				if msg.Role != nil && strings.EqualFold(strings.TrimSpace(msg.Role.Team), "wanderer") {
					r.ensureCustomWandererLocked(msg.Role)
				}
				p.RoleID = msg.RoleID
				if role, ok := r.findAnyRoleLocked(msg.RoleID); ok && role.Team == "wanderer" {
					p.RoleRevealed = true
					p.PerceivedRoleID = ""
					align := strings.ToLower(strings.TrimSpace(msg.Alignment))
					if align == "good" || align == "evil" {
						p.Alignment = align
					} else if p.Alignment != "good" && p.Alignment != "evil" {
						p.Alignment = "good"
					}
				} else {
					align := strings.ToLower(strings.TrimSpace(msg.Alignment))
					if align == "good" || align == "evil" {
						p.Alignment = align
					} else {
						p.Alignment = ""
					}
					if rid := strings.TrimSpace(msg.PerceivedRoleID); rid != "" && r.hasScriptRoleLocked(rid) {
						p.PerceivedRoleID = rid
					} else if role, ok := r.findScriptRoleLocked(msg.RoleID); ok && len(scripts.EffectiveDisguiseTeams(role)) > 0 {
						used := r.inPlayRoleSetLocked(p.ID)
						p.PerceivedRoleID = r.pickPerceivedRoleLocked(role, used)
					} else {
						p.PerceivedRoleID = ""
					}
				}
				dirty = true
			}
		}

	case "set_alignment":
		if c.IsStoryteller && msg.TargetID != "" {
			if p := r.findPlayer(msg.TargetID); p != nil {
				align := strings.ToLower(strings.TrimSpace(msg.Alignment))
				if align == "good" || align == "evil" || align == "" {
					if isShadow {
						ps := r.ensureShadowPlayerLocked(p.ID)
						ps.Alignment = align
					} else {
						p.Alignment = align
					}
					dirty = true
				}
			}
		}

	case "seat_spectator_as_wanderer":
		if c.IsStoryteller && msg.TargetID != "" && strings.TrimSpace(msg.RoleID) != "" {
			if len(r.State.Players) >= MaxTotalSeats {
				return false, true
			}
			if r.State.IsSpoiledSeatClaimBlocked(msg.TargetID) {
				return false, true
			}
			var spec *Spectator
			for _, sp := range r.State.Spectators {
				if sp.ID == msg.TargetID {
					spec = sp
					break
				}
			}
			if spec == nil {
				return false, true
			}
			if msg.Role != nil {
				r.ensureCustomWandererLocked(msg.Role)
			}
			roleID := strings.TrimSpace(msg.RoleID)
			if role, ok := r.findAnyRoleLocked(roleID); !ok || role.Team != "wanderer" {
				return false, true
			}
			align := strings.ToLower(strings.TrimSpace(msg.Alignment))
			if align != "evil" {
				align = "good"
			}
			newPlayer := &Player{
				ID:           spec.ID,
				Name:         spec.Name,
				Seat:         len(r.State.Players),
				IsDead:       false,
				HasGhostVote: true,
				RoleID:       roleID,
				RoleRevealed: true,
				Alignment:    align,
				Connected:    spec.Connected,
				Reminders:    []ReminderToken{},
			}
			for cl := range r.clients {
				if cl.ID == spec.ID {
					cl.IsSpectator = false
					newPlayer.Pronouns = cl.Pronouns
					newPlayer.AvatarURL = cl.AvatarURL
					newPlayer.WaxSealColor = normalizeWaxSealColor(cl.WaxSealColor)
					newPlayer.SpeakingColor = normalizeSpeakingColor(cl.SpeakingColor)
					newPlayer.NameplateTheme = normalizeNameplateTheme(cl.NameplateTheme)
					newPlayer.NameplateStyle = normalizeNameplateStyle(cl.NameplateStyle)
					newPlayer.SupporterTier = cl.SupporterTier
					newPlayer.Connected = true
				}
			}
			r.removeFromPlayersOrSpectatorsLocked(spec.ID)
			r.State.Players = append(r.State.Players, newPlayer)
			if r.State.HearthShadowMode && r.State.Shadow != nil {
				ps := r.ensureShadowPlayerLocked(newPlayer.ID)
				if strings.EqualFold(strings.TrimSpace(msg.GameSlot), "both") || isShadow {
					if msg.Role != nil {
						r.ensureShadowCustomWandererLocked(msg.Role)
					}
					ps.RoleID = roleID
					ps.RoleRevealed = true
					ps.Alignment = align
					if isShadow {
						newPlayer.RoleID = ""
						newPlayer.RoleRevealed = false
						newPlayer.Alignment = ""
					}
				}
			}
			dirty = true
		}

	case "set_perceived_role":
		if c.IsStoryteller {
			if p := r.findPlayer(msg.TargetID); p != nil {
				rid := strings.TrimSpace(msg.PerceivedRoleID)
				if isShadow {
					ps := r.ensureShadowPlayerLocked(p.ID)
					if rid == "" {
						ps.PerceivedRoleID = ""
						dirty = true
					} else if rid == "__random__" {
						if role, ok := r.findShadowScriptRoleLocked(ps.RoleID); ok {
							used := r.shadowInPlayRoleSetLocked(p.ID)
							picked := r.pickShadowPerceivedRoleLocked(role, used)
							if picked == "" {
								picked = r.pickShadowRandomRoleFromTeamsLocked([]string{"citizen"}, ps.RoleID, used)
							}
							ps.PerceivedRoleID = picked
							dirty = true
						}
					} else if _, ok := r.findShadowScriptRoleLocked(rid); ok {
						ps.PerceivedRoleID = rid
						dirty = true
					}
					break
				}
				if rid == "" {
					p.PerceivedRoleID = ""
					dirty = true
				} else if rid == "__random__" {
					if role, ok := r.findScriptRoleLocked(p.RoleID); ok {
						used := r.inPlayRoleSetLocked(p.ID)
						picked := r.pickPerceivedRoleLocked(role, used)
						if picked == "" {
							picked = r.pickRandomRoleFromTeamsLocked([]string{"citizen"}, p.RoleID, used)
						}
						p.PerceivedRoleID = picked
						dirty = true
					}
				} else if r.hasScriptRoleLocked(rid) {
					p.PerceivedRoleID = rid
					dirty = true
				}
			}
		}

	case "deal_random_roles":
		if isShadow {
			if c.IsStoryteller && len(r.State.Players) > 0 && len(r.State.Shadow.Script.Roles) > 0 {
				r.State.Shadow.GrimRevealed = false
				r.State.Shadow.Winner = ""
				r.dealRandomRolesShadowLocked()
				if r.State.Phase == "night" {
					r.snapshotShadowNightMasksLocked()
				} else {
					r.State.Shadow.NightMasks = nil
				}
				dirty = true
			}
			break
		}
		if c.IsStoryteller && len(r.State.Players) > 0 && len(r.State.Script.Roles) > 0 {
			r.State.GrimRevealed = false
			r.State.Winner = ""
			r.State.OnTheBlock = nil
			r.dealRandomRolesLocked()
			if r.State.Phase == "night" {
				r.snapshotNightMasksLocked()
			} else {
				r.State.NightMasks = nil
			}
			dirty = true
		}

	case "deal_custom_bag":
		if isShadow {
			if c.IsStoryteller && len(r.State.Players) > 0 && len(r.State.Shadow.Script.Roles) > 0 {
				r.State.Shadow.GrimRevealed = false
				r.State.Shadow.Winner = ""
				r.dealCustomBagShadowLocked(msg.Assignments, msg.RoleIDs, msg.Bluffs, msg.PerceivedRoles)
				if r.State.Phase == "night" {
					r.snapshotShadowNightMasksLocked()
				} else {
					r.State.Shadow.NightMasks = nil
				}
				dirty = true
			}
			break
		}
		if c.IsStoryteller && len(r.State.Players) > 0 && len(r.State.Script.Roles) > 0 {
			r.State.GrimRevealed = false
			r.State.Winner = ""
			r.State.OnTheBlock = nil
			r.dealCustomBagLocked(msg.Assignments, msg.RoleIDs, msg.Bluffs, msg.PerceivedRoles)
			if r.State.Phase == "night" {
				r.snapshotNightMasksLocked()
			} else {
				r.State.NightMasks = nil
			}
			dirty = true
		}

	case "declare_winner":
		if c.IsStoryteller {
			w := strings.ToLower(strings.TrimSpace(msg.Winner))
			if isShadow {
				if w == "" {
					if r.State.Shadow.Winner != "" {
						r.State.Shadow.Winner = ""
						dirty = true
					}
				} else if w == "good" || w == "evil" {
					alreadyDeclared := r.State.Shadow.Winner != ""
					r.State.Shadow.Winner = w
					if msg.Reveal {
						r.State.Shadow.GrimRevealed = true
						for _, p := range r.State.Players {
							ps := r.ensureShadowPlayerLocked(p.ID)
							ps.RoleRevealed = true
						}
					}
					if !alreadyDeclared && r.onRecordResult != nil {
						roleByID := make(map[string]scripts.Role, len(r.State.Shadow.Script.Roles))
						for _, role := range r.State.Shadow.Script.Roles {
							roleByID[role.ID] = role
						}
						for _, role := range r.State.Shadow.CustomWanderers {
							roleByID[role.ID] = role
						}
						records := make([]GameStatRecord, 0, len(r.State.Players))
						for _, p := range r.State.Players {
							ps := r.ensureShadowPlayerLocked(p.ID)
							if p.IsEmpty || ps.RoleID == "" {
								continue
							}
							if _, err := uuid.Parse(p.ID); err != nil {
								continue
							}
							role, ok := roleByID[ps.RoleID]
							if !ok {
								continue
							}
							align, validAlign := alignmentForTeam(role.Team)
							if ps.Alignment == "good" || ps.Alignment == "evil" {
								align = ps.Alignment
								validAlign = true
							}
							if !validAlign {
								continue
							}
							records = append(records, GameStatRecord{
								UserID:     p.ID,
								GameCode:   r.State.Code,
								ScriptName: r.State.Shadow.Script.Name,
								RoleID:     role.ID,
								RoleName:   role.Name,
								Team:       role.Team,
								Alignment:  align,
								Won:        align == w,
							})
						}
						if len(records) > 0 {
							fn := r.onRecordResult
							go fn(records)
						}
					}
					if !r.State.IsSeatApprovalRequired() {
						r.State.SeatMoveRequests = nil
					}
					dirty = true
				}
				break
			}
			if w == "" {
				if r.State.Winner != "" {
					r.State.Winner = ""
					dirty = true
				}
			} else if w == "good" || w == "evil" {
				alreadyDeclared := r.State.Winner != ""
				r.State.Winner = w
				if !r.State.IsSeatApprovalRequired() {
					r.State.SeatMoveRequests = nil
				}
				if msg.Reveal {
					r.State.GrimRevealed = true
					for _, p := range r.State.Players {
						p.RoleRevealed = true
					}
				}
				if !alreadyDeclared && r.onRecordResult != nil {
					roleByID := make(map[string]scripts.Role, len(r.State.Script.Roles))
					for _, role := range r.State.Script.Roles {
						roleByID[role.ID] = role
					}
					for _, role := range r.State.CustomWanderers {
						roleByID[role.ID] = role
					}
					records := make([]GameStatRecord, 0, len(r.State.Players))
					for _, p := range r.State.Players {
						if p.IsEmpty || p.RoleID == "" {
							continue
						}
						if _, err := uuid.Parse(p.ID); err != nil {
							// Skip guest / demo players without a persistent user UUID.
							continue
						}
						role, ok := roleByID[p.RoleID]
						if !ok {
							continue
						}
						align, validAlign := alignmentForTeam(role.Team)
						if p.Alignment == "good" || p.Alignment == "evil" {
							align = p.Alignment
							validAlign = true
						}
						if !validAlign {
							continue
						}
						records = append(records, GameStatRecord{
							UserID:     p.ID,
							GameCode:   r.State.Code,
							ScriptName: r.State.Script.Name,
							RoleID:     role.ID,
							RoleName:   role.Name,
							Team:       role.Team,
							Alignment:  align,
							Won:        align == w,
						})
					}
					if len(records) > 0 {
						fn := r.onRecordResult
						go fn(records)
					}
				}
				dirty = true
			}
		}

	case "set_grim_revealed":
		if c.IsStoryteller {
			if isShadow {
				r.State.Shadow.GrimRevealed = msg.Reveal
				for _, p := range r.State.Players {
					ps := r.ensureShadowPlayerLocked(p.ID)
					ps.RoleRevealed = msg.Reveal
				}
			} else {
				r.State.GrimRevealed = msg.Reveal
				for _, p := range r.State.Players {
					p.RoleRevealed = msg.Reveal
				}
			}
			dirty = true
		}

	case "clear_grimoire":
		if c.IsStoryteller {
			scope := strings.ToLower(strings.TrimSpace(msg.ClearScope))
			if scope == "" {
				scope = strings.ToLower(strings.TrimSpace(msg.GameSlot))
			}
			if r.State.HearthShadowMode && r.State.Shadow != nil && scope == "shadow" {
				r.clearShadowStateLocked(true)
				dirty = true
				break
			}
			if r.State.HearthShadowMode && r.State.Shadow != nil && scope == "hearth" {
				r.clearHearthOnlyLocked()
				dirty = true
				break
			}
			r.stopVoteTimerLocked()
			r.State.Phase = "day"
			r.State.DayNumber = 0
			r.State.GrimRevealed = false
			r.State.Winner = ""
			r.State.OnTheBlock = nil
			r.State.Nomination = nil
			r.State.VoteHistory = []VoteRecord{}
			r.State.Bluffs = []string{}
			r.State.Whispers = nil
			r.State.WhisperPulses = nil
			r.State.SpectatorChat = nil
			r.State.RoomChat = nil
			r.State.Notices = nil
			r.State.NightCompletedSteps = nil
			r.State.CustomNightSteps = nil
			r.State.StorytellerPings = nil
			r.State.VoiceInvites = nil
			r.State.VoiceJoinRequests = nil
			r.State.SeatMoveRequests = nil
			r.State.NightMasks = nil
			r.State.ActiveMyths = nil
			r.State.CustomMyths = nil
			r.State.LastLot = nil
			r.State.TableTimer = nil
			r.State.WhisperCurfewActive = false
			r.State.OpenGraveReveal = nil
			r.State.TownRecallAt = 0
			r.State.CustomWanderers = nil
			r.State.GrimResetCount++
			for _, p := range r.State.Players {
				p.RoleID = ""
				p.PerceivedRoleID = ""
				p.RoleRevealed = false
				p.Alignment = ""
				p.IsDead = false
				p.DiedPhase = ""
				p.DiedDay = 0
				p.HasGhostVote = true
				p.HandRaised = false
				p.IsDeparted = false
				p.IsSilentWitness = false
				p.Reminders = []ReminderToken{}
			}
			if r.State.HearthShadowMode && r.State.Shadow != nil {
				r.clearShadowStateLocked(true)
			}
			if len(r.State.Spectators) > 0 {
				keptSpecs := make([]*Spectator, 0, len(r.State.Spectators))
				for _, sp := range r.State.Spectators {
					if !sp.Connected {
						continue
					}
					sp.GrimRequested = false
					sp.GrimApproved = false
					sp.GrimSeen = false
					keptSpecs = append(keptSpecs, sp)
				}
				r.State.Spectators = keptSpecs
			}
			dirty = true
		}

	case "toggle_reveal_seat":
		if c.IsStoryteller && msg.TargetID != "" {
			if p := r.findPlayer(msg.TargetID); p != nil {
				if isShadow {
					ps := r.ensureShadowPlayerLocked(p.ID)
					ps.RoleRevealed = !ps.RoleRevealed
					if !ps.RoleRevealed {
						r.State.Shadow.GrimRevealed = false
					}
				} else {
					p.RoleRevealed = !p.RoleRevealed
					if !p.RoleRevealed {
						r.State.GrimRevealed = false
					}
				}
				dirty = true
			}
		}

	case "toggle_dead":
		if c.IsStoryteller {
			if p := r.findPlayer(msg.TargetID); p != nil {
				if isShadow {
					ps := r.ensureShadowPlayerLocked(p.ID)
					if r.State.Phase == "night" {
						r.ensureShadowNightMaskForLocked(p.ID)
					}
					ps.IsDead = !ps.IsDead
					if ps.IsDead {
						ps.HasGhostVote = true
						if r.State.Phase == "night" {
							ps.DiedPhase = "night"
						} else {
							ps.DiedPhase = "day"
						}
						ps.DiedDay = r.State.Shadow.DayNumber
						r.clearBlockIfPlayerRemovedLocked(p.ID, "shadow")
						if r.State.Phase == "day" && r.hasActiveMythLocked("grim_open_grave") && ps.RoleID != "" {
							ps.RoleRevealed = true
							r.State.Shadow.OpenGraveReveal = &OpenGraveReveal{
								ID:         uuid.NewString(),
								GameSlot:   "shadow",
								PlayerID:   p.ID,
								PlayerName: p.Name,
								RoleID:     ps.RoleID,
								DayNumber:  r.State.Shadow.DayNumber,
								Timestamp:  time.Now().UnixMilli(),
							}
						}
					} else {
						ps.DiedPhase = ""
						ps.DiedDay = 0
					}
					r.recomputeActiveNominationThresholdLocked("shadow")
					dirty = true
					break
				}
				if r.State.Phase == "night" {
					r.ensureNightMaskForLocked(p)
				}
				p.IsDead = !p.IsDead
				if p.IsDead {
					p.HasGhostVote = true
					if r.State.Phase == "night" {
						p.DiedPhase = "night"
					} else {
						p.DiedPhase = "day"
					}
					p.DiedDay = r.State.DayNumber
					r.clearBlockIfPlayerRemovedLocked(p.ID, "hearth")
					// Open Grave: publicly reveal an executed player's role token during the day.
					if r.State.Phase == "day" && r.hasActiveMythLocked("grim_open_grave") && p.RoleID != "" {
						p.RoleRevealed = true
						r.State.OpenGraveReveal = &OpenGraveReveal{
							ID:         uuid.NewString(),
							GameSlot:   "hearth",
							PlayerID:   p.ID,
							PlayerName: p.Name,
							RoleID:     p.RoleID,
							DayNumber:  r.State.DayNumber,
							Timestamp:  time.Now().UnixMilli(),
						}
					}
				} else {
					p.DiedPhase = ""
					p.DiedDay = 0
				}
				r.recomputeActiveNominationThresholdLocked("hearth")
				dirty = true
			}
		}

	case "toggle_ghost_vote":
		if c.IsStoryteller {
			if p := r.findPlayer(msg.TargetID); p != nil {
				if isShadow {
					ps := r.ensureShadowPlayerLocked(p.ID)
					if r.State.Phase == "night" {
						r.ensureShadowNightMaskForLocked(p.ID)
					}
					ps.HasGhostVote = !ps.HasGhostVote
					dirty = true
					break
				}
				if r.State.Phase == "night" {
					r.ensureNightMaskForLocked(p)
				}
				p.HasGhostVote = !p.HasGhostVote
				dirty = true
			}
		}

	case "add_reminder":
		if c.IsStoryteller {
			label := strings.TrimSpace(msg.Label)
			if label == "" {
				return false, true
			}
			if len(label) > 48 {
				label = label[:48]
			}
			if p := r.findPlayer(msg.TargetID); p != nil {
				color := strings.TrimSpace(msg.Color)
				if color == "" {
					color = "#c49852"
				}
				tok := ReminderToken{
					ID:       uuid.NewString(),
					Label:    label,
					Color:    color,
					IconKey:  strings.TrimSpace(msg.IconKey),
					RoleID:   strings.TrimSpace(msg.RoleID),
					IsCustom: msg.IsCustom,
				}
				if isShadow {
					ps := r.ensureShadowPlayerLocked(p.ID)
					ps.Reminders = append(ps.Reminders, tok)
				} else {
					p.Reminders = append(p.Reminders, tok)
				}
				dirty = true
			}
		}

	case "edit_reminder":
		if c.IsStoryteller && msg.TargetID != "" && msg.ReminderID != "" {
			label := strings.TrimSpace(msg.Label)
			if label == "" {
				return false, true
			}
			if len(label) > 48 {
				label = label[:48]
			}
			if p := r.findPlayer(msg.TargetID); p != nil {
				if isShadow {
					ps := r.ensureShadowPlayerLocked(p.ID)
					for i := range ps.Reminders {
						if ps.Reminders[i].ID == msg.ReminderID {
							ps.Reminders[i].Label = label
							if col := strings.TrimSpace(msg.Color); col != "" {
								ps.Reminders[i].Color = col
							}
							if ik := strings.TrimSpace(msg.IconKey); ik != "" {
								ps.Reminders[i].IconKey = ik
							}
							dirty = true
							break
						}
					}
					break
				}
				for i := range p.Reminders {
					if p.Reminders[i].ID == msg.ReminderID {
						p.Reminders[i].Label = label
						if col := strings.TrimSpace(msg.Color); col != "" {
							p.Reminders[i].Color = col
						}
						if ik := strings.TrimSpace(msg.IconKey); ik != "" {
							p.Reminders[i].IconKey = ik
						}
						dirty = true
						break
					}
				}
			}
		}

	case "remove_reminder":
		if c.IsStoryteller {
			if p := r.findPlayer(msg.TargetID); p != nil {
				if isShadow {
					ps := r.ensureShadowPlayerLocked(p.ID)
					next := make([]ReminderToken, 0, len(ps.Reminders))
					for _, rem := range ps.Reminders {
						if rem.ID != msg.ReminderID {
							next = append(next, rem)
						}
					}
					ps.Reminders = next
					dirty = true
					break
				}
				next := make([]ReminderToken, 0, len(p.Reminders))
				for _, rem := range p.Reminders {
					if rem.ID != msg.ReminderID {
						next = append(next, rem)
					}
				}
				p.Reminders = next
				dirty = true
			}
		}

	case "update_bluffs":
		if c.IsStoryteller {
			scriptRoles := r.scriptForSlotLocked(msg.GameSlot).Roles
			validRoles := make(map[string]bool, len(scriptRoles))
			for _, role := range scriptRoles {
				validRoles[role.ID] = true
			}
			seen := make(map[string]bool, len(msg.Bluffs))
			cleanBluffs := make([]string, 0, len(msg.Bluffs))
			for _, id := range msg.Bluffs {
				trimmed := strings.TrimSpace(id)
				if trimmed == "" || seen[trimmed] || !validRoles[trimmed] {
					continue
				}
				seen[trimmed] = true
				cleanBluffs = append(cleanBluffs, trimmed)
			}
			if isShadow {
				r.State.Shadow.Bluffs = cleanBluffs
			} else {
				r.State.Bluffs = cleanBluffs
			}

			if len(msg.TargetIDs) > 0 && len(cleanBluffs) > 0 {
				title := strings.TrimSpace(msg.Title)
				if title == "" {
					title = "Your Fiend Bluffs"
				}
				if len(title) > 80 {
					title = title[:80]
				}
				body := strings.TrimSpace(msg.Body)
				if body == "" {
					body = "These Good roles are not in play:"
				}
				if len(body) > 600 {
					body = body[:600]
				}
				slot := r.normalizeSlotLocked(msg.GameSlot)
				nightNum := r.dayNumberForSlotLocked(slot)
				sentTo := make(map[string]bool, len(msg.TargetIDs))
				now := time.Now().UnixMilli()
				for _, tid := range msg.TargetIDs {
					if sentTo[tid] {
						continue
					}
					target := r.findPlayer(tid)
					if target == nil {
						continue
					}
					sentTo[tid] = true
					r.State.Notices = append(r.State.Notices, PlayerNotice{
						ID:         uuid.NewString(),
						GameSlot:   slot,
						TargetID:   target.ID,
						TargetName: target.Name,
						SentByID:   c.ID,
						SentByName: r.displayNameForLocked(c.ID, c.Name),
						Night:      nightNum,
						Kind:       "info",
						Title:      title,
						Message:    body,
						RoleIDs:    append([]string(nil), cleanBluffs...),
						Timestamp:  now,
					})
				}
				if len(r.State.Notices) > 150 {
					r.State.Notices = r.State.Notices[len(r.State.Notices)-150:]
				}
			}
			dirty = true
		}

	default:
		return false, false
	}
	return dirty, true
}

func alignmentForTeam(team string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(team)) {
	case "citizen", "stranger", "wanderer":
		return "good", true
	case "accomplice", "fiend":
		return "evil", true
	default:
		return "", false
	}
}

func (r *Room) ensureCustomWandererLocked(role *scripts.Role) {
	if role == nil || strings.TrimSpace(role.ID) == "" || strings.TrimSpace(role.Name) == "" {
		return
	}
	id := strings.TrimSpace(role.ID)
	for _, existing := range r.State.Script.Roles {
		if existing.ID == id {
			return
		}
	}
	for _, existing := range r.State.CustomWanderers {
		if existing.ID == id {
			return
		}
	}
	custom := *role
	custom.ID = id
	custom.Team = "wanderer"
	if custom.Reminders == nil {
		custom.Reminders = []string{}
	}
	r.State.CustomWanderers = append(r.State.CustomWanderers, custom)
}

func (r *Room) findAnyRoleLocked(roleID string) (scripts.Role, bool) {
	if role, ok := r.findScriptRoleLocked(roleID); ok {
		return role, true
	}
	for _, role := range r.State.CustomWanderers {
		if role.ID == roleID {
			return role, true
		}
	}
	return scripts.Role{}, false
}

func (r *Room) snapshotNightMasksLocked() {
	masks := make(map[string]NightMask, len(r.State.Players))
	for _, p := range r.State.Players {
		masks[p.ID] = NightMask{
			IsDead:       p.IsDead,
			HasGhostVote: p.HasGhostVote,
		}
	}
	r.State.NightMasks = masks
}

func (r *Room) ensureNightMaskForLocked(p *Player) {
	if p == nil {
		return
	}
	if r.State.NightMasks == nil {
		r.snapshotNightMasksLocked()
		return
	}
	if _, exists := r.State.NightMasks[p.ID]; !exists {
		r.State.NightMasks[p.ID] = NightMask{
			IsDead:       p.IsDead,
			HasGhostVote: p.HasGhostVote,
		}
	}
}

var (
	rePlusMinusOneStranger = regexp.MustCompile(`(?i)(\[-1\s+or\s+\+1|\[\+1\s+or\s+-1|-1\s+or\s+\+1|\+1\s+or\s+-1)\s*(stranger|outsider)s?`)
	rePlusTwoStrangers     = regexp.MustCompile(`(?i)(\+2\s*(stranger|outsider)s?|adds?\s+(two|2)\s+(extra\s+)?(stranger|outsider)s?|two\s+extra\s+(stranger|outsider)s?)`)
	rePlusOneStranger      = regexp.MustCompile(`(?i)(\+1\s*(stranger|outsider)s?|adds?\s+(one|1)\s+(extra\s+)?(stranger|outsider)s?|one\s+extra\s+(stranger|outsider)s?)`)
	reMinusOneStranger     = regexp.MustCompile(`(?i)(-\s*1\s*(stranger|outsider)s?|removes?\s+(one|1)\s+(stranger|outsider)s?)`)
)

// strangerSetupDelta returns how many Strangers/Outsiders a setup-modifying role adds or removes.
func strangerSetupDelta(role scripts.Role, currentStrangers int) int {
	if !role.Setup && len(role.SetupModifiers) == 0 {
		return 0
	}
	// Prefer structured ParlorSpec v0.3 setupModifiers when present.
	if len(role.SetupModifiers) > 0 {
		total := 0
		for _, mod := range role.SetupModifiers {
			if mod.Kind != "team_delta" {
				continue
			}
			team := strings.ToLower(strings.TrimSpace(mod.Team))
			if team != "stranger" && team != "outsider" {
				continue
			}
			if mod.Delta != nil {
				total += *mod.Delta
			} else if len(mod.Choices) > 0 {
				valid := make([]int, 0, len(mod.Choices))
				for _, ch := range mod.Choices {
					if currentStrangers+total+ch >= 0 {
						valid = append(valid, ch)
					}
				}
				pool := valid
				if len(pool) == 0 {
					pool = mod.Choices
				}
				total += pool[rand.Intn(len(pool))]
			}
		}
		return total
	}
	ability := role.Ability
	if rePlusMinusOneStranger.MatchString(ability) {
		if currentStrangers <= 0 {
			return 1
		}
		if rand.Intn(2) == 0 {
			return -1
		}
		return 1
	}
	if rePlusTwoStrangers.MatchString(ability) {
		return 2
	}
	if rePlusOneStranger.MatchString(ability) {
		return 1
	}
	if reMinusOneStranger.MatchString(ability) {
		return -1
	}
	return 0
}

func defaultPlatformWanderers() []scripts.Role {
	return []scripts.Role{
		{
			ID:                 "grim_wanderer_lantern_bearer",
			Name:               "Lantern-Bearer",
			Team:               "wanderer",
			Ability:            "Each night, choose a player: you learn whether they woke tonight to use an ability.",
			FirstNight:         55,
			FirstNightReminder: "Wake the Lantern-Bearer. They point to a player; tell them if that player woke tonight.",
			OtherNight:         65,
			OtherNightReminder: "Wake the Lantern-Bearer. They point to a player; tell them if that player woke tonight.",
			Reminders:          []string{"Watched"},
			IconKey:            "lantern",
		},
		{
			ID:        "grim_wanderer_bellringer",
			Name:      "Bellringer",
			Team:      "wanderer",
			Ability:   "Once per day before votes are tallied, publicly choose a player: their vote on the next nomination counts twice, or counts as zero (you secretly tell the Storyteller which).",
			Reminders: []string{"Double Vote", "Zero Vote"},
			IconKey:   "bell",
		},
		{
			ID:        "grim_wanderer_wayfarer",
			Name:      "Wayfarer",
			Team:      "wanderer",
			Ability:   "Each day, publicly choose one neighbor to travel alongside: tonight, the first time either of you would die in the night, you may be spared (once per game).",
			Reminders: []string{"Companion", "Spared"},
			IconKey:   "compass",
		},
		{
			ID:                 "grim_wanderer_chronicle_keeper",
			Name:               "Chronicle-Keeper",
			Team:               "wanderer",
			Ability:            "Each night, choose two dead players: you learn whether they share an alignment.",
			OtherNight:         68,
			OtherNightReminder: "Wake the Chronicle-Keeper. They point to two dead players; tell them if both share an alignment.",
			Reminders:          []string{"Recorded"},
			IconKey:            "book",
		},
		{
			ID:        "grim_wanderer_peddler",
			Name:      "Peddler",
			Team:      "wanderer",
			Ability:   "Once per game during the day, publicly grant one dead player a fresh ghost vote token, or remove an unused ghost vote token from a dead player.",
			Reminders: []string{"Bartered"},
			IconKey:   "scales",
		},
		{
			ID:        "grim_wanderer_herald",
			Name:      "Herald",
			Team:      "wanderer",
			Ability:   "Once per day, you may publicly grant one player an extra nomination today, or call for an immediate vote on the current nomination.",
			Reminders: []string{"Extra Nom"},
			IconKey:   "scroll",
		},
		{
			ID:        "grim_wanderer_pauper",
			Name:      "Pauper",
			Team:      "wanderer",
			Ability:   "You must use a vote token to vote. If a dead player gives you theirs, you learn their alignment. You are sober and healthy.",
			Reminders: []string{"Gave Token"},
			IconKey:   "coin_tails",
		},
		{
			ID:                 "grim_wanderer_town_clerk",
			Name:               "Town Clerk",
			Team:               "wanderer",
			Ability:            "Each night, choose a player (not yourself): their vote counts as 3 votes tomorrow.",
			FirstNight:         1,
			FirstNightReminder: "Wake the Town Clerk. They point to a player; place the 3 Votes reminder on that player.",
			OtherNight:         1,
			OtherNightReminder: "Wake the Town Clerk. They point to a player; move the 3 Votes reminder to that player.",
			Reminders:          []string{"3 Votes"},
			IconKey:            "quill",
		},
		{
			ID:        "grim_wanderer_duelist",
			Name:      "Duelist",
			Team:      "wanderer",
			Ability:   "Each day, after the 1st vote has been tallied, you may choose a player that voted: they die.",
			Reminders: []string{"Shot"},
			IconKey:   "crossbow",
		},
		{
			ID:        "grim_wanderer_martyr",
			Name:      "Martyr",
			Team:      "wanderer",
			Ability:   "If a player of your alignment is executed, you might be executed instead.",
			Reminders: []string{"Spared"},
			IconKey:   "halo",
		},
		{
			ID:                 "grim_wanderer_pickpocket",
			Name:               "Pickpocket",
			Team:               "wanderer",
			Ability:            "Each night, choose a player (not yourself): their vote counts negatively tomorrow.",
			FirstNight:         2,
			FirstNightReminder: "Wake the Pickpocket. They point to a player; place the Negative Vote reminder on that player.",
			OtherNight:         2,
			OtherNightReminder: "Wake the Pickpocket. They point to a player; move the Negative Vote reminder to that player.",
			Reminders:          []string{"Negative Vote"},
			IconKey:            "dagger",
		},
		{
			ID:                 "grim_wanderer_novice",
			Name:               "Novice",
			Team:               "wanderer",
			Ability:            "On your 1st night, you gain a Citizen ability (if good), or an Accomplice ability (if evil).",
			FirstNight:         3,
			FirstNightReminder: "Show the Novice the role token of the out-of-play Citizen (if good) or Accomplice (if evil) ability they gain.",
			Reminders:          []string{"Is the Novice"},
			IconKey:            "candle",
		},
		{
			ID:        "grim_wanderer_vicar",
			Name:      "Vicar",
			Team:      "wanderer",
			Ability:   "Only the Storyteller can nominate. At least 1 player of the opposing alignment must be nominated each day.",
			Reminders: []string{"Nominated Good", "Nominated Evil"},
			IconKey:   "wax_seal",
		},
		{
			ID:        "grim_wanderer_magistrate",
			Name:      "Magistrate",
			Team:      "wanderer",
			Ability:   "Once per game, if another player nominated, you may choose to force the current execution to pass or fail.",
			Reminders: []string{"No Ability"},
			IconKey:   "gavel",
		},
		{
			ID:        "grim_wanderer_governess",
			Name:      "Governess",
			Team:      "wanderer",
			Ability:   "Each day, you may choose up to 3 sets of 2 players to swap seats. Players may not leave their seats to talk in private.",
			Reminders: []string{"Swapped"},
			IconKey:   "key",
		},
		{
			ID:      "grim_wanderer_medium",
			Name:    "Medium",
			Team:    "wanderer",
			Ability: "Only you and the dead can vote. Dead players do not need a vote token to vote. A 50% majority is not required.",
			IconKey: "crystal_orb",
		},
		{
			ID:                 "grim_wanderer_roaster",
			Name:               "Roaster",
			Team:               "wanderer",
			Ability:            "Each night, until dusk, 1 player becomes sober, healthy, and gets true info, or their ability works twice. They learn which.",
			FirstNight:         4,
			FirstNightReminder: "Choose a player; wake them and tell them whether they are sober and healthy or their ability works twice until dusk.",
			OtherNight:         4,
			OtherNightReminder: "Choose a player; wake them and tell them whether they are sober and healthy or their ability works twice until dusk.",
			Reminders:          []string{"Sober & Healthy", "Acts Twice"},
			IconKey:            "cup",
		},
		{
			ID:                 "grim_wanderer_grave_robber",
			Name:               "Grave Robber",
			Team:               "wanderer",
			Ability:            "Once per game, at night*, choose a dead player: they regain their ability until dusk.",
			OtherNight:         3,
			OtherNightReminder: "If unused, wake the Grave Robber. They may point to a dead player to restore their ability until dusk.",
			Reminders:          []string{"Has Ability", "No Ability"},
			IconKey:            "shovel",
		},
		{
			ID:        "grim_wanderer_carver",
			Name:      "Carver",
			Team:      "wanderer",
			Ability:   "Each day, after the 1st execution, you may nominate again.",
			Reminders: []string{"Extra Execution"},
			IconKey:   "axe",
		},
		{
			ID:        "grim_wanderer_misfit",
			Name:      "Misfit",
			Team:      "wanderer",
			Ability:   "If you were funny today, you cannot die by exile.",
			Reminders: []string{"Funny Today"},
			IconKey:   "jester",
		},
		{
			ID:                 "grim_wanderer_temptress",
			Name:               "Temptress",
			Team:               "wanderer",
			Ability:            "Each night*, choose a living player: if they agree, you learn their character, but you both might die.",
			OtherNight:         5,
			OtherNightReminder: "Wake the Temptress to point to a living player. Wake that player to ask if they agree; if so, show the Temptress their role token, and decide if both die.",
			Reminders:          []string{"Dead"},
			IconKey:            "rose",
		},
		{
			ID:                 "grim_wanderer_trickster",
			Name:               "Trickster",
			Team:               "wanderer",
			Ability:            "Each day, choose a player: a different player changes character tonight.",
			OtherNight:         6,
			OtherNightReminder: "Choose a player other than the one marked Not Me and change their character.",
			Reminders:          []string{"Not Me"},
			IconKey:            "mask",
		},
		{
			ID:        "grim_wanderer_enforcer",
			Name:      "Enforcer",
			Team:      "wanderer",
			Ability:   "Once per day, you may choose to kill a living neighbor, if your other living neighbor agrees.",
			Reminders: []string{"Marked"},
			IconKey:   "fist",
		},
		{
			ID:        "grim_wanderer_familiar",
			Name:      "Familiar",
			Team:      "wanderer",
			Ability:   "All players start knowing a player of your alignment. You may choose to kill anyone who nominates them.",
			Reminders: []string{"Bonded"},
			IconKey:   "owl",
		},
	}
}

func randomWandererAlignment() string {
	// Standard ~2/3 Good, 1/3 Evil distribution for randomly dealt Wanderers.
	if rand.Intn(3) == 0 {
		return "evil"
	}
	return "good"
}

func (r *Room) dealRandomRolesLocked() {
	players := r.State.Players
	if len(players) == 0 {
		return
	}

	// Preserve already-assigned seats (e.g. Wanderers/Travellers or manually set roles)
	// and only deal to unassigned seats.
	unassigned := make([]*Player, 0, len(players))
	usedRoleIDs := make(map[string]bool)
	assignedCore := 0
	assignedWanderers := 0
	assignedTeamCounts := map[string]int{}
	var assignedEvilRoles []scripts.Role

	for _, p := range players {
		if strings.TrimSpace(p.RoleID) == "" {
			unassigned = append(unassigned, p)
			continue
		}
		usedRoleIDs[p.RoleID] = true
		if strings.TrimSpace(p.PerceivedRoleID) != "" {
			usedRoleIDs[p.PerceivedRoleID] = true
		}
		if role, ok := r.findAnyRoleLocked(p.RoleID); ok {
			if role.Team == "wanderer" {
				assignedWanderers++
			} else {
				assignedCore++
				assignedTeamCounts[role.Team]++
				if role.Team == "fiend" || role.Team == "accomplice" {
					assignedEvilRoles = append(assignedEvilRoles, role)
				}
			}
		} else {
			assignedCore++
		}
	}
	if len(unassigned) == 0 {
		return
	}

	totalCoreSeats := len(players) - assignedWanderers
	if totalCoreSeats > MaxPlayers {
		totalCoreSeats = MaxPlayers
	}
	if totalCoreSeats < assignedCore {
		totalCoreSeats = assignedCore
	}
	neededCore := totalCoreSeats - assignedCore
	if neededCore > len(unassigned) {
		neededCore = len(unassigned)
	}
	wandererCount := len(unassigned) - neededCore

	var citizens, strangers, accomplices, fiends, scriptWanderers []scripts.Role
	var allCitizens []scripts.Role
	seenScriptRole := make(map[string]bool)
	for _, role := range r.State.Script.Roles {
		if role.ID == "" || seenScriptRole[role.ID] {
			continue
		}
		seenScriptRole[role.ID] = true
		if role.Team == "citizen" {
			allCitizens = append(allCitizens, role)
		}
		if usedRoleIDs[role.ID] {
			continue
		}
		switch role.Team {
		case "citizen":
			citizens = append(citizens, role)
		case "stranger":
			strangers = append(strangers, role)
		case "accomplice":
			accomplices = append(accomplices, role)
		case "fiend":
			fiends = append(fiends, role)
		case "wanderer":
			scriptWanderers = append(scriptWanderers, role)
		}
	}
	shuffle := func(list []scripts.Role) {
		rand.Shuffle(len(list), func(i, j int) { list[i], list[j] = list[j], list[i] })
	}
	shuffle(citizens)
	shuffle(strangers)
	shuffle(accomplices)
	shuffle(fiends)
	shuffle(scriptWanderers)

	// Standard player distribution counts for the core seats (up to 15; prefer ParlorSpec v0.3 rules.distributions if defined).
	fiendCount := 1
	accompliceCount := 1
	strangerCount := 0
	if distRow, ok := r.State.Script.Distributions[fmt.Sprintf("%d", totalCoreSeats)]; ok && len(distRow) > 0 {
		fiendCount = distRow["fiend"]
		accompliceCount = distRow["accomplice"]
		strangerCount = distRow["stranger"]
	} else {
		switch {
		case totalCoreSeats >= 15:
			accompliceCount = 3
			strangerCount = 2
		case totalCoreSeats == 14:
			accompliceCount = 3
			strangerCount = 1
		case totalCoreSeats == 13:
			accompliceCount = 3
			strangerCount = 0
		case totalCoreSeats == 12:
			accompliceCount = 2
			strangerCount = 2
		case totalCoreSeats == 11:
			accompliceCount = 2
			strangerCount = 1
		case totalCoreSeats == 10:
			accompliceCount = 2
			strangerCount = 0
		case totalCoreSeats == 9:
			accompliceCount = 1
			strangerCount = 2
		case totalCoreSeats == 8:
			accompliceCount = 1
			strangerCount = 1
		case totalCoreSeats == 7:
			accompliceCount = 1
			strangerCount = 0
		case totalCoreSeats == 6:
			accompliceCount = 1
			strangerCount = 1
		default:
			accompliceCount = 1
			strangerCount = 0
		}
	}

	pick := func(src []scripts.Role, count int) []scripts.Role {
		if count <= 0 {
			return nil
		}
		if count > len(src) {
			count = len(src)
		}
		return src[:count]
	}

	neededFiends := fiendCount - assignedTeamCounts["fiend"]
	if neededFiends > neededCore {
		neededFiends = neededCore
	}
	pickedFiends := pick(fiends, neededFiends)

	neededAccomplices := accompliceCount - assignedTeamCounts["accomplice"]
	if remaining := neededCore - len(pickedFiends); neededAccomplices > remaining {
		neededAccomplices = remaining
	}
	pickedAccomplices := pick(accomplices, neededAccomplices)

	// Apply setup-modifying evil roles (both pre-assigned and newly picked).
	for _, role := range assignedEvilRoles {
		strangerCount += strangerSetupDelta(role, strangerCount)
	}
	for _, role := range pickedFiends {
		strangerCount += strangerSetupDelta(role, strangerCount)
	}
	for _, role := range pickedAccomplices {
		strangerCount += strangerSetupDelta(role, strangerCount)
	}
	maxGoodSlots := neededCore - len(pickedFiends) - len(pickedAccomplices)
	if maxGoodSlots < 0 {
		maxGoodSlots = 0
	}
	neededStrangers := strangerCount - assignedTeamCounts["stranger"]
	if neededStrangers < 0 {
		neededStrangers = 0
	}
	if neededStrangers > len(strangers) {
		neededStrangers = len(strangers)
	}
	if neededStrangers > maxGoodSlots {
		neededStrangers = maxGoodSlots
	}
	pickedStrangers := pick(strangers, neededStrangers)

	citizenCount := maxGoodSlots - len(pickedStrangers)
	if citizenCount < 0 {
		citizenCount = 0
	}
	pickedCitizens := pick(citizens, citizenCount)

	bag := make([]scripts.Role, 0, len(unassigned))
	inBag := make(map[string]bool)
	addUnique := func(list []scripts.Role) {
		for _, role := range list {
			if !usedRoleIDs[role.ID] && !inBag[role.ID] {
				bag = append(bag, role)
				inBag[role.ID] = true
			}
		}
	}
	addUnique(pickedFiends)
	addUnique(pickedAccomplices)
	addUnique(pickedStrangers)
	addUnique(pickedCitizens)

	// Top up remaining core slots using ONLY unused unique roles from the script.
	// Never deal duplicate roles when the script has fewer unique roles than seats.
	if len(bag) < neededCore {
		leftovers := make([]scripts.Role, 0, len(citizens)+len(strangers)+len(accomplices)+len(fiends))
		for _, group := range [][]scripts.Role{citizens, strangers, accomplices, fiends} {
			for _, role := range group {
				if !usedRoleIDs[role.ID] && !inBag[role.ID] {
					leftovers = append(leftovers, role)
				}
			}
		}
		for _, role := range leftovers {
			if len(bag) >= neededCore {
				break
			}
			bag = append(bag, role)
			inBag[role.ID] = true
		}
	}

	// Seats above 15 are dealt Wanderer roles (script Wanderers first, then built-in platform Wanderers).
	if wandererCount > 0 {
		fallback := defaultPlatformWanderers()
		wandererPool := make([]scripts.Role, 0, len(scriptWanderers)+len(fallback))
		seenWanderer := make(map[string]bool)
		for _, w := range scriptWanderers {
			if !usedRoleIDs[w.ID] && !inBag[w.ID] && !seenWanderer[w.ID] {
				wandererPool = append(wandererPool, w)
				seenWanderer[w.ID] = true
			}
		}
		shuffle(fallback)
		for _, w := range fallback {
			if !usedRoleIDs[w.ID] && !inBag[w.ID] && !seenWanderer[w.ID] {
				wandererPool = append(wandererPool, w)
				seenWanderer[w.ID] = true
			}
		}
		pickedWanderers := pick(wandererPool, wandererCount)
		for _, w := range pickedWanderers {
			wCopy := w
			r.ensureCustomWandererLocked(&wCopy)
			bag = append(bag, w)
			inBag[w.ID] = true
		}
	}

	rand.Shuffle(len(bag), func(i, j int) { bag[i], bag[j] = bag[j], bag[i] })
	if len(bag) < len(unassigned) {
		rand.Shuffle(len(unassigned), func(i, j int) { unassigned[i], unassigned[j] = unassigned[j], unassigned[i] })
	}

	newlyDealt := make([]*Player, 0, len(bag))
	for i, p := range unassigned {
		if i < len(bag) {
			p.RoleID = bag[i].ID
			p.PerceivedRoleID = ""
			if bag[i].Team == "wanderer" {
				p.RoleRevealed = true
				p.Alignment = randomWandererAlignment()
			} else {
				p.RoleRevealed = false
				p.Alignment = ""
			}
			p.IsDead = false
			p.DiedPhase = ""
			p.DiedDay = 0
			p.HasGhostVote = true
			p.Reminders = []ReminderToken{}
			newlyDealt = append(newlyDealt, p)
		}
	}
	// Assign perceived roles for newly dealt disguised characters (e.g. Drunk, Lunatic, Marionette)
	// before suggesting Fiend bluffs so fake roles don't collide with bluffs or pre-assigned roles.
	used := make(map[string]bool, len(usedRoleIDs)+len(bag))
	for id := range usedRoleIDs {
		used[id] = true
	}
	for _, role := range bag {
		used[role.ID] = true
	}
	for _, p := range newlyDealt {
		if role, ok := r.findScriptRoleLocked(p.RoleID); ok && len(scripts.EffectiveDisguiseTeams(role)) > 0 {
			if perceived := r.pickPerceivedRoleLocked(role, used); perceived != "" {
				p.PerceivedRoleID = perceived
				used[perceived] = true
			}
		}
	}
	// Suggest 3 unused good roles as bluffs.
	shuffle(allCitizens)
	bluffs := make([]string, 0, 3)
	for _, role := range allCitizens {
		if !used[role.ID] && len(bluffs) < 3 {
			bluffs = append(bluffs, role.ID)
		}
	}
	r.State.Bluffs = bluffs
}

func (r *Room) findScriptRoleLocked(roleID string) (scripts.Role, bool) {
	for _, role := range r.State.Script.Roles {
		if role.ID == roleID {
			return role, true
		}
	}
	return scripts.Role{}, false
}

func (r *Room) hasScriptRoleLocked(roleID string) bool {
	_, ok := r.findScriptRoleLocked(roleID)
	return ok
}

func (r *Room) inPlayRoleSetLocked(excludePlayerID string) map[string]bool {
	used := make(map[string]bool, len(r.State.Players)*2)
	for _, p := range r.State.Players {
		if p.RoleID != "" {
			used[p.RoleID] = true
		}
		if p.ID != excludePlayerID && p.PerceivedRoleID != "" {
			used[p.PerceivedRoleID] = true
		}
	}
	for _, b := range r.State.Bluffs {
		if b != "" {
			used[b] = true
		}
	}
	return used
}

func (r *Room) pickRandomRoleFromTeamsLocked(teams []string, excludeRoleID string, used map[string]bool) string {
	if len(teams) == 0 {
		return ""
	}
	teamSet := make(map[string]bool, len(teams))
	for _, t := range teams {
		teamSet[t] = true
	}
	unusedCandidates := make([]string, 0)
	allCandidates := make([]string, 0)
	for _, role := range r.State.Script.Roles {
		if role.ID == excludeRoleID || !teamSet[role.Team] {
			continue
		}
		allCandidates = append(allCandidates, role.ID)
		if !used[role.ID] {
			unusedCandidates = append(unusedCandidates, role.ID)
		}
	}
	pool := unusedCandidates
	if len(pool) == 0 {
		pool = allCandidates
	}
	if len(pool) == 0 {
		return ""
	}
	return pool[rand.Intn(len(pool))]
}

func (r *Room) pickPerceivedRoleLocked(role scripts.Role, used map[string]bool) string {
	teams := scripts.EffectiveDisguiseTeams(role)
	if len(teams) == 0 {
		return ""
	}
	return r.pickRandomRoleFromTeamsLocked(teams, role.ID, used)
}

func (r *Room) dealCustomBagLocked(assignments map[string]string, poolRoleIDs []string, explicitBluffs []string, perceivedRoles map[string]string) {
	validRoles := make(map[string]scripts.Role, len(r.State.Script.Roles))
	var citizens, strangers []scripts.Role
	for _, role := range r.State.Script.Roles {
		validRoles[role.ID] = role
		if role.Team == "citizen" {
			citizens = append(citizens, role)
		} else if role.Team == "stranger" {
			strangers = append(strangers, role)
		}
	}

	unassigned := make([]*Player, 0, len(r.State.Players))
	used := make(map[string]bool, len(r.State.Players))

	for _, p := range r.State.Players {
		p.RoleRevealed = false
		p.IsDead = false
		p.DiedPhase = ""
		p.DiedDay = 0
		p.HasGhostVote = true
		p.Reminders = []ReminderToken{}
		p.RoleID = ""
		p.PerceivedRoleID = ""

		if assignments != nil {
			if rid := strings.TrimSpace(assignments[p.ID]); rid != "" {
				if _, ok := validRoles[rid]; ok {
					p.RoleID = rid
					used[rid] = true
					continue
				}
			}
		}
		unassigned = append(unassigned, p)
	}

	// Shuffle any remaining custom bag roles into unassigned seats.
	if len(poolRoleIDs) > 0 && len(unassigned) > 0 {
		pool := make([]string, 0, len(poolRoleIDs))
		for _, rid := range poolRoleIDs {
			trimmed := strings.TrimSpace(rid)
			if _, ok := validRoles[trimmed]; ok {
				pool = append(pool, trimmed)
			}
		}
		rand.Shuffle(len(pool), func(i, j int) { pool[i], pool[j] = pool[j], pool[i] })
		for i, p := range unassigned {
			if i < len(pool) {
				p.RoleID = pool[i]
				used[pool[i]] = true
			}
		}
	}

	// Apply explicit or auto-random perceived roles for disguised roles (e.g. Drunk, Lunatic, Marionette).
	for _, p := range r.State.Players {
		if p.RoleID == "" {
			continue
		}
		explicit := ""
		if perceivedRoles != nil {
			if byPlayer := strings.TrimSpace(perceivedRoles[p.ID]); byPlayer != "" {
				explicit = byPlayer
			} else if byRole := strings.TrimSpace(perceivedRoles[p.RoleID]); byRole != "" {
				explicit = byRole
			}
		}
		if explicit != "" {
			if _, ok := validRoles[explicit]; ok {
				p.PerceivedRoleID = explicit
				used[explicit] = true
				continue
			}
		}
		if role, ok := validRoles[p.RoleID]; ok && len(scripts.EffectiveDisguiseTeams(role)) > 0 {
			if perceived := r.pickPerceivedRoleLocked(role, used); perceived != "" {
				p.PerceivedRoleID = perceived
				used[perceived] = true
			}
		}
	}

	// Set explicit bluffs if provided, otherwise suggest up to 3 unused good roles.
	if explicitBluffs != nil {
		seen := make(map[string]bool, len(explicitBluffs))
		clean := make([]string, 0, len(explicitBluffs))
		for _, id := range explicitBluffs {
			trimmed := strings.TrimSpace(id)
			if trimmed == "" || seen[trimmed] {
				continue
			}
			if _, ok := validRoles[trimmed]; ok {
				seen[trimmed] = true
				clean = append(clean, trimmed)
			}
		}
		r.State.Bluffs = clean
		return
	}

	shuffleRoles := func(src []scripts.Role) []scripts.Role {
		out := make([]scripts.Role, len(src))
		copy(out, src)
		rand.Shuffle(len(out), func(i, j int) { out[i], out[j] = out[j], out[i] })
		return out
	}
	bluffs := make([]string, 0, 3)
	for _, role := range shuffleRoles(citizens) {
		if !used[role.ID] && len(bluffs) < 3 {
			bluffs = append(bluffs, role.ID)
		}
	}
	for _, role := range shuffleRoles(strangers) {
		if !used[role.ID] && len(bluffs) < 3 {
			bluffs = append(bluffs, role.ID)
		}
	}
	r.State.Bluffs = bluffs
}

func (r *Room) clearRemovedRoleRefsLocked(isShadow bool, removeSet map[string]bool) {
	if len(removeSet) == 0 {
		return
	}
	if isShadow && r.State.Shadow != nil {
		for _, ps := range r.State.Shadow.Players {
			if removeSet[ps.RoleID] {
				ps.RoleID = ""
			}
			if removeSet[ps.PerceivedRoleID] {
				ps.PerceivedRoleID = ""
			}
		}
		if len(r.State.Shadow.Bluffs) > 0 {
			nextBluffs := make([]string, 0, len(r.State.Shadow.Bluffs))
			for _, id := range r.State.Shadow.Bluffs {
				if !removeSet[id] {
					nextBluffs = append(nextBluffs, id)
				}
			}
			r.State.Shadow.Bluffs = nextBluffs
		}
		return
	}
	for _, p := range r.State.Players {
		if removeSet[p.RoleID] {
			p.RoleID = ""
		}
		if removeSet[p.PerceivedRoleID] {
			p.PerceivedRoleID = ""
		}
	}
	if len(r.State.Bluffs) > 0 {
		nextBluffs := make([]string, 0, len(r.State.Bluffs))
		for _, id := range r.State.Bluffs {
			if !removeSet[id] {
				nextBluffs = append(nextBluffs, id)
			}
		}
		r.State.Bluffs = nextBluffs
	}
}
