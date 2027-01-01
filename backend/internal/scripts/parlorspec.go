package scripts

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strings"
)

const (
	ParlorSpecVersion   = "0.3.0"
	ParlorSpecSchemaURI = "https://parlorspec.org/schemas/v0.3/script.schema.json"
)

// ParlorSpecScript represents the ParlorSpec v0.3 wire format.
type ParlorSpecScript struct {
	Schema      string                  `json:"$schema,omitempty"`
	ParlorSpec  string                  `json:"parlorspec"`
	Meta        ParlorSpecMeta          `json:"meta"`
	Rules       *ParlorSpecRules        `json:"rules,omitempty"`
	Roles       []ParlorSpecRole        `json:"roles"`
	Statuses    []ParlorSpecStatus      `json:"statuses,omitempty"`
	Jinxes      []ParlorSpecJinx        `json:"jinxes,omitempty"`
	XGrimCircle *ParlorSpecScriptExtras `json:"x-grimcircle,omitempty"`
}

type ParlorSpecScriptExtras struct {
	AccentColor string `json:"accentColor,omitempty"`
	Difficulty  string `json:"difficulty,omitempty"`
}

type ParlorSpecMeta struct {
	ID               string `json:"id"`
	Name             string `json:"name"`
	Author           string `json:"author,omitempty"`
	Version          string `json:"version,omitempty"`
	Difficulty       string `json:"difficulty,omitempty"`
	Description      string `json:"description,omitempty"`
	StorytellerTitle string `json:"storytellerTitle,omitempty"`
}

type ParlorSpecRules struct {
	VotingRule    string                    `json:"votingRule,omitempty"`
	Distributions map[string]map[string]int `json:"distributions,omitempty"`
	OverflowTeam  string                    `json:"overflowTeam,omitempty"`
}

// ParlorSpecReminder accepts either a plain string shorthand or a v0.3 structured
// { label, description } reminder object.
type ParlorSpecReminder struct {
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
}

func (pr *ParlorSpecReminder) UnmarshalJSON(data []byte) error {
	var s string
	if err := json.Unmarshal(data, &s); err == nil {
		pr.Label = s
		pr.Description = ""
		return nil
	}
	var obj struct {
		Label       string `json:"label"`
		Description string `json:"description,omitempty"`
	}
	if err := json.Unmarshal(data, &obj); err != nil {
		return err
	}
	pr.Label = obj.Label
	pr.Description = obj.Description
	return nil
}

func (pr ParlorSpecReminder) MarshalJSON() ([]byte, error) {
	label := strings.TrimSpace(pr.Label)
	desc := strings.TrimSpace(pr.Description)
	if desc == "" {
		return json.Marshal(label)
	}
	return json.Marshal(struct {
		Label       string `json:"label"`
		Description string `json:"description,omitempty"`
	}{
		Label:       label,
		Description: desc,
	})
}

type ParlorSpecRole struct {
	ID             string                `json:"id"`
	Name           string                `json:"name"`
	Team           string                `json:"team"`
	Subtype        string                `json:"subtype,omitempty"`
	Ability        string                `json:"ability"`
	Setup          bool                  `json:"setup,omitempty"`
	SetupModifiers []SetupModifier       `json:"setupModifiers,omitempty"`
	DisguiseTeams  []string              `json:"disguiseTeams,omitempty"`
	Reminders      []ParlorSpecReminder  `json:"reminders,omitempty"`
	ImageURL       string                `json:"imageUrl,omitempty"`
	Night          *ParlorSpecRoleNight  `json:"night,omitempty"`
	XGrimCircle    *ParlorSpecRoleExtras `json:"x-grimcircle,omitempty"`
	XIconKey       string                `json:"x-iconKey,omitempty"`
}

type ParlorSpecRoleExtras struct {
	IconKey        string                   `json:"iconKey,omitempty"`
	DisguiseTeams  []string                 `json:"disguiseTeams,omitempty"`
	ReminderStyles map[string]ReminderStyle `json:"reminderStyles,omitempty"`
}

type ParlorSpecRoleNight struct {
	First *ParlorSpecNightStep `json:"first,omitempty"`
	Other *ParlorSpecNightStep `json:"other,omitempty"`
}

type ParlorSpecNightStep struct {
	Order    int          `json:"order,omitempty"`
	Reminder string       `json:"reminder,omitempty"`
	Action   *NightAction `json:"action,omitempty"`
}

type ParlorSpecStatus struct {
	ID          string `json:"id"`
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
	Color       string `json:"color,omitempty"`
	Icon        string `json:"icon,omitempty"`
}

type ParlorSpecJinx struct {
	Roles  []string `json:"roles"`
	Reason string   `json:"reason"`
}

var (
	parlorSpecSlugInvalidRe = regexp.MustCompile(`[^a-z0-9]+`)
	parlorSpecRoleSlugRe    = regexp.MustCompile(`[^a-z0-9_-]+`)
	parlorSpecKebabRe       = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)
	parlorSpecSlugRe        = regexp.MustCompile(`^[a-z0-9]+(?:[-_][a-z0-9]+)*$`)
)

func isValidVotingRule(rule string) bool {
	switch rule {
	case "on_the_block", "strict_majority", "half_up", "plurality":
		return true
	default:
		return false
	}
}

func isParlorSpecPayload(trimmed []byte) bool {
	var probe struct {
		ParlorSpec *string          `json:"parlorspec"`
		Meta       *json.RawMessage `json:"meta"`
	}
	if err := json.Unmarshal(trimmed, &probe); err != nil {
		return false
	}
	return probe.ParlorSpec != nil || probe.Meta != nil
}

func parseParlorSpec(trimmed []byte) (Script, error) {
	var ps ParlorSpecScript
	dec := json.NewDecoder(bytes.NewReader(trimmed))
	if err := dec.Decode(&ps); err != nil {
		return Script{}, fmt.Errorf("invalid ParlorSpec JSON: %w", err)
	}
	var trailing any
	if err := dec.Decode(&trailing); err != io.EOF {
		return Script{}, errors.New("invalid ParlorSpec JSON: unexpected trailing data")
	}

	// Also inspect root vendor extension fallback x-accentColor if x-grimcircle is absent.
	var rootExtras struct {
		XAccentColor string `json:"x-accentColor"`
	}
	_ = json.Unmarshal(trimmed, &rootExtras)

	accentColor := rootExtras.XAccentColor
	difficulty := ps.Meta.Difficulty
	if ps.XGrimCircle != nil {
		if strings.TrimSpace(ps.XGrimCircle.AccentColor) != "" {
			accentColor = ps.XGrimCircle.AccentColor
		}
		if strings.TrimSpace(difficulty) == "" && strings.TrimSpace(ps.XGrimCircle.Difficulty) != "" {
			difficulty = ps.XGrimCircle.Difficulty
		}
	}

	votingRule := ""
	var distributions map[string]map[string]int
	overflowTeam := ""
	if ps.Rules != nil {
		if isValidVotingRule(strings.TrimSpace(ps.Rules.VotingRule)) {
			votingRule = strings.TrimSpace(ps.Rules.VotingRule)
		}
		if len(ps.Rules.Distributions) > 0 {
			distributions = ps.Rules.Distributions
		}
		overflowTeam = strings.TrimSpace(ps.Rules.OverflowTeam)
	}

	roles := make([]Role, 0, len(ps.Roles))
	for _, r := range ps.Roles {
		iconKey := ""
		if r.XGrimCircle != nil && strings.TrimSpace(r.XGrimCircle.IconKey) != "" {
			iconKey = strings.TrimSpace(r.XGrimCircle.IconKey)
		} else if strings.TrimSpace(r.XIconKey) != "" {
			iconKey = strings.TrimSpace(r.XIconKey)
		}

		disguiseTeams := r.DisguiseTeams
		if len(disguiseTeams) == 0 && r.XGrimCircle != nil && len(r.XGrimCircle.DisguiseTeams) > 0 {
			disguiseTeams = r.XGrimCircle.DisguiseTeams
		}

		reminders := make([]string, 0, len(r.Reminders))
		var reminderDescs map[string]string
		for _, rem := range r.Reminders {
			label := strings.TrimSpace(rem.Label)
			if label == "" {
				continue
			}
			reminders = append(reminders, label)
			if desc := strings.TrimSpace(rem.Description); desc != "" {
				if reminderDescs == nil {
					reminderDescs = make(map[string]string)
				}
				reminderDescs[label] = desc
			}
		}

		var reminderStyles map[string]ReminderStyle
		if r.XGrimCircle != nil && len(r.XGrimCircle.ReminderStyles) > 0 {
			reminderStyles = make(map[string]ReminderStyle, len(r.XGrimCircle.ReminderStyles))
			for label, st := range r.XGrimCircle.ReminderStyles {
				trimmedLabel := strings.TrimSpace(label)
				icon := strings.TrimSpace(st.IconKey)
				color := strings.TrimSpace(st.Color)
				if trimmedLabel != "" && (icon != "" || color != "") {
					reminderStyles[trimmedLabel] = ReminderStyle{IconKey: icon, Color: color}
				}
			}
			if len(reminderStyles) == 0 {
				reminderStyles = nil
			}
		}

		role := Role{
			ID:                   r.ID,
			Name:                 r.Name,
			Team:                 r.Team,
			Subtype:              r.Subtype,
			Ability:              r.Ability,
			Reminders:            reminders,
			ReminderDescriptions: reminderDescs,
			ReminderStyles:       reminderStyles,
			Setup:                r.Setup,
			SetupModifiers:       r.SetupModifiers,
			DisguiseTeams:        disguiseTeams,
			IconKey:              iconKey,
			ImageURL:             r.ImageURL,
		}
		if r.Night != nil {
			if r.Night.First != nil {
				role.FirstNight = r.Night.First.Order
				role.FirstNightReminder = r.Night.First.Reminder
				role.FirstNightAction = normalizeNightActionFromSpec(r.Night.First.Action)
			}
			if r.Night.Other != nil {
				role.OtherNight = r.Night.Other.Order
				role.OtherNightReminder = r.Night.Other.Reminder
				role.OtherNightAction = normalizeNightActionFromSpec(r.Night.Other.Action)
			}
		}
		roles = append(roles, role)
	}

	var statuses []StatusEffect
	if len(ps.Statuses) > 0 {
		statuses = make([]StatusEffect, 0, len(ps.Statuses))
		for _, st := range ps.Statuses {
			label := strings.TrimSpace(st.Label)
			if label == "" {
				continue
			}
			statuses = append(statuses, StatusEffect{
				Label:       label,
				Description: strings.TrimSpace(st.Description),
				IconKey:     strings.TrimSpace(st.Icon),
				Color:       strings.TrimSpace(st.Color),
			})
		}
	}

	var jinxes []Jinx
	if len(ps.Jinxes) > 0 {
		jinxes = make([]Jinx, 0, len(ps.Jinxes))
		for _, j := range ps.Jinxes {
			if len(j.Roles) != 2 {
				continue
			}
			jinxes = append(jinxes, Jinx{
				Role1:  strings.TrimSpace(j.Roles[0]),
				Role2:  strings.TrimSpace(j.Roles[1]),
				Reason: strings.TrimSpace(j.Reason),
			})
		}
	}

	return Script{
		ID:               ps.Meta.ID,
		Name:             ps.Meta.Name,
		Author:           ps.Meta.Author,
		Difficulty:       difficulty,
		Description:      ps.Meta.Description,
		AccentColor:      accentColor,
		StorytellerTitle: ps.Meta.StorytellerTitle,
		VotingRule:       votingRule,
		Distributions:    distributions,
		OverflowTeam:     overflowTeam,
		Roles:            roles,
		Jinxes:           jinxes,
		Statuses:         statuses,
	}, nil
}

// LEGACY SHIM: parses the pre-ParlorSpec flat GrimCircle script JSON format.
// Safe to delete once all stored user scripts and imported files use ParlorSpec v0.2+.
func parseLegacyScript(trimmed []byte) (Script, error) {
	var sc Script
	dec := json.NewDecoder(bytes.NewReader(trimmed))
	if err := dec.Decode(&sc); err != nil {
		return Script{}, fmt.Errorf("invalid script JSON: %w", err)
	}
	var trailing any
	if err := dec.Decode(&trailing); err != io.EOF {
		return Script{}, errors.New("invalid script JSON: unexpected trailing data")
	}
	return sc, nil
}

// ToParlorSpec converts a GrimCircle Script into a schema-valid ParlorSpec v0.2.0 document.
func ToParlorSpec(sc Script) ParlorSpecScript {
	metaID := toKebabSlug(sc.ID, toKebabSlug(sc.Name, "custom-script"))
	name := strings.TrimSpace(sc.Name)
	if name == "" {
		name = "Untitled Script"
	}

	meta := ParlorSpecMeta{
		ID:               metaID,
		Name:             name,
		Author:           strings.TrimSpace(sc.Author),
		Description:      strings.TrimSpace(sc.Description),
		StorytellerTitle: strings.TrimSpace(sc.StorytellerTitle),
	}

	var scriptExtras *ParlorSpecScriptExtras
	if accent := strings.TrimSpace(sc.AccentColor); accent != "" {
		scriptExtras = &ParlorSpecScriptExtras{AccentColor: accent}
	}

	if diff := strings.TrimSpace(sc.Difficulty); diff != "" {
		lower := strings.ToLower(diff)
		switch lower {
		case "beginner", "intermediate", "advanced", "expert":
			meta.Difficulty = lower
		default:
			if scriptExtras == nil {
				scriptExtras = &ParlorSpecScriptExtras{}
			}
			scriptExtras.Difficulty = diff
		}
	}

	var rules *ParlorSpecRules
	vr := strings.TrimSpace(sc.VotingRule)
	if !isValidVotingRule(vr) {
		vr = ""
	}
	overflow := strings.TrimSpace(sc.OverflowTeam)
	if vr != "" || len(sc.Distributions) > 0 || overflow != "" {
		rules = &ParlorSpecRules{
			VotingRule:    vr,
			Distributions: sc.Distributions,
			OverflowTeam:  overflow,
		}
	}

	roleIDMap := make(map[string]string, len(sc.Roles))
	usedRoleIDs := make(map[string]bool, len(sc.Roles))
	roles := make([]ParlorSpecRole, 0, len(sc.Roles))
	for i, r := range sc.Roles {
		rawID := strings.TrimSpace(r.ID)
		roleID := toIDSlug(rawID, fmt.Sprintf("role_%d", i+1))
		if usedRoleIDs[roleID] {
			roleID = fmt.Sprintf("%s_%d", roleID, i+1)
		}
		usedRoleIDs[roleID] = true
		if rawID != "" {
			roleIDMap[rawID] = roleID
		}

		roleName := strings.TrimSpace(r.Name)
		if roleName == "" {
			roleName = fmt.Sprintf("Role %d", i+1)
		}
		ability := strings.TrimSpace(r.Ability)
		if ability == "" {
			ability = roleName
		}
		team := toIDSlug(r.Team, "citizen")

		reminders := make([]ParlorSpecReminder, 0, len(r.Reminders))
		for _, rem := range r.Reminders {
			if trimmed := strings.TrimSpace(rem); trimmed != "" {
				desc := ""
				if r.ReminderDescriptions != nil {
					desc = strings.TrimSpace(r.ReminderDescriptions[trimmed])
				}
				reminders = append(reminders, ParlorSpecReminder{Label: trimmed, Description: desc})
			}
		}

		var night *ParlorSpecRoleNight
		var first, other *ParlorSpecNightStep
		if r.FirstNight > 0 || strings.TrimSpace(r.FirstNightReminder) != "" || r.FirstNightAction != nil {
			first = &ParlorSpecNightStep{
				Order:    maxInt(r.FirstNight, 0),
				Reminder: strings.TrimSpace(r.FirstNightReminder),
				Action:   normalizeNightActionForSpec(r.FirstNightAction),
			}
		}
		if r.OtherNight > 0 || strings.TrimSpace(r.OtherNightReminder) != "" || r.OtherNightAction != nil {
			other = &ParlorSpecNightStep{
				Order:    maxInt(r.OtherNight, 0),
				Reminder: strings.TrimSpace(r.OtherNightReminder),
				Action:   normalizeNightActionForSpec(r.OtherNightAction),
			}
		}
		if first != nil || other != nil {
			night = &ParlorSpecRoleNight{First: first, Other: other}
		}

		var roleExtras *ParlorSpecRoleExtras
		if iconKey := strings.TrimSpace(r.IconKey); iconKey != "" {
			roleExtras = &ParlorSpecRoleExtras{IconKey: iconKey}
		}
		if len(r.DisguiseTeams) > 0 {
			if roleExtras == nil {
				roleExtras = &ParlorSpecRoleExtras{}
			}
			roleExtras.DisguiseTeams = r.DisguiseTeams
		}
		if len(r.ReminderStyles) > 0 {
			cleanedStyles := make(map[string]ReminderStyle, len(r.ReminderStyles))
			for label, st := range r.ReminderStyles {
				trimmedLabel := strings.TrimSpace(label)
				icon := strings.TrimSpace(st.IconKey)
				color := strings.TrimSpace(st.Color)
				if trimmedLabel != "" && (icon != "" || color != "") {
					cleanedStyles[trimmedLabel] = ReminderStyle{IconKey: icon, Color: color}
				}
			}
			if len(cleanedStyles) > 0 {
				if roleExtras == nil {
					roleExtras = &ParlorSpecRoleExtras{}
				}
				roleExtras.ReminderStyles = cleanedStyles
			}
		}

		subtype := strings.TrimSpace(r.Subtype)
		if subtype != "rule" && subtype != "variant" {
			subtype = ""
		}

		imageURL := strings.TrimSpace(r.ImageURL)
		if !strings.HasPrefix(imageURL, "http://") && !strings.HasPrefix(imageURL, "https://") {
			imageURL = ""
		}

		roles = append(roles, ParlorSpecRole{
			ID:             roleID,
			Name:           roleName,
			Team:           team,
			Subtype:        subtype,
			Ability:        ability,
			Setup:          r.Setup,
			SetupModifiers: r.SetupModifiers,
			Reminders:      reminders,
			ImageURL:       imageURL,
			Night:          night,
			XGrimCircle:    roleExtras,
		})
	}

	var statuses []ParlorSpecStatus
	if len(sc.Statuses) > 0 {
		usedStatusIDs := make(map[string]bool, len(sc.Statuses))
		statuses = make([]ParlorSpecStatus, 0, len(sc.Statuses))
		for i, st := range sc.Statuses {
			label := strings.TrimSpace(st.Label)
			if label == "" {
				continue
			}
			stID := toIDSlug(label, fmt.Sprintf("status_%d", i+1))
			if usedStatusIDs[stID] {
				stID = fmt.Sprintf("%s_%d", stID, i+1)
			}
			usedStatusIDs[stID] = true
			statuses = append(statuses, ParlorSpecStatus{
				ID:          stID,
				Label:       label,
				Description: strings.TrimSpace(st.Description),
				Color:       strings.TrimSpace(st.Color),
				Icon:        strings.TrimSpace(st.IconKey),
			})
		}
	}

	var jinxes []ParlorSpecJinx
	if len(sc.Jinxes) > 0 {
		jinxes = make([]ParlorSpecJinx, 0, len(sc.Jinxes))
		for _, j := range sc.Jinxes {
			r1 := roleIDMap[strings.TrimSpace(j.Role1)]
			r2 := roleIDMap[strings.TrimSpace(j.Role2)]
			reason := strings.TrimSpace(j.Reason)
			if r1 == "" || r2 == "" || r1 == r2 || reason == "" {
				continue
			}
			jinxes = append(jinxes, ParlorSpecJinx{
				Roles:  []string{r1, r2},
				Reason: reason,
			})
		}
	}

	return ParlorSpecScript{
		Schema:      ParlorSpecSchemaURI,
		ParlorSpec:  ParlorSpecVersion,
		Meta:        meta,
		Rules:       rules,
		Roles:       roles,
		Statuses:    statuses,
		Jinxes:      jinxes,
		XGrimCircle: scriptExtras,
	}
}

func normalizeNightActionFromSpec(a *NightAction) *NightAction {
	if a == nil || strings.TrimSpace(a.Kind) == "" {
		return nil
	}
	out := *a
	out.Kind = strings.TrimSpace(out.Kind)
	if out.Kind == "board_peek" {
		out.Kind = "grimoire_peek"
	}
	return &out
}

func normalizeNightActionForSpec(a *NightAction) *NightAction {
	if a == nil || strings.TrimSpace(a.Kind) == "" {
		return nil
	}
	kind := strings.TrimSpace(a.Kind)
	if kind == "grimoire_peek" {
		kind = "board_peek"
	}
	out := &NightAction{
		Kind:   kind,
		Prompt: strings.TrimSpace(a.Prompt),
	}
	switch out.Kind {
	case "pick_players", "pick_roles":
		if a.MinCount != nil || a.MaxCount != nil {
			if a.MinCount != nil {
				v := maxInt(*a.MinCount, 0)
				out.MinCount = &v
			}
			if a.MaxCount != nil {
				v := maxInt(*a.MaxCount, 1)
				out.MaxCount = &v
			}
		} else if a.Count < 1 {
			out.Count = 1
		} else {
			out.Count = a.Count
		}
		switch strings.TrimSpace(a.Reply) {
		case "yes_no", "number", "role", "players":
			out.Reply = strings.TrimSpace(a.Reply)
		}
	case "show_info":
		if a.MinCount != nil || a.MaxCount != nil {
			if a.MinCount != nil {
				v := maxInt(*a.MinCount, 0)
				out.MinCount = &v
			}
			if a.MaxCount != nil {
				v := maxInt(*a.MaxCount, 1)
				out.MaxCount = &v
			}
		} else if a.Count >= 1 {
			out.Count = a.Count
		}
	}
	return out
}

func toKebabSlug(raw, fallback string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	s = parlorSpecSlugInvalidRe.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	if len(s) > 64 {
		s = strings.TrimRight(s[:64], "-")
	}
	if !parlorSpecKebabRe.MatchString(s) {
		return fallback
	}
	return s
}

func toIDSlug(raw, fallback string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	s = strings.ReplaceAll(s, " ", "_")
	s = parlorSpecRoleSlugRe.ReplaceAllString(s, "_")
	s = strings.Trim(s, "-_")
	if len(s) > 64 {
		s = strings.TrimRight(s[:64], "-_")
	}
	if !parlorSpecSlugRe.MatchString(s) {
		return fallback
	}
	return s
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
