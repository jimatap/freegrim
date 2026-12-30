package room

import (
	"testing"

	"freegrim/backend/internal/scripts"
)

func boolPtr(b bool) *bool { return &b }

func makeTestScript(id, name string, roleIDs ...string) scripts.Script {
	roles := make([]scripts.Role, 0, len(roleIDs))
	for i, rid := range roleIDs {
		team := "citizen"
		if i == len(roleIDs)-1 {
			team = "fiend"
		} else if i == len(roleIDs)-2 && len(roleIDs) >= 3 {
			team = "accomplice"
		}
		roles = append(roles, scripts.Role{
			ID:         rid,
			Name:       rid,
			Team:       team,
			FirstNight: i + 1,
			OtherNight: i + 1,
		})
	}
	return scripts.Script{
		ID:    id,
		Name:  name,
		Roles: roles,
	}
}

func TestHearthShadowEnableScriptPrivacyAndDisable(t *testing.T) {
	hearthScript := makeTestScript("hearth_script", "Hearth Script", "empath", "chef", "poisoner", "imp")
	shadowScript := makeTestScript("shadow_script", "Shadow Script", "dreamer", "oracle", "cerenovus", "fang_gu")

	r := NewRoom(&State{
		Code:       "HS01",
		Name:       "Hearth & Shadow Room",
		HostUserID: "st1",
		HostName:   "Host",
		Script:     hearthScript,
		Phase:      "day",
		DayNumber:  1,
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, HasGhostVote: true, Reminders: []ReminderToken{}},
			{ID: "p2", Name: "Bob", Seat: 1, HasGhostVote: true, Reminders: []ReminderToken{}},
		},
	}, nil)
	st := &Client{ID: "st1", Name: "Host", IsStoryteller: true}
	p1 := &Client{ID: "p1", Name: "Alice"}
	p2 := &Client{ID: "p2", Name: "Bob"}

	// Enable Hearth & Shadow mode and load Shadow script.
	sendAction(r, st, ActionMessage{Type: "set_hearth_shadow_mode", Enabled: boolPtr(true)})
	if !r.State.HearthShadowMode || r.State.Shadow == nil {
		t.Fatalf("expected Hearth & Shadow mode to be enabled")
	}
	sendAction(r, st, ActionMessage{Type: "set_script", GameSlot: "shadow", Script: &shadowScript})
	if r.State.Shadow.Script.Name != "Shadow Script" {
		t.Fatalf("expected shadow script to load, got %q", r.State.Shadow.Script.Name)
	}

	// Assign independent roles and reminders in Hearth vs Shadow.
	sendAction(r, st, ActionMessage{Type: "assign_role", TargetID: "p1", RoleID: "empath", GameSlot: "hearth"})
	sendAction(r, st, ActionMessage{Type: "assign_role", TargetID: "p2", RoleID: "imp", GameSlot: "hearth"})
	sendAction(r, st, ActionMessage{Type: "assign_role", TargetID: "p1", RoleID: "dreamer", GameSlot: "shadow"})
	sendAction(r, st, ActionMessage{Type: "assign_role", TargetID: "p2", RoleID: "fang_gu", GameSlot: "shadow"})
	sendAction(r, st, ActionMessage{Type: "add_reminder", TargetID: "p1", Label: "Mad", GameSlot: "shadow"})
	sendAction(r, st, ActionMessage{Type: "update_bluffs", GameSlot: "shadow", Bluffs: []string{"oracle"}})

	// Reveal Hearth Grimoire only: Bob's Hearth role becomes visible to Alice,
	// but Bob's Shadow role, Shadow bluffs, and Shadow reminders MUST stay hidden!
	sendAction(r, st, ActionMessage{Type: "set_grim_revealed", GameSlot: "hearth", Reveal: true})

	aliceView := r.State.ViewFor(p1.ID, false)
	if aliceView.Players[1].RoleID != "imp" {
		t.Fatalf("expected Alice to see Bob's revealed Hearth role, got %q", aliceView.Players[1].RoleID)
	}
	if aliceView.Shadow == nil {
		t.Fatalf("expected Alice view to include Shadow state")
	}
	if aliceView.Shadow.Players["p1"].RoleID != "dreamer" {
		t.Fatalf("expected Alice to see her own Shadow role, got %q", aliceView.Shadow.Players["p1"].RoleID)
	}
	if aliceView.Shadow.Players["p2"].RoleID != "" {
		t.Fatalf("expected Bob's Shadow role to stay hidden when only Hearth Grim is revealed, got %q", aliceView.Shadow.Players["p2"].RoleID)
	}
	if len(aliceView.Shadow.Players["p1"].Reminders) != 0 {
		t.Fatalf("expected Shadow reminders to stay hidden from players")
	}
	if len(aliceView.Shadow.Bluffs) != 0 {
		t.Fatalf("expected Shadow bluffs to stay hidden from players")
	}

	// ST view sees everything in Shadow.
	stView := r.State.ViewFor(st.ID, true)
	if stView.Shadow.Players["p2"].RoleID != "fang_gu" || len(stView.Shadow.Bluffs) != 1 {
		t.Fatalf("expected ST view to see full Shadow state")
	}

	// Test Shadow nomination: Alice is dead in Shadow (with ghost vote), alive in Hearth.
	sendAction(r, st, ActionMessage{Type: "toggle_dead", TargetID: "p1", GameSlot: "shadow"})
	sendAction(r, st, ActionMessage{Type: "start_nomination", NominatorID: "p1", NomineeID: "p2", GameSlot: "shadow"})
	if r.State.Nomination == nil || r.State.Nomination.GameSlot != "shadow" {
		t.Fatalf("expected active Shadow nomination")
	}
	// Turning off Hearth & Shadow while a Shadow nomination is running must be blocked.
	sendAction(r, st, ActionMessage{Type: "set_hearth_shadow_mode", Enabled: boolPtr(false)})
	if !r.State.HearthShadowMode {
		t.Fatalf("expected disabling Hearth & Shadow to be blocked during active Shadow nomination")
	}

	// Alice votes in Shadow and ST locks the vote: Alice loses her Shadow ghost vote, NOT Hearth.
	sendAction(r, p1, ActionMessage{Type: "toggle_hand"})
	sendAction(r, st, ActionMessage{Type: "lock_vote"})
	if r.State.Shadow.Players["p1"].HasGhostVote {
		t.Fatalf("expected Alice's Shadow ghost vote to be spent")
	}
	if !r.State.Players[0].HasGhostVote || r.State.Players[0].IsDead {
		t.Fatalf("expected Alice's Hearth life and ghost vote to remain untouched")
	}
	if len(r.State.Shadow.VoteHistory) != 1 || len(r.State.VoteHistory) != 0 {
		t.Fatalf("expected vote to be logged to Shadow history only, got shadow=%d hearth=%d", len(r.State.Shadow.VoteHistory), len(r.State.VoteHistory))
	}

	// End nomination, then turn off Hearth & Shadow (End & Clear).
	sendAction(r, st, ActionMessage{Type: "end_nomination"})
	sendAction(r, st, ActionMessage{Type: "set_hearth_shadow_mode", Enabled: boolPtr(false)})
	if r.State.HearthShadowMode || r.State.Shadow != nil {
		t.Fatalf("expected Hearth & Shadow mode to disable and clear Shadow state cleanly")
	}
	// Hearth state remains intact.
	if r.State.Players[0].RoleID != "empath" || r.State.Players[1].RoleID != "imp" {
		t.Fatalf("expected Hearth roles to remain intact after disabling Hearth & Shadow")
	}
	_ = p2
}

func TestDealRandomRolesSixteenPlayersIncludesWanderer(t *testing.T) {
	roles := []scripts.Role{
		{ID: "c1", Name: "C1", Team: "citizen"},
		{ID: "c2", Name: "C2", Team: "citizen"},
		{ID: "c3", Name: "C3", Team: "citizen"},
		{ID: "c4", Name: "C4", Team: "citizen"},
		{ID: "c5", Name: "C5", Team: "citizen"},
		{ID: "c6", Name: "C6", Team: "citizen"},
		{ID: "c7", Name: "C7", Team: "citizen"},
		{ID: "c8", Name: "C8", Team: "citizen"},
		{ID: "c9", Name: "C9", Team: "citizen"},
		{ID: "s1", Name: "S1", Team: "stranger"},
		{ID: "s2", Name: "S2", Team: "stranger"},
		{ID: "a1", Name: "A1", Team: "accomplice"},
		{ID: "a2", Name: "A2", Team: "accomplice"},
		{ID: "a3", Name: "A3", Team: "accomplice"},
		{ID: "f1", Name: "F1", Team: "fiend"},
	}
	players := make([]*Player, 16)
	for i := 0; i < 16; i++ {
		players[i] = &Player{
			ID:           "p" + string(rune('a'+i)),
			Name:         "Player",
			Seat:         i,
			HasGhostVote: true,
			Reminders:    []ReminderToken{},
		}
	}
	r := NewRoom(&State{
		Code:       "W16",
		HostUserID: "st1",
		HostName:   "Host",
		Script:     scripts.Script{ID: "sc", Name: "Core15", Roles: roles},
		Phase:      "day",
		DayNumber:  1,
		Players:    players,
	}, nil)
	st := &Client{ID: "st1", Name: "Host", IsStoryteller: true}

	sendAction(r, st, ActionMessage{Type: "deal_random_roles"})

	wanderers := 0
	for _, p := range r.State.Players {
		role, ok := r.findAnyRoleLocked(p.RoleID)
		if !ok {
			t.Fatalf("dealt unknown role %q", p.RoleID)
		}
		if role.Team == "wanderer" {
			wanderers++
			if !p.RoleRevealed {
				t.Fatalf("expected Wanderer %q to be publicly revealed", p.RoleID)
			}
			if p.Alignment != "good" && p.Alignment != "evil" {
				t.Fatalf("expected Wanderer alignment to be good or evil, got %q", p.Alignment)
			}
		}
	}
	if wanderers != 1 {
		t.Fatalf("expected exactly 1 Wanderer for a 16-player random deal, got %d", wanderers)
	}
}
