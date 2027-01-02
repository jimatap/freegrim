package room

import (
	"strings"
	"time"

	"freegrim/backend/internal/scripts"
)

type ReminderToken struct {
	ID       string `json:"id"`
	Label    string `json:"label"`
	Color    string `json:"color"`
	IconKey  string `json:"iconKey,omitempty"`
	RoleID   string `json:"roleId,omitempty"`
	IsCustom bool   `json:"isCustom,omitempty"`
}

type Player struct {
	ID              string          `json:"id"`
	Name            string          `json:"name"`
	Pronouns        string          `json:"pronouns,omitempty"`
	AvatarURL       string          `json:"avatarUrl,omitempty"`
	WaxSealColor    string          `json:"waxSealColor,omitempty"`
	SpeakingColor   string          `json:"speakingColor,omitempty"`
	NameplateTheme  string          `json:"nameplateTheme,omitempty"`
	NameplateStyle  string          `json:"nameplateStyle,omitempty"`
	SupporterTier   string          `json:"supporterTier,omitempty"`
	Seat            int             `json:"seat"`
	IsEmpty         bool            `json:"isEmpty,omitempty"`
	IsStoryteller   bool            `json:"isStoryteller"`
	IsDead          bool            `json:"isDead"`
	DiedPhase       string          `json:"diedPhase,omitempty"` // "day" | "night" (Grim viewers only)
	DiedDay         int             `json:"diedDay,omitempty"`
	HasGhostVote    bool            `json:"hasGhostVote"`
	RoleID          string          `json:"roleId,omitempty"`
	PerceivedRoleID string          `json:"perceivedRoleId,omitempty"`
	RoleRevealed    bool            `json:"roleRevealed,omitempty"`
	Alignment       string          `json:"alignment,omitempty"` // "good" | "evil" (used for variable-alignment Wanderers)
	HandRaised      bool            `json:"handRaised"`
	Connected       bool            `json:"connected"`
	IsBRB           bool            `json:"isBrb,omitempty"`
	IsDeparted      bool            `json:"isDeparted,omitempty"`
	IsSilentWitness bool            `json:"isSilentWitness,omitempty"`
	Reminders       []ReminderToken `json:"reminders"`
}

type WhisperMessage struct {
	ID           string   `json:"id"`
	SenderID     string   `json:"senderId"`
	SenderName   string   `json:"senderName"`
	RecipientIDs []string `json:"recipientIds"`
	ThreadKey    string   `json:"threadKey"`
	ThreadLabel  string   `json:"threadLabel"`
	IsPublic     bool     `json:"isPublic,omitempty"`
	Body         string   `json:"body"`
	Timestamp    int64    `json:"timestamp"`
}

// WhisperPulse is a privacy-safe visual signal broadcast to everyone at the table
// when two seated neighbors exchange a private whisper (zero message text exposed).
type WhisperPulse struct {
	ID         string  `json:"id"`
	FromSeatID string  `json:"fromSeatId"`
	ToSeatID   string  `json:"toSeatId"`
	Scale      float64 `json:"scale"`
	Style      string  `json:"style,omitempty"`
	Timestamp  int64   `json:"timestamp"`
}

type Spectator struct {
	ID               string `json:"id"`
	Name             string `json:"name"`
	Connected        bool   `json:"connected"`
	GrimRequested    bool   `json:"grimRequested,omitempty"`
	GrimApproved     bool   `json:"grimApproved,omitempty"`
	GrimSeen         bool   `json:"grimSeen,omitempty"`
	SpoiledChatOptIn bool   `json:"spoiledChatOptIn,omitempty"`
}

type SpectatorMessage struct {
	ID              string `json:"id"`
	SenderID        string `json:"senderId"`
	SenderName      string `json:"senderName"`
	Body            string `json:"body"`
	Channel         string `json:"channel,omitempty"` // "unspoiled" | "spoiled" (default "spoiled")
	SenderUnspoiled bool   `json:"senderUnspoiled,omitempty"`
	Timestamp       int64  `json:"timestamp"`
}

type RoomChatMessage struct {
	ID         string `json:"id"`
	RoomID     string `json:"roomId"`
	SenderID   string `json:"senderId"`
	SenderName string `json:"senderName"`
	Body       string `json:"body"`
	Timestamp  int64  `json:"timestamp"`
}

type GrimRevealSeat struct {
	Seat         int             `json:"seat,omitempty"`
	PlayerName   string          `json:"playerName"`
	RoleID       string          `json:"roleId,omitempty"`
	IsDead       bool            `json:"isDead"`
	HasGhostVote bool            `json:"hasGhostVote,omitempty"`
	Reminders    []ReminderToken `json:"reminders,omitempty"`
}

type PlayerNoticeResponse struct {
	PlayerIDs   []string `json:"playerIds,omitempty"`
	RoleIDs     []string `json:"roleIds,omitempty"`
	Choice      string   `json:"choice,omitempty"`
	SubmittedAt int64    `json:"submittedAt"`
}

type PlayerNotice struct {
	ID          string                `json:"id"`
	GameSlot    string                `json:"gameSlot,omitempty"` // "" | "hearth" | "shadow"
	TargetID    string                `json:"targetId"`
	TargetName  string                `json:"targetName"`
	SentByID    string                `json:"sentById,omitempty"`
	SentByName  string                `json:"sentByName,omitempty"`
	RoleID      string                `json:"roleId,omitempty"`
	Night       int                   `json:"night"`
	Kind        string                `json:"kind"` // "info" | "grimoire" | "prompt"
	Title       string                `json:"title"`
	Message     string                `json:"message,omitempty"`
	RoleIDs     []string              `json:"roleIds,omitempty"`
	PlayerIDs   []string              `json:"playerIds,omitempty"`
	GrimSeats   []GrimRevealSeat      `json:"grimSeats,omitempty"`
	PromptKind  string                `json:"promptKind,omitempty"`  // "pick_players" | "pick_roles" | "yes_no" | "text"
	PromptCount int                   `json:"promptCount,omitempty"` // 1..5
	Response    *PlayerNoticeResponse `json:"response,omitempty"`
	Timestamp   int64                 `json:"timestamp"`
}

type ExecutionBlock struct {
	Day        int    `json:"day"`
	PlayerID   string `json:"playerId,omitempty"`
	PlayerName string `json:"playerName,omitempty"`
	Votes      int    `json:"votes"`
	Tied       bool   `json:"tied,omitempty"`
}

type Nomination struct {
	GameSlot      string          `json:"gameSlot,omitempty"` // "" | "hearth" | "shadow"
	NominatorID   string          `json:"nominatorId"`
	NomineeID     string          `json:"nomineeId"`
	Nominator     string          `json:"nominator"`
	Nominee       string          `json:"nominee"`
	IsExile       bool            `json:"isExile,omitempty"`
	IsSecret      bool            `json:"isSecret,omitempty"`
	Votes         map[string]bool `json:"votes"`
	Counted       map[string]bool `json:"counted,omitempty"`
	CountedSeats  int             `json:"countedSeats,omitempty"`
	VoteCount     int             `json:"voteCount"`
	Locked        bool            `json:"locked"`
	Active        bool            `json:"active"`
	Threshold     int             `json:"threshold"`
	TieThreshold  int             `json:"tieThreshold,omitempty"`
	VoteStatus    string          `json:"voteStatus,omitempty"`    // "ready" | "running" | "paused" | "locked"
	VoteStepMs    int64           `json:"voteStepMs,omitempty"`    // ms per seat for this nomination
	VoteTotalMs   int64           `json:"voteTotalMs,omitempty"`   // total sweep duration in ms
	VoteElapsedMs int64           `json:"voteElapsedMs,omitempty"` // elapsed sweep ms at snapshot time
	voteStartedAt int64
}

type VoteRecord struct {
	Day       int      `json:"day"`
	Nominator string   `json:"nominator"`
	Nominee   string   `json:"nominee"`
	Votes     int      `json:"votes"`
	Voters    []string `json:"voters"`
	IsExile   bool     `json:"isExile,omitempty"`
	IsSecret  bool     `json:"isSecret,omitempty"`
}

type StorytellerPing struct {
	ID         string `json:"id"`
	SenderID   string `json:"senderId"`
	SenderName string `json:"senderName"`
	Timestamp  int64  `json:"timestamp"`
}

type VoiceInvite struct {
	ID         string `json:"id"`
	RoomID     string `json:"roomId"`
	RoomLabel  string `json:"roomLabel"`
	SenderID   string `json:"senderId"`
	SenderName string `json:"senderName"`
	TargetID   string `json:"targetId"`
	TargetName string `json:"targetName"`
	Timestamp  int64  `json:"timestamp"`
}

type VoiceJoinRequest struct {
	ID            string `json:"id"`
	RoomID        string `json:"roomId"`
	RoomLabel     string `json:"roomLabel"`
	RequesterID   string `json:"requesterId"`
	RequesterName string `json:"requesterName"`
	Timestamp     int64  `json:"timestamp"`
}

type SeatMoveRequest struct {
	ID            string `json:"id"`
	RequesterID   string `json:"requesterId"`
	RequesterName string `json:"requesterName"`
	FromSeat      int    `json:"fromSeat"`
	FromSpectator bool   `json:"fromSpectator,omitempty"`
	TargetSeatID  string `json:"targetSeatId"`
	TargetSeat    int    `json:"targetSeat"`
	Timestamp     int64  `json:"timestamp"`
}

// MaxCoHosts is the maximum number of Co-Storytellers in addition to the primary host (4 STs total).
const MaxCoHosts = 3

type CoStoryteller struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Pronouns       string `json:"pronouns,omitempty"`
	AvatarURL      string `json:"avatarUrl,omitempty"`
	SpeakingColor  string `json:"speakingColor,omitempty"`
	NameplateTheme string `json:"nameplateTheme,omitempty"`
	NameplateStyle string `json:"nameplateStyle,omitempty"`
	SupporterTier  string `json:"supporterTier,omitempty"`
	Connected      bool   `json:"connected"`
	HandRaised     bool   `json:"handRaised,omitempty"`
	IsBRB          bool   `json:"isBrb,omitempty"`
}

type NightMask struct {
	IsDead       bool `json:"isDead"`
	HasGhostVote bool `json:"hasGhostVote"`
}

type TableLot struct {
	ID         string `json:"id"`
	Kind       string `json:"kind"`            // "coin" | "die" | "rps"
	Sides      int    `json:"sides,omitempty"` // 2 for coin, 3 for rps, 2..100 for die
	Result     int    `json:"result"`          // 1..Sides (1=Heads/2=Tails, 1=Rock/2=Paper/3=Scissors)
	Outcome    string `json:"outcome"`         // "Heads" | "Tails" | "Rock" | "Paper" | "Scissors" | numeric string
	Label      string `json:"label,omitempty"`
	RollerName string `json:"rollerName"`
	Timestamp  int64  `json:"timestamp"`
}

type TableTimer struct {
	ID          string `json:"id"`
	Kind        string `json:"kind"` // "dusk" | "recess" | "debate" | "private"
	Label       string `json:"label,omitempty"`
	DurationMs  int64  `json:"durationMs"`
	RemainingMs int64  `json:"remainingMs"`
	StartedAt   int64  `json:"startedAt,omitempty"`
	Paused      bool   `json:"paused"`
	IsPrivate   bool   `json:"isPrivate,omitempty"`
	CreatedBy   string `json:"createdBy,omitempty"`
}

type OpenGraveReveal struct {
	ID         string `json:"id"`
	GameSlot   string `json:"gameSlot,omitempty"` // "" | "hearth" | "shadow"
	PlayerID   string `json:"playerId"`
	PlayerName string `json:"playerName"`
	RoleID     string `json:"roleId"`
	DayNumber  int    `json:"dayNumber"`
	Timestamp  int64  `json:"timestamp"`
}

type CustomNightStep struct {
	ID              string   `json:"id"`
	Title           string   `json:"title"`
	SourceRoleID    string   `json:"sourceRoleId,omitempty"`
	TargetPlayerID  string   `json:"targetPlayerId,omitempty"`
	Schedule        string   `json:"schedule"` // "tonight" | "first" | "other" | "all"
	Order           float64  `json:"order"`
	Reminder        string   `json:"reminder,omitempty"`
	ActionKind      string   `json:"actionKind,omitempty"` // "show_info" | "pick_players" | "pick_roles" | "yes_no"
	ActionCount     int      `json:"actionCount,omitempty"`
	Message         string   `json:"message,omitempty"`
	AttachRoleIDs   []string `json:"attachRoleIds,omitempty"`
	AttachPlayerIDs []string `json:"attachPlayerIds,omitempty"`
	CreatedBy       string   `json:"createdBy,omitempty"`
}

func cloneCustomNightSteps(src []CustomNightStep) []CustomNightStep {
	if len(src) == 0 {
		return nil
	}
	out := make([]CustomNightStep, len(src))
	for i, s := range src {
		cp := s
		if len(s.AttachRoleIDs) > 0 {
			cp.AttachRoleIDs = append([]string(nil), s.AttachRoleIDs...)
		}
		if len(s.AttachPlayerIDs) > 0 {
			cp.AttachPlayerIDs = append([]string(nil), s.AttachPlayerIDs...)
		}
		out[i] = cp
	}
	return out
}

func pruneTonightCustomSteps(src []CustomNightStep) []CustomNightStep {
	if len(src) == 0 {
		return nil
	}
	kept := make([]CustomNightStep, 0, len(src))
	for _, s := range src {
		if s.Schedule == "tonight" {
			continue
		}
		kept = append(kept, s)
	}
	if len(kept) == 0 {
		return nil
	}
	return kept
}

type TableVisibility struct {
	ShowVoteHistory          bool `json:"showVoteHistory"`
	ShowVoterNames           bool `json:"showVoterNames"`
	HideNightDeathsUntilDawn bool `json:"hideNightDeathsUntilDawn"`
	ShowNightOrder           bool `json:"showNightOrder"`
	AllowNightWhispers       bool `json:"allowNightWhispers"`
	BlockSpoiledSeatClaim    bool `json:"blockSpoiledSeatClaim"`
	AllowPlayerBluffs        bool `json:"allowPlayerBluffs"`
	AllowPlayerNotebook      bool `json:"allowPlayerNotebook"`
}

func DefaultTableVisibility() TableVisibility {
	return TableVisibility{
		ShowVoteHistory:          false,
		ShowVoterNames:           true,
		HideNightDeathsUntilDawn: true,
		ShowNightOrder:           true,
		AllowNightWhispers:       true,
		BlockSpoiledSeatClaim:    true,
		AllowPlayerBluffs:        true,
		AllowPlayerNotebook:      true,
	}
}

type PlayerGameState struct {
	IsDead          bool            `json:"isDead"`
	DiedPhase       string          `json:"diedPhase,omitempty"`
	DiedDay         int             `json:"diedDay,omitempty"`
	HasGhostVote    bool            `json:"hasGhostVote"`
	RoleID          string          `json:"roleId,omitempty"`
	PerceivedRoleID string          `json:"perceivedRoleId,omitempty"`
	RoleRevealed    bool            `json:"roleRevealed,omitempty"`
	Alignment       string          `json:"alignment,omitempty"`
	IsDeparted      bool            `json:"isDeparted,omitempty"`
	IsSilentWitness bool            `json:"isSilentWitness,omitempty"`
	Reminders       []ReminderToken `json:"reminders"`
}

type ShadowGameState struct {
	Script              scripts.Script              `json:"script"`
	DayNumber           int                         `json:"dayNumber"`
	Players             map[string]*PlayerGameState `json:"players"`
	VoteHistory         []VoteRecord                `json:"voteHistory"`
	OnTheBlock          *ExecutionBlock             `json:"onTheBlock,omitempty"`
	Bluffs              []string                    `json:"bluffs"`
	GrimRevealed        bool                        `json:"grimRevealed,omitempty"`
	Winner              string                      `json:"winner,omitempty"`
	ActiveMyths         []string                    `json:"activeMyths,omitempty"`
	CustomWanderers     []scripts.Role              `json:"customWanderers,omitempty"`
	EditedBaseRoles     map[string]scripts.Role     `json:"editedBaseRoles,omitempty"`
	CustomRoleIDs       []string                    `json:"customRoleIds,omitempty"`
	OpenGraveReveal     *OpenGraveReveal            `json:"openGraveReveal,omitempty"`
	NightMasks          map[string]NightMask        `json:"nightMasks,omitempty"`
	NightCompletedSteps map[string]string           `json:"nightCompletedSteps,omitempty"`
	CustomNightSteps    []CustomNightStep           `json:"customNightSteps,omitempty"`
	GrimResetCount      int                         `json:"grimResetCount,omitempty"`
}

type State struct {
	Code                string               `json:"code"`
	Name                string               `json:"name"`
	HostUserID          string               `json:"hostUserId"`
	HostName            string               `json:"hostName"`
	HostPronouns        string               `json:"hostPronouns,omitempty"`
	HostAvatarURL       string               `json:"hostAvatarUrl,omitempty"`
	HostSpeakingColor   string               `json:"hostSpeakingColor,omitempty"`
	HostNameplateTheme  string               `json:"hostNameplateTheme,omitempty"`
	HostNameplateStyle  string               `json:"hostNameplateStyle,omitempty"`
	HostSupporterTier   string               `json:"hostSupporterTier,omitempty"`
	HostConnected       bool                 `json:"hostConnected"`
	HostVacant          bool                 `json:"hostVacant,omitempty"`
	HostHandRaised      bool                 `json:"hostHandRaised,omitempty"`
	HostIsBRB           bool                 `json:"hostIsBrb,omitempty"`
	CoHost              *CoStoryteller       `json:"coHost,omitempty"`
	CoHosts             []*CoStoryteller     `json:"coHosts,omitempty"`
	CoHostInviteToken   string               `json:"coHostInviteToken,omitempty"`
	SecretKnock             string               `json:"secretKnock,omitempty"`
	SecretKnockScope        string               `json:"secretKnockScope,omitempty"` // "" | "players" | "all"
	HasSecretKnock          bool                 `json:"hasSecretKnock,omitempty"`
	NeedsSecretKnockForSeat bool                 `json:"needsSecretKnockForSeat,omitempty"`
	Script              scripts.Script       `json:"script"`
	Phase               string               `json:"phase"` // "day" | "night"
	DayNumber           int                  `json:"dayNumber"`
	Players             []*Player            `json:"players"`
	Spectators          []*Spectator         `json:"spectators,omitempty"`
	Whispers            []WhisperMessage     `json:"whispers,omitempty"`
	WhisperPulses       []WhisperPulse       `json:"whisperPulses,omitempty"`
	SpectatorChat       []SpectatorMessage   `json:"spectatorChat,omitempty"`
	Notices             []PlayerNotice       `json:"notices,omitempty"`
	StorytellerPings    []StorytellerPing    `json:"storytellerPings,omitempty"`
	VoiceInvites        []VoiceInvite        `json:"voiceInvites,omitempty"`
	VoicePresence       map[string]string    `json:"voicePresence,omitempty"`
	VoiceJoinRequests   []VoiceJoinRequest   `json:"voiceJoinRequests,omitempty"`
	VoiceProvider       string               `json:"voiceProvider,omitempty"` // "" | "livekit" (Lantern) | "cloudflare" (Cloudveil)
	RoomChat            []RoomChatMessage    `json:"roomChat,omitempty"`
	SeatMoveRequests     []SeatMoveRequest    `json:"seatMoveRequests,omitempty"`
	RolesDealt           bool                 `json:"rolesDealt,omitempty"`
	SeatApprovalRequired bool                 `json:"seatApprovalRequired,omitempty"`
	Nomination           *Nomination          `json:"nomination,omitempty"`
	OnTheBlock           *ExecutionBlock      `json:"onTheBlock,omitempty"`
	VoteHistory          []VoteRecord         `json:"voteHistory"`
	Bluffs              []string             `json:"bluffs"`
	BannedIDs           []string             `json:"bannedIds,omitempty"`
	GrimRevealed        bool                 `json:"grimRevealed,omitempty"`
	Winner              string               `json:"winner,omitempty"`       // "" | "good" | "evil"
	PointerStyle        string               `json:"pointerStyle,omitempty"` // "clock_hand" | "axe" | "dagger"
	VoteStepMs          int64                `json:"voteStepMs,omitempty"`   // default ms per seat for voting sweep timer
	ActiveMyths         []string                `json:"activeMyths,omitempty"`
	CustomMyths         []scripts.Role          `json:"customMyths,omitempty"`
	CustomWanderers     []scripts.Role          `json:"customWanderers,omitempty"`
	EditedBaseRoles     map[string]scripts.Role `json:"editedBaseRoles,omitempty"`
	CustomRoleIDs       []string                `json:"customRoleIds,omitempty"`
	RoleAliases         map[string]string       `json:"roleAliases,omitempty"`
	LastLot             *TableLot               `json:"lastLot,omitempty"`
	TableTimer          *TableTimer          `json:"tableTimer,omitempty"`
	WhisperCurfewActive bool                 `json:"whisperCurfewActive,omitempty"`
	OpenGraveReveal     *OpenGraveReveal     `json:"openGraveReveal,omitempty"`
	TownRecallAt        int64                `json:"townRecallAt,omitempty"`
	NightMasks          map[string]NightMask `json:"nightMasks,omitempty"`
	NightCompletedSteps map[string]string    `json:"nightCompletedSteps,omitempty"`
	CustomNightSteps    []CustomNightStep    `json:"customNightSteps,omitempty"`
	Visibility          *TableVisibility     `json:"visibility,omitempty"`
	GatedNotice         string               `json:"gatedNotice,omitempty"`
	GrimResetCount      int                  `json:"grimResetCount,omitempty"`
	HearthShadowMode    bool                 `json:"hearthShadowMode,omitempty"`
	Shadow              *ShadowGameState     `json:"shadow,omitempty"`
}

// NormalizeSecretKnock trims and caps a Secret Knock passcode (max 40 chars).
func NormalizeSecretKnock(raw string) string {
	cleaned := strings.TrimSpace(raw)
	if len(cleaned) > 40 {
		cleaned = cleaned[:40]
	}
	return cleaned
}

// NormalizeSecretKnockScope normalizes the scope for a Secret Knock ("players" or "all").
func NormalizeSecretKnockScope(raw string) string {
	if strings.EqualFold(strings.TrimSpace(raw), "players") {
		return "players"
	}
	return "all"
}

func (s *State) EffectiveVisibility() TableVisibility {
	if s.Visibility == nil {
		return DefaultTableVisibility()
	}
	return *s.Visibility
}

func (s *State) hasHearthRolesDealt() bool {
	for _, p := range s.Players {
		if p.RoleID != "" || p.PerceivedRoleID != "" {
			return true
		}
	}
	return false
}

func (s *State) hasShadowRolesDealt() bool {
	if s.HearthShadowMode && s.Shadow != nil {
		for _, ps := range s.Shadow.Players {
			if ps != nil && (ps.RoleID != "" || ps.PerceivedRoleID != "") {
				return true
			}
		}
	}
	return false
}

// HasRolesDealt reports whether any player (in Hearth or active Shadow) has a role token dealt.
func (s *State) HasRolesDealt() bool {
	return s.hasHearthRolesDealt() || s.hasShadowRolesDealt()
}

// IsSeatApprovalRequired reports whether taking or moving to an empty seat requires
// Storyteller approval: true after a game has started (roles dealt) and before a winner
// has been declared (or the game has been reset).
func (s *State) IsSeatApprovalRequired() bool {
	if s.HearthShadowMode && s.Shadow != nil {
		hearthActive := s.hasHearthRolesDealt() && s.Winner == ""
		shadowActive := s.hasShadowRolesDealt() && s.Shadow.Winner == ""
		return hearthActive || shadowActive
	}
	return s.HasRolesDealt() && s.Winner == ""
}

// IsSpoiledSeatClaimBlocked reports whether a spectator who has already viewed the Grimoire
// is blocked from claiming a seat. Once the Grimoire is publicly revealed or a winner is
// declared, spectators are no longer blocked from taking an open seat.
func (s *State) IsSpoiledSeatClaimBlocked(viewerID string) bool {
	if !s.EffectiveVisibility().BlockSpoiledSeatClaim || !s.SpectatorHasSeenGrim(viewerID) {
		return false
	}
	if s.HearthShadowMode && s.Shadow != nil {
		hearthOpen := s.GrimRevealed || s.Winner != ""
		shadowOpen := s.Shadow.GrimRevealed || s.Shadow.Winner != ""
		if hearthOpen && shadowOpen {
			return false
		}
		return true
	}
	return !s.GrimRevealed && s.Winner == ""
}

// AllCoHosts returns all Co-Storytellers, falling back to legacy CoHost when CoHosts is empty.
func (s *State) AllCoHosts() []*CoStoryteller {
	if len(s.CoHosts) > 0 {
		return s.CoHosts
	}
	if s.CoHost != nil {
		return []*CoStoryteller{s.CoHost}
	}
	return nil
}

// NormalizeCoHosts ensures CoHosts and legacy CoHost stay in sync.
func (s *State) NormalizeCoHosts() {
	if len(s.CoHosts) == 0 && s.CoHost != nil {
		s.CoHosts = []*CoStoryteller{s.CoHost}
	}
	if len(s.CoHosts) > MaxCoHosts {
		s.CoHosts = s.CoHosts[:MaxCoHosts]
	}
	if len(s.CoHosts) > 0 {
		s.CoHost = s.CoHosts[0]
	} else {
		s.CoHost = nil
	}
}

// FindCoHost returns the matching CoStoryteller by user ID, or nil.
func (s *State) FindCoHost(id string) *CoStoryteller {
	if id == "" {
		return nil
	}
	for _, ch := range s.AllCoHosts() {
		if ch != nil && ch.ID == id {
			return ch
		}
	}
	return nil
}

// AllStorytellerIDs returns the deduplicated list of all Storyteller IDs (primary host + co-hosts).
func (s *State) AllStorytellerIDs() []string {
	seen := make(map[string]bool, 4)
	ids := make([]string, 0, 4)
	if s.HostUserID != "" {
		seen[s.HostUserID] = true
		ids = append(ids, s.HostUserID)
	}
	for _, ch := range s.AllCoHosts() {
		if ch != nil && ch.ID != "" && !seen[ch.ID] {
			seen[ch.ID] = true
			ids = append(ids, ch.ID)
		}
	}
	return ids
}

// SpectatorCanSeeGrim reports whether the given spectator has been granted Grimoire access.
func (s *State) SpectatorCanSeeGrim(viewerID string) bool {
	if viewerID == "" {
		return false
	}
	for _, sp := range s.Spectators {
		if sp.ID == viewerID {
			return sp.GrimApproved
		}
	}
	return false
}

// SpectatorHasSeenGrim reports whether the given spectator has seen the Grimoire during the current game.
func (s *State) SpectatorHasSeenGrim(viewerID string) bool {
	if viewerID == "" {
		return false
	}
	for _, sp := range s.Spectators {
		if sp.ID == viewerID {
			return sp.GrimApproved || sp.GrimSeen
		}
	}
	return false
}

// SpectatorCanSeeSpoiledChat reports whether the spectator can read and write in the Spoiled Spectator Chat
// (either because the Storyteller approved their Grimoire access or because they opted in).
func (s *State) SpectatorCanSeeSpoiledChat(viewerID string) bool {
	if viewerID == "" {
		return false
	}
	for _, sp := range s.Spectators {
		if sp.ID == viewerID {
			return sp.GrimApproved || sp.SpoiledChatOptIn
		}
	}
	return false
}

// ViewFor returns a state snapshot safe to send to the specified viewer.
// Seated players only see their own RoleID (plus any roles the Storyteller explicitly reveals)
// and never see Storyteller reminders, bluffs, notices for others, or spectator chat.
// Spectators start without Grimoire access (so they can still join as a Traveller) until the
// Storyteller approves their request. Storytellers and approved spectators see the full Grimoire
// (all roles, reminder annotations, bluffs, notices, and private whispers).
func (s *State) ViewFor(viewerID string, isStoryteller bool, isSpectator ...bool) State {
	spec := len(isSpectator) > 0 && isSpectator[0]
	specCanSeeGrim := spec && s.SpectatorCanSeeGrim(viewerID)
	canSeeGrim := isStoryteller || specCanSeeGrim
	vis := s.EffectiveVisibility()

	cp := *s
	cp.Visibility = &vis
	secretVoteActive := s.Nomination != nil && s.Nomination.Active && s.Nomination.IsSecret
	cp.Players = make([]*Player, len(s.Players))
	for i, p := range s.Players {
		pc := *p
		if secretVoteActive && !canSeeGrim && p.ID != viewerID {
			pc.HandRaised = false
		}
		roleVisible := canSeeGrim || s.GrimRevealed || p.RoleRevealed
		if !roleVisible {
			if p.ID != viewerID {
				pc.RoleID = ""
				pc.PerceivedRoleID = ""
			} else if pc.PerceivedRoleID != "" {
				// Disguised role (e.g. Drunk, Lunatic, Marionette): player only sees their perceived role.
				pc.RoleID = pc.PerceivedRoleID
				pc.PerceivedRoleID = ""
			}
		}
		if !canSeeGrim && !s.GrimRevealed && p.ID != viewerID {
			pc.Alignment = ""
		}
		if !canSeeGrim {
			pc.Reminders = nil
			pc.DiedPhase = ""
			pc.DiedDay = 0
			// Hide Storyteller night kills, resurrections, and ghost-vote changes until Dawn when enabled.
			if vis.HideNightDeathsUntilDawn && s.Phase == "night" && s.NightMasks != nil {
				if mask, ok := s.NightMasks[p.ID]; ok {
					pc.IsDead = mask.IsDead
					pc.HasGhostVote = mask.HasGhostVote
				}
			}
		} else {
			rem := make([]ReminderToken, len(p.Reminders))
			copy(rem, p.Reminders)
			pc.Reminders = rem
		}
		cp.Players[i] = &pc
	}
	if !canSeeGrim {
		if !vis.ShowVoteHistory {
			cp.VoteHistory = []VoteRecord{}
		} else if len(s.VoteHistory) > 0 {
			masked := make([]VoteRecord, len(s.VoteHistory))
			for i, v := range s.VoteHistory {
				vc := v
				if vc.IsSecret {
					vc.Votes = 0
					vc.Voters = []string{}
				} else if !vis.ShowVoterNames {
					vc.Voters = []string{}
				}
				masked[i] = vc
			}
			cp.VoteHistory = masked
		}
	}
	if !canSeeGrim {
		cp.NightMasks = nil
		cp.NightCompletedSteps = nil
		cp.CustomNightSteps = nil
	} else {
		if len(s.NightMasks) > 0 {
			masks := make(map[string]NightMask, len(s.NightMasks))
			for k, v := range s.NightMasks {
				masks[k] = v
			}
			cp.NightMasks = masks
		}
		if len(s.NightCompletedSteps) > 0 {
			steps := make(map[string]string, len(s.NightCompletedSteps))
			for k, v := range s.NightCompletedSteps {
				steps[k] = v
			}
			cp.NightCompletedSteps = steps
		}
		if len(s.CustomNightSteps) > 0 {
			cp.CustomNightSteps = cloneCustomNightSteps(s.CustomNightSteps)
		}
	}
	coHosts := s.AllCoHosts()
	if len(coHosts) > 0 {
		copied := make([]*CoStoryteller, 0, len(coHosts))
		for _, ch := range coHosts {
			if ch == nil {
				continue
			}
			c := *ch
			copied = append(copied, &c)
		}
		cp.CoHosts = copied
		if len(copied) > 0 {
			first := *copied[0]
			cp.CoHost = &first
		}
	} else {
		cp.CoHost = nil
		cp.CoHosts = nil
	}
	if !isStoryteller {
		cp.CoHostInviteToken = ""
	}
	if len(s.ActiveMyths) > 0 {
		myths := make([]string, len(s.ActiveMyths))
		copy(myths, s.ActiveMyths)
		cp.ActiveMyths = myths
	}
	if len(s.CustomMyths) > 0 {
		customMyths := make([]scripts.Role, len(s.CustomMyths))
		copy(customMyths, s.CustomMyths)
		cp.CustomMyths = customMyths
	}
	if len(s.CustomWanderers) > 0 {
		customWanderers := make([]scripts.Role, len(s.CustomWanderers))
		copy(customWanderers, s.CustomWanderers)
		cp.CustomWanderers = customWanderers
	}
	if len(s.EditedBaseRoles) > 0 {
		edited := make(map[string]scripts.Role, len(s.EditedBaseRoles))
		for k, v := range s.EditedBaseRoles {
			edited[k] = v
		}
		cp.EditedBaseRoles = edited
	}
	if len(s.CustomRoleIDs) > 0 {
		customIDs := make([]string, len(s.CustomRoleIDs))
		copy(customIDs, s.CustomRoleIDs)
		cp.CustomRoleIDs = customIDs
	}
	if len(s.RoleAliases) > 0 {
		aliases := make(map[string]string, len(s.RoleAliases))
		for k, v := range s.RoleAliases {
			aliases[k] = v
		}
		cp.RoleAliases = aliases
	}
	if s.LastLot != nil {
		lot := *s.LastLot
		cp.LastLot = &lot
	}
	if s.TableTimer != nil {
		if s.TableTimer.IsPrivate && !isStoryteller {
			cp.TableTimer = nil
		} else {
			tt := *s.TableTimer
			if !tt.Paused && tt.StartedAt > 0 {
				nowMs := time.Now().UnixMilli()
				elapsed := nowMs - tt.StartedAt
				if elapsed < 0 {
					elapsed = 0
				}
				rem := tt.RemainingMs - elapsed
				if rem < 0 {
					rem = 0
				}
				tt.RemainingMs = rem
				tt.StartedAt = nowMs
			}
			cp.TableTimer = &tt
		}
	}
	if s.OpenGraveReveal != nil {
		og := *s.OpenGraveReveal
		cp.OpenGraveReveal = &og
	}
	if len(s.Spectators) > 0 {
		specs := make([]*Spectator, len(s.Spectators))
		for i, sp := range s.Spectators {
			sc := *sp
			specs[i] = &sc
		}
		cp.Spectators = specs
	}
	if !canSeeGrim {
		cp.Bluffs = nil
	} else {
		bluffs := make([]string, len(s.Bluffs))
		copy(bluffs, s.Bluffs)
		cp.Bluffs = bluffs
	}
	if !isStoryteller && !spec {
		cp.SpectatorChat = nil
	} else if len(s.SpectatorChat) > 0 {
		chat := make([]SpectatorMessage, len(s.SpectatorChat))
		copy(chat, s.SpectatorChat)
		cp.SpectatorChat = chat
	}
	if !isStoryteller {
		cp.BannedIDs = nil
		cp.SecretKnock = ""
	} else if len(s.BannedIDs) > 0 {
		banned := make([]string, len(s.BannedIDs))
		copy(banned, s.BannedIDs)
		cp.BannedIDs = banned
	}
	cp.HasSecretKnock = s.SecretKnock != ""
	if s.SecretKnock == "" {
		cp.SecretKnockScope = ""
	} else {
		cp.SecretKnockScope = NormalizeSecretKnockScope(s.SecretKnockScope)
	}
	if s.OnTheBlock != nil {
		ob := *s.OnTheBlock
		cp.OnTheBlock = &ob
	}
	if s.Nomination != nil {
		nc := *s.Nomination
		nc.Votes = make(map[string]bool, len(s.Nomination.Votes))
		if nc.IsSecret && !canSeeGrim {
			if viewerID != "" {
				if v, ok := s.Nomination.Votes[viewerID]; ok {
					nc.Votes[viewerID] = v
				}
			}
			nc.VoteCount = 0
		} else {
			for k, v := range s.Nomination.Votes {
				nc.Votes[k] = v
			}
		}
		if len(s.Nomination.Counted) > 0 {
			nc.Counted = make(map[string]bool, len(s.Nomination.Counted))
			for k, v := range s.Nomination.Counted {
				nc.Counted[k] = v
			}
		}
		if nc.VoteStatus == "running" && nc.voteStartedAt > 0 {
			elapsed := nc.VoteElapsedMs + (time.Now().UnixMilli() - nc.voteStartedAt)
			if elapsed < 0 {
				elapsed = 0
			}
			if nc.VoteTotalMs > 0 && elapsed > nc.VoteTotalMs {
				elapsed = nc.VoteTotalMs
			}
			nc.VoteElapsedMs = elapsed
		}
		cp.Nomination = &nc
	}
	// Filter chat & whispers: public chat is visible to everyone; private whispers are visible to Storytellers, grim-approved spectators, and participants.
	if len(s.Whispers) > 0 {
		visible := make([]WhisperMessage, 0)
		for _, w := range s.Whispers {
			if w.IsPublic || w.ThreadKey == "public" || canSeeGrim || w.SenderID == viewerID {
				visible = append(visible, w)
				continue
			}
			for _, rid := range w.RecipientIDs {
				if rid == viewerID {
					visible = append(visible, w)
					break
				}
			}
		}
		cp.Whispers = visible
	}
	// Expose recent neighbor-to-neighbor whisper pulses to everyone (Day & Night) with zero message text.
	if len(s.WhisperPulses) > 0 {
		cutoff := time.Now().UnixMilli() - 12000
		recent := make([]WhisperPulse, 0, len(s.WhisperPulses))
		for _, wp := range s.WhisperPulses {
			if wp.Timestamp >= cutoff {
				recent = append(recent, wp)
			}
		}
		if len(recent) > 0 {
			cp.WhisperPulses = recent
		}
	}
	// Filter private Storyteller notices: Storytellers and Spectators see all;
	// seated players only ever see notices addressed to them.
	if len(s.Notices) > 0 {
		visible := make([]PlayerNotice, 0)
		for _, n := range s.Notices {
			if canSeeGrim || n.TargetID == viewerID {
				visible = append(visible, n)
			}
		}
		cp.Notices = visible
	}
	// Filter Storyteller pings: only the Storyteller and the pinging sender see a ping.
	if len(s.StorytellerPings) > 0 {
		visible := make([]StorytellerPing, 0)
		for _, ping := range s.StorytellerPings {
			if isStoryteller || ping.SenderID == viewerID {
				visible = append(visible, ping)
			}
		}
		cp.StorytellerPings = visible
	}
	// Copy voice presence map. During Night, private Storyteller<->player whispers are hidden
	// from other players so nobody can tell who the Storyteller is speaking with.
	// Storyteller Sanctum occupancy is always hidden from non-Grimoire viewers (Day & Night)
	// so Storytellers can meet or pull a player in discreetly without Town noticing.
	if len(s.VoicePresence) > 0 {
		viewerRoom := s.VoicePresence[viewerID]
		vp := make(map[string]string, len(s.VoicePresence))
		for k, v := range s.VoicePresence {
			if !canSeeGrim && v == "sanctum" && k != viewerID && viewerRoom != "sanctum" {
				continue
			}
			if s.Phase == "night" && !canSeeGrim && v != "" && v != "town-square" {
				if k != viewerID && (viewerRoom == "" || viewerRoom == "town-square" || v != viewerRoom) {
					continue
				}
			}
			vp[k] = v
		}
		if len(vp) > 0 {
			cp.VoicePresence = vp
		} else {
			cp.VoicePresence = nil
		}
	}
	// Filter voice room invites: only the target, sender, and Storyteller see an invite.
	if len(s.VoiceInvites) > 0 {
		visible := make([]VoiceInvite, 0)
		for _, inv := range s.VoiceInvites {
			if isStoryteller || inv.TargetID == viewerID || inv.SenderID == viewerID {
				visible = append(visible, inv)
			}
		}
		cp.VoiceInvites = visible
	}
	// Filter voice join requests: visible to the requester, current occupants of that room, and Storytellers.
	if len(s.VoiceJoinRequests) > 0 {
		viewerRoom := s.VoicePresence[viewerID]
		visible := make([]VoiceJoinRequest, 0)
		for _, req := range s.VoiceJoinRequests {
			if isStoryteller || req.RequesterID == viewerID || (viewerRoom != "" && viewerRoom == req.RoomID) {
				visible = append(visible, req)
			}
		}
		cp.VoiceJoinRequests = visible
	}
	// Filter room text chat: visible to Storytellers, Grimoire-approved spectators,
	// and current occupants of that room.
	if len(s.RoomChat) > 0 {
		viewerRoom := s.VoicePresence[viewerID]
		visible := make([]RoomChatMessage, 0)
		for _, m := range s.RoomChat {
			if canSeeGrim || (viewerRoom != "" && viewerRoom == m.RoomID) {
				visible = append(visible, m)
			}
		}
		cp.RoomChat = visible
	}
	// Expose whether any roles have been dealt (without leaking any secret roles).
	cp.RolesDealt = s.HasRolesDealt()
	cp.SeatApprovalRequired = s.IsSeatApprovalRequired()
	// Filter seat move requests: Storytellers see all pending requests; players see only their own.
	if len(s.SeatMoveRequests) > 0 {
		visible := make([]SeatMoveRequest, 0)
		for _, req := range s.SeatMoveRequests {
			if isStoryteller || req.RequesterID == viewerID {
				visible = append(visible, req)
			}
		}
		cp.SeatMoveRequests = visible
	}
	// Filter Shadow game state independently for Hearth & Shadow mode.
	if s.HearthShadowMode && s.Shadow != nil {
		sh := *s.Shadow
		sh.Players = make(map[string]*PlayerGameState, len(s.Shadow.Players))
		for pid, ps := range s.Shadow.Players {
			if ps == nil {
				continue
			}
			psc := *ps
			roleVisible := canSeeGrim || s.Shadow.GrimRevealed || ps.RoleRevealed
			if !roleVisible {
				if pid != viewerID {
					psc.RoleID = ""
					psc.PerceivedRoleID = ""
				} else if psc.PerceivedRoleID != "" {
					psc.RoleID = psc.PerceivedRoleID
					psc.PerceivedRoleID = ""
				}
			}
			if !canSeeGrim && !s.Shadow.GrimRevealed && pid != viewerID {
				psc.Alignment = ""
			}
			if !canSeeGrim {
				psc.Reminders = nil
				psc.DiedPhase = ""
				psc.DiedDay = 0
				if vis.HideNightDeathsUntilDawn && s.Phase == "night" && s.Shadow.NightMasks != nil {
					if mask, ok := s.Shadow.NightMasks[pid]; ok {
						psc.IsDead = mask.IsDead
						psc.HasGhostVote = mask.HasGhostVote
					}
				}
			} else {
				rem := make([]ReminderToken, len(ps.Reminders))
				copy(rem, ps.Reminders)
				psc.Reminders = rem
			}
			sh.Players[pid] = &psc
		}
		if !canSeeGrim {
			if !vis.ShowVoteHistory {
				sh.VoteHistory = []VoteRecord{}
			} else if !vis.ShowVoterNames && len(s.Shadow.VoteHistory) > 0 {
				masked := make([]VoteRecord, len(s.Shadow.VoteHistory))
				for i, v := range s.Shadow.VoteHistory {
					vc := v
					vc.Voters = []string{}
					masked[i] = vc
				}
				sh.VoteHistory = masked
			} else {
				vh := make([]VoteRecord, len(s.Shadow.VoteHistory))
				copy(vh, s.Shadow.VoteHistory)
				sh.VoteHistory = vh
			}
			sh.Bluffs = nil
			sh.NightMasks = nil
			sh.NightCompletedSteps = nil
			sh.CustomNightSteps = nil
		} else {
			vh := make([]VoteRecord, len(s.Shadow.VoteHistory))
			copy(vh, s.Shadow.VoteHistory)
			sh.VoteHistory = vh
			bluffs := make([]string, len(s.Shadow.Bluffs))
			copy(bluffs, s.Shadow.Bluffs)
			sh.Bluffs = bluffs
			if len(s.Shadow.NightMasks) > 0 {
				masks := make(map[string]NightMask, len(s.Shadow.NightMasks))
				for k, v := range s.Shadow.NightMasks {
					masks[k] = v
				}
				sh.NightMasks = masks
			}
			if len(s.Shadow.NightCompletedSteps) > 0 {
				steps := make(map[string]string, len(s.Shadow.NightCompletedSteps))
				for k, v := range s.Shadow.NightCompletedSteps {
					steps[k] = v
				}
				sh.NightCompletedSteps = steps
			}
			if len(s.Shadow.CustomNightSteps) > 0 {
				sh.CustomNightSteps = cloneCustomNightSteps(s.Shadow.CustomNightSteps)
			}
		}
		if len(s.Shadow.ActiveMyths) > 0 {
			myths := make([]string, len(s.Shadow.ActiveMyths))
			copy(myths, s.Shadow.ActiveMyths)
			sh.ActiveMyths = myths
		}
		if len(s.Shadow.CustomWanderers) > 0 {
			cw := make([]scripts.Role, len(s.Shadow.CustomWanderers))
			copy(cw, s.Shadow.CustomWanderers)
			sh.CustomWanderers = cw
		}
		if len(s.Shadow.EditedBaseRoles) > 0 {
			edited := make(map[string]scripts.Role, len(s.Shadow.EditedBaseRoles))
			for k, v := range s.Shadow.EditedBaseRoles {
				edited[k] = v
			}
			sh.EditedBaseRoles = edited
		}
		if len(s.Shadow.CustomRoleIDs) > 0 {
			customIDs := make([]string, len(s.Shadow.CustomRoleIDs))
			copy(customIDs, s.Shadow.CustomRoleIDs)
			sh.CustomRoleIDs = customIDs
		}
		if s.Shadow.OnTheBlock != nil {
			ob := *s.Shadow.OnTheBlock
			sh.OnTheBlock = &ob
		}
		if s.Shadow.OpenGraveReveal != nil {
			og := *s.Shadow.OpenGraveReveal
			sh.OpenGraveReveal = &og
		}
		cp.Shadow = &sh
	} else {
		cp.Shadow = nil
	}

	return cp
}
