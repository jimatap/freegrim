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
	switch msg.Type {
	case "set_phase":
		if c.IsStoryteller && (msg.Phase == "day" || msg.Phase == "night") {
			if r.State.Phase != "night" && msg.Phase == "night" {
				r.State.DayNumber++
				r.snapshotNightMasksLocked()
				r.State.OpenGraveReveal = nil
				// Close daytime whisper/side rooms and clear stale daytime invites/requests.
				r.State.VoiceInvites = nil
				r.State.VoiceJoinRequests = nil
				r.privateRoomAccess = make(map[string]map[string]bool)
				if len(r.State.VoicePresence) > 0 {
					for uid, rid := range r.State.VoicePresence {
						if rid != "" && rid != "town-square" {
							r.State.VoicePresence[uid] = "town-square"
						}
					}
				}
			} else if r.State.Phase == "night" && msg.Phase == "day" {
				r.State.NightMasks = nil
				r.State.WhisperCurfewActive = false
			}
			r.State.Phase = msg.Phase
			dirty = true
		}

	case "set_script":
		if c.IsStoryteller && msg.Script != nil && len(msg.Script.Roles) > 0 {
			r.State.Script = *msg.Script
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

	case "assign_role":
		if c.IsStoryteller {
			if p := r.findPlayer(msg.TargetID); p != nil {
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
					p.Alignment = ""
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
					p.Alignment = align
					dirty = true
				}
			}
		}

	case "seat_spectator_as_wanderer":
		if c.IsStoryteller && msg.TargetID != "" && strings.TrimSpace(msg.RoleID) != "" {
			if len(r.State.Players) >= MaxPlayers+5 {
				return false, true
			}
			if r.State.EffectiveVisibility().BlockSpoiledSeatClaim && r.State.SpectatorHasSeenGrim(msg.TargetID) {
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
			dirty = true
		}

	case "set_perceived_role":
		if c.IsStoryteller {
			if p := r.findPlayer(msg.TargetID); p != nil {
				rid := strings.TrimSpace(msg.PerceivedRoleID)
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
		if c.IsStoryteller && len(r.State.Players) > 0 && len(r.State.Script.Roles) > 0 {
			r.State.GrimRevealed = false
			r.State.Winner = ""
			r.dealRandomRolesLocked()
			if r.State.Phase == "night" {
				r.snapshotNightMasksLocked()
			} else {
				r.State.NightMasks = nil
			}
			dirty = true
		}

	case "deal_custom_bag":
		if c.IsStoryteller && len(r.State.Players) > 0 && len(r.State.Script.Roles) > 0 {
			r.State.GrimRevealed = false
			r.State.Winner = ""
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
			if w == "" {
				if r.State.Winner != "" {
					r.State.Winner = ""
					dirty = true
				}
			} else if w == "good" || w == "evil" {
				alreadyDeclared := r.State.Winner != ""
				r.State.Winner = w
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
			r.State.GrimRevealed = msg.Reveal
			for _, p := range r.State.Players {
				p.RoleRevealed = msg.Reveal
			}
			dirty = true
		}

	case "clear_grimoire":
		if c.IsStoryteller {
			r.stopVoteTimerLocked()
			r.State.Phase = "day"
			r.State.DayNumber = 0
			r.State.GrimRevealed = false
			r.State.Winner = ""
			r.State.Nomination = nil
			r.State.VoteHistory = []VoteRecord{}
			r.State.Bluffs = []string{}
			r.State.Notices = nil
			r.State.StorytellerPings = nil
			r.State.NightMasks = nil
			r.State.ActiveMyths = nil
			r.State.CustomMyths = nil
			r.State.LastLot = nil
			r.State.TableTimer = nil
			r.State.WhisperCurfewActive = false
			r.State.OpenGraveReveal = nil
			r.State.TownRecallAt = 0
			r.State.CustomWanderers = nil
			for _, p := range r.State.Players {
				p.RoleID = ""
				p.PerceivedRoleID = ""
				p.RoleRevealed = false
				p.Alignment = ""
				p.IsDead = false
				p.HasGhostVote = true
				p.HandRaised = false
				p.IsDeparted = false
				p.IsSilentWitness = false
				p.Reminders = []ReminderToken{}
			}
			for _, sp := range r.State.Spectators {
				sp.GrimRequested = false
				sp.GrimApproved = false
				sp.GrimSeen = false
			}
			dirty = true
		}

	case "toggle_reveal_seat":
		if c.IsStoryteller && msg.TargetID != "" {
			if p := r.findPlayer(msg.TargetID); p != nil {
				p.RoleRevealed = !p.RoleRevealed
				if !p.RoleRevealed {
					r.State.GrimRevealed = false
				}
				dirty = true
			}
		}

	case "toggle_dead":
		if c.IsStoryteller {
			if p := r.findPlayer(msg.TargetID); p != nil {
				if r.State.Phase == "night" {
					r.ensureNightMaskForLocked(p)
				}
				p.IsDead = !p.IsDead
				if p.IsDead {
					p.HasGhostVote = true
					// Open Grave: publicly reveal an executed player's role token during the day.
					if r.State.Phase == "day" && r.hasActiveMythLocked("grim_open_grave") && p.RoleID != "" {
						p.RoleRevealed = true
						r.State.OpenGraveReveal = &OpenGraveReveal{
							ID:         uuid.NewString(),
							PlayerID:   p.ID,
							PlayerName: p.Name,
							RoleID:     p.RoleID,
							DayNumber:  r.State.DayNumber,
							Timestamp:  time.Now().UnixMilli(),
						}
					}
				}
				dirty = true
			}
		}

	case "toggle_ghost_vote":
		if c.IsStoryteller {
			if p := r.findPlayer(msg.TargetID); p != nil {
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
				p.Reminders = append(p.Reminders, ReminderToken{
					ID:       uuid.NewString(),
					Label:    label,
					Color:    color,
					IconKey:  strings.TrimSpace(msg.IconKey),
					RoleID:   strings.TrimSpace(msg.RoleID),
					IsCustom: msg.IsCustom,
				})
				dirty = true
			}
		}

	case "remove_reminder":
		if c.IsStoryteller {
			if p := r.findPlayer(msg.TargetID); p != nil {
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
			validRoles := make(map[string]bool, len(r.State.Script.Roles))
			for _, role := range r.State.Script.Roles {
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
			r.State.Bluffs = cleanBluffs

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
						TargetID:   target.ID,
						TargetName: target.Name,
						Night:      r.State.DayNumber,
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

func (r *Room) dealRandomRolesLocked() {
	players := r.State.Players
	n := len(players)
	var citizens, strangers, accomplices, fiends []scripts.Role
	for _, role := range r.State.Script.Roles {
		switch role.Team {
		case "citizen":
			citizens = append(citizens, role)
		case "stranger":
			strangers = append(strangers, role)
		case "accomplice":
			accomplices = append(accomplices, role)
		case "fiend":
			fiends = append(fiends, role)
		}
	}
	shuffle := func(list []scripts.Role) {
		rand.Shuffle(len(list), func(i, j int) { list[i], list[j] = list[j], list[i] })
	}
	shuffle(citizens)
	shuffle(strangers)
	shuffle(accomplices)
	shuffle(fiends)

	// Standard player distribution counts (prefer ParlorSpec v0.3 rules.distributions if defined).
	fiendCount := 1
	accompliceCount := 1
	strangerCount := 0
	if distRow, ok := r.State.Script.Distributions[fmt.Sprintf("%d", n)]; ok && len(distRow) > 0 {
		fiendCount = distRow["fiend"]
		accompliceCount = distRow["accomplice"]
		strangerCount = distRow["stranger"]
	} else {
		switch {
		case n >= 15:
			accompliceCount = 3
			strangerCount = 2
		case n == 14:
			accompliceCount = 3
			strangerCount = 1
		case n == 13:
			accompliceCount = 3
			strangerCount = 0
		case n == 12:
			accompliceCount = 2
			strangerCount = 2
		case n == 11:
			accompliceCount = 2
			strangerCount = 1
		case n == 10:
			accompliceCount = 2
			strangerCount = 0
		case n == 9:
			accompliceCount = 1
			strangerCount = 2
		case n == 8:
			accompliceCount = 1
			strangerCount = 1
		case n == 7:
			accompliceCount = 1
			strangerCount = 0
		case n == 6:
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

	pickedFiends := pick(fiends, fiendCount)
	pickedAccomplices := pick(accomplices, accompliceCount)

	// Apply setup-modifying evil roles (e.g., +2 Strangers, +1 Stranger, -1 Stranger).
	for _, role := range pickedFiends {
		strangerCount += strangerSetupDelta(role, strangerCount)
	}
	for _, role := range pickedAccomplices {
		strangerCount += strangerSetupDelta(role, strangerCount)
	}
	maxGoodSlots := n - len(pickedFiends) - len(pickedAccomplices)
	if maxGoodSlots < 0 {
		maxGoodSlots = 0
	}
	if strangerCount < 0 {
		strangerCount = 0
	}
	if strangerCount > len(strangers) {
		strangerCount = len(strangers)
	}
	if strangerCount > maxGoodSlots {
		strangerCount = maxGoodSlots
	}
	citizenCount := maxGoodSlots - strangerCount
	if citizenCount < 0 {
		citizenCount = 0
	}

	bag := make([]scripts.Role, 0, n)
	bag = append(bag, pickedFiends...)
	bag = append(bag, pickedAccomplices...)
	bag = append(bag, pick(strangers, strangerCount)...)
	bag = append(bag, pick(citizens, citizenCount)...)
	// Top up if script had fewer roles in a team.
	all := append(append([]scripts.Role{}, citizens...), strangers...)
	for len(bag) < n && len(all) > 0 {
		bag = append(bag, all[len(bag)%len(all)])
	}
	rand.Shuffle(len(bag), func(i, j int) { bag[i], bag[j] = bag[j], bag[i] })

	for i, p := range players {
		if i < len(bag) {
			p.RoleID = bag[i].ID
			p.PerceivedRoleID = ""
			p.RoleRevealed = false
			p.IsDead = false
			p.HasGhostVote = true
			p.Reminders = []ReminderToken{}
		}
	}
	// Assign perceived roles for disguised characters (e.g. Drunk, Lunatic, Marionette)
	// before suggesting Fiend bluffs so fake roles don't collide with bluffs.
	used := make(map[string]bool)
	for _, role := range bag {
		used[role.ID] = true
	}
	for _, p := range players {
		if role, ok := r.findScriptRoleLocked(p.RoleID); ok && len(scripts.EffectiveDisguiseTeams(role)) > 0 {
			if perceived := r.pickPerceivedRoleLocked(role, used); perceived != "" {
				p.PerceivedRoleID = perceived
				used[perceived] = true
			}
		}
	}
	// Suggest 3 unused good roles as bluffs.
	bluffs := make([]string, 0, 3)
	for _, role := range citizens {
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
