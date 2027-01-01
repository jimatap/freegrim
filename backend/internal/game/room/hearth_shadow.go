package room

import (
	"fmt"
	"math/rand"
	"strings"

	"freegrim/backend/internal/scripts"
)

func (r *Room) isShadowSlotLocked(slot string) bool {
	return strings.EqualFold(strings.TrimSpace(slot), "shadow") &&
		r.State.HearthShadowMode &&
		r.State.Shadow != nil
}

func (r *Room) normalizeSlotLocked(slot string) string {
	if r.isShadowSlotLocked(slot) {
		return "shadow"
	}
	return "hearth"
}

func (r *Room) scriptForSlotLocked(slot string) scripts.Script {
	if r.isShadowSlotLocked(slot) {
		return r.State.Shadow.Script
	}
	return r.State.Script
}

func (r *Room) dayNumberForSlotLocked(slot string) int {
	if r.isShadowSlotLocked(slot) {
		return r.State.Shadow.DayNumber
	}
	return r.State.DayNumber
}

func (r *Room) ensureShadowPlayerLocked(playerID string) *PlayerGameState {
	if !r.State.HearthShadowMode || r.State.Shadow == nil || playerID == "" {
		return nil
	}
	if r.State.Shadow.Players == nil {
		r.State.Shadow.Players = make(map[string]*PlayerGameState)
	}
	ps, ok := r.State.Shadow.Players[playerID]
	if !ok || ps == nil {
		ps = &PlayerGameState{
			HasGhostVote: true,
			Reminders:    []ReminderToken{},
		}
		r.State.Shadow.Players[playerID] = ps
	}
	return ps
}

func (r *Room) syncShadowPlayersLocked() {
	if !r.State.HearthShadowMode || r.State.Shadow == nil {
		return
	}
	if r.State.Shadow.Players == nil {
		r.State.Shadow.Players = make(map[string]*PlayerGameState, len(r.State.Players))
	}
	for _, p := range r.State.Players {
		r.ensureShadowPlayerLocked(p.ID)
	}
}

func (r *Room) remapShadowPlayerIDLocked(oldID, newID string) {
	if !r.State.HearthShadowMode || r.State.Shadow == nil || oldID == "" || newID == "" || oldID == newID {
		return
	}
	if r.State.Shadow.Players != nil {
		if ps, ok := r.State.Shadow.Players[oldID]; ok {
			r.State.Shadow.Players[newID] = ps
			delete(r.State.Shadow.Players, oldID)
		} else {
			r.ensureShadowPlayerLocked(newID)
		}
	}
	if r.State.Shadow.NightMasks != nil {
		if m, ok := r.State.Shadow.NightMasks[oldID]; ok {
			r.State.Shadow.NightMasks[newID] = m
			delete(r.State.Shadow.NightMasks, oldID)
		}
	}
}

func (r *Room) removeShadowPlayerLocked(playerID string) {
	if r.State.Shadow == nil || playerID == "" {
		return
	}
	delete(r.State.Shadow.Players, playerID)
	if r.State.Shadow.NightMasks != nil {
		delete(r.State.Shadow.NightMasks, playerID)
	}
}

func (r *Room) playerVoteStatusLocked(p *Player, slot string) (isDead bool, hasGhostVote bool) {
	if p == nil {
		return true, false
	}
	if r.isShadowSlotLocked(slot) {
		ps := r.ensureShadowPlayerLocked(p.ID)
		if ps == nil {
			return false, true
		}
		return ps.IsDead, ps.HasGhostVote
	}
	return p.IsDead, p.HasGhostVote
}

func (r *Room) snapshotShadowNightMasksLocked() {
	if !r.State.HearthShadowMode || r.State.Shadow == nil {
		return
	}
	r.syncShadowPlayersLocked()
	masks := make(map[string]NightMask, len(r.State.Players))
	for _, p := range r.State.Players {
		ps := r.ensureShadowPlayerLocked(p.ID)
		masks[p.ID] = NightMask{
			IsDead:       ps.IsDead,
			HasGhostVote: ps.HasGhostVote,
		}
	}
	r.State.Shadow.NightMasks = masks
}

func (r *Room) ensureShadowNightMaskForLocked(playerID string) {
	if !r.State.HearthShadowMode || r.State.Shadow == nil || playerID == "" {
		return
	}
	if r.State.Shadow.NightMasks == nil {
		r.snapshotShadowNightMasksLocked()
		return
	}
	if _, exists := r.State.Shadow.NightMasks[playerID]; !exists {
		ps := r.ensureShadowPlayerLocked(playerID)
		r.State.Shadow.NightMasks[playerID] = NightMask{
			IsDead:       ps.IsDead,
			HasGhostVote: ps.HasGhostVote,
		}
	}
}

func (r *Room) ensureShadowCustomWandererLocked(role *scripts.Role) {
	if r.State.Shadow == nil || role == nil || strings.TrimSpace(role.ID) == "" || strings.TrimSpace(role.Name) == "" {
		return
	}
	id := strings.TrimSpace(role.ID)
	for _, existing := range r.State.Shadow.Script.Roles {
		if existing.ID == id {
			return
		}
	}
	for _, existing := range r.State.Shadow.CustomWanderers {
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
	r.State.Shadow.CustomWanderers = append(r.State.Shadow.CustomWanderers, custom)
}

func (r *Room) findShadowScriptRoleLocked(roleID string) (scripts.Role, bool) {
	if r.State.Shadow == nil {
		return scripts.Role{}, false
	}
	for _, role := range r.State.Shadow.Script.Roles {
		if role.ID == roleID {
			return role, true
		}
	}
	return scripts.Role{}, false
}

func (r *Room) findShadowAnyRoleLocked(roleID string) (scripts.Role, bool) {
	if role, ok := r.findShadowScriptRoleLocked(roleID); ok {
		return role, true
	}
	if r.State.Shadow != nil {
		for _, role := range r.State.Shadow.CustomWanderers {
			if role.ID == roleID {
				return role, true
			}
		}
	}
	return scripts.Role{}, false
}

func (r *Room) shadowInPlayRoleSetLocked(excludePlayerID string) map[string]bool {
	used := make(map[string]bool, len(r.State.Players)*2)
	if r.State.Shadow == nil {
		return used
	}
	for pid, ps := range r.State.Shadow.Players {
		if ps == nil {
			continue
		}
		if ps.RoleID != "" {
			used[ps.RoleID] = true
		}
		if pid != excludePlayerID && ps.PerceivedRoleID != "" {
			used[ps.PerceivedRoleID] = true
		}
	}
	for _, b := range r.State.Shadow.Bluffs {
		if b != "" {
			used[b] = true
		}
	}
	return used
}

func (r *Room) pickShadowRandomRoleFromTeamsLocked(teams []string, excludeRoleID string, used map[string]bool) string {
	if r.State.Shadow == nil || len(teams) == 0 {
		return ""
	}
	teamSet := make(map[string]bool, len(teams))
	for _, t := range teams {
		teamSet[t] = true
	}
	unusedCandidates := make([]string, 0)
	allCandidates := make([]string, 0)
	for _, role := range r.State.Shadow.Script.Roles {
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

func (r *Room) pickShadowPerceivedRoleLocked(role scripts.Role, used map[string]bool) string {
	teams := scripts.EffectiveDisguiseTeams(role)
	if len(teams) == 0 {
		return ""
	}
	return r.pickShadowRandomRoleFromTeamsLocked(teams, role.ID, used)
}

func (r *Room) clearShadowStateLocked(keepScript bool) {
	if r.State.Shadow == nil {
		return
	}
	if r.State.Nomination != nil && r.State.Nomination.GameSlot == "shadow" {
		r.stopVoteTimerLocked()
		r.State.Nomination = nil
		for _, p := range r.State.Players {
			p.HandRaised = false
		}
	}
	if len(r.State.Notices) > 0 {
		kept := make([]PlayerNotice, 0, len(r.State.Notices))
		for _, n := range r.State.Notices {
			if n.GameSlot != "shadow" {
				kept = append(kept, n)
			}
		}
		r.State.Notices = kept
	}
	if !keepScript {
		r.State.Shadow = nil
		return
	}
	r.State.Shadow.DayNumber = 0
	r.State.Shadow.GrimRevealed = false
	r.State.Shadow.Winner = ""
	r.State.Shadow.OnTheBlock = nil
	r.State.Shadow.VoteHistory = []VoteRecord{}
	r.State.Shadow.Bluffs = []string{}
	r.State.Shadow.NightMasks = nil
	r.State.Shadow.NightCompletedSteps = nil
	r.State.Shadow.ActiveMyths = nil
	r.State.Shadow.CustomWanderers = nil
	r.State.Shadow.OpenGraveReveal = nil
	r.State.Shadow.GrimResetCount++
	r.State.Shadow.Players = make(map[string]*PlayerGameState, len(r.State.Players))
	for _, p := range r.State.Players {
		r.State.Shadow.Players[p.ID] = &PlayerGameState{
			HasGhostVote: true,
			Reminders:    []ReminderToken{},
		}
	}
	if !r.State.IsSeatApprovalRequired() {
		r.State.SeatMoveRequests = nil
	}
}

func (r *Room) clearHearthOnlyLocked() {
	if r.State.Nomination != nil && r.State.Nomination.GameSlot != "shadow" {
		r.stopVoteTimerLocked()
		r.State.Nomination = nil
		for _, p := range r.State.Players {
			p.HandRaised = false
		}
	}
	r.State.DayNumber = 0
	r.State.GrimRevealed = false
	r.State.Winner = ""
	r.State.OnTheBlock = nil
	r.State.VoteHistory = []VoteRecord{}
	r.State.Bluffs = []string{}
	r.State.NightCompletedSteps = nil
	r.State.NightMasks = nil
	r.State.ActiveMyths = nil
	r.State.CustomMyths = nil
	r.State.OpenGraveReveal = nil
	r.State.CustomWanderers = nil
	r.State.GrimResetCount++
	if len(r.State.Notices) > 0 {
		kept := make([]PlayerNotice, 0, len(r.State.Notices))
		for _, n := range r.State.Notices {
			if n.GameSlot == "shadow" {
				kept = append(kept, n)
			}
		}
		r.State.Notices = kept
	}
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
	if !r.State.IsSeatApprovalRequired() {
		r.State.SeatMoveRequests = nil
	}
}

func (r *Room) dealRandomRolesShadowLocked() {
	if r.State.Shadow == nil || len(r.State.Shadow.Script.Roles) == 0 {
		return
	}
	r.syncShadowPlayersLocked()
	players := r.State.Players
	n := len(players)
	wandererCount := 0
	coreCount := n
	if n > MaxPlayers {
		wandererCount = n - MaxPlayers
		coreCount = MaxPlayers
	}
	var citizens, strangers, accomplices, fiends, scriptWanderers []scripts.Role
	for _, role := range r.State.Shadow.Script.Roles {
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

	fiendCount := 1
	accompliceCount := 1
	strangerCount := 0
	if distRow, ok := r.State.Shadow.Script.Distributions[fmt.Sprintf("%d", coreCount)]; ok && len(distRow) > 0 {
		fiendCount = distRow["fiend"]
		accompliceCount = distRow["accomplice"]
		strangerCount = distRow["stranger"]
	} else {
		switch {
		case coreCount >= 15:
			accompliceCount = 3
			strangerCount = 2
		case coreCount == 14:
			accompliceCount = 3
			strangerCount = 1
		case coreCount == 13:
			accompliceCount = 3
			strangerCount = 0
		case coreCount == 12:
			accompliceCount = 2
			strangerCount = 2
		case coreCount == 11:
			accompliceCount = 2
			strangerCount = 1
		case coreCount == 10:
			accompliceCount = 2
			strangerCount = 0
		case coreCount == 9:
			accompliceCount = 1
			strangerCount = 2
		case coreCount == 8:
			accompliceCount = 1
			strangerCount = 1
		case coreCount == 7:
			accompliceCount = 1
			strangerCount = 0
		case coreCount == 6:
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
	for _, role := range pickedFiends {
		strangerCount += strangerSetupDelta(role, strangerCount)
	}
	for _, role := range pickedAccomplices {
		strangerCount += strangerSetupDelta(role, strangerCount)
	}
	maxGoodSlots := coreCount - len(pickedFiends) - len(pickedAccomplices)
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
	all := append(append([]scripts.Role{}, citizens...), strangers...)
	for len(bag) < coreCount && len(all) > 0 {
		bag = append(bag, all[len(bag)%len(all)])
	}

	if wandererCount > 0 {
		wandererPool := make([]scripts.Role, 0, len(scriptWanderers)+6)
		seenWanderer := make(map[string]bool)
		for _, w := range scriptWanderers {
			wandererPool = append(wandererPool, w)
			seenWanderer[w.ID] = true
		}
		fallback := defaultPlatformWanderers()
		shuffle(fallback)
		for _, w := range fallback {
			if !seenWanderer[w.ID] {
				wandererPool = append(wandererPool, w)
				seenWanderer[w.ID] = true
			}
		}
		pickedWanderers := pick(wandererPool, wandererCount)
		for _, w := range pickedWanderers {
			wCopy := w
			r.ensureShadowCustomWandererLocked(&wCopy)
			bag = append(bag, w)
		}
	}

	rand.Shuffle(len(bag), func(i, j int) { bag[i], bag[j] = bag[j], bag[i] })

	for i, p := range players {
		ps := r.ensureShadowPlayerLocked(p.ID)
		if i < len(bag) {
			ps.RoleID = bag[i].ID
			ps.PerceivedRoleID = ""
			if bag[i].Team == "wanderer" {
				ps.RoleRevealed = true
				ps.Alignment = randomWandererAlignment()
			} else {
				ps.RoleRevealed = false
				ps.Alignment = ""
			}
			ps.IsDead = false
			ps.DiedPhase = ""
			ps.DiedDay = 0
			ps.HasGhostVote = true
			ps.Reminders = []ReminderToken{}
		}
	}

	used := make(map[string]bool)
	for _, role := range bag {
		used[role.ID] = true
	}
	for _, p := range players {
		ps := r.ensureShadowPlayerLocked(p.ID)
		if role, ok := r.findShadowScriptRoleLocked(ps.RoleID); ok && len(scripts.EffectiveDisguiseTeams(role)) > 0 {
			if perceived := r.pickShadowPerceivedRoleLocked(role, used); perceived != "" {
				ps.PerceivedRoleID = perceived
				used[perceived] = true
			}
		}
	}

	bluffs := make([]string, 0, 3)
	for _, role := range citizens {
		if !used[role.ID] && len(bluffs) < 3 {
			bluffs = append(bluffs, role.ID)
		}
	}
	r.State.Shadow.Bluffs = bluffs
}

func (r *Room) dealCustomBagShadowLocked(assignments map[string]string, poolRoleIDs []string, explicitBluffs []string, perceivedRoles map[string]string) {
	if r.State.Shadow == nil || len(r.State.Shadow.Script.Roles) == 0 {
		return
	}
	r.syncShadowPlayersLocked()
	validRoles := make(map[string]scripts.Role, len(r.State.Shadow.Script.Roles))
	var citizens, strangers []scripts.Role
	for _, role := range r.State.Shadow.Script.Roles {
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
		ps := r.ensureShadowPlayerLocked(p.ID)
		ps.RoleRevealed = false
		ps.Alignment = ""
		ps.IsDead = false
		ps.DiedPhase = ""
		ps.DiedDay = 0
		ps.HasGhostVote = true
		ps.Reminders = []ReminderToken{}
		ps.RoleID = ""
		ps.PerceivedRoleID = ""

		if assignments != nil {
			if rid := strings.TrimSpace(assignments[p.ID]); rid != "" {
				if _, ok := validRoles[rid]; ok {
					ps.RoleID = rid
					used[rid] = true
					continue
				}
			}
		}
		unassigned = append(unassigned, p)
	}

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
				ps := r.ensureShadowPlayerLocked(p.ID)
				ps.RoleID = pool[i]
				used[pool[i]] = true
			}
		}
	}

	for _, p := range r.State.Players {
		ps := r.ensureShadowPlayerLocked(p.ID)
		if ps.RoleID == "" {
			continue
		}
		explicit := ""
		if perceivedRoles != nil {
			if byPlayer := strings.TrimSpace(perceivedRoles[p.ID]); byPlayer != "" {
				explicit = byPlayer
			} else if byRole := strings.TrimSpace(perceivedRoles[ps.RoleID]); byRole != "" {
				explicit = byRole
			}
		}
		if explicit != "" {
			if _, ok := validRoles[explicit]; ok {
				ps.PerceivedRoleID = explicit
				used[explicit] = true
				continue
			}
		}
		if role, ok := validRoles[ps.RoleID]; ok && len(scripts.EffectiveDisguiseTeams(role)) > 0 {
			if perceived := r.pickShadowPerceivedRoleLocked(role, used); perceived != "" {
				ps.PerceivedRoleID = perceived
				used[perceived] = true
			}
		}
	}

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
		r.State.Shadow.Bluffs = clean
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
	r.State.Shadow.Bluffs = bluffs
}
