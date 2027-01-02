package room

import (
	"strings"
	"time"
)

func (r *Room) handleVoteActionLocked(c *Client, msg ActionMessage) (bool, bool) {
	dirty := false
	switch msg.Type {
	case "toggle_hand":
		if c.IsStoryteller {
			targetID := strings.TrimSpace(msg.TargetID)
			if targetID != "" && targetID != c.ID {
				return false, true
			}
			if r.State.HostUserID != "" && c.ID == r.State.HostUserID {
				r.State.HostHandRaised = !r.State.HostHandRaised
				dirty = true
			} else if ch := r.State.FindCoHost(c.ID); ch != nil {
				ch.HandRaised = !ch.HandRaised
				r.State.NormalizeCoHosts()
				dirty = true
			}
			break
		}
		if p := r.findPlayer(c.ID); p != nil {
			nom := r.State.Nomination
			if nom != nil && nom.Active && !nom.Locked {
				inSweep := nom.VoteStatus == "running" || nom.VoteStatus == "paused"
				// Once the voting dial has passed a seat, players cannot retroactively change their vote.
				if inSweep && nom.Counted != nil && nom.Counted[p.ID] {
					return false, true
				}
				nextHand := !p.HandRaised
				// Dead players without a ghost vote cannot raise a hand for execution votes,
				// but they may still vote on Traveler/Wanderer exiles.
				isDead, hasGhost := r.playerVoteStatusLocked(p, nom.GameSlot)
				if nextHand && !nom.IsExile && isDead && !hasGhost {
					return false, true
				}
				p.HandRaised = nextHand
				if !inSweep {
					nom.Votes[p.ID] = p.HandRaised
					r.recountVotesLocked()
				}
				dirty = true
			} else {
				p.HandRaised = !p.HandRaised
				dirty = true
			}
		}

	case "toggle_secret_vote":
		if !c.IsStoryteller || r.State.Nomination == nil || !r.State.Nomination.Active {
			return false, true
		}
		r.State.Nomination.IsSecret = !r.State.Nomination.IsSecret
		dirty = true

	case "start_nomination":
		if !c.IsStoryteller {
			return false, true
		}
		nom := r.findPlayer(msg.NomineeID)
		if nom == nil || nom.IsEmpty {
			return false, true
		}
		nominatorID := msg.NominatorID
		if nominatorID == "" {
			nominatorID = c.ID
		}
		nominatorName := c.Name
		if n := r.findPlayer(nominatorID); n != nil {
			nominatorName = n.Name
		}
		r.stopVoteTimerLocked()
		slot := r.normalizeSlotLocked(msg.GameSlot)
		for _, p := range r.State.Players {
			p.HandRaised = false
		}
		isExile := r.isPlayerWandererLocked(nom, slot)
		threshold, tieThreshold := r.computeNominationThresholdsLocked(slot, isExile)
		stepMs := r.effectiveVoteStepMsLocked()
		r.State.Nomination = &Nomination{
			GameSlot:      slot,
			NominatorID:   nominatorID,
			NomineeID:     nom.ID,
			Nominator:     nominatorName,
			Nominee:       nom.Name,
			IsExile:       isExile,
			IsSecret:      msg.IsSecret,
			Votes:         make(map[string]bool),
			Counted:       make(map[string]bool),
			CountedSeats:  0,
			VoteCount:     0,
			Locked:        false,
			Active:        true,
			Threshold:     threshold,
			TieThreshold:  tieThreshold,
			VoteStatus:    "ready",
			VoteStepMs:    stepMs,
			VoteTotalMs:   int64(len(r.State.Players)) * stepMs,
			VoteElapsedMs: 0,
		}
		if r.hasActiveMythLocked("grim_whisper_curfew") && !r.State.WhisperCurfewActive {
			r.State.WhisperCurfewActive = true
			r.State.TownRecallAt = time.Now().UnixMilli()
			r.State.VoiceInvites = nil
			r.State.VoiceJoinRequests = nil
		}
		dirty = true

	case "set_vote_timer":
		if c.IsStoryteller && msg.VoteStepMs > 0 {
			stepMs := normalizeVoteStepMs(msg.VoteStepMs)
			r.State.VoteStepMs = stepMs
			if nom := r.State.Nomination; nom != nil && nom.Active && !nom.Locked && (nom.VoteStatus == "" || nom.VoteStatus == "ready") {
				nom.VoteStepMs = stepMs
				nom.VoteTotalMs = int64(len(r.State.Players)) * stepMs
			}
			dirty = true
		}

	case "start_vote_timer":
		if c.IsStoryteller && r.State.Nomination != nil && r.State.Nomination.Active && !r.State.Nomination.Locked {
			nom := r.State.Nomination
			if msg.VoteStepMs > 0 {
				r.State.VoteStepMs = normalizeVoteStepMs(msg.VoteStepMs)
			}
			switch nom.VoteStatus {
			case "running":
				return false, true
			case "paused":
				nom.VoteStatus = "running"
				nom.voteStartedAt = time.Now().UnixMilli()
				r.scheduleNextVoteTickLocked()
				dirty = true
			default:
				// Fresh sweep starting clockwise from the seat after the nominee.
				// Keep players' currently raised hands so hands stay up until the dial reaches them.
				stepMs := r.effectiveVoteStepMsLocked()
				nom.VoteStepMs = stepMs
				nom.VoteTotalMs = int64(len(r.State.Players)) * stepMs
				nom.Votes = make(map[string]bool)
				nom.Counted = make(map[string]bool)
				nom.CountedSeats = 0
				nom.VoteCount = 0
				nom.VoteElapsedMs = 0
				if len(r.State.Players) == 0 {
					r.lockNominationLocked()
					dirty = true
					break
				}
				nom.VoteStatus = "running"
				nom.voteStartedAt = time.Now().UnixMilli()
				r.scheduleNextVoteTickLocked()
				dirty = true
			}
		}

	case "pause_vote_timer":
		if c.IsStoryteller && r.State.Nomination != nil && r.State.Nomination.Active && r.State.Nomination.VoteStatus == "running" {
			nom := r.State.Nomination
			nom.VoteElapsedMs = r.currentVoteElapsedMsLocked()
			nom.voteStartedAt = 0
			nom.VoteStatus = "paused"
			r.stopVoteTimerLocked()
			dirty = true
		}

	case "reset_vote_timer":
		if c.IsStoryteller && r.State.Nomination != nil && r.State.Nomination.Active && !r.State.Nomination.Locked {
			nom := r.State.Nomination
			r.stopVoteTimerLocked()
			stepMs := r.effectiveVoteStepMsLocked()
			nom.VoteStatus = "ready"
			nom.VoteStepMs = stepMs
			nom.VoteTotalMs = int64(len(r.State.Players)) * stepMs
			nom.VoteElapsedMs = 0
			nom.voteStartedAt = 0
			nom.Counted = make(map[string]bool)
			nom.CountedSeats = 0
			nom.Votes = make(map[string]bool)
			for _, p := range r.State.Players {
				isDead, hasGhost := r.playerVoteStatusLocked(p, nom.GameSlot)
				if !p.IsEmpty && p.HandRaised && (nom.IsExile || !isDead || hasGhost) {
					nom.Votes[p.ID] = true
				}
			}
			r.recountVotesLocked()
			dirty = true
		}

	case "cast_vote":
		if r.State.Nomination == nil || !r.State.Nomination.Active || r.State.Nomination.Locked {
			return false, true
		}
		nom := r.State.Nomination
		voterID := c.ID
		if c.IsStoryteller && msg.TargetID != "" {
			voterID = msg.TargetID
		}
		p := r.findPlayer(voterID)
		if p == nil {
			return false, true
		}
		inSweep := nom.VoteStatus == "running" || nom.VoteStatus == "paused"
		if inSweep && nom.Counted != nil && nom.Counted[voterID] && !c.IsStoryteller {
			return false, true
		}
		currentVal := p.HandRaised
		if !inSweep {
			currentVal = nom.Votes[voterID]
		}
		val := !currentVal
		if msg.Vote != nil {
			val = *msg.Vote
		}
		// Dead players without a ghost vote can only vote on Traveler/Wanderer exiles.
		isDead, hasGhost := r.playerVoteStatusLocked(p, nom.GameSlot)
		if val && !nom.IsExile && isDead && !hasGhost {
			return false, true
		}
		p.HandRaised = val
		if !inSweep || (c.IsStoryteller && nom.Counted != nil && nom.Counted[voterID]) {
			nom.Votes[voterID] = val
			r.recountVotesLocked()
		}
		dirty = true

	case "lock_vote":
		if c.IsStoryteller && r.State.Nomination != nil && r.State.Nomination.Active && !r.State.Nomination.Locked {
			r.lockNominationLocked()
			dirty = true
		}

	case "swap_nomination":
		if !c.IsStoryteller || r.State.Nomination == nil || !r.State.Nomination.Active || r.State.Nomination.Locked {
			return false, true
		}
		nom := r.State.Nomination
		if nom.VoteStatus != "" && nom.VoteStatus != "ready" {
			return false, true
		}
		curNominator := r.findPlayer(nom.NominatorID)
		curNominee := r.findPlayer(nom.NomineeID)
		if curNominator == nil || curNominator.IsEmpty || curNominee == nil || curNominee.IsEmpty {
			return false, true
		}
		nom.NominatorID, nom.NomineeID = curNominee.ID, curNominator.ID
		nom.Nominator, nom.Nominee = curNominee.Name, curNominator.Name
		nom.IsExile = r.isPlayerWandererLocked(curNominator, nom.GameSlot)
		nom.Threshold, nom.TieThreshold = r.computeNominationThresholdsLocked(nom.GameSlot, nom.IsExile)
		nom.Votes = make(map[string]bool)
		nom.Counted = make(map[string]bool)
		nom.CountedSeats = 0
		nom.VoteCount = 0
		for _, p := range r.State.Players {
			p.HandRaised = false
		}
		dirty = true

	case "clear_on_the_block":
		if c.IsStoryteller {
			slot := r.normalizeSlotLocked(msg.GameSlot)
			if r.onTheBlockForSlotLocked(slot) != nil {
				r.setOnTheBlockForSlotLocked(slot, nil)
				r.recomputeActiveNominationThresholdLocked(slot)
				dirty = true
			}
		}

	case "end_nomination":
		if c.IsStoryteller {
			r.stopVoteTimerLocked()
			r.State.Nomination = nil
			for _, p := range r.State.Players {
				p.HandRaised = false
			}
			dirty = true
		}

	default:
		return false, false
	}
	return dirty, true
}

func (r *Room) recountVotesLocked() {
	if r.State.Nomination == nil {
		return
	}
	count := 0
	for _, v := range r.State.Nomination.Votes {
		if v {
			count++
		}
	}
	r.State.Nomination.VoteCount = count
}

func normalizeVoteStepMs(ms int64) int64 {
	if ms <= 0 {
		return DefaultVoteStepMs
	}
	if ms < MinVoteStepMs {
		return MinVoteStepMs
	}
	if ms > MaxVoteStepMs {
		return MaxVoteStepMs
	}
	return ms
}

func (r *Room) effectiveVoteStepMsLocked() int64 {
	return normalizeVoteStepMs(r.State.VoteStepMs)
}

func (r *Room) stopVoteTimerLocked() {
	r.voteTimerGen++
	if r.voteTimer != nil {
		r.voteTimer.Stop()
		r.voteTimer = nil
	}
}

func (r *Room) currentVoteElapsedMsLocked() int64 {
	nom := r.State.Nomination
	if nom == nil {
		return 0
	}
	elapsed := nom.VoteElapsedMs
	if nom.VoteStatus == "running" && nom.voteStartedAt > 0 {
		elapsed += time.Now().UnixMilli() - nom.voteStartedAt
	}
	if elapsed < 0 {
		elapsed = 0
	}
	if nom.VoteTotalMs > 0 && elapsed > nom.VoteTotalMs {
		elapsed = nom.VoteTotalMs
	}
	return elapsed
}

func (r *Room) lockNominationLocked() {
	nom := r.State.Nomination
	if nom == nil || nom.Locked {
		return
	}
	r.stopVoteTimerLocked()
	nom.Locked = true
	nom.VoteStatus = "locked"
	nom.voteStartedAt = 0
	if nom.CountedSeats > 0 && nom.VoteTotalMs > 0 {
		nom.VoteElapsedMs = nom.VoteTotalMs
	}
	voters := make([]string, 0)
	isShadowNom := r.isShadowSlotLocked(nom.GameSlot)
	for _, p := range r.State.Players {
		if nom.Votes[p.ID] {
			voters = append(voters, p.Name)
			// Exile votes do not consume dead players' ghost votes.
			if !nom.IsExile {
				if isShadowNom {
					ps := r.ensureShadowPlayerLocked(p.ID)
					if ps.IsDead {
						ps.HasGhostVote = false
					}
				} else if p.IsDead {
					p.HasGhostVote = false
				}
			}
		}
	}
	curDay := r.dayNumberForSlotLocked(nom.GameSlot)
	if !nom.IsExile {
		baseMajority := r.baseVoteMajorityLocked(nom.GameSlot, false)
		if nom.VoteCount >= baseMajority {
			curBlock := r.onTheBlockForSlotLocked(nom.GameSlot)
			if curBlock == nil || curBlock.Day != curDay || nom.VoteCount > curBlock.Votes {
				r.setOnTheBlockForSlotLocked(nom.GameSlot, &ExecutionBlock{
					Day:        curDay,
					PlayerID:   nom.NomineeID,
					PlayerName: nom.Nominee,
					Votes:      nom.VoteCount,
					Tied:       false,
				})
			} else if nom.VoteCount == curBlock.Votes {
				r.setOnTheBlockForSlotLocked(nom.GameSlot, &ExecutionBlock{
					Day:   curDay,
					Votes: curBlock.Votes,
					Tied:  true,
				})
			}
		}
	}
	rec := VoteRecord{
		Day:       curDay,
		Nominator: nom.Nominator,
		Nominee:   nom.Nominee,
		Votes:     nom.VoteCount,
		Voters:    voters,
		IsExile:   nom.IsExile,
		IsSecret:  nom.IsSecret,
	}
	if isShadowNom {
		r.State.Shadow.VoteHistory = append(r.State.Shadow.VoteHistory, rec)
	} else {
		r.State.VoteHistory = append(r.State.VoteHistory, rec)
	}
}

func (r *Room) isPlayerWandererLocked(p *Player, slot string) bool {
	if p == nil || p.IsEmpty {
		return false
	}
	roleID := p.RoleID
	roles := r.State.Script.Roles
	customWanderers := r.State.CustomWanderers
	if r.isShadowSlotLocked(slot) {
		ps := r.ensureShadowPlayerLocked(p.ID)
		if ps != nil {
			roleID = ps.RoleID
		} else {
			roleID = ""
		}
		roles = r.State.Shadow.Script.Roles
		customWanderers = r.State.Shadow.CustomWanderers
	}
	if roleID == "" {
		return false
	}
	for _, role := range roles {
		if role.ID == roleID {
			t := strings.ToLower(strings.TrimSpace(role.Team))
			return t == "wanderer" || t == "traveler" || t == "traveller"
		}
	}
	for _, role := range customWanderers {
		if role.ID == roleID {
			t := strings.ToLower(strings.TrimSpace(role.Team))
			return t == "wanderer" || t == "traveler" || t == "traveller"
		}
	}
	return false
}

func (r *Room) playerDepartedLocked(p *Player, slot string) bool {
	if p == nil {
		return false
	}
	if r.isShadowSlotLocked(slot) {
		if ps := r.ensureShadowPlayerLocked(p.ID); ps != nil {
			return ps.IsDeparted
		}
		return false
	}
	return p.IsDeparted
}

func (r *Room) baseVoteMajorityLocked(slot string, isExile bool) int {
	eligible := 0
	for _, p := range r.State.Players {
		if p.IsEmpty || r.playerDepartedLocked(p, slot) {
			continue
		}
		if isExile {
			eligible++
			continue
		}
		isDead, _ := r.playerVoteStatusLocked(p, slot)
		if !isDead {
			eligible++
		}
	}
	threshold := (eligible + 1) / 2
	if threshold < 1 {
		threshold = 1
	}
	return threshold
}

func (r *Room) onTheBlockForSlotLocked(slot string) *ExecutionBlock {
	if r.isShadowSlotLocked(slot) {
		return r.State.Shadow.OnTheBlock
	}
	return r.State.OnTheBlock
}

func (r *Room) setOnTheBlockForSlotLocked(slot string, block *ExecutionBlock) {
	if r.isShadowSlotLocked(slot) {
		r.State.Shadow.OnTheBlock = block
		return
	}
	r.State.OnTheBlock = block
}

func (r *Room) computeNominationThresholdsLocked(slot string, isExile bool) (int, int) {
	base := r.baseVoteMajorityLocked(slot, isExile)
	if isExile {
		return base, 0
	}
	curDay := r.dayNumberForSlotLocked(slot)
	block := r.onTheBlockForSlotLocked(slot)
	if block != nil && block.Day == curDay && block.Votes > 0 {
		needed := block.Votes + 1
		if needed < base {
			needed = base
		}
		if !block.Tied && block.PlayerID != "" {
			return needed, block.Votes
		}
		return needed, 0
	}
	return base, 0
}

func (r *Room) recomputeActiveNominationThresholdLocked(slot string) {
	nom := r.State.Nomination
	if nom == nil || !nom.Active || nom.Locked {
		return
	}
	if r.normalizeSlotLocked(nom.GameSlot) != r.normalizeSlotLocked(slot) {
		return
	}
	nom.Threshold, nom.TieThreshold = r.computeNominationThresholdsLocked(nom.GameSlot, nom.IsExile)
}

func (r *Room) clearBlockIfPlayerRemovedLocked(playerID, slot string) {
	if playerID == "" {
		return
	}
	block := r.onTheBlockForSlotLocked(slot)
	if block != nil && !block.Tied && block.PlayerID == playerID {
		r.setOnTheBlockForSlotLocked(slot, nil)
	}
}

func (r *Room) scheduleNextVoteTickLocked() {
	nom := r.State.Nomination
	if nom == nil || !nom.Active || nom.Locked || nom.VoteStatus != "running" {
		return
	}
	count := len(r.State.Players)
	if count == 0 || nom.CountedSeats >= count {
		r.lockNominationLocked()
		return
	}
	stepMs := nom.VoteStepMs
	if stepMs <= 0 {
		stepMs = r.effectiveVoteStepMsLocked()
		nom.VoteStepMs = stepMs
	}
	nom.VoteTotalMs = int64(count) * stepMs

	elapsed := r.currentVoteElapsedMsLocked()
	nextMark := int64(nom.CountedSeats+1) * stepMs
	waitMs := nextMark - elapsed
	if waitMs < 1 {
		waitMs = 1
	}

	r.stopVoteTimerLocked()
	gen := r.voteTimerGen
	r.voteTimer = time.AfterFunc(time.Duration(waitMs)*time.Millisecond, func() {
		r.onVoteTimerTick(gen)
	})
}

func (r *Room) onVoteTimerTick(gen uint64) {
	r.mu.Lock()
	defer r.mu.Unlock()

	if gen != r.voteTimerGen {
		return
	}
	nom := r.State.Nomination
	if nom == nil || !nom.Active || nom.Locked || nom.VoteStatus != "running" {
		return
	}
	count := len(r.State.Players)
	if count == 0 {
		r.lockNominationLocked()
		r.broadcastLocked()
		r.saveLocked()
		return
	}

	nomineeIdx := -1
	for i, p := range r.State.Players {
		if p.ID == nom.NomineeID {
			nomineeIdx = i
			break
		}
	}
	if nomineeIdx < 0 {
		r.stopVoteTimerLocked()
		r.State.Nomination = nil
		r.broadcastLocked()
		r.saveLocked()
		return
	}

	stepMs := nom.VoteStepMs
	if stepMs <= 0 {
		stepMs = r.effectiveVoteStepMsLocked()
		nom.VoteStepMs = stepMs
	}
	nom.VoteTotalMs = int64(count) * stepMs

	if nom.Counted == nil {
		nom.Counted = make(map[string]bool)
	}

	elapsed := r.currentVoteElapsedMsLocked()
	advanced := false
	for nom.CountedSeats < count {
		nextK := nom.CountedSeats + 1
		// Allow a 5ms tolerance so slight OS timer jitter does not stall a step.
		if elapsed+5 < int64(nextK)*stepMs {
			break
		}
		seatIdx := (nomineeIdx + nextK) % count
		p := r.State.Players[seatIdx]
		nom.Counted[p.ID] = true
		nom.CountedSeats = nextK
		isDead, hasGhost := r.playerVoteStatusLocked(p, nom.GameSlot)
		if !p.IsEmpty && p.HandRaised && (nom.IsExile || !isDead || hasGhost) {
			nom.Votes[p.ID] = true
		} else {
			nom.Votes[p.ID] = false
		}
		r.recountVotesLocked()
		advanced = true
	}

	if nom.CountedSeats >= count {
		r.lockNominationLocked()
	} else {
		r.scheduleNextVoteTickLocked()
	}

	if advanced || nom.Locked {
		r.broadcastLocked()
		r.saveLocked()
	}
}
