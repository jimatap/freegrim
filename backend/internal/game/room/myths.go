package room

import (
	cryptorand "crypto/rand"
	"fmt"
	"math/big"
	"math/rand"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"freegrim/backend/internal/scripts"
)

func (r *Room) handleMythActionLocked(c *Client, msg ActionMessage) (bool, bool) {
	dirty := false
	switch msg.Type {
	case "toggle_myth":
		if c.IsStoryteller {
			mythID := strings.TrimSpace(msg.RoleID)
			if mythID == "" && msg.Role != nil {
				mythID = strings.TrimSpace(msg.Role.ID)
			}
			if mythID != "" {
				if r.isShadowSlotLocked(msg.GameSlot) {
					inShadowScript := false
					for _, role := range r.State.Shadow.Script.Roles {
						if role.ID == mythID && role.Team == "myth" {
							inShadowScript = true
							break
						}
					}
					if inShadowScript {
						found := false
						next := make([]string, 0, len(r.State.Shadow.ActiveMyths))
						for _, id := range r.State.Shadow.ActiveMyths {
							if id == mythID {
								found = true
								continue
							}
							next = append(next, id)
						}
						if found {
							r.State.Shadow.ActiveMyths = next
						} else {
							r.State.Shadow.ActiveMyths = append(next, mythID)
						}
						dirty = true
						break
					}
				}
				inScript := false
				for _, role := range r.State.Script.Roles {
					if role.ID == mythID && role.Team == "myth" {
						inScript = true
						break
					}
				}
				inCustom := false
				for _, role := range r.State.CustomMyths {
					if role.ID == mythID {
						inCustom = true
						break
					}
				}

				found := false
				next := make([]string, 0, len(r.State.ActiveMyths))
				for _, id := range r.State.ActiveMyths {
					if id == mythID {
						found = true
						continue
					}
					next = append(next, id)
				}

				if found {
					r.State.ActiveMyths = next
					if mythID == "grim_fair_coin" {
						r.State.LastLot = nil
					}
					if mythID == "grim_whisper_curfew" {
						r.State.WhisperCurfewActive = false
					}
					if mythID == "grim_open_grave" {
						r.State.OpenGraveReveal = nil
					}
					if mythID == "grim_swift_dusk" && r.State.TableTimer != nil && r.State.TableTimer.Kind == "dusk" {
						r.State.TableTimer = nil
					}
					if mythID == "grim_hearth_keeper" && r.State.TableTimer != nil && (r.State.TableTimer.Kind == "recess" || r.State.TableTimer.Kind == "debate") {
						r.State.TableTimer = nil
					}
					// Clean up custom myth definition when deactivated if it's not part of the script.
					if inCustom && !inScript {
						nextCustom := make([]scripts.Role, 0, len(r.State.CustomMyths))
						for _, role := range r.State.CustomMyths {
							if role.ID != mythID {
								nextCustom = append(nextCustom, role)
							}
						}
						r.State.CustomMyths = nextCustom
					}
					dirty = true
				} else if inScript || inCustom || (msg.Role != nil && strings.TrimSpace(msg.Role.Name) != "") {
					if !inScript && !inCustom && msg.Role != nil {
						custom := *msg.Role
						custom.ID = mythID
						custom.Team = "myth"
						if custom.Reminders == nil {
							custom.Reminders = []string{}
						}
						r.State.CustomMyths = append(r.State.CustomMyths, custom)
					}
					r.State.ActiveMyths = append(next, mythID)
					dirty = true
				}
			}
		}

	case "cast_lot":
		if c.IsStoryteller && r.hasActiveMythLocked("grim_fair_coin") {
			kind := strings.ToLower(strings.TrimSpace(msg.LotKind))
			if kind != "die" && kind != "rps" {
				kind = "coin"
			}
			sides := 2
			result := 1
			outcome := "Heads"
			if kind == "coin" {
				result = cryptoIntRange(2)
				if result == 2 {
					outcome = "Tails"
				}
			} else if kind == "rps" {
				sides = 3
				result = cryptoIntRange(3)
				switch result {
				case 1:
					outcome = "Rock"
				case 2:
					outcome = "Paper"
				default:
					outcome = "Scissors"
				}
			} else {
				sides = msg.LotSides
				if sides < 2 || sides > 100 {
					sides = 6
				}
				result = cryptoIntRange(sides)
				outcome = strconv.Itoa(result)
			}
			label := strings.TrimSpace(msg.Title)
			if label == "" {
				label = strings.TrimSpace(msg.Body)
			}
			if runes := []rune(label); len(runes) > 60 {
				label = string(runes[:60])
			}
			rollerName := strings.TrimSpace(c.Name)
			if rollerName == "" {
				rollerName = "Storyteller"
			}
			r.State.LastLot = &TableLot{
				ID:         uuid.NewString(),
				Kind:       kind,
				Sides:      sides,
				Result:     result,
				Outcome:    outcome,
				Label:      label,
				RollerName: rollerName,
				Timestamp:  time.Now().UnixMilli(),
			}
			dirty = true
		}

	case "clear_lot":
		if c.IsStoryteller && r.State.LastLot != nil {
			r.State.LastLot = nil
			dirty = true
		}

	case "start_table_timer":
		if !c.IsStoryteller {
			return false, true
		}
		kind := strings.ToLower(strings.TrimSpace(msg.TimerKind))
		isPrivate := false
		switch kind {
		case "dusk":
			if !r.hasActiveMythLocked("grim_swift_dusk") {
				return false, true
			}
		case "recess", "debate":
			if !r.hasActiveMythLocked("grim_hearth_keeper") {
				return false, true
			}
		case "private":
			isPrivate = true
			if msg.IsPrivate != nil {
				isPrivate = *msg.IsPrivate
			}
		default:
			return false, true
		}
		sec := msg.DurationSec
		if sec <= 0 {
			switch kind {
			case "debate":
				sec = 60
			default:
				sec = 300
			}
		}
		if sec < 10 {
			sec = 10
		}
		if sec > 3600 {
			sec = 3600
		}
		label := strings.TrimSpace(msg.Title)
		if label == "" {
			label = strings.TrimSpace(msg.Label)
		}
		if label == "" {
			switch kind {
			case "dusk":
				label = "Swift Dusk"
			case "recess":
				label = "Table Recess"
			case "debate":
				label = "Debate Timer"
			case "private":
				label = "Private Timer"
			}
		}
		if runes := []rune(label); len(runes) > 48 {
			label = string(runes[:48])
		}
		durMs := int64(sec) * 1000
		r.State.TableTimer = &TableTimer{
			ID:          uuid.NewString(),
			Kind:        kind,
			Label:       label,
			DurationMs:  durMs,
			RemainingMs: durMs,
			StartedAt:   time.Now().UnixMilli(),
			Paused:      false,
			IsPrivate:   isPrivate,
			CreatedBy:   r.displayNameForLocked(c.ID, c.Name),
		}
		dirty = true

	case "toggle_table_timer_public":
		if c.IsStoryteller && r.State.TableTimer != nil {
			r.State.TableTimer.IsPrivate = !r.State.TableTimer.IsPrivate
			dirty = true
		}

	case "pause_table_timer":
		if c.IsStoryteller && r.State.TableTimer != nil && !r.State.TableTimer.Paused {
			tt := r.State.TableTimer
			elapsed := time.Now().UnixMilli() - tt.StartedAt
			if elapsed < 0 {
				elapsed = 0
			}
			rem := tt.RemainingMs - elapsed
			if rem < 0 {
				rem = 0
			}
			tt.RemainingMs = rem
			tt.StartedAt = 0
			tt.Paused = true
			dirty = true
		}

	case "resume_table_timer":
		if c.IsStoryteller && r.State.TableTimer != nil && r.State.TableTimer.Paused && r.State.TableTimer.RemainingMs > 0 {
			tt := r.State.TableTimer
			tt.StartedAt = time.Now().UnixMilli()
			tt.Paused = false
			dirty = true
		}

	case "add_table_timer":
		if c.IsStoryteller && r.State.TableTimer != nil {
			addSec := msg.DurationSec
			if addSec == 0 {
				addSec = 60
			}
			if addSec < -600 {
				addSec = -600
			}
			if addSec > 1800 {
				addSec = 1800
			}
			tt := r.State.TableTimer
			now := time.Now().UnixMilli()
			var currentRem int64
			if tt.Paused {
				currentRem = tt.RemainingMs
			} else {
				currentRem = tt.RemainingMs - (now - tt.StartedAt)
				if currentRem < 0 {
					currentRem = 0
				}
			}
			nextRem := currentRem + int64(addSec)*1000
			if nextRem < 0 {
				nextRem = 0
			}
			if nextRem > 3600*1000 {
				nextRem = 3600 * 1000
			}
			tt.RemainingMs = nextRem
			if nextRem > tt.DurationMs {
				tt.DurationMs = nextRem
			}
			if !tt.Paused {
				tt.StartedAt = now
			}
			dirty = true
		}

	case "clear_table_timer":
		if c.IsStoryteller && r.State.TableTimer != nil {
			r.State.TableTimer = nil
			dirty = true
		}

	case "toggle_whisper_curfew":
		if c.IsStoryteller {
			if r.State.WhisperCurfewActive {
				r.State.WhisperCurfewActive = false
				dirty = true
			} else if r.hasActiveMythLocked("grim_whisper_curfew") {
				r.State.WhisperCurfewActive = true
				r.State.TownRecallAt = time.Now().UnixMilli()
				r.State.VoiceInvites = nil
				r.State.VoiceJoinRequests = nil
				dirty = true
			}
		}

	case "clear_open_grave":
		if c.IsStoryteller {
			if r.isShadowSlotLocked(msg.GameSlot) && r.State.Shadow.OpenGraveReveal != nil {
				r.State.Shadow.OpenGraveReveal = nil
				dirty = true
			} else if r.State.OpenGraveReveal != nil {
				r.State.OpenGraveReveal = nil
				dirty = true
			}
		}

	case "toggle_departed":
		if c.IsStoryteller && msg.TargetID != "" {
			if p := r.findPlayer(msg.TargetID); p != nil {
				if r.isShadowSlotLocked(msg.GameSlot) {
					ps := r.ensureShadowPlayerLocked(p.ID)
					if ps.IsDeparted {
						ps.IsDeparted = false
						r.recomputeActiveNominationThresholdLocked("shadow")
						dirty = true
					} else if r.hasActiveMythLocked("grim_departed_guest") {
						ps.IsDeparted = true
						r.clearBlockIfPlayerRemovedLocked(p.ID, "shadow")
						r.recomputeActiveNominationThresholdLocked("shadow")
						dirty = true
					}
					break
				}
				if p.IsDeparted {
					p.IsDeparted = false
					r.recomputeActiveNominationThresholdLocked("hearth")
					dirty = true
				} else if r.hasActiveMythLocked("grim_departed_guest") {
					p.IsDeparted = true
					r.clearBlockIfPlayerRemovedLocked(p.ID, "hearth")
					r.recomputeActiveNominationThresholdLocked("hearth")
					dirty = true
				}
			}
		}

	case "toggle_silent_witness":
		targetID := msg.TargetID
		if !c.IsStoryteller {
			targetID = c.ID
		}
		if targetID != "" {
			if p := r.findPlayer(targetID); p != nil {
				if r.isShadowSlotLocked(msg.GameSlot) {
					ps := r.ensureShadowPlayerLocked(p.ID)
					if ps.IsSilentWitness {
						ps.IsSilentWitness = false
						dirty = true
					} else if r.hasActiveMythLocked("grim_silent_witness") {
						ps.IsSilentWitness = true
						dirty = true
					}
					break
				}
				if p.IsSilentWitness {
					p.IsSilentWitness = false
					dirty = true
				} else if r.hasActiveMythLocked("grim_silent_witness") {
					p.IsSilentWitness = true
					dirty = true
				}
			}
		}

	case "relay_silent_witness":
		if !c.IsStoryteller || !r.hasActiveMythLocked("grim_silent_witness") {
			return false, true
		}
		body := strings.TrimSpace(msg.Body)
		if body == "" {
			return false, true
		}
		if len(body) > 500 {
			body = body[:500]
		}
		speaker := "Silent Witness"
		if p := r.findPlayer(msg.TargetID); p != nil && strings.TrimSpace(p.Name) != "" {
			speaker = p.Name
		} else if name := strings.TrimSpace(msg.Name); name != "" {
			speaker = name
		}
		r.State.Whispers = append(r.State.Whispers, WhisperMessage{
			ID:           uuid.NewString(),
			SenderID:     c.ID,
			SenderName:   fmt.Sprintf("%s (relayed)", speaker),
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

	default:
		return false, false
	}
	return dirty, true
}

func (r *Room) hasActiveMythLocked(mythID string) bool {
	for _, id := range r.State.ActiveMyths {
		if id == mythID {
			return true
		}
	}
	return false
}

func cryptoIntRange(max int) int {
	if max <= 1 {
		return 1
	}
	n, err := cryptorand.Int(cryptorand.Reader, big.NewInt(int64(max)))
	if err != nil {
		return rand.Intn(max) + 1
	}
	return int(n.Int64()) + 1
}
