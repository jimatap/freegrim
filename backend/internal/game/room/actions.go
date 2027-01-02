package room

import (
	"encoding/json"
	"strings"
	"time"

	"freegrim/backend/internal/scripts"
)

type ActionMessage struct {
	Type            string            `json:"type"`
	TargetID        string            `json:"targetId,omitempty"`
	FromID          string            `json:"fromId,omitempty"`
	ToID            string            `json:"toId,omitempty"`
	TargetIndex     *int              `json:"targetIndex,omitempty"`
	NominatorID     string            `json:"nominatorId,omitempty"`
	NomineeID       string            `json:"nomineeId,omitempty"`
	RoleID          string            `json:"roleId,omitempty"`
	Role            *scripts.Role     `json:"role,omitempty"`
	Phase           string            `json:"phase,omitempty"`
	Label           string            `json:"label,omitempty"`
	Color           string            `json:"color,omitempty"`
	IconKey         string            `json:"iconKey,omitempty"`
	IsCustom        bool              `json:"isCustom,omitempty"`
	ReminderID      string            `json:"reminderId,omitempty"`
	Vote            *bool             `json:"vote,omitempty"`
	Script          *scripts.Script   `json:"script,omitempty"`
	Bluffs          []string          `json:"bluffs,omitempty"`
	Name            string            `json:"name,omitempty"`
	Pronouns        string            `json:"pronouns,omitempty"`
	NameplateTheme  string            `json:"nameplateTheme,omitempty"`
	NameplateStyle  string            `json:"nameplateStyle,omitempty"`
	AvatarURL       string            `json:"avatarUrl,omitempty"`
	PointerStyle    string            `json:"pointerStyle,omitempty"`
	VoteStepMs      int64             `json:"voteStepMs,omitempty"`
	RoomID          string            `json:"roomId,omitempty"`
	VoiceProvider   string            `json:"voiceProvider,omitempty"`
	SeedCount       int               `json:"seedCount,omitempty"`
	TargetIDs       []string          `json:"targetIds,omitempty"`
	RoleIDs         []string          `json:"roleIds,omitempty"`
	PlayerIDs       []string          `json:"playerIds,omitempty"`
	Assignments     map[string]string `json:"assignments,omitempty"`
	PerceivedRoleID string            `json:"perceivedRoleId,omitempty"`
	PerceivedRoles  map[string]string `json:"perceivedRoles,omitempty"`
	NoticeID        string            `json:"noticeId,omitempty"`
	Night           int               `json:"night,omitempty"`
	Completed       *bool             `json:"completed,omitempty"`
	PromptKind      string            `json:"promptKind,omitempty"`
	PromptCount     int               `json:"promptCount,omitempty"`
	Choice          string            `json:"choice,omitempty"`
	Title           string            `json:"title,omitempty"`
	Public            bool              `json:"public,omitempty"`
	Body              string            `json:"body,omitempty"`
	WhisperTrailStyle string            `json:"whisperTrailStyle,omitempty"`
	Ban             bool              `json:"ban,omitempty"`
	Reveal          bool              `json:"reveal,omitempty"`
	Approved        bool              `json:"approved,omitempty"`
	OptIn           bool              `json:"optIn,omitempty"`
	Channel         string            `json:"channel,omitempty"`
	Winner          string            `json:"winner,omitempty"`
	Alignment       string            `json:"alignment,omitempty"`
	LotKind         string            `json:"lotKind,omitempty"`
	LotSides        int               `json:"lotSides,omitempty"`
	TimerKind       string            `json:"timerKind,omitempty"`
	DurationSec     int               `json:"durationSec,omitempty"`
	IsPrivate       *bool             `json:"isPrivate,omitempty"`
	DayNumber       *int              `json:"dayNumber,omitempty"`
	Visibility      *TableVisibility  `json:"visibility,omitempty"`
	GameSlot          string            `json:"gameSlot,omitempty"`
	Enabled           *bool             `json:"enabled,omitempty"`
	ClearScope        string            `json:"clearScope,omitempty"`
	SecretKnock       string            `json:"secretKnock,omitempty"`
	SecretKnockScope  string            `json:"secretKnockScope,omitempty"`
	IsSecret          bool              `json:"isSecret,omitempty"`
	RoleAliases       map[string]string `json:"roleAliases,omitempty"`
	CustomNightStep   *CustomNightStep  `json:"customNightStep,omitempty"`
	StepID            string            `json:"stepId,omitempty"`
	StepOrder         *float64          `json:"stepOrder,omitempty"`
}

func (r *Room) HandleAction(c *Client, raw []byte) {
	var msg ActionMessage
	if err := json.Unmarshal(raw, &msg); err != nil {
		return
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	isLeavingVoice := msg.Type == "set_voice_room" && strings.TrimSpace(msg.RoomID) == ""
	if !isLeavingVoice {
		r.lastActivity = time.Now()
		if r.voiceIdleWarned && msg.Type != "extend_voice_session" {
			r.voiceIdleWarned = false
			r.broadcastEventLocked(map[string]any{
				"type": "voice_idle_extended",
				"by":   r.displayNameForLocked(c.ID, c.Name),
			})
		}
	}

	dirty := false
	handlers := []func(*Client, ActionMessage) (bool, bool){
		r.handleRoleActionLocked,
		r.handleMythActionLocked,
		r.handleSeatActionLocked,
		r.handleWhisperActionLocked,
		r.handleVoteActionLocked,
		r.handleVoiceActionLocked,
	}
	for _, fn := range handlers {
		if d, handled := fn(c, msg); handled {
			dirty = d
			break
		}
	}

	if dirty {
		r.broadcastLocked()
		r.saveLocked()
	}
}
