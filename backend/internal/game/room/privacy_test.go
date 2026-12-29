package room

import (
	"testing"

	"freegrim/backend/internal/scripts"
)

func TestViewForEnforcesRolePrivacy(t *testing.T) {
	s := &State{
		Code:   "ABC123",
		Script: scripts.Script{ID: "test-script", Name: "Test Script"},
		Players: []*Player{
			{ID: "p1", Name: "Alice", RoleID: "teacher", Reminders: []ReminderToken{{ID: "r1", Label: "Decoy"}}},
			{ID: "p2", Name: "Bob", RoleID: "dreadlord", Reminders: []ReminderToken{{ID: "r2", Label: "Slain"}}},
		},
		Bluffs: []string{"baker", "seer", "friar"},
	}

	playerView := s.ViewFor("p1", false)
	if playerView.Players[0].RoleID != "teacher" {
		t.Errorf("player should see own role, got %q", playerView.Players[0].RoleID)
	}
	if playerView.Players[1].RoleID != "" {
		t.Errorf("player must NOT see other player's role, got %q", playerView.Players[1].RoleID)
	}
	if len(playerView.Players[0].Reminders) != 0 || len(playerView.Bluffs) != 0 {
		t.Errorf("player must NOT see reminders or bluffs")
	}

	stView := s.ViewFor("st", true)
	if stView.Players[1].RoleID != "dreadlord" {
		t.Errorf("storyteller should see all roles")
	}
	if len(stView.Bluffs) != 3 {
		t.Errorf("storyteller should see bluffs")
	}

	// Verify private night notices & Grimoire reveals stay isolated per target player
	s.Notices = []PlayerNotice{
		{ID: "n1", TargetID: "p1", TargetName: "Alice", Kind: "info", Title: "Librarian", Message: "See Bob"},
		{ID: "n2", TargetID: "p2", TargetName: "Bob", Kind: "grimoire", Title: "Spy Peek"},
	}
	s.Spectators = []*Spectator{
		{ID: "spec-unapproved", Name: "TravellerMaybe", Connected: true},
		{ID: "spec1", Name: "ApprovedSpec", Connected: true, GrimApproved: true},
	}
	p1View := s.ViewFor("p1", false)
	if len(p1View.Notices) != 1 || p1View.Notices[0].ID != "n1" {
		t.Errorf("p1 should only see own notice n1, got %+v", p1View.Notices)
	}
	unapprovedSpecView := s.ViewFor("spec-unapproved", false, true)
	if unapprovedSpecView.Players[0].RoleID != "" || unapprovedSpecView.Players[1].RoleID != "" {
		t.Errorf("unapproved spectator must NOT see player roles")
	}
	if len(unapprovedSpecView.Notices) != 0 || len(unapprovedSpecView.Bluffs) != 0 {
		t.Errorf("unapproved spectator must NOT see notices or bluffs")
	}
	specView := s.ViewFor("spec1", false, true)
	if len(specView.Notices) != 2 {
		t.Errorf("approved spectator should see all notices, got %d", len(specView.Notices))
	}
	if specView.Players[1].RoleID != "dreadlord" || len(specView.Bluffs) != 3 {
		t.Errorf("approved spectator should see roles and bluffs")
	}
}

func TestNightKillsHiddenUntilDawn(t *testing.T) {
	room := NewRoom(&State{
		Code:      "NIGHT1",
		Phase:     "day",
		DayNumber: 1,
		Script:    scripts.Script{ID: "test-script", Name: "Test Script"},
		Players: []*Player{
			{ID: "p1", Name: "Alice", IsDead: false, HasGhostVote: true},
			{ID: "p2", Name: "Bob", IsDead: true, HasGhostVote: true},
		},
		Spectators: []*Spectator{
			{ID: "spec-unapproved", Name: "Unapproved", Connected: true},
			{ID: "spec", Name: "Approved", Connected: true, GrimApproved: true},
		},
	}, nil)

	st := &Client{ID: "st", IsStoryteller: true}

	// Transition to Night: snapshots Alice (alive) and Bob (dead).
	room.HandleAction(st, []byte(`{"type":"set_phase","phase":"night"}`))
	// Kill Alice and revive Bob during the night.
	room.HandleAction(st, []byte(`{"type":"toggle_dead","targetId":"p1"}`))
	room.HandleAction(st, []byte(`{"type":"toggle_dead","targetId":"p2"}`))

	// Storyteller and approved Spectators see the live Grimoire changes immediately.
	stView := room.State.ViewFor("st", true)
	if !stView.Players[0].IsDead || stView.Players[1].IsDead {
		t.Fatalf("storyteller should see live night kill/revive: p1=%v p2=%v", stView.Players[0].IsDead, stView.Players[1].IsDead)
	}
	specView := room.State.ViewFor("spec", false, true)
	if !specView.Players[0].IsDead || specView.Players[1].IsDead {
		t.Fatalf("approved spectator should see live night kill/revive")
	}
	unapprovedSpecView := room.State.ViewFor("spec-unapproved", false, true)
	if unapprovedSpecView.Players[0].IsDead || !unapprovedSpecView.Players[1].IsDead {
		t.Fatalf("unapproved spectator should NOT see live night kill/revive before Dawn")
	}

	// Seated players (including the killed player) must NOT see night kills/revives until Dawn.
	p1View := room.State.ViewFor("p1", false)
	if p1View.Players[0].IsDead {
		t.Errorf("killed player should still appear alive during night until Dawn")
	}
	if !p1View.Players[1].IsDead {
		t.Errorf("revived player should still appear dead during night until Dawn")
	}
	if len(p1View.NightMasks) != 0 {
		t.Errorf("players must not receive NightMasks map")
	}

	// Transition to Day (Dawn): night kills and revives are now revealed.
	room.HandleAction(st, []byte(`{"type":"set_phase","phase":"day"}`))
	dawnView := room.State.ViewFor("p1", false)
	if !dawnView.Players[0].IsDead || dawnView.Players[1].IsDead {
		t.Errorf("at Dawn, players should see night kill/revive: p1=%v p2=%v", dawnView.Players[0].IsDead, dawnView.Players[1].IsDead)
	}
}

func TestCoStorytellerPromoteAndInvite(t *testing.T) {
	room := NewRoom(&State{
		Code:              "COST01",
		HostUserID:        "host1",
		HostName:          "Jim",
		CoHostInviteToken: "secret-token-123",
		Phase:             "day",
		DayNumber:         1,
		Script:            scripts.Script{ID: "test-script", Name: "Test Script"},
		Players: []*Player{
			{ID: "p1", Name: "Alice", RoleID: "teacher"},
		},
		Spectators: []*Spectator{
			{ID: "spec1", Name: "Elena", Connected: true},
		},
	}, nil)

	// Players must NOT see the CoHostInviteToken.
	pView := room.State.ViewFor("p1", false)
	if pView.CoHostInviteToken != "" {
		t.Fatalf("players must not see coHostInviteToken")
	}
	stView := room.State.ViewFor("host1", true)
	if stView.CoHostInviteToken != "secret-token-123" {
		t.Fatalf("host storyteller should see coHostInviteToken")
	}

	// Host promotes spectator Elena to Co-Storyteller.
	hostClient := &Client{ID: "host1", Name: "Jim", IsStoryteller: true, Send: make(chan []byte, 4)}
	specClient := &Client{ID: "spec1", Name: "Elena", IsSpectator: true, Send: make(chan []byte, 4)}
	room.clients[hostClient] = true
	room.clients[specClient] = true

	room.HandleAction(hostClient, []byte(`{"type":"promote_co_storyteller","targetId":"spec1"}`))
	if room.State.CoHost == nil || room.State.CoHost.ID != "spec1" {
		t.Fatalf("expected Elena to be CoHost, got %+v", room.State.CoHost)
	}
	if !specClient.IsStoryteller || specClient.IsSpectator {
		t.Fatalf("expected Elena's live client to flip to Storyteller")
	}

	// Co-Storyteller can perform Storyteller actions (e.g., toggle_dead).
	room.HandleAction(specClient, []byte(`{"type":"toggle_dead","targetId":"p1"}`))
	if !room.State.Players[0].IsDead {
		t.Fatalf("expected Co-Storyteller to be able to mark player dead")
	}

	// Host removes Co-Storyteller -> Elena returns to Spectator.
	room.HandleAction(hostClient, []byte(`{"type":"remove_co_storyteller"}`))
	if room.State.CoHost != nil {
		t.Fatalf("expected CoHost to be cleared")
	}
	if specClient.IsStoryteller || !specClient.IsSpectator {
		t.Fatalf("expected Elena to return to Spectator")
	}

	// Invite token flow works for any user without paid ST tier.
	if room.AcceptCoHostInvite("guest99", "Sam", "", "", "", "wrong-token") {
		t.Fatalf("wrong token must be rejected")
	}
	if !room.AcceptCoHostInvite("guest99", "Sam", "", "", "", "secret-token-123") {
		t.Fatalf("valid token should promote guest99 to CoHost")
	}
	if !room.IsCoHost("guest99") {
		t.Fatalf("expected guest99 to be CoHost")
	}
}

func TestClearGrimoireResetsGameState(t *testing.T) {
	room := NewRoom(&State{
		Code:         "CLR001",
		HostUserID:   "host1",
		Phase:        "night",
		DayNumber:    4,
		GrimRevealed: true,
		Winner:       "evil",
		Bluffs:       []string{"baker", "seer", "friar"},
		VoteHistory:  []VoteRecord{{Day: 2, Nominator: "Alice", Nominee: "Bob", Votes: 3}},
		Notices:      []PlayerNotice{{ID: "n1", TargetID: "p1", Title: "Info"}},
		Nomination:   &Nomination{Active: true, Nominee: "Bob"},
		NightMasks:   map[string]NightMask{"p1": {IsDead: false, HasGhostVote: true}},
		Players: []*Player{
			{
				ID:           "p1",
				Name:         "Alice",
				RoleID:       "teacher",
				RoleRevealed: true,
				IsDead:       true,
				HasGhostVote: false,
				HandRaised:   true,
				Reminders:    []ReminderToken{{ID: "r1", Label: "Poisoned"}},
			},
		},
	}, nil)

	playerClient := &Client{ID: "p1", IsStoryteller: false}
	room.HandleAction(playerClient, []byte(`{"type":"clear_grimoire"}`))
	if room.State.DayNumber != 4 {
		t.Fatalf("non-storyteller must not be able to clear grimoire")
	}

	stClient := &Client{ID: "host1", IsStoryteller: true}
	room.HandleAction(stClient, []byte(`{"type":"clear_grimoire"}`))

	if room.State.Phase != "day" || room.State.DayNumber != 0 {
		t.Errorf("expected day 0, got %s %d", room.State.Phase, room.State.DayNumber)
	}
	if room.State.GrimRevealed || room.State.Winner != "" || room.State.Nomination != nil {
		t.Errorf("expected reveal, winner, and nomination cleared")
	}
	if len(room.State.Bluffs) != 0 || len(room.State.VoteHistory) != 0 || len(room.State.Notices) != 0 || len(room.State.NightMasks) != 0 {
		t.Errorf("expected bluffs, vote history, notices, and night masks cleared")
	}
	if len(room.State.Players) != 1 || room.State.Players[0].Name != "Alice" {
		t.Fatalf("expected seated players to remain")
	}
	p := room.State.Players[0]
	if p.RoleID != "" || p.RoleRevealed || p.IsDead || !p.HasGhostVote || p.HandRaised || len(p.Reminders) != 0 {
		t.Errorf("expected player seat state reset cleanly, got %+v", p)
	}
}

func TestTableVisibilityControls(t *testing.T) {
	room := NewRoom(&State{
		Code:       "VIS001",
		HostUserID: "host1",
		Phase:      "night",
		DayNumber:  1,
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, HasGhostVote: true},
			{ID: "p2", Name: "Bob", Seat: 1, IsDead: true, HasGhostVote: true},
		},
		Spectators: []*Spectator{
			{ID: "spec1", Name: "ApprovedSpec", Connected: true, GrimApproved: true},
		},
		NightMasks: map[string]NightMask{
			"p2": {IsDead: false, HasGhostVote: true},
		},
		VoteHistory: []VoteRecord{
			{Day: 1, Nominator: "Alice", Nominee: "Bob", Votes: 2, Voters: []string{"Alice", "Bob"}},
		},
	}, nil)

	// Defaults: vote history hidden from players by default, other visibility options enabled.
	def := room.State.EffectiveVisibility()
	if def.ShowVoteHistory || !def.ShowVoterNames || !def.HideNightDeathsUntilDawn || !def.ShowNightOrder || !def.AllowNightWhispers {
		t.Fatalf("unexpected visibility defaults: %+v", def)
	}

	// Non-Storyteller cannot change visibility.
	p1 := &Client{ID: "p1", Name: "Alice"}
	st := &Client{ID: "host1", Name: "Storyteller", IsStoryteller: true}
	room.HandleAction(p1, []byte(`{"type":"set_visibility","visibility":{"showVoteHistory":true,"showVoterNames":false,"hideNightDeathsUntilDawn":false,"showNightOrder":false,"allowNightWhispers":false}}`))
	if room.State.EffectiveVisibility().ShowVoteHistory || !room.State.EffectiveVisibility().ShowVoterNames {
		t.Fatalf("non-storyteller must not be able to update visibility")
	}

	// Hide individual voter names while keeping vote history visible.
	room.HandleAction(st, []byte(`{"type":"set_visibility","visibility":{"showVoteHistory":true,"showVoterNames":false,"hideNightDeathsUntilDawn":true,"showNightOrder":true,"allowNightWhispers":true}}`))
	pv := room.State.ViewFor("p1", false)
	if len(pv.VoteHistory) != 1 || pv.VoteHistory[0].Votes != 2 || len(pv.VoteHistory[0].Voters) != 0 {
		t.Fatalf("expected vote history without voter names for player, got %+v", pv.VoteHistory)
	}
	// Night death remains masked while HideNightDeathsUntilDawn is true.
	if pv.Players[1].IsDead {
		t.Fatalf("expected night death to stay masked when HideNightDeathsUntilDawn is true")
	}
	// Storyteller and Spectator still see full voter names.
	stv := room.State.ViewFor("host1", true)
	if len(stv.VoteHistory[0].Voters) != 2 {
		t.Fatalf("expected Storyteller to see voter names, got %+v", stv.VoteHistory)
	}
	specv := room.State.ViewFor("spec1", false, true)
	if len(specv.VoteHistory[0].Voters) != 2 {
		t.Fatalf("expected Spectator to see voter names, got %+v", specv.VoteHistory)
	}

	// Hide vote history completely, unhide night deaths, and disable night whispers.
	room.HandleAction(st, []byte(`{"type":"set_visibility","visibility":{"showVoteHistory":false,"showVoterNames":false,"hideNightDeathsUntilDawn":false,"showNightOrder":false,"allowNightWhispers":false}}`))
	pv2 := room.State.ViewFor("p1", false)
	if len(pv2.VoteHistory) != 0 {
		t.Fatalf("expected vote history stripped for player when ShowVoteHistory is false, got %+v", pv2.VoteHistory)
	}
	if !pv2.Players[1].IsDead {
		t.Fatalf("expected night death visible immediately when HideNightDeathsUntilDawn is false")
	}

	// Night player-to-player whispers are blocked, while DM to Storyteller still works.
	room.HandleAction(p1, []byte(`{"type":"send_whisper","targetIds":["p2"],"body":"secret night msg"}`))
	if len(room.State.Whispers) != 0 {
		t.Fatalf("expected player-to-player night whisper to be blocked, got %+v", room.State.Whispers)
	}
	room.HandleAction(p1, []byte(`{"type":"send_whisper","targetIds":["host1"],"body":"hello ST"}`))
	if len(room.State.Whispers) != 1 {
		t.Fatalf("expected DM to Storyteller to remain allowed at night, got %+v", room.State.Whispers)
	}
}

func TestSpectatorGrimRequestApprovalAndPrivateWhispers(t *testing.T) {
	room := NewRoom(&State{
		Code:       "SPEC01",
		HostUserID: "host1",
		HostName:   "Storyteller",
		Phase:      "day",
		DayNumber:  1,
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, RoleID: "teacher", Reminders: []ReminderToken{{ID: "r1", Label: "Poisoned"}}},
			{ID: "p2", Name: "Bob", Seat: 1, RoleID: "dreadlord"},
			{ID: "seat_open", Name: "Seat 3", Seat: 2, IsEmpty: true},
		},
		Spectators: []*Spectator{
			{ID: "spec1", Name: "Iris", Connected: true},
		},
		Bluffs: []string{"baker", "seer", "friar"},
		Whispers: []WhisperMessage{
			{ID: "w1", SenderID: "p1", SenderName: "Alice", ThreadKey: "public", ThreadLabel: "Public Chat", IsPublic: true, Body: "Hello town"},
			{ID: "w2", SenderID: "p1", SenderName: "Alice", RecipientIDs: []string{"p2"}, ThreadKey: "p1,p2", ThreadLabel: "Alice, Bob", Body: "I am the Teacher"},
			{ID: "w3", SenderID: "spec1", SenderName: "Iris", RecipientIDs: []string{"host1"}, ThreadKey: "host1,spec1", ThreadLabel: "Storyteller, Iris", Body: "Can I join as a Traveller?"},
		},
		SpectatorChat: []SpectatorMessage{
			{ID: "sc1", SenderID: "host1", SenderName: "Storyteller", Body: "Welcome to the gallery!"},
		},
	}, nil)

	st := &Client{ID: "host1", Name: "Storyteller", IsStoryteller: true}
	p1 := &Client{ID: "p1", Name: "Alice"}
	spec := &Client{ID: "spec1", Name: "Iris", IsSpectator: true}

	// Before approval: Iris sees public chat and own DM to ST,
	// but NOT player roles, reminders, bluffs, Alice<->Bob private whispers, or Spectator Chat.
	vBefore := room.State.ViewFor("spec1", false, true)
	if vBefore.Players[0].RoleID != "" || len(vBefore.Players[0].Reminders) != 0 || len(vBefore.Bluffs) != 0 {
		t.Fatalf("unapproved spectator should not see grim secrets")
	}
	if len(vBefore.Whispers) != 2 {
		t.Fatalf("unapproved spectator should only see public chat + own DM (2), got %d", len(vBefore.Whispers))
	}
	if len(vBefore.SpectatorChat) != 0 {
		t.Fatalf("unapproved spectator should not see spectator chat, got %d", len(vBefore.SpectatorChat))
	}
	room.HandleAction(spec, []byte(`{"type":"send_spectator_chat","body":"hello unapproved"}`))
	if len(room.State.SpectatorChat) != 1 {
		t.Fatalf("unapproved spectator must not be able to post in spectator chat")
	}

	// Seated players cannot request grim via request_grim.
	room.HandleAction(p1, []byte(`{"type":"request_grim"}`))
	if room.State.Spectators[0].GrimRequested {
		t.Fatalf("seated player must not trigger spectator grim request")
	}

	// Spectator requests to see the Grimoire.
	room.HandleAction(spec, []byte(`{"type":"request_grim"}`))
	if !room.State.Spectators[0].GrimRequested || room.State.Spectators[0].GrimApproved {
		t.Fatalf("expected grimRequested=true, grimApproved=false, got %+v", room.State.Spectators[0])
	}

	// Non-Storyteller cannot approve the request.
	room.HandleAction(spec, []byte(`{"type":"set_spectator_grim","targetId":"spec1","approved":true}`))
	if room.State.Spectators[0].GrimApproved {
		t.Fatalf("spectator must not be able to self-approve grim access")
	}

	// Storyteller approves Iris's Grimoire request.
	room.HandleAction(st, []byte(`{"type":"set_spectator_grim","targetId":"spec1","approved":true}`))
	if room.State.Spectators[0].GrimRequested || !room.State.Spectators[0].GrimApproved || !room.State.Spectators[0].GrimSeen {
		t.Fatalf("expected grimRequested=false, grimApproved=true, grimSeen=true, got %+v", room.State.Spectators[0])
	}

	// After approval: Iris sees roles, reminders, bluffs, Spectator Chat, AND all private whispers!
	vAfter := room.State.ViewFor("spec1", false, true)
	if vAfter.Players[0].RoleID != "teacher" || vAfter.Players[1].RoleID != "dreadlord" {
		t.Fatalf("approved spectator should see all roles, got %q and %q", vAfter.Players[0].RoleID, vAfter.Players[1].RoleID)
	}
	if len(vAfter.Players[0].Reminders) != 1 || len(vAfter.Bluffs) != 3 {
		t.Fatalf("approved spectator should see reminders and bluffs")
	}
	if len(vAfter.Whispers) != 3 {
		t.Fatalf("approved spectator should see all 3 whispers including private player chats, got %d", len(vAfter.Whispers))
	}
	if len(vAfter.SpectatorChat) != 1 {
		t.Fatalf("approved spectator should see spectator chat, got %d", len(vAfter.SpectatorChat))
	}

	// Even if Storyteller hides Grim again, GrimSeen stays true and seat claiming remains blocked by default.
	room.HandleAction(st, []byte(`{"type":"set_spectator_grim","targetId":"spec1","approved":false}`))
	if room.State.Spectators[0].GrimApproved || !room.State.Spectators[0].GrimSeen {
		t.Fatalf("expected grimApproved=false and grimSeen=true after hiding grim, got %+v", room.State.Spectators[0])
	}
	room.HandleAction(spec, []byte(`{"type":"claim_seat","targetId":"seat_open"}`))
	if !room.State.Players[2].IsEmpty {
		t.Fatalf("expected spoiled spectator to be blocked from claiming open seat by default")
	}

	// Storyteller can explicitly allow spoiled spectators to claim seats via table visibility preference.
	room.HandleAction(st, []byte(`{"type":"set_visibility","visibility":{"showVoteHistory":true,"showVoterNames":true,"hideNightDeathsUntilDawn":true,"showNightOrder":true,"allowNightWhispers":true,"blockSpoiledSeatClaim":false}}`))
	room.HandleAction(spec, []byte(`{"type":"claim_seat","targetId":"seat_open"}`))
	if room.State.Players[2].IsEmpty || room.State.Players[2].ID != "spec1" {
		t.Fatalf("expected spectator to claim seat when blockSpoiledSeatClaim is disabled")
	}

	// Clear Grimoire resets spectator grim access and grimSeen for the next game.
	room.State.Spectators = []*Spectator{{ID: "spec2", Name: "Nora", Connected: true, GrimApproved: true, GrimSeen: true}}
	room.HandleAction(st, []byte(`{"type":"clear_grimoire"}`))
	if room.State.Spectators[0].GrimApproved || room.State.Spectators[0].GrimRequested || room.State.Spectators[0].GrimSeen {
		t.Fatalf("expected clear_grimoire to reset spectator grim access and grimSeen, got %+v", room.State.Spectators[0])
	}
}

func TestWandererSeatingAndSecretAlignmentPrivacy(t *testing.T) {
	room := NewRoom(&State{
		Code:       "WAND01",
		HostUserID: "host1",
		HostName:   "Storyteller",
		Phase:      "day",
		DayNumber:  1,
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, RoleID: "teacher"},
		},
		Spectators: []*Spectator{
			{ID: "spec-clean", Name: "Rowan", Connected: true},
			{ID: "spec-spoiled", Name: "Vex", Connected: true, GrimSeen: true},
		},
	}, nil)

	st := &Client{ID: "host1", Name: "Storyteller", IsStoryteller: true}

	// Spoiled spectator is blocked from being seated as a Wanderer by default.
	room.HandleAction(st, []byte(`{"type":"seat_spectator_as_wanderer","targetId":"spec-spoiled","roleId":"grim_wanderer_bellringer","alignment":"evil","role":{"id":"grim_wanderer_bellringer","name":"Bellringer","team":"wanderer","ability":"Vote swing."}}`))
	if len(room.State.Players) != 1 {
		t.Fatalf("expected spoiled spectator to be blocked from Wanderer seating by default")
	}

	// Unspoiled spectator is seated directly as an Evil Wanderer with publicly revealed role.
	room.HandleAction(st, []byte(`{"type":"seat_spectator_as_wanderer","targetId":"spec-clean","roleId":"grim_wanderer_bellringer","alignment":"evil","role":{"id":"grim_wanderer_bellringer","name":"Bellringer","team":"wanderer","ability":"Vote swing."}}`))
	if len(room.State.Players) != 2 {
		t.Fatalf("expected Rowan to be added as seat 2, got %d players", len(room.State.Players))
	}
	w := room.State.Players[1]
	if w.ID != "spec-clean" || !w.RoleRevealed || w.RoleID != "grim_wanderer_bellringer" || w.Alignment != "evil" {
		t.Fatalf("unexpected Wanderer player state: %+v", w)
	}
	if len(room.State.CustomWanderers) != 1 {
		t.Fatalf("expected platform Wanderer to be stored in CustomWanderers")
	}

	// Other seated players see the Wanderer's public role, NOT their secret alignment.
	aliceView := room.State.ViewFor("p1", false)
	if aliceView.Players[1].RoleID != "grim_wanderer_bellringer" {
		t.Fatalf("expected Alice to see public Wanderer role")
	}
	if aliceView.Players[1].Alignment != "" {
		t.Fatalf("Alice must NOT see Wanderer's secret alignment, got %q", aliceView.Players[1].Alignment)
	}

	// The Wanderer and Storyteller DO see the secret alignment.
	rowanView := room.State.ViewFor("spec-clean", false)
	if rowanView.Players[1].Alignment != "evil" {
		t.Fatalf("expected Wanderer to see own secret alignment, got %q", rowanView.Players[1].Alignment)
	}
	stView := room.State.ViewFor("host1", true)
	if stView.Players[1].Alignment != "evil" {
		t.Fatalf("expected Storyteller to see Wanderer alignment, got %q", stView.Players[1].Alignment)
	}

	// Storyteller can toggle alignment via set_alignment.
	room.HandleAction(st, []byte(`{"type":"set_alignment","targetId":"spec-clean","alignment":"good"}`))
	if room.State.Players[1].Alignment != "good" {
		t.Fatalf("expected alignment to update to good, got %q", room.State.Players[1].Alignment)
	}
}
