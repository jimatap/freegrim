package room

import (
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
)

func normalizeWhisperTrailStyle(raw string) string {
	switch strings.TrimSpace(strings.ToLower(raw)) {
	case "ember", "wax_note", "smoke_ribbon", "ink_raven", "brass_shimmer":
		return strings.TrimSpace(strings.ToLower(raw))
	default:
		return "ember"
	}
}

func (r *Room) handleWhisperActionLocked(c *Client, msg ActionMessage) (bool, bool) {
	dirty := false
	switch msg.Type {
	case "send_player_notice":
		if !c.IsStoryteller || msg.TargetID == "" {
			return false, true
		}
		target := r.findPlayer(msg.TargetID)
		if target == nil {
			return false, true
		}
		title := strings.TrimSpace(msg.Title)
		if title == "" {
			title = "Night Information"
		}
		if len(title) > 80 {
			title = title[:80]
		}
		body := strings.TrimSpace(msg.Body)
		if len(body) > 600 {
			body = body[:600]
		}
		promptKind := ""
		promptCount := 0
		switch strings.TrimSpace(msg.PromptKind) {
		case "pick_players", "pick_roles", "yes_no", "text":
			promptKind = strings.TrimSpace(msg.PromptKind)
			if promptKind == "pick_players" || promptKind == "pick_roles" {
				promptCount = msg.PromptCount
				if promptCount < 1 {
					promptCount = 1
				}
				if promptCount > 5 {
					promptCount = 5
				}
			}
		}
		kind := "info"
		if promptKind != "" {
			kind = "prompt"
		} else if body == "" && len(msg.RoleIDs) == 0 && len(msg.PlayerIDs) == 0 {
			return false, true
		}
		slot := r.normalizeSlotLocked(msg.GameSlot)
		r.State.Notices = append(r.State.Notices, PlayerNotice{
			ID:          uuid.NewString(),
			GameSlot:    slot,
			TargetID:    target.ID,
			TargetName:  target.Name,
			SentByID:    c.ID,
			SentByName:  r.displayNameForLocked(c.ID, c.Name),
			RoleID:      strings.TrimSpace(msg.RoleID),
			Night:       r.dayNumberForSlotLocked(slot),
			Kind:        kind,
			Title:       title,
			Message:     body,
			RoleIDs:     append([]string(nil), msg.RoleIDs...),
			PlayerIDs:   append([]string(nil), msg.PlayerIDs...),
			PromptKind:  promptKind,
			PromptCount: promptCount,
			Timestamp:   time.Now().UnixMilli(),
		})
		if len(r.State.Notices) > 150 {
			r.State.Notices = r.State.Notices[len(r.State.Notices)-150:]
		}
		dirty = true

	case "respond_player_notice":
		if c.IsSpectator || c.ID == "" || strings.TrimSpace(msg.NoticeID) == "" {
			return false, true
		}
		noticeID := strings.TrimSpace(msg.NoticeID)
		idx := -1
		for i := range r.State.Notices {
			if r.State.Notices[i].ID == noticeID {
				idx = i
				break
			}
		}
		if idx < 0 {
			return false, true
		}
		notice := &r.State.Notices[idx]
		if notice.TargetID != c.ID || notice.Response != nil {
			return false, true
		}
		resp := &PlayerNoticeResponse{
			SubmittedAt: time.Now().UnixMilli(),
		}
		if notice.Kind == "info" || notice.Kind == "grimoire" {
			ch := strings.TrimSpace(msg.Choice)
			if ch == "" {
				return false, true
			}
			if len(ch) > 400 {
				ch = ch[:400]
			}
			resp.Choice = ch
			notice.Response = resp
			dirty = true
			break
		}
		if notice.Kind != "prompt" {
			return false, true
		}
		switch notice.PromptKind {
		case "pick_players":
			maxPick := notice.PromptCount
			if maxPick < 1 {
				maxPick = 1
			}
			seen := make(map[string]bool, len(msg.PlayerIDs))
			for _, pid := range msg.PlayerIDs {
				if len(resp.PlayerIDs) >= maxPick {
					break
				}
				pid = strings.TrimSpace(pid)
				if pid == "" || seen[pid] {
					continue
				}
				if p := r.findPlayer(pid); p != nil && !p.IsEmpty {
					seen[pid] = true
					resp.PlayerIDs = append(resp.PlayerIDs, p.ID)
				}
			}
			if len(resp.PlayerIDs) == 0 {
				return false, true
			}
		case "pick_roles":
			maxPick := notice.PromptCount
			if maxPick < 1 {
				maxPick = 1
			}
			scriptRoles := r.scriptForSlotLocked(notice.GameSlot).Roles
			validRoles := make(map[string]bool, len(scriptRoles))
			for _, rl := range scriptRoles {
				validRoles[rl.ID] = true
			}
			seen := make(map[string]bool, len(msg.RoleIDs))
			for _, rid := range msg.RoleIDs {
				if len(resp.RoleIDs) >= maxPick {
					break
				}
				rid = strings.TrimSpace(rid)
				if rid == "" || seen[rid] || !validRoles[rid] {
					continue
				}
				seen[rid] = true
				resp.RoleIDs = append(resp.RoleIDs, rid)
			}
			if len(resp.RoleIDs) == 0 {
				return false, true
			}
		case "yes_no":
			ch := strings.TrimSpace(msg.Choice)
			if strings.EqualFold(ch, "yes") {
				resp.Choice = "Yes"
			} else if strings.EqualFold(ch, "no") {
				resp.Choice = "No"
			} else {
				return false, true
			}
		case "text":
			ch := strings.TrimSpace(msg.Choice)
			if ch == "" {
				return false, true
			}
			if len(ch) > 400 {
				ch = ch[:400]
			}
			resp.Choice = ch
		default:
			return false, true
		}
		notice.Response = resp
		dirty = true

	case "send_grimoire_reveal":
		if !c.IsStoryteller || msg.TargetID == "" {
			return false, true
		}
		target := r.findPlayer(msg.TargetID)
		if target == nil {
			return false, true
		}
		title := strings.TrimSpace(msg.Title)
		if title == "" {
			title = "Grimoire Reveal"
		}
		slot := r.normalizeSlotLocked(msg.GameSlot)
		isShadow := r.isShadowSlotLocked(slot)
		seats := make([]GrimRevealSeat, 0, len(r.State.Players))
		for _, p := range r.State.Players {
			if isShadow {
				ps := r.ensureShadowPlayerLocked(p.ID)
				rems := make([]ReminderToken, len(ps.Reminders))
				copy(rems, ps.Reminders)
				seats = append(seats, GrimRevealSeat{
					Seat:         p.Seat,
					PlayerName:   p.Name,
					RoleID:       ps.RoleID,
					IsDead:       ps.IsDead,
					HasGhostVote: ps.HasGhostVote,
					Reminders:    rems,
				})
				continue
			}
			rems := make([]ReminderToken, len(p.Reminders))
			copy(rems, p.Reminders)
			seats = append(seats, GrimRevealSeat{
				Seat:         p.Seat,
				PlayerName:   p.Name,
				RoleID:       p.RoleID,
				IsDead:       p.IsDead,
				HasGhostVote: p.HasGhostVote,
				Reminders:    rems,
			})
		}
		r.State.Notices = append(r.State.Notices, PlayerNotice{
			ID:         uuid.NewString(),
			GameSlot:   slot,
			TargetID:   target.ID,
			TargetName: target.Name,
			SentByID:   c.ID,
			SentByName: r.displayNameForLocked(c.ID, c.Name),
			RoleID:     strings.TrimSpace(msg.RoleID),
			Night:      r.dayNumberForSlotLocked(slot),
			Kind:       "grimoire",
			Title:      title,
			Message:    strings.TrimSpace(msg.Body),
			GrimSeats:  seats,
			Timestamp:  time.Now().UnixMilli(),
		})
		if len(r.State.Notices) > 150 {
			r.State.Notices = r.State.Notices[len(r.State.Notices)-150:]
		}
		dirty = true

	case "toggle_night_step_completed":
		if !c.IsStoryteller {
			return false, true
		}
		roleID := strings.TrimSpace(msg.RoleID)
		if roleID == "" {
			return false, true
		}
		isShadow := r.isShadowSlotLocked(msg.GameSlot)
		night := msg.Night
		if night <= 0 {
			night = r.dayNumberForSlotLocked(msg.GameSlot)
		}
		key := fmt.Sprintf("%d:%s", night, roleID)
		if isShadow {
			if r.State.Shadow.NightCompletedSteps == nil {
				r.State.Shadow.NightCompletedSteps = make(map[string]string)
			}
			_, exists := r.State.Shadow.NightCompletedSteps[key]
			wantDone := !exists
			if msg.Completed != nil {
				wantDone = *msg.Completed
			}
			if wantDone {
				r.State.Shadow.NightCompletedSteps[key] = r.displayNameForLocked(c.ID, c.Name)
				dirty = true
			} else if exists {
				delete(r.State.Shadow.NightCompletedSteps, key)
				if len(r.State.Shadow.NightCompletedSteps) == 0 {
					r.State.Shadow.NightCompletedSteps = nil
				}
				dirty = true
			}
			break
		}
		if r.State.NightCompletedSteps == nil {
			r.State.NightCompletedSteps = make(map[string]string)
		}
		_, exists := r.State.NightCompletedSteps[key]
		wantDone := !exists
		if msg.Completed != nil {
			wantDone = *msg.Completed
		}
		if wantDone {
			r.State.NightCompletedSteps[key] = r.displayNameForLocked(c.ID, c.Name)
			dirty = true
		} else if exists {
			delete(r.State.NightCompletedSteps, key)
			if len(r.State.NightCompletedSteps) == 0 {
				r.State.NightCompletedSteps = nil
			}
			dirty = true
		}

	case "upsert_custom_night_step":
		if !c.IsStoryteller || msg.CustomNightStep == nil {
			return false, true
		}
		in := *msg.CustomNightStep
		title := strings.TrimSpace(in.Title)
		if title == "" {
			return false, true
		}
		if runes := []rune(title); len(runes) > 64 {
			title = string(runes[:64])
		}
		schedule := strings.ToLower(strings.TrimSpace(in.Schedule))
		switch schedule {
		case "tonight", "first", "other", "all":
		default:
			schedule = "tonight"
		}
		actionKind := strings.ToLower(strings.TrimSpace(in.ActionKind))
		switch actionKind {
		case "show_info", "pick_players", "pick_roles", "yes_no":
		default:
			actionKind = "show_info"
		}
		actionCount := in.ActionCount
		if actionCount < 1 {
			actionCount = 1
		}
		if actionCount > 3 {
			actionCount = 3
		}
		reminder := strings.TrimSpace(in.Reminder)
		if runes := []rune(reminder); len(runes) > 400 {
			reminder = string(runes[:400])
		}
		message := strings.TrimSpace(in.Message)
		if runes := []rune(message); len(runes) > 600 {
			message = string(runes[:600])
		}
		var attachRoles []string
		for _, rid := range in.AttachRoleIDs {
			rid = strings.TrimSpace(rid)
			if rid != "" && len(attachRoles) < 6 {
				attachRoles = append(attachRoles, rid)
			}
		}
		var attachPlayers []string
		for _, pid := range in.AttachPlayerIDs {
			pid = strings.TrimSpace(pid)
			if pid != "" && len(attachPlayers) < 6 {
				attachPlayers = append(attachPlayers, pid)
			}
		}
		stepID := strings.TrimSpace(in.ID)
		if stepID == "" {
			stepID = "custom_night_" + uuid.NewString()
		}
		step := CustomNightStep{
			ID:              stepID,
			Title:           title,
			SourceRoleID:    strings.TrimSpace(in.SourceRoleID),
			TargetPlayerID:  strings.TrimSpace(in.TargetPlayerID),
			Schedule:        schedule,
			Order:           in.Order,
			Reminder:        reminder,
			ActionKind:      actionKind,
			ActionCount:     actionCount,
			Message:         message,
			AttachRoleIDs:   attachRoles,
			AttachPlayerIDs: attachPlayers,
			CreatedBy:       r.displayNameForLocked(c.ID, c.Name),
		}
		targetSlice := &r.State.CustomNightSteps
		if r.isShadowSlotLocked(msg.GameSlot) && r.State.Shadow != nil {
			targetSlice = &r.State.Shadow.CustomNightSteps
		}
		replaced := false
		for i := range *targetSlice {
			if (*targetSlice)[i].ID == step.ID {
				(*targetSlice)[i] = step
				replaced = true
				break
			}
		}
		if !replaced {
			if len(*targetSlice) >= 40 {
				return false, true
			}
			*targetSlice = append(*targetSlice, step)
		}
		dirty = true

	case "remove_custom_night_step":
		if !c.IsStoryteller {
			return false, true
		}
		stepID := strings.TrimSpace(msg.StepID)
		if stepID == "" {
			return false, true
		}
		targetSlice := &r.State.CustomNightSteps
		if r.isShadowSlotLocked(msg.GameSlot) && r.State.Shadow != nil {
			targetSlice = &r.State.Shadow.CustomNightSteps
		}
		if len(*targetSlice) > 0 {
			next := make([]CustomNightStep, 0, len(*targetSlice))
			for _, s := range *targetSlice {
				if s.ID == stepID {
					dirty = true
					continue
				}
				next = append(next, s)
			}
			if len(next) == 0 {
				*targetSlice = nil
			} else {
				*targetSlice = next
			}
		}

	case "reorder_custom_night_step":
		if !c.IsStoryteller || msg.StepOrder == nil {
			return false, true
		}
		stepID := strings.TrimSpace(msg.StepID)
		if stepID == "" {
			return false, true
		}
		targetSlice := &r.State.CustomNightSteps
		if r.isShadowSlotLocked(msg.GameSlot) && r.State.Shadow != nil {
			targetSlice = &r.State.Shadow.CustomNightSteps
		}
		for i := range *targetSlice {
			if (*targetSlice)[i].ID == stepID {
				(*targetSlice)[i].Order = *msg.StepOrder
				dirty = true
				break
			}
		}

	case "send_spectator_chat":
		if !c.IsStoryteller && !c.IsSpectator {
			return false, true
		}
		body := strings.TrimSpace(msg.Body)
		if body == "" {
			return false, true
		}
		if len(body) > 500 {
			body = body[:500]
		}
		senderName := r.displayNameForLocked(c.ID, c.Name)
		senderUnspoiled := c.IsSpectator && !r.State.SpectatorHasSeenGrim(c.ID)
		r.State.SpectatorChat = append(r.State.SpectatorChat, SpectatorMessage{
			ID:              uuid.NewString(),
			SenderID:        c.ID,
			SenderName:      senderName,
			Body:            body,
			Channel:         "all",
			SenderUnspoiled: senderUnspoiled,
			Timestamp:       time.Now().UnixMilli(),
		})
		if len(r.State.SpectatorChat) > 200 {
			r.State.SpectatorChat = r.State.SpectatorChat[len(r.State.SpectatorChat)-200:]
		}
		dirty = true

	case "send_whisper":
		body := strings.TrimSpace(msg.Body)
		if body == "" {
			return false, true
		}
		if len(body) > 500 {
			body = body[:500]
		}
		isPublic := msg.Public || (len(msg.TargetIDs) == 1 && strings.TrimSpace(msg.TargetIDs[0]) == "public")
		senderName := r.displayNameForLocked(c.ID, c.Name)
		if isPublic {
			// Spectators may read public chat but cannot post in it.
			if c.IsSpectator {
				return false, true
			}
			r.State.Whispers = append(r.State.Whispers, WhisperMessage{
				ID:           uuid.NewString(),
				SenderID:     c.ID,
				SenderName:   senderName,
				RecipientIDs: []string{},
				ThreadKey:    "public",
				ThreadLabel:  "Public Chat",
				IsPublic:     true,
				Body:         body,
				Timestamp:    time.Now().UnixMilli(),
			})
			if len(r.State.Whispers) > 200 {
				r.State.Whispers = r.State.Whispers[len(r.State.Whispers)-200:]
			}
			dirty = true
			break
		}

		if len(msg.TargetIDs) == 0 {
			return false, true
		}
		// Deduplicate recipients and build canonical sorted thread key.
		seen := map[string]bool{c.ID: true}
		recipients := make([]string, 0, len(msg.TargetIDs))
		participants := []string{c.ID}
		for _, tid := range msg.TargetIDs {
			tid = strings.TrimSpace(tid)
			if tid == "" || seen[tid] {
				continue
			}
			seen[tid] = true
			recipients = append(recipients, tid)
			participants = append(participants, tid)
		}
		if len(recipients) == 0 {
			return false, true
		}

		// Storyteller Broadcast thread ("storytellers" sentinel target):
		// Players message all Storytellers in one shared thread ("st:<playerId>"),
		// and any Storyteller can reply into that same thread.
		hasStorytellersSentinel := false
		nonSentinelRecipients := make([]string, 0, len(recipients))
		for _, rid := range recipients {
			if rid == "storytellers" {
				hasStorytellersSentinel = true
			} else {
				nonSentinelRecipients = append(nonSentinelRecipients, rid)
			}
		}
		if hasStorytellersSentinel {
			stIDs := r.State.AllStorytellerIDs()
			if len(stIDs) == 0 {
				return false, true
			}
			nowMs := time.Now().UnixMilli()
			if !c.IsStoryteller {
				if len(nonSentinelRecipients) > 0 {
					return false, true
				}
				r.State.Whispers = append(r.State.Whispers, WhisperMessage{
					ID:           uuid.NewString(),
					SenderID:     c.ID,
					SenderName:   senderName,
					RecipientIDs: stIDs,
					ThreadKey:    "st:" + c.ID,
					ThreadLabel:  senderName + " & Storytellers",
					Body:         body,
					Timestamp:    nowMs,
				})
			} else {
				if len(nonSentinelRecipients) != 1 {
					return false, true
				}
				playerTargetID := nonSentinelRecipients[0]
				allRecips := []string{playerTargetID}
				for _, sid := range stIDs {
					if sid != c.ID && sid != playerTargetID {
						allRecips = append(allRecips, sid)
					}
				}
				r.State.Whispers = append(r.State.Whispers, WhisperMessage{
					ID:           uuid.NewString(),
					SenderID:     c.ID,
					SenderName:   senderName,
					RecipientIDs: allRecips,
					ThreadKey:    "st:" + playerTargetID,
					ThreadLabel:  r.displayNameForLocked(playerTargetID, "") + " & Storytellers",
					Body:         body,
					Timestamp:    nowMs,
				})
			}
			if len(r.State.Whispers) > 200 {
				r.State.Whispers = r.State.Whispers[len(r.State.Whispers)-200:]
			}
			dirty = true
			break
		}

		// Players may privately message any Storyteller or their immediate left/right neighbor.
		if !c.IsStoryteller {
			if len(recipients) != 1 {
				return false, true
			}
			isSTTarget := r.isStorytellerIDLocked(recipients[0])
			if !isSTTarget {
				if r.State.WhisperCurfewActive {
					return false, true
				}
				if r.State.Phase == "night" && !r.State.EffectiveVisibility().AllowNightWhispers {
					return false, true
				}
				leftID, rightID := r.neighborIDsLocked(c.ID)
				if recipients[0] != leftID && recipients[0] != rightID {
					return false, true
				}
			}
		}
		sort.Strings(participants)
		threadKey := strings.Join(participants, ",")

		names := make([]string, 0, len(participants))
		for _, pid := range participants {
			names = append(names, r.displayNameForLocked(pid, ""))
		}
		nowMs := time.Now().UnixMilli()
		r.State.Whispers = append(r.State.Whispers, WhisperMessage{
			ID:           uuid.NewString(),
			SenderID:     c.ID,
			SenderName:   senderName,
			RecipientIDs: recipients,
			ThreadKey:    threadKey,
			ThreadLabel:  strings.Join(names, ", "),
			Body:         body,
			Timestamp:    nowMs,
		})
		if len(r.State.Whispers) > 200 {
			r.State.Whispers = r.State.Whispers[len(r.State.Whispers)-200:]
		}
		// Emit a privacy-safe visual pulse when a seated player whispers a seated neighbor.
		if !c.IsStoryteller && len(recipients) == 1 {
			if senderSeat := r.findPlayer(c.ID); senderSeat != nil && !senderSeat.IsEmpty {
				if targetSeat := r.findPlayer(recipients[0]); targetSeat != nil && !targetSeat.IsEmpty {
					runeLen := float64(len([]rune(body)))
					ratio := runeLen / 240.0
					if ratio > 1.0 {
						ratio = 1.0
					}
					scale := math.Round((0.80+ratio*1.05)*100) / 100
					r.State.WhisperPulses = append(r.State.WhisperPulses, WhisperPulse{
						ID:         uuid.NewString(),
						FromSeatID: senderSeat.ID,
						ToSeatID:   targetSeat.ID,
						Scale:      scale,
						Style:      normalizeWhisperTrailStyle(msg.WhisperTrailStyle),
						Timestamp:  nowMs,
					})
					if len(r.State.WhisperPulses) > 16 {
						r.State.WhisperPulses = r.State.WhisperPulses[len(r.State.WhisperPulses)-16:]
					}
				}
			}
		}
		dirty = true

	case "delete_whisper":
		if !c.IsStoryteller {
			return false, true
		}
		targetID := strings.TrimSpace(msg.TargetID)
		if targetID == "" {
			return false, true
		}
		for i, w := range r.State.Whispers {
			if w.ID == targetID && w.SenderID == c.ID {
				r.State.Whispers = append(r.State.Whispers[:i], r.State.Whispers[i+1:]...)
				dirty = true
				break
			}
		}

	case "ping_storyteller":
		if c.IsStoryteller || c.IsSpectator {
			return false, true
		}
		now := time.Now().UnixMilli()
		senderName := r.displayNameForLocked(c.ID, c.Name)
		// Rate-limit per sender (5s cooldown) and keep at most one active ping per sender.
		for i, existing := range r.State.StorytellerPings {
			if existing.SenderID == c.ID {
				if now-existing.Timestamp < 5000 {
					return false, true
				}
				r.State.StorytellerPings = append(r.State.StorytellerPings[:i], r.State.StorytellerPings[i+1:]...)
				break
			}
		}
		r.State.StorytellerPings = append(r.State.StorytellerPings, StorytellerPing{
			ID:         uuid.NewString(),
			SenderID:   c.ID,
			SenderName: senderName,
			Timestamp:  now,
		})
		if len(r.State.StorytellerPings) > 20 {
			r.State.StorytellerPings = r.State.StorytellerPings[len(r.State.StorytellerPings)-20:]
		}
		dirty = true

	case "dismiss_ping":
		if !c.IsStoryteller {
			return false, true
		}
		if msg.TargetID == "" {
			if len(r.State.StorytellerPings) > 0 {
				r.State.StorytellerPings = nil
				dirty = true
			}
		} else {
			next := make([]StorytellerPing, 0, len(r.State.StorytellerPings))
			removed := false
			for _, ping := range r.State.StorytellerPings {
				if ping.ID == msg.TargetID || ping.SenderID == msg.TargetID {
					removed = true
					continue
				}
				next = append(next, ping)
			}
			if removed {
				r.State.StorytellerPings = next
				dirty = true
			}
		}

	default:
		return false, false
	}
	return dirty, true
}
