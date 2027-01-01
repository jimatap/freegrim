package room

import (
	"testing"

	"freegrim/backend/internal/scripts"
)

func TestInGameRoleEditCreateRevertAndDelete(t *testing.T) {
	baseScript := scripts.Script{
		ID:   "test_script",
		Name: "Test Script",
		Roles: []scripts.Role{
			{ID: "lamplighter", Name: "Lamplighter", Team: "citizen", Ability: "Original ability", IconKey: "lantern"},
			{ID: "nightmare", Name: "Nightmare", Team: "fiend", Ability: "Kill each night", IconKey: "skull"},
		},
	}
	r := NewRoom(&State{
		Code:       "CR01",
		Name:       "Test Room",
		HostUserID: "st-1",
		HostName:   "Storyteller",
		Script:     baseScript,
		Phase:      "day",
	}, nil)
	st := &Client{ID: "st-1", Name: "Storyteller", IsStoryteller: true}
	player := &Client{ID: "p-1", Name: "Alice", IsStoryteller: false}

	// Non-ST cannot edit roles
	sendAction(r, player, ActionMessage{
		Type: "upsert_game_role",
		Role: &scripts.Role{ID: "lamplighter", Name: "Hacked", Team: "citizen", Ability: "Nope"},
	})
	if r.State.Script.Roles[0].Name != "Lamplighter" {
		t.Fatalf("expected non-ST edit to be ignored")
	}

	// ST edits an existing base role
	sendAction(r, st, ActionMessage{
		Type: "upsert_game_role",
		Role: &scripts.Role{ID: "lamplighter", Name: "Lamplighter", Team: "citizen", Ability: "House-ruled ability", IconKey: "lantern"},
	})
	if r.State.Script.Roles[0].Ability != "House-ruled ability" {
		t.Fatalf("expected updated ability, got %q", r.State.Script.Roles[0].Ability)
	}
	if orig, ok := r.State.EditedBaseRoles["lamplighter"]; !ok || orig.Ability != "Original ability" {
		t.Fatalf("expected original base role snapshot to be preserved, got %+v", r.State.EditedBaseRoles)
	}

	// ST creates a new custom character for this game
	sendAction(r, st, ActionMessage{
		Type: "upsert_game_role",
		Role: &scripts.Role{ID: "custom_watchmaker", Name: "Watchmaker", Team: "citizen", Ability: "Custom power", IconKey: "hourglass"},
	})
	if len(r.State.Script.Roles) != 3 || len(r.State.CustomRoleIDs) != 1 || r.State.CustomRoleIDs[0] != "custom_watchmaker" {
		t.Fatalf("expected custom role to be added, got roles=%d customIDs=%+v", len(r.State.Script.Roles), r.State.CustomRoleIDs)
	}

	// Assign custom role to a player and bluff, then delete it -> refs should be cleared
	r.State.Players = append(r.State.Players, &Player{ID: "p-1", Name: "Alice", RoleID: "custom_watchmaker"})
	r.State.Bluffs = []string{"custom_watchmaker", "lamplighter"}

	sendAction(r, st, ActionMessage{Type: "delete_game_role", RoleID: "custom_watchmaker"})
	if len(r.State.Script.Roles) != 2 || len(r.State.CustomRoleIDs) != 0 {
		t.Fatalf("expected custom role to be deleted")
	}
	if r.State.Players[0].RoleID != "" {
		t.Fatalf("expected player role reference to be cleared, got %q", r.State.Players[0].RoleID)
	}
	if len(r.State.Bluffs) != 1 || r.State.Bluffs[0] != "lamplighter" {
		t.Fatalf("expected deleted custom role to be removed from bluffs, got %+v", r.State.Bluffs)
	}

	// Revert single edited role
	sendAction(r, st, ActionMessage{Type: "revert_game_role", RoleID: "lamplighter"})
	if r.State.Script.Roles[0].Ability != "Original ability" {
		t.Fatalf("expected reverted ability, got %q", r.State.Script.Roles[0].Ability)
	}
	if len(r.State.EditedBaseRoles) != 0 {
		t.Fatalf("expected EditedBaseRoles to be empty after revert")
	}
}
