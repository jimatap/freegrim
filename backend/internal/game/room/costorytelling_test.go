package room

import (
	"testing"

	"freegrim/backend/internal/scripts"
)

func TestFourStorytellersLimitAndRemoval(t *testing.T) {
	r := NewRoom(&State{
		Code:              "FOURST",
		HostUserID:        "st1",
		HostName:          "HostST",
		CoHostInviteToken: "invite-4st",
		Phase:             "day",
		DayNumber:         1,
		Script:            scripts.Script{ID: "test", Name: "Test"},
		Spectators: []*Spectator{
			{ID: "co1", Name: "CoOne", Connected: true},
			{ID: "co2", Name: "CoTwo", Connected: true},
			{ID: "co3", Name: "CoThree", Connected: true},
			{ID: "co4", Name: "CoFour", Connected: true},
		},
	}, nil)

	host := &Client{ID: "st1", Name: "HostST", IsStoryteller: true, Send: make(chan []byte, 4)}
	c1 := &Client{ID: "co1", Name: "CoOne", IsSpectator: true, Send: make(chan []byte, 4)}
	c2 := &Client{ID: "co2", Name: "CoTwo", IsSpectator: true, Send: make(chan []byte, 4)}
	c3 := &Client{ID: "co3", Name: "CoThree", IsSpectator: true, Send: make(chan []byte, 4)}
	c4 := &Client{ID: "co4", Name: "CoFour", IsSpectator: true, Send: make(chan []byte, 4)}
	r.clients[host] = true
	r.clients[c1] = true
	r.clients[c2] = true
	r.clients[c3] = true
	r.clients[c4] = true

	// Promote 3 co-storytellers (4 STs total).
	sendAction(r, host, ActionMessage{Type: "promote_co_storyteller", TargetID: "co1"})
	sendAction(r, host, ActionMessage{Type: "promote_co_storyteller", TargetID: "co2"})
	sendAction(r, host, ActionMessage{Type: "promote_co_storyteller", TargetID: "co3"})

	if len(r.State.CoHosts) != 3 {
		t.Fatalf("expected 3 co-hosts (4 STs total), got %d", len(r.State.CoHosts))
	}
	if !c1.IsStoryteller || !c2.IsStoryteller || !c3.IsStoryteller {
		t.Fatalf("expected all 3 promoted co-hosts to be live Storytellers")
	}

	// 4th co-host (5th ST) must be rejected via both promote and invite link.
	sendAction(r, host, ActionMessage{Type: "promote_co_storyteller", TargetID: "co4"})
	if len(r.State.CoHosts) != 3 || r.IsCoHost("co4") {
		t.Fatalf("expected 5th Storyteller promotion to be blocked")
	}
	if r.AcceptCoHostInvite("co4", "CoFour", "", "", "", "invite-4st") {
		t.Fatalf("expected 5th Storyteller invite token to be rejected when 4 STs are present")
	}

	// Co-ST 2 steps down themselves without targetId.
	sendAction(r, c2, ActionMessage{Type: "remove_co_storyteller"})
	if len(r.State.CoHosts) != 2 || r.IsCoHost("co2") {
		t.Fatalf("expected co2 to step down, remaining=%+v", r.State.CoHosts)
	}
	if c2.IsStoryteller || !c2.IsSpectator {
		t.Fatalf("expected co2 to become Spectator after stepping down")
	}

	// Primary host removes a specific co-ST by targetId.
	sendAction(r, host, ActionMessage{Type: "remove_co_storyteller", TargetID: "co3"})
	if len(r.State.CoHosts) != 1 || r.State.CoHosts[0].ID != "co1" {
		t.Fatalf("expected only co1 remaining, got %+v", r.State.CoHosts)
	}

	// Now a new co-ST can join via invite token since slots opened up.
	if !r.AcceptCoHostInvite("co4", "CoFour", "", "", "", "invite-4st") {
		t.Fatalf("expected co4 invite to succeed once a slot opened")
	}
	if len(r.State.CoHosts) != 2 || !r.IsCoHost("co4") {
		t.Fatalf("expected co4 added as co-host")
	}
}

func TestSanctumVoiceStealthAndGrimAccess(t *testing.T) {
	r := NewRoom(&State{
		Code:       "SANC01",
		HostUserID: "st1",
		HostName:   "HostST",
		CoHosts:    []*CoStoryteller{{ID: "st2", Name: "CoST", Connected: true}},
		Phase:      "day",
		DayNumber:  1,
		Script:     scripts.Script{ID: "test", Name: "Test"},
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, Connected: true},
			{ID: "p2", Name: "Bob", Seat: 1, Connected: true},
		},
		Spectators: []*Spectator{
			{ID: "specGrim", Name: "GrimSpec", Connected: true, GrimApproved: true},
			{ID: "specPlain", Name: "PlainSpec", Connected: true, GrimApproved: false},
		},
	}, nil)

	st1 := &Client{ID: "st1", Name: "HostST", IsStoryteller: true}
	st2 := &Client{ID: "st2", Name: "CoST", IsStoryteller: true}
	p1 := &Client{ID: "p1", Name: "Alice"}
	p2 := &Client{ID: "p2", Name: "Bob"}
	r.clients[st1] = true
	r.clients[st2] = true
	r.clients[p1] = true
	r.clients[p2] = true

	// Day: STs and Grimoire-approved spectator can enter Sanctum; uninvited players and plain spectators cannot.
	if !r.CheckVoiceAccess("st1", "sanctum").CanJoinSubroom {
		t.Fatalf("expected st1 allowed in sanctum during day")
	}
	if !r.CheckVoiceAccess("st2", "sanctum").CanJoinSubroom {
		t.Fatalf("expected st2 allowed in sanctum during day")
	}
	if !r.CheckVoiceAccess("specGrim", "sanctum").CanJoinSubroom {
		t.Fatalf("expected grim-approved spectator allowed in sanctum")
	}
	if r.CheckVoiceAccess("specPlain", "sanctum").CanJoinSubroom {
		t.Fatalf("expected unapproved spectator blocked from sanctum")
	}
	if r.CheckVoiceAccess("p1", "sanctum").CanJoinSubroom {
		t.Fatalf("expected uninvited player blocked from sanctum during day")
	}

	// ST1 and ST2 enter Sanctum during day, then ST1 discreetly invites Alice (p1) into Sanctum.
	sendAction(r, st1, ActionMessage{Type: "set_voice_room", RoomID: "sanctum"})
	sendAction(r, st2, ActionMessage{Type: "set_voice_room", RoomID: "sanctum"})
	sendAction(r, st1, ActionMessage{Type: "invite_voice_room", TargetID: "p1", RoomID: "sanctum"})
	if !r.CheckVoiceAccess("p1", "sanctum").CanJoinSubroom {
		t.Fatalf("expected invited player p1 allowed into sanctum")
	}
	sendAction(r, p1, ActionMessage{Type: "set_voice_room", RoomID: "sanctum"})

	// Town (Bob / p2) must NOT see Sanctum occupancy in VoicePresence (stealth!).
	bobView := r.State.ViewFor("p2", false)
	if bobView.VoicePresence["st1"] == "sanctum" || bobView.VoicePresence["p1"] == "sanctum" {
		t.Fatalf("expected sanctum occupancy hidden from town, got %+v", bobView.VoicePresence)
	}
	// Storytellers and Grim-approved spectators DO see Sanctum occupancy.
	stView := r.State.ViewFor("st2", true)
	if stView.VoicePresence["st1"] != "sanctum" || stView.VoicePresence["p1"] != "sanctum" {
		t.Fatalf("expected ST to see sanctum occupancy, got %+v", stView.VoicePresence)
	}

	// Switching to Night keeps STs in Sanctum, while returning non-ST players to town-square.
	sendAction(r, st1, ActionMessage{Type: "set_phase", Phase: "night"})
	if r.State.VoicePresence["st1"] != "sanctum" || r.State.VoicePresence["st2"] != "sanctum" {
		t.Fatalf("expected STs to remain in sanctum when switching to night, got %+v", r.State.VoicePresence)
	}
	if r.State.VoicePresence["p1"] != "town-square" {
		t.Fatalf("expected player returned to town-square at night transition, got %+v", r.State.VoicePresence)
	}

	// At Night, STs can still pull a player discreetly into Sanctum.
	sendAction(r, st1, ActionMessage{Type: "invite_voice_room", TargetID: "p2", RoomID: "sanctum"})
	if !r.CheckVoiceAccess("p2", "sanctum").CanJoinSubroom {
		t.Fatalf("expected p2 allowed into sanctum at night after ST invite")
	}
}

func TestStorytellerBroadcastAndIndividualWhispers(t *testing.T) {
	r := NewRoom(&State{
		Code:       "WHSP01",
		HostUserID: "st1",
		HostName:   "HostST",
		CoHosts: []*CoStoryteller{
			{ID: "st2", Name: "CoTwo", Connected: true},
			{ID: "st3", Name: "CoThree", Connected: true},
		},
		Phase:     "day",
		DayNumber: 1,
		Script:    scripts.Script{ID: "test", Name: "Test"},
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, Connected: true},
		},
	}, nil)

	st1 := &Client{ID: "st1", Name: "HostST", IsStoryteller: true}
	st2 := &Client{ID: "st2", Name: "CoTwo", IsStoryteller: true}
	st3 := &Client{ID: "st3", Name: "CoThree", IsStoryteller: true}
	p1 := &Client{ID: "p1", Name: "Alice"}
	r.clients[st1] = true
	r.clients[st2] = true
	r.clients[st3] = true
	r.clients[p1] = true

	// Alice broadcasts a message to all Storytellers.
	sendAction(r, p1, ActionMessage{
		Type:      "send_whisper",
		TargetIDs: []string{"storytellers"},
		Body:      "Rules question for any ST",
	})
	if len(r.State.Whispers) != 1 || r.State.Whispers[0].ThreadKey != "st:p1" {
		t.Fatalf("expected broadcast thread st:p1, got %+v", r.State.Whispers)
	}

	// Co-ST 3 replies in the shared broadcast thread.
	sendAction(r, st3, ActionMessage{
		Type:      "send_whisper",
		TargetIDs: []string{"storytellers", "p1"},
		Body:      "CoThree answering here!",
	})
	if len(r.State.Whispers) != 2 || r.State.Whispers[1].ThreadKey != "st:p1" {
		t.Fatalf("expected ST reply in thread st:p1, got %+v", r.State.Whispers)
	}

	// Alice sees both messages in her view.
	p1View := r.State.ViewFor("p1", false)
	if len(p1View.Whispers) != 2 {
		t.Fatalf("expected Alice to see both broadcast messages, got %d", len(p1View.Whispers))
	}

	// Alice can also individually DM Co-ST 2.
	sendAction(r, p1, ActionMessage{
		Type:      "send_whisper",
		TargetIDs: []string{"st2"},
		Body:      "Hey CoTwo individually",
	})
	if len(r.State.Whispers) != 3 || r.State.Whispers[2].ThreadKey != "p1,st2" {
		t.Fatalf("expected individual DM thread p1,st2, got %+v", r.State.Whispers)
	}
}

func TestSharedNightOrderStepsAndNoticeMetadata(t *testing.T) {
	r := NewRoom(&State{
		Code:       "NGHT01",
		HostUserID: "st1",
		HostName:   "HostST",
		CoHosts:    []*CoStoryteller{{ID: "st2", Name: "CoTwo", Connected: true}},
		Phase:      "night",
		DayNumber:  1,
		Script:     scripts.Script{ID: "test", Name: "Test"},
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, RoleID: "chef", Connected: true},
		},
	}, nil)

	st1 := &Client{ID: "st1", Name: "HostST", IsStoryteller: true}
	st2 := &Client{ID: "st2", Name: "CoTwo", IsStoryteller: true}
	p1 := &Client{ID: "p1", Name: "Alice"}
	r.clients[st1] = true
	r.clients[st2] = true
	r.clients[p1] = true

	// ST1 sends a prompt with roleId and marks step completed.
	sendAction(r, st1, ActionMessage{
		Type:       "send_player_notice",
		TargetID:   "p1",
		RoleID:     "chef",
		Title:      "Chef · Night 1",
		Body:       "Pick yes or no",
		PromptKind: "yes_no",
	})
	done := true
	sendAction(r, st1, ActionMessage{
		Type:      "toggle_night_step_completed",
		RoleID:    "chef",
		Night:     1,
		Completed: &done,
	})

	// Co-ST 2 sees sentBy metadata and synced completion step.
	st2View := r.State.ViewFor("st2", true)
	if len(st2View.Notices) != 1 || st2View.Notices[0].SentByID != "st1" || st2View.Notices[0].RoleID != "chef" {
		t.Fatalf("expected notice metadata visible to co-ST, got %+v", st2View.Notices)
	}
	if st2View.NightCompletedSteps["1:chef"] == "" {
		t.Fatalf("expected synced night step completion for co-ST, got %+v", st2View.NightCompletedSteps)
	}

	// Regular player does NOT see NightCompletedSteps.
	p1View := r.State.ViewFor("p1", false)
	if len(p1View.NightCompletedSteps) != 0 {
		t.Fatalf("expected nightCompletedSteps hidden from player, got %+v", p1View.NightCompletedSteps)
	}

	// Alice replies; both STs see the reply.
	sendAction(r, p1, ActionMessage{
		Type:     "respond_player_notice",
		NoticeID: r.State.Notices[0].ID,
		Choice:   "Yes",
	})
	st2After := r.State.ViewFor("st2", true)
	if st2After.Notices[0].Response == nil || st2After.Notices[0].Response.Choice != "Yes" {
		t.Fatalf("expected Alice's response visible to co-ST, got %+v", st2After.Notices[0].Response)
	}
}

func TestCustomNightStepsSyncPrivacyAndDawnPruning(t *testing.T) {
	r := NewRoom(&State{
		Code:       "CNIGHT",
		HostUserID: "st1",
		HostName:   "Primary",
		CoHosts:    []*CoStoryteller{{ID: "st2", Name: "CoST"}},
		Phase:      "night",
		DayNumber:  2,
		Players: []*Player{
			{ID: "p1", Name: "Elena", Seat: 0, RoleID: "soldier"},
		},
	}, nil)
	st1 := &Client{ID: "st1", Name: "Primary", IsStoryteller: true, Send: make(chan []byte, 16)}
	p1 := &Client{ID: "p1", Name: "Elena", Send: make(chan []byte, 16)}

	// Non-ST cannot add custom night steps.
	sendAction(r, p1, ActionMessage{
		Type: "upsert_custom_night_step",
		CustomNightStep: &CustomNightStep{
			Title:    "Sneaky",
			Schedule: "tonight",
		},
	})
	if len(r.State.CustomNightSteps) != 0 {
		t.Fatalf("expected player upsert_custom_night_step to be ignored")
	}

	// ST adds a one-shot tonight step and a recurring other-night step.
	sendAction(r, st1, ActionMessage{
		Type: "upsert_custom_night_step",
		CustomNightStep: &CustomNightStep{
			ID:             "c1",
			Title:          "Role Change",
			SourceRoleID:   "soldier",
			TargetPlayerID: "p1",
			Schedule:       "tonight",
			Order:          3.5,
			ActionKind:     "show_info",
			Message:        "You are now the Imp.",
			AttachRoleIDs:  []string{"imp"},
		},
	})
	sendAction(r, st1, ActionMessage{
		Type: "upsert_custom_night_step",
		CustomNightStep: &CustomNightStep{
			ID:             "c2",
			Title:          "Relic Vision",
			TargetPlayerID: "p1",
			Schedule:       "other",
			Order:          6.5,
			ActionKind:     "pick_players",
			ActionCount:    1,
			Message:        "Choose a player.",
		},
	})

	// Co-ST sees both; regular player sees neither.
	if got := len(r.State.ViewFor("st2", true).CustomNightSteps); got != 2 {
		t.Fatalf("expected co-ST to see 2 custom night steps, got %d", got)
	}
	if got := len(r.State.ViewFor("p1", false).CustomNightSteps); got != 0 {
		t.Fatalf("expected custom night steps hidden from player, got %d", got)
	}

	// Reorder c2.
	newOrder := 2.5
	sendAction(r, st1, ActionMessage{
		Type:      "reorder_custom_night_step",
		StepID:    "c2",
		StepOrder: &newOrder,
	})
	if r.State.CustomNightSteps[1].Order != 2.5 {
		t.Fatalf("expected c2 order updated to 2.5, got %v", r.State.CustomNightSteps[1].Order)
	}

	// Dawn prunes "tonight" step c1 while keeping recurring "other" step c2.
	sendAction(r, st1, ActionMessage{Type: "set_phase", Phase: "day"})
	if len(r.State.CustomNightSteps) != 1 || r.State.CustomNightSteps[0].ID != "c2" {
		t.Fatalf("expected Dawn to prune tonight step and keep recurring step, got %+v", r.State.CustomNightSteps)
	}

	// Remove remaining custom step.
	sendAction(r, st1, ActionMessage{Type: "remove_custom_night_step", StepID: "c2"})
	if len(r.State.CustomNightSteps) != 0 {
		t.Fatalf("expected remove_custom_night_step to clear c2, got %+v", r.State.CustomNightSteps)
	}
}

func TestStorytellerHandBRBAndCoSTWhispers(t *testing.T) {
	r := NewRoom(&State{
		Code:       "STACT",
		HostUserID: "st1",
		HostName:   "Primary",
		CoHosts:    []*CoStoryteller{{ID: "st2", Name: "CoST", Connected: true}},
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, Connected: true},
		},
	}, nil)
	st1 := &Client{ID: "st1", Name: "Primary", IsStoryteller: true, Send: make(chan []byte, 16)}
	st2 := &Client{ID: "st2", Name: "CoST", IsStoryteller: true, Send: make(chan []byte, 16)}

	// Storytellers can toggle their own hand without affecting player hands.
	sendAction(r, st1, ActionMessage{Type: "toggle_hand"})
	if !r.State.HostHandRaised || r.State.Players[0].HandRaised {
		t.Fatalf("expected host hand raised and player hand unchanged, host=%v player=%v", r.State.HostHandRaised, r.State.Players[0].HandRaised)
	}
	sendAction(r, st2, ActionMessage{Type: "toggle_hand"})
	if !r.State.CoHosts[0].HandRaised {
		t.Fatalf("expected co-ST hand raised")
	}
	// Targeting a player with toggle_hand is still ignored.
	sendAction(r, st1, ActionMessage{Type: "toggle_hand", TargetID: "p1"})
	if r.State.Players[0].HandRaised {
		t.Fatalf("expected ST toggle_hand on player to be ignored")
	}

	// Storytellers can toggle their own BRB status.
	sendAction(r, st1, ActionMessage{Type: "toggle_brb"})
	if !r.State.HostIsBRB {
		t.Fatalf("expected host BRB=true")
	}
	sendAction(r, st2, ActionMessage{Type: "toggle_brb"})
	if !r.State.CoHosts[0].IsBRB {
		t.Fatalf("expected co-ST BRB=true")
	}

	// Storytellers can whisper each other privately (hidden from players).
	sendAction(r, st1, ActionMessage{
		Type:      "send_whisper",
		TargetIDs: []string{"st2"},
		Body:      "Let's wake the Fiend next.",
	})
	if got := len(r.State.ViewFor("st1", true).Whispers); got != 1 {
		t.Fatalf("expected st1 to see 1 ST whisper, got %d", got)
	}
	if got := len(r.State.ViewFor("st2", true).Whispers); got != 1 {
		t.Fatalf("expected st2 to see 1 ST whisper, got %d", got)
	}
	if got := len(r.State.ViewFor("p1", false).Whispers); got != 0 {
		t.Fatalf("expected ST-to-ST whisper hidden from player, got %d", got)
	}
}
