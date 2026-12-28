package scripts

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestParseScriptParlorSpecV02(t *testing.T) {
	raw := []byte(`{
		"$schema": "https://parlorspec.org/schemas/v0.2/script.schema.json",
		"parlorspec": "0.2.0",
		"meta": {
			"id": "midnight-manor",
			"name": "Midnight Manor",
			"author": "GrimCircle",
			"difficulty": "advanced",
			"description": "A gothic parlor mystery.",
			"storytellerTitle": "Narrator"
		},
		"rules": {
			"votingRule": "on_the_block"
		},
		"statuses": [
			{ "id": "poisoned", "label": "Poisoned", "icon": "flask", "color": "#2c7a5b" }
		],
		"roles": [
			{
				"id": "dreamer",
				"name": "Dreamer",
				"team": "citizen",
				"ability": "Each night, pick a player to learn two roles.",
				"setup": false,
				"reminders": ["Seen"],
				"night": {
					"first": {
						"order": 42,
						"reminder": "Let Dreamer pick 1 player.",
						"action": { "kind": "pick_players", "count": 1, "reply": "role", "prompt": "Pick 1 player" }
					},
					"other": {
						"order": 57,
						"reminder": "Let Dreamer pick 1 player.",
						"action": { "kind": "pick_players", "count": 1, "reply": "role", "prompt": "Pick 1 player" }
					}
				},
				"x-grimcircle": { "iconKey": "moon" }
			},
			{
				"id": "imp",
				"name": "Imp",
				"team": "fiend",
				"ability": "Each night*, choose a player: they die.",
				"night": {
					"other": {
						"order": 24,
						"reminder": "Choose a target.",
						"action": { "kind": "pick_players", "count": 1, "prompt": "Pick 1 player" }
					}
				},
				"x-iconKey": "flame"
			}
		],
		"jinxes": [
			{ "roles": ["dreamer", "imp"], "reason": "Clarifies Dreamer interaction with Imp." }
		],
		"x-grimcircle": { "accentColor": "#9a5b2c" }
	}`)

	sc, err := ParseScript(raw)
	if err != nil {
		t.Fatalf("ParseScript failed on ParlorSpec v0.2: %v", err)
	}
	if sc.ID != "midnight-manor" || sc.Name != "Midnight Manor" || sc.Author != "GrimCircle" {
		t.Fatalf("unexpected script metadata: %+v", sc)
	}
	if sc.Difficulty != "advanced" || sc.StorytellerTitle != "Narrator" || sc.AccentColor != "#9a5b2c" {
		t.Fatalf("unexpected script extras: %+v", sc)
	}
	if sc.VotingRule != "on_the_block" {
		t.Fatalf("expected votingRule=on_the_block, got %q", sc.VotingRule)
	}
	if len(sc.Roles) != 2 {
		t.Fatalf("expected 2 roles, got %d", len(sc.Roles))
	}
	if sc.Roles[0].FirstNight != 42 || sc.Roles[0].OtherNight != 57 || sc.Roles[0].IconKey != "moon" {
		t.Fatalf("unexpected role[0]: %+v", sc.Roles[0])
	}
	if sc.Roles[0].FirstNightAction == nil || sc.Roles[0].FirstNightAction.Kind != "pick_players" || sc.Roles[0].FirstNightAction.Reply != "role" {
		t.Fatalf("unexpected role[0].FirstNightAction: %+v", sc.Roles[0].FirstNightAction)
	}
	if sc.Roles[1].IconKey != "flame" {
		t.Fatalf("expected x-iconKey fallback to flame, got %q", sc.Roles[1].IconKey)
	}
	if len(sc.Statuses) != 1 || sc.Statuses[0].Label != "Poisoned" || sc.Statuses[0].IconKey != "flask" {
		t.Fatalf("unexpected statuses: %+v", sc.Statuses)
	}
	if len(sc.Jinxes) != 1 || sc.Jinxes[0].Role1 != "dreamer" || sc.Jinxes[0].Role2 != "imp" {
		t.Fatalf("unexpected jinxes: %+v", sc.Jinxes)
	}
}

func TestBuiltInParlorSpecScriptsAndLegacyShimRoundTrip(t *testing.T) {
	// 1. Verify all built-in scripts in /scripts parse cleanly as native ParlorSpec v0.2.
	for _, name := range []string{"cults_and_nightshade.json", "darkness_brewing.json", "ill_moon_rising.json"} {
		scriptPath := filepath.Join("..", "..", "..", "scripts", name)
		raw, err := os.ReadFile(scriptPath)
		if err != nil {
			t.Fatalf("read %s: %v", name, err)
		}
		if !isParlorSpecPayload(raw) {
			t.Fatalf("expected %s to be native ParlorSpec v0.2", name)
		}
		sc, err := ParseScript(raw)
		if err != nil {
			t.Fatalf("ParseScript failed on %s: %v", name, err)
		}
		if sc.VotingRule != "on_the_block" {
			t.Fatalf("%s: expected votingRule=on_the_block, got %q", name, sc.VotingRule)
		}
	}

	// 2. Verify legacy flat GrimCircle JSON still parses via the removable shim and round-trips to ParlorSpec v0.2.
	legacyRaw := []byte(`{
		"id": "legacy_fixture",
		"name": "Legacy Fixture",
		"author": "GrimCircle",
		"difficulty": "Advanced",
		"description": "Pre-ParlorSpec flat format.",
		"accentColor": "#9a5b2c",
		"roles": [
			{
				"id": "spy",
				"name": "Spy",
				"team": "accomplice",
				"ability": "Each night, you see the board.",
				"firstNight": 30,
				"firstNightReminder": "Show the board.",
				"firstNightAction": { "kind": "grimoire_peek", "prompt": "Show board" },
				"otherNight": 40,
				"otherNightReminder": "Show the board.",
				"otherNightAction": { "kind": "grimoire_peek", "prompt": "Show board" },
				"reminders": [],
				"setup": false,
				"iconKey": "eye"
			}
		]
	}`)

	legacy, err := ParseScript(legacyRaw)
	if err != nil {
		t.Fatalf("legacy shim failed: %v", err)
	}
	legacy.VotingRule = "on_the_block"

	ps := ToParlorSpec(legacy)
	if ps.Roles[0].Night == nil || ps.Roles[0].Night.First == nil || ps.Roles[0].Night.First.Action == nil || ps.Roles[0].Night.First.Action.Kind != "board_peek" {
		t.Fatalf("expected grimoire_peek to export as board_peek, got %+v", ps.Roles[0].Night)
	}
	encoded, err := json.Marshal(ps)
	if err != nil {
		t.Fatalf("marshal ParlorSpec: %v", err)
	}

	roundTripped, err := ParseScript(encoded)
	if err != nil {
		t.Fatalf("ParseScript failed on ToParlorSpec output: %v", err)
	}
	if roundTripped.Name != legacy.Name || len(roundTripped.Roles) != len(legacy.Roles) {
		t.Fatalf("round-trip mismatch: got %q (%d roles), want %q (%d roles)",
			roundTripped.Name, len(roundTripped.Roles), legacy.Name, len(legacy.Roles))
	}
	if roundTripped.Roles[0].FirstNightAction == nil || roundTripped.Roles[0].FirstNightAction.Kind != "grimoire_peek" {
		t.Fatalf("expected board_peek to import back as grimoire_peek, got %+v", roundTripped.Roles[0].FirstNightAction)
	}
	if roundTripped.VotingRule != "on_the_block" {
		t.Fatalf("expected votingRule to round-trip, got %q", roundTripped.VotingRule)
	}
	if roundTripped.AccentColor != legacy.AccentColor {
		t.Fatalf("expected accentColor %q, got %q", legacy.AccentColor, roundTripped.AccentColor)
	}
}
