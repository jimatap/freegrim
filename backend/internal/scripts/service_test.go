package scripts

import (
	"context"
	"testing"
)

func TestUserScriptLifecycle(t *testing.T) {
	svc := NewService(nil)
	ctx := context.Background()

	// Fresh user starts with the default Midnight Vigil starter script.
	list, err := svc.ListForUser(ctx, "user-1")
	if err != nil {
		t.Fatalf("ListForUser failed: %v", err)
	}
	if len(list) != 1 || list[0].Name != "Midnight Vigil" {
		t.Fatalf("expected 1 default Midnight Vigil script, got %+v", list)
	}
	starterID := list[0].ID

	// Deleting Midnight Vigil removes it permanently and does not re-seed on subsequent listings.
	if err := svc.DeleteForUser(ctx, "user-1", starterID); err != nil {
		t.Fatalf("DeleteForUser (starter) failed: %v", err)
	}
	list, err = svc.ListForUser(ctx, "user-1")
	if err != nil {
		t.Fatalf("ListForUser after starter delete failed: %v", err)
	}
	if len(list) != 0 {
		t.Fatalf("expected 0 scripts after deleting Midnight Vigil, got %+v", list)
	}

	raw := []byte(`{
		"id": "my-night",
		"name": "Midnight Test",
		"author": "Tester",
		"difficulty": "Custom",
		"description": "A user-uploaded script.",
		"accentColor": "#8a2323",
		"roles": [
			{"id": "watchman", "name": "Watchman", "team": "citizen", "ability": "Learn something."}
		]
	}`)
	sc, err := ParseScript(raw)
	if err != nil {
		t.Fatalf("ParseScript failed: %v", err)
	}

	saved, err := svc.SaveForUser(ctx, "user-1", sc)
	if err != nil {
		t.Fatalf("SaveForUser failed: %v", err)
	}

	// Visible to user-1, hidden from user-2 (who only sees their own Midnight Vigil starter).
	list, err = svc.ListForUser(ctx, "user-1")
	if err != nil || len(list) != 1 || list[0].Name != "Midnight Test" {
		t.Fatalf("expected 1 saved script for user-1, got %+v (err=%v)", list, err)
	}
	otherList, _ := svc.ListForUser(ctx, "user-2")
	if len(otherList) != 1 || otherList[0].Name != "Midnight Vigil" {
		t.Fatalf("expected only Midnight Vigil starter for user-2, got %+v", otherList)
	}

	got, ok, err := svc.GetForUser(ctx, "user-1", saved.ID)
	if err != nil || !ok || got.Name != "Midnight Test" {
		t.Fatalf("GetForUser failed: ok=%v err=%v", ok, err)
	}

	if err := svc.DeleteForUser(ctx, "user-1", saved.ID); err != nil {
		t.Fatalf("DeleteForUser failed: %v", err)
	}
	list, _ = svc.ListForUser(ctx, "user-1")
	if len(list) != 0 {
		t.Fatalf("expected 0 scripts after delete, got %d", len(list))
	}
}

func TestParseScriptOptionalNightActionsAndStatuses(t *testing.T) {
	raw := []byte(`{
		"id": "structured-test",
		"name": "Structured Night Test",
		"storytellerTitle": "Moderator",
		"statuses": [
			{"label": "Hexed", "iconKey": "flask", "color": "#73449e"}
		],
		"roles": [
			{
				"id": "seer",
				"name": "Crystal Seer",
				"team": "citizen",
				"ability": "Each night, pick 2 players to learn if either is a Fiend.",
				"firstNight": 20,
				"firstNightReminder": "Let them pick 2 players.",
				"firstNightAction": {"kind": "pick_players", "count": 2, "reply": "yes_no"},
				"otherNight": 25,
				"otherNightReminder": "Let them pick 2 players.",
				"otherNightAction": {"kind": "pick_players", "count": 2, "reply": "yes_no"},
				"reminders": ["False Info"],
				"iconKey": "eye"
			},
			{
				"id": "swift_dusk",
				"name": "Swift Dusk",
				"team": "myth",
				"subtype": "variant",
				"ability": "Short day timer.",
				"iconKey": "hourglass"
			}
		]
	}`)

	sc, err := ParseScript(raw)
	if err != nil {
		t.Fatalf("ParseScript failed: %v", err)
	}
	if sc.StorytellerTitle != "Moderator" {
		t.Fatalf("expected storytellerTitle Moderator, got %q", sc.StorytellerTitle)
	}
	if len(sc.Statuses) != 1 || sc.Statuses[0].Label != "Hexed" {
		t.Fatalf("expected 1 custom status Hexed, got %+v", sc.Statuses)
	}
	if sc.Roles[0].FirstNightAction == nil || sc.Roles[0].FirstNightAction.Kind != "pick_players" || sc.Roles[0].FirstNightAction.Count != 2 || sc.Roles[0].FirstNightAction.Reply != "yes_no" {
		t.Fatalf("unexpected firstNightAction: %+v", sc.Roles[0].FirstNightAction)
	}
	if sc.Roles[1].Subtype != "variant" {
		t.Fatalf("expected myth subtype variant, got %q", sc.Roles[1].Subtype)
	}
}
