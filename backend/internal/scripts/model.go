package scripts

import "strings"

// NightAction describes an optional, game-agnostic guided prompt for the Storyteller's night sheet.
type NightAction struct {
	Kind     string `json:"kind"`               // "pick_players" | "pick_roles" | "show_number" | "yes_no" | "show_info" | "grimoire_peek"
	Count    int    `json:"count,omitempty"`    // optional exact target count (mutually exclusive with minCount/maxCount)
	MinCount *int   `json:"minCount,omitempty"` // optional minimum target count (ParlorSpec v0.3)
	MaxCount *int   `json:"maxCount,omitempty"` // optional maximum target count (ParlorSpec v0.3)
	Prompt   string `json:"prompt,omitempty"`   // optional short label shown to the Storyteller
	Reply    string `json:"reply,omitempty"`    // optional quick-reply helper: "yes_no" | "number" | "role" | "players"
}

// SetupModifier describes a machine-readable ParlorSpec v0.3 setup composition adjustment.
type SetupModifier struct {
	Kind     string `json:"kind"`               // "team_delta"
	Team     string `json:"team"`               // target team id
	Replaces string `json:"replaces,omitempty"` // optional replaced team id
	Delta    *int   `json:"delta,omitempty"`    // fixed non-zero delta (mutually exclusive with Choices)
	Choices  []int  `json:"choices,omitempty"`  // choice deltas (mutually exclusive with Delta)
}

// StatusEffect defines an optional script-level status token shown in the Status tab of the reminder picker.
type StatusEffect struct {
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
	IconKey     string `json:"iconKey,omitempty"`
	Color       string `json:"color,omitempty"`
}

type ReminderStyle struct {
	IconKey string `json:"iconKey,omitempty"`
	Color   string `json:"color,omitempty"`
}

type Role struct {
	ID                   string                   `json:"id"`
	Name                 string                   `json:"name"`
	Team                 string                   `json:"team"`              // citizen | stranger | accomplice | fiend | wanderer | myth
	Subtype              string                   `json:"subtype,omitempty"` // for myth roles: "rule" | "variant"
	Ability              string                   `json:"ability"`
	FirstNight           int                      `json:"firstNight"`
	FirstNightReminder   string                   `json:"firstNightReminder"`
	FirstNightAction     *NightAction             `json:"firstNightAction,omitempty"`
	OtherNight           int                      `json:"otherNight"`
	OtherNightReminder   string                   `json:"otherNightReminder"`
	OtherNightAction     *NightAction             `json:"otherNightAction,omitempty"`
	Reminders            []string                 `json:"reminders"`
	ReminderDescriptions map[string]string        `json:"reminderDescriptions,omitempty"`
	ReminderStyles       map[string]ReminderStyle `json:"reminderStyles,omitempty"`
	Setup                bool                     `json:"setup"`
	SetupModifiers       []SetupModifier          `json:"setupModifiers,omitempty"`
	DisguiseTeams        []string                 `json:"disguiseTeams,omitempty"`
	IconKey              string                   `json:"iconKey"`
	ImageURL             string                   `json:"imageUrl,omitempty"`
}

// EffectiveDisguiseTeams returns the teams a role believes it belongs to when dealt
// (e.g., Drunk -> ["citizen"], Lunatic -> ["fiend"], Marionette -> ["citizen", "stranger"]).
// Uses explicit ParlorSpec DisguiseTeams first, falling back to ability-text heuristics
// so imported scripts that omit disguiseTeams still protect players from spoilers.
func EffectiveDisguiseTeams(r Role) []string {
	if len(r.DisguiseTeams) > 0 {
		out := make([]string, 0, len(r.DisguiseTeams))
		seen := make(map[string]bool, len(r.DisguiseTeams))
		for _, t := range r.DisguiseTeams {
			norm := strings.ToLower(strings.TrimSpace(t))
			switch norm {
			case "townsfolk":
				norm = "citizen"
			case "outsider":
				norm = "stranger"
			case "minion":
				norm = "accomplice"
			case "demon":
				norm = "fiend"
			}
			if (norm == "citizen" || norm == "stranger" || norm == "accomplice" || norm == "fiend") && !seen[norm] {
				seen[norm] = true
				out = append(out, norm)
			}
		}
		if len(out) > 0 {
			return out
		}
	}

	ability := strings.ToLower(r.Ability)
	if strings.Contains(ability, "believe you are a good") ||
		strings.Contains(ability, "think you are a good") ||
		strings.Contains(ability, "believes they are a good") {
		return []string{"citizen", "stranger"}
	}
	if strings.Contains(ability, "believe you are a citizen") ||
		strings.Contains(ability, "think you are a townsfolk") ||
		strings.Contains(ability, "believe you are a townsfolk") ||
		strings.Contains(ability, "believes they are a citizen") ||
		strings.Contains(ability, "do not know you are the drunk") ||
		strings.Contains(ability, "don't know you are the drunk") {
		return []string{"citizen"}
	}
	if strings.Contains(ability, "believe you are a fiend") ||
		strings.Contains(ability, "think you are a demon") ||
		strings.Contains(ability, "believe you are a demon") ||
		strings.Contains(ability, "believes they are a fiend") {
		return []string{"fiend"}
	}
	if strings.Contains(ability, "believe you are a stranger") ||
		strings.Contains(ability, "think you are an outsider") {
		return []string{"stranger"}
	}
	return nil
}

type Jinx struct {
	Role1  string `json:"role1"`
	Role2  string `json:"role2"`
	Reason string `json:"reason"`
}

type Script struct {
	ID               string         `json:"id"`
	Name             string         `json:"name"`
	Author           string         `json:"author"`
	Difficulty       string         `json:"difficulty"`
	Description      string         `json:"description"`
	AccentColor      string         `json:"accentColor"`
	StorytellerTitle string         `json:"storytellerTitle,omitempty"`
	VotingRule       string                    `json:"votingRule,omitempty"` // on_the_block | strict_majority | half_up | plurality
	Distributions    map[string]map[string]int `json:"distributions,omitempty"`
	OverflowTeam     string                    `json:"overflowTeam,omitempty"`
	Roles            []Role                    `json:"roles"`
	Jinxes           []Jinx         `json:"jinxes,omitempty"`
	Statuses         []StatusEffect `json:"statuses,omitempty"`
}

type Summary struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Author      string `json:"author"`
	Difficulty  string `json:"difficulty"`
	Description string `json:"description"`
	AccentColor string `json:"accentColor"`
	RoleCount   int    `json:"roleCount"`
}
