package room

import (
	"strings"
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
	if def.ShowVoteHistory || !def.ShowVoterNames || !def.HideNightDeathsUntilDawn || !def.ShowNightOrder || !def.AllowNightWhispers || !def.AllowPlayerBluffs || !def.AllowPlayerNotebook {
		t.Fatalf("unexpected visibility defaults: %+v", def)
	}

	// Non-Storyteller cannot change visibility.
	p1 := &Client{ID: "p1", Name: "Alice"}
	st := &Client{ID: "host1", Name: "Storyteller", IsStoryteller: true}
	room.HandleAction(p1, []byte(`{"type":"set_visibility","visibility":{"showVoteHistory":true,"showVoterNames":false,"hideNightDeathsUntilDawn":false,"showNightOrder":false,"allowNightWhispers":false,"allowPlayerBluffs":false,"allowPlayerNotebook":false}}`))
	if room.State.EffectiveVisibility().ShowVoteHistory || !room.State.EffectiveVisibility().ShowVoterNames || !room.State.EffectiveVisibility().AllowPlayerNotebook {
		t.Fatalf("non-storyteller must not be able to update visibility")
	}

	// Hide individual voter names while keeping vote history visible and disabling player notebook.
	room.HandleAction(st, []byte(`{"type":"set_visibility","visibility":{"showVoteHistory":true,"showVoterNames":false,"hideNightDeathsUntilDawn":true,"showNightOrder":true,"allowNightWhispers":true,"allowPlayerBluffs":true,"allowPlayerNotebook":false}}`))
	if room.State.EffectiveVisibility().AllowPlayerNotebook {
		t.Fatalf("expected AllowPlayerNotebook to be false after ST disabled it")
	}
	pv := room.State.ViewFor("p1", false)
	if pv.Visibility == nil || pv.Visibility.AllowPlayerNotebook {
		t.Fatalf("expected player view to receive AllowPlayerNotebook=false, got %+v", pv.Visibility)
	}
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

	// Before approval: Iris sees public chat, own DM to ST, and the combined Spectator Chat,
	// but NOT player roles, reminders, bluffs, or Alice<->Bob private whispers.
	vBefore := room.State.ViewFor("spec1", false, true)
	if vBefore.Players[0].RoleID != "" || len(vBefore.Players[0].Reminders) != 0 || len(vBefore.Bluffs) != 0 {
		t.Fatalf("unapproved spectator should not see grim secrets")
	}
	if len(vBefore.Whispers) != 2 {
		t.Fatalf("unapproved spectator should only see public chat + own DM (2), got %d", len(vBefore.Whispers))
	}
	if len(vBefore.SpectatorChat) != 1 {
		t.Fatalf("spectator should see combined spectator chat (1), got %d", len(vBefore.SpectatorChat))
	}
	if len(room.State.ViewFor("p1", false).SpectatorChat) != 0 {
		t.Fatalf("seated player must NOT see spectator chat")
	}
	// Spectators cannot post in public/global chat.
	publicBefore := len(room.State.Whispers)
	room.HandleAction(spec, []byte(`{"type":"send_whisper","public":true,"body":"spec in public"}`))
	if len(room.State.Whispers) != publicBefore {
		t.Fatalf("spectator must not be able to post in public chat")
	}
	// Unapproved spectator can post in the unified spectator chat and is tagged as unspoiled.
	room.HandleAction(spec, []byte(`{"type":"send_spectator_chat","body":"hello gallery"}`))
	if len(room.State.SpectatorChat) != 2 || !room.State.SpectatorChat[1].SenderUnspoiled {
		t.Fatalf("expected unspoiled spectator message tagged as unspoiled, got %+v", room.State.SpectatorChat)
	}
	// Both unspoiled spectators and Storytellers see all messages in the combined chat.
	if len(room.State.ViewFor("spec1", false, true).SpectatorChat) != 2 {
		t.Fatalf("unspoiled spectator should see all messages in combined spectator chat")
	}
	if len(room.State.ViewFor("host1", true).SpectatorChat) != 2 {
		t.Fatalf("ST should see all messages in combined spectator chat")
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
	if len(vAfter.SpectatorChat) != 2 {
		t.Fatalf("approved spectator should see both spoiled and unspoiled spectator chat, got %d", len(vAfter.SpectatorChat))
	}

	// Refreshing (RemoveClient + AddClient) preserves GrimApproved and GrimSeen!
	spec.Send = make(chan []byte, 16)
	room.RemoveClient(spec)
	specRejoined := &Client{ID: "spec1", Name: "Iris", IsSpectator: true, Send: make(chan []byte, 16)}
	room.AddClient(specRejoined)
	if !room.State.SpectatorCanSeeGrim("spec1") || !room.State.SpectatorHasSeenGrim("spec1") {
		t.Fatalf("expected spectator Grim access to persist across disconnect/refresh")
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
	// Because roles are already dealt and no winner is declared, the spectator's claim queues a seat request for ST approval.
	room.HandleAction(st, []byte(`{"type":"set_visibility","visibility":{"showVoteHistory":true,"showVoterNames":true,"hideNightDeathsUntilDawn":true,"showNightOrder":true,"allowNightWhispers":true,"blockSpoiledSeatClaim":false}}`))
	room.HandleAction(spec, []byte(`{"type":"claim_seat","targetId":"seat_open"}`))
	if len(room.State.SeatMoveRequests) != 1 || !room.State.Players[2].IsEmpty {
		t.Fatalf("expected spectator claim during active game to queue a seat request, got reqs=%+v", room.State.SeatMoveRequests)
	}
	sendAction(room, st, ActionMessage{Type: "respond_seat_move", TargetID: room.State.SeatMoveRequests[0].ID, Choice: "approve"})
	if room.State.Players[2].IsEmpty || room.State.Players[2].ID != "spec1" {
		t.Fatalf("expected spectator to claim seat after ST approval when blockSpoiledSeatClaim is disabled")
	}

	// Once the Grimoire is publicly revealed (or a winner is declared), spoiled spectators are no longer blocked from sitting.
	room.HandleAction(st, []byte(`{"type":"set_visibility","visibility":{"showVoteHistory":true,"showVoterNames":true,"hideNightDeathsUntilDawn":true,"showNightOrder":true,"allowNightWhispers":true,"blockSpoiledSeatClaim":true}}`))
	room.HandleAction(st, []byte(`{"type":"add_seat"}`))
	openSeat3ID := room.State.Players[3].ID
	specRevealed := &Client{ID: "spec_rev", Name: "Lark", IsSpectator: true, Send: make(chan []byte, 16)}
	room.AddClient(specRevealed)
	room.State.Spectators[len(room.State.Spectators)-1].GrimSeen = true
	room.HandleAction(st, []byte(`{"type":"declare_winner","winner":"good","reveal":true}`))
	sendAction(room, specRevealed, ActionMessage{Type: "claim_seat", TargetID: openSeat3ID})
	if room.State.Players[3].IsEmpty || room.State.Players[3].ID != "spec_rev" {
		t.Fatalf("expected spectator to sit freely after winner/grim reveal, got %+v", room.State.Players[3])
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

func TestDeathDayNightMetadataGrimOnly(t *testing.T) {
	room := NewRoom(&State{
		Code:       "DEATH1",
		Name:       "Death Day Test",
		HostUserID: "host1",
		HostName:   "Host",
		Phase:      "night",
		DayNumber:  2,
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, HasGhostVote: true},
			{ID: "p2", Name: "Bob", Seat: 1, HasGhostVote: true},
		},
		Spectators: []*Spectator{
			{ID: "spec-grim", Name: "Iris", Connected: true, GrimApproved: true},
			{ID: "spec-unspoiled", Name: "Oren", Connected: true, GrimApproved: false},
		},
	}, nil)

	st := &Client{ID: "host1", Name: "Host", IsStoryteller: true, Send: make(chan []byte, 16)}
	room.HandleAction(st, []byte(`{"type":"toggle_dead","targetId":"p1"}`))

	if !room.State.Players[0].IsDead || room.State.Players[0].DiedPhase != "night" || room.State.Players[0].DiedDay != 2 {
		t.Fatalf("expected Alice died Night 2, got %+v", room.State.Players[0])
	}

	// ST and Grim-approved spectator see DiedPhase/DiedDay.
	stView := room.State.ViewFor("host1", true)
	if stView.Players[0].DiedPhase != "night" || stView.Players[0].DiedDay != 2 {
		t.Fatalf("expected ST to see N2 death marker, got %+v", stView.Players[0])
	}
	grimSpecView := room.State.ViewFor("spec-grim", false, true)
	if grimSpecView.Players[0].DiedPhase != "night" || grimSpecView.Players[0].DiedDay != 2 {
		t.Fatalf("expected Grim-approved spectator to see N2 death marker, got %+v", grimSpecView.Players[0])
	}

	// Regular seated players and unspoiled spectators must NOT see DiedPhase/DiedDay.
	p2View := room.State.ViewFor("p2", false)
	if p2View.Players[0].DiedPhase != "" || p2View.Players[0].DiedDay != 0 {
		t.Fatalf("seated player must NOT see Grim-only death marker, got %+v", p2View.Players[0])
	}
	unspoiledView := room.State.ViewFor("spec-unspoiled", false, true)
	if unspoiledView.Players[0].DiedPhase != "" || unspoiledView.Players[0].DiedDay != 0 {
		t.Fatalf("unspoiled spectator must NOT see Grim-only death marker, got %+v", unspoiledView.Players[0])
	}

	// Reviving clears DiedPhase/DiedDay.
	room.HandleAction(st, []byte(`{"type":"toggle_dead","targetId":"p1"}`))
	if room.State.Players[0].IsDead || room.State.Players[0].DiedPhase != "" || room.State.Players[0].DiedDay != 0 {
		t.Fatalf("expected revive to clear death marker, got %+v", room.State.Players[0])
	}
}

func TestStorytellerPrivateTimerShuffleDayAndProfile(t *testing.T) {
	room := NewRoom(&State{
		Code:       "STWF01",
		Name:       "ST Workflow Test",
		HostUserID: "host1",
		HostName:   "Host",
		Phase:      "day",
		DayNumber:  0,
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, HasGhostVote: true},
			{ID: "p2", Name: "Bob", Seat: 1, HasGhostVote: true},
			{ID: "p3", Name: "Cara", Seat: 2, HasGhostVote: true},
		},
	}, nil)
	st := &Client{ID: "host1", Name: "Host", IsStoryteller: true, Send: make(chan []byte, 16)}

	// 1. Private Timer starts ST-only (hidden from players), and toggles public cleanly.
	room.HandleAction(st, []byte(`{"type":"start_table_timer","timerKind":"private","durationSec":180,"title":"Private Timer"}`))
	if room.State.TableTimer == nil || !room.State.TableTimer.IsPrivate {
		t.Fatalf("expected private timer to start private, got %+v", room.State.TableTimer)
	}
	if room.State.ViewFor("p1", false).TableTimer != nil {
		t.Fatalf("private timer must be hidden from seated players")
	}
	if room.State.ViewFor("host1", true).TableTimer == nil {
		t.Fatalf("storyteller must see private timer")
	}
	room.HandleAction(st, []byte(`{"type":"toggle_table_timer_public"}`))
	if room.State.TableTimer.IsPrivate || room.State.ViewFor("p1", false).TableTimer == nil {
		t.Fatalf("expected timer to become visible to players after toggle_table_timer_public")
	}

	// 1b. ViewFor computes live RemainingMs on the server clock so client clock skew cannot offset the countdown.
	origStartedAt := room.State.TableTimer.StartedAt - 30_000
	room.State.TableTimer.StartedAt = origStartedAt
	viewTimer := room.State.ViewFor("p1", false).TableTimer
	if viewTimer == nil {
		t.Fatalf("expected visible table timer in ViewFor")
	}
	if viewTimer.RemainingMs > 151_000 || viewTimer.RemainingMs < 145_000 {
		t.Fatalf("expected ViewFor to return ~150s remaining after 30s elapsed, got %dms", viewTimer.RemainingMs)
	}
	if viewTimer.StartedAt <= origStartedAt {
		t.Fatalf("expected ViewFor to refresh StartedAt on snapshot copy")
	}
	if room.State.TableTimer.StartedAt != origStartedAt || room.State.TableTimer.RemainingMs != 180_000 {
		t.Fatalf("expected ViewFor not to mutate underlying room TableTimer state")
	}

	// 2. Manual Day/Night number adjustment.
	room.HandleAction(st, []byte(`{"type":"set_day_number","dayNumber":3}`))
	if room.State.DayNumber != 3 {
		t.Fatalf("expected DayNumber=3, got %d", room.State.DayNumber)
	}

	// 3. Shuffle seats preserves all players and keeps sequential 0..N-1 seat indices.
	room.HandleAction(st, []byte(`{"type":"shuffle_seats"}`))
	seen := map[string]bool{}
	for i, p := range room.State.Players {
		if p.Seat != i {
			t.Fatalf("expected sequential seat index %d, got %d", i, p.Seat)
		}
		seen[p.ID] = true
	}
	if len(seen) != 3 {
		t.Fatalf("expected 3 unique players after shuffle, got %d", len(seen))
	}

	// 4. Storyteller pronouns and Pride & Heritage nameplate theme/style sync directly.
	room.HandleAction(st, []byte(`{"type":"set_pronouns","pronouns":"they/them"}`))
	room.HandleAction(st, []byte(`{"type":"set_nameplate","nameplateTheme":"aurora","nameplateStyle":"halo"}`))
	if room.State.HostPronouns != "they/them" || room.State.HostNameplateTheme != "aurora" || room.State.HostNameplateStyle != "halo" {
		t.Fatalf("expected host pronouns/nameplate synced, got %q / %q / %q", room.State.HostPronouns, room.State.HostNameplateTheme, room.State.HostNameplateStyle)
	}
}

func TestVoiceInviteFirstAcceptWinsAndCancelsOthers(t *testing.T) {
	room := NewRoom(&State{
		Code:       "VINV01",
		Name:       "Invite Race Test",
		HostUserID: "host1",
		HostName:   "Host",
		Phase:      "day",
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, HasGhostVote: true},
			{ID: "p2", Name: "Bob", Seat: 1, HasGhostVote: true},
			{ID: "p3", Name: "Cara", Seat: 2, HasGhostVote: true},
		},
		VoicePresence: map[string]string{
			"p1": "town-square",
			"p2": "town-square",
			"p3": "town-square",
		},
	}, nil)
	c1 := &Client{ID: "p1", Name: "Alice", Send: make(chan []byte, 16)}
	c2 := &Client{ID: "p2", Name: "Bob", Send: make(chan []byte, 16)}
	c3 := &Client{ID: "p3", Name: "Cara", Send: make(chan []byte, 16)}
	room.clients[c1] = true
	room.clients[c2] = true
	room.clients[c3] = true

	// Alice pings both Bob and Cara while staying in Town Square.
	sendAction(room, c1, ActionMessage{Type: "invite_voice_room", TargetID: "p2", RoomID: "private-ab0001", Label: "Private Room"})
	sendAction(room, c1, ActionMessage{Type: "invite_voice_room", TargetID: "p3", RoomID: "private-ac0002", Label: "Private Room"})
	if room.State.VoicePresence["p1"] != "town-square" {
		t.Fatalf("Alice must remain in town-square until someone accepts, got %q", room.State.VoicePresence["p1"])
	}
	if len(room.State.VoiceInvites) != 2 {
		t.Fatalf("expected 2 pending invites, got %d", len(room.State.VoiceInvites))
	}
	invBobID := room.State.VoiceInvites[0].ID
	invCaraID := room.State.VoiceInvites[1].ID

	// Bob accepts first -> both Alice and Bob move into private-ab0001, and Cara's invite is cancelled.
	sendAction(room, c2, ActionMessage{Type: "accept_voice_invite", TargetID: invBobID})
	if len(room.State.VoiceInvites) != 0 {
		t.Fatalf("expected all other pending invites from Alice to be cleared, got %d", len(room.State.VoiceInvites))
	}
	if room.State.VoicePresence["p1"] != "private-ab0001" || room.State.VoicePresence["p2"] != "private-ab0001" {
		t.Fatalf("expected Alice and Bob in private-ab0001, got %+v", room.State.VoicePresence)
	}
	if room.State.VoicePresence["p3"] != "town-square" {
		t.Fatalf("expected Cara still in town-square, got %q", room.State.VoicePresence["p3"])
	}

	// If Cara clicks accept afterward, it is a no-op and Cara stays in town-square.
	sendAction(room, c3, ActionMessage{Type: "accept_voice_invite", TargetID: invCaraID})
	if room.State.VoicePresence["p3"] != "town-square" {
		t.Fatalf("expected Cara to stay in town-square after stale invite accept, got %q", room.State.VoicePresence["p3"])
	}
}

func TestSecretKnockScopesAndPrivacy(t *testing.T) {
	room := NewRoom(&State{
		Code:             "KNOCK1",
		HostUserID:       "st1",
		SecretKnock:      "candle42",
		SecretKnockScope: "players",
		Players: []*Player{
			{ID: "seat-0", Seat: 0, IsEmpty: true},
		},
	}, nil)

	// Non-ST ViewFor strips the raw SecretKnock while exposing HasSecretKnock and scope.
	pView := room.State.ViewFor("p1", false, false)
	if pView.SecretKnock != "" {
		t.Fatalf("expected SecretKnock to be stripped for non-ST, got %q", pView.SecretKnock)
	}
	if !pView.HasSecretKnock || pView.SecretKnockScope != "players" {
		t.Fatalf("expected HasSecretKnock=true and scope='players', got %v / %q", pView.HasSecretKnock, pView.SecretKnockScope)
	}
	stView := room.State.ViewFor("st1", true, false)
	if stView.SecretKnock != "candle42" {
		t.Fatalf("expected Storyteller to see SecretKnock, got %q", stView.SecretKnock)
	}

	// Scope "players": spectator can enter without knock, player without knock is blocked,
	// player with matching knock (case-insensitive) succeeds.
	if !room.CheckAndRecordSecretKnock("spec1", false, true, "") {
		t.Fatalf("expected spectator to enter without knock when scope='players'")
	}
	if room.CheckAndRecordSecretKnock("p1", false, false, "") {
		t.Fatalf("expected player without knock to be rejected")
	}
	if !room.CheckAndRecordSecretKnock("p1", false, false, "CANDLE42") {
		t.Fatalf("expected player with valid case-insensitive knock to pass")
	}

	// Unverified spectator trying to take an open seat in pregame must queue for ST approval.
	specClient := &Client{ID: "spec1", Name: "Spec", IsSpectator: true, Send: make(chan []byte, 8)}
	sendAction(room, specClient, ActionMessage{Type: "take_seat"})
	if !room.State.Players[0].IsEmpty {
		t.Fatalf("expected unverified spectator take_seat to require ST approval")
	}
	if len(room.State.SeatMoveRequests) != 1 {
		t.Fatalf("expected 1 queued seat request for unverified spectator, got %d", len(room.State.SeatMoveRequests))
	}

	// ST updates scope to "all" -> now new spectators also need the knock.
	stClient := &Client{ID: "st1", Name: "ST", IsStoryteller: true, Send: make(chan []byte, 8)}
	sendAction(room, stClient, ActionMessage{Type: "set_secret_knock", SecretKnock: "moon99", SecretKnockScope: "all"})
	if room.CheckAndRecordSecretKnock("spec2", false, true, "") {
		t.Fatalf("expected new spectator without knock to be rejected when scope='all'")
	}
	if !room.CheckAndRecordSecretKnock("spec2", false, true, "moon99") {
		t.Fatalf("expected new spectator with valid knock to pass when scope='all'")
	}
}

func TestSecretKnockSpectatorClaimSeatEnforcement(t *testing.T) {
	room := NewRoom(&State{
		Code:             "KNOCK2",
		HostUserID:       "st1",
		SecretKnock:      "ash-crow-bell-mist",
		SecretKnockScope: "players",
		Players: []*Player{
			{ID: "seat-0", Seat: 0, IsEmpty: true},
			{ID: "seat-1", Seat: 1, IsEmpty: true},
		},
	}, nil)

	// Spectator enters without a knock under "players" scope.
	if !room.CheckAndRecordSecretKnock("spec1", false, true, "") {
		t.Fatalf("expected spectator to enter without knock when scope='players'")
	}
	specClient := &Client{ID: "spec1", Name: "Spec One", IsSpectator: true, Send: make(chan []byte, 8)}

	// 1. Direct claim_seat without a knock must NOT seat the spectator (queues ST approval instead).
	sendAction(room, specClient, ActionMessage{Type: "claim_seat", TargetID: "seat-0"})
	if !room.State.Players[0].IsEmpty {
		t.Fatalf("expected unverified spectator claim_seat without knock not to take seat immediately")
	}
	if len(room.State.SeatMoveRequests) != 1 {
		t.Fatalf("expected 1 queued seat request for unverified claim_seat, got %d", len(room.State.SeatMoveRequests))
	}

	// 2. claim_seat with a wrong knock must NOT seat the spectator, must NOT queue another request,
	// and must emit a secret_knock_error event to the client.
	room.State.SeatMoveRequests = nil
	sendAction(room, specClient, ActionMessage{Type: "claim_seat", TargetID: "seat-0", SecretKnock: "wrong-code"})
	if !room.State.Players[0].IsEmpty {
		t.Fatalf("expected wrong knock claim_seat to be rejected")
	}
	if len(room.State.SeatMoveRequests) != 0 {
		t.Fatalf("expected wrong knock not to queue a seat request, got %d", len(room.State.SeatMoveRequests))
	}
	select {
	case raw := <-specClient.Send:
		if !strings.Contains(string(raw), `"type":"secret_knock_error"`) {
			t.Fatalf("expected secret_knock_error payload, got %s", string(raw))
		}
	default:
		t.Fatalf("expected secret_knock_error event on client channel")
	}

	// 3. claim_seat with the matching knock verifies the spectator and seats them immediately in pregame.
	sendAction(room, specClient, ActionMessage{Type: "claim_seat", TargetID: "seat-0", SecretKnock: "ASH-CROW-BELL-MIST"})
	if room.State.Players[0].IsEmpty || room.State.Players[0].ID != "spec1" {
		t.Fatalf("expected valid knock claim_seat to seat spec1 in seat-0, got %+v", room.State.Players[0])
	}
}

func TestSecretVotingHidesHandsTallyAndHistoryFromPlayers(t *testing.T) {
	vis := DefaultTableVisibility()
	vis.ShowVoteHistory = true
	vis.ShowVoterNames = true
	room := NewRoom(&State{
		Code:       "ORGGR1",
		HostUserID: "st1",
		Phase:      "day",
		DayNumber:  1,
		Visibility: &vis,
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, Connected: true},
			{ID: "p2", Name: "Bob", Seat: 1, Connected: true},
			{ID: "p3", Name: "Cara", Seat: 2, Connected: true},
		},
	}, nil)
	stClient := &Client{ID: "st1", Name: "ST", IsStoryteller: true, Send: make(chan []byte, 8)}
	c1 := &Client{ID: "p1", Name: "Alice", Send: make(chan []byte, 8)}
	c2 := &Client{ID: "p2", Name: "Bob", Send: make(chan []byte, 8)}

	sendAction(room, stClient, ActionMessage{
		Type:        "start_nomination",
		NominatorID: "p1",
		NomineeID:   "p3",
		IsSecret:    true,
	})
	sendAction(room, c1, ActionMessage{Type: "toggle_hand"})
	sendAction(room, c2, ActionMessage{Type: "toggle_hand"})

	// Storyteller sees both hands and true tally (2).
	stSnap := room.State.ViewFor("st1", true, false)
	if stSnap.Nomination == nil || stSnap.Nomination.VoteCount != 2 || !stSnap.Nomination.IsSecret {
		t.Fatalf("expected ST to see secret vote count 2, got %+v", stSnap.Nomination)
	}
	if !stSnap.Players[0].HandRaised || !stSnap.Players[1].HandRaised {
		t.Fatalf("expected ST to see both raised hands")
	}

	// Player Alice sees only her own hand and vote, NOT Bob's hand or total count.
	p1Snap := room.State.ViewFor("p1", false, false)
	if p1Snap.Nomination == nil || p1Snap.Nomination.VoteCount != 0 {
		t.Fatalf("expected player to see VoteCount=0 during secret vote, got %+v", p1Snap.Nomination)
	}
	if !p1Snap.Players[0].HandRaised {
		t.Fatalf("expected Alice to still see her own raised hand")
	}
	if p1Snap.Players[1].HandRaised {
		t.Fatalf("expected Bob's raised hand to be hidden from Alice during secret vote")
	}
	if p1Snap.Nomination.Votes["p2"] {
		t.Fatalf("expected Bob's vote entry to be stripped from Alice's snapshot")
	}

	// Lock vote -> VoteHistory also hides tally & voters from non-Grim players.
	sendAction(room, stClient, ActionMessage{Type: "lock_vote"})
	p1After := room.State.ViewFor("p1", false, false)
	if len(p1After.VoteHistory) != 1 || p1After.VoteHistory[0].Votes != 0 || len(p1After.VoteHistory[0].Voters) != 0 || !p1After.VoteHistory[0].IsSecret {
		t.Fatalf("expected locked secret vote in VoteHistory to hide count and voters, got %+v", p1After.VoteHistory)
	}
	stAfter := room.State.ViewFor("st1", true, false)
	if len(stAfter.VoteHistory) != 1 || stAfter.VoteHistory[0].Votes != 2 {
		t.Fatalf("expected ST VoteHistory to keep true count 2, got %+v", stAfter.VoteHistory)
	}
}

func TestToggleBRBAndFairCoinRPS(t *testing.T) {
	room := NewRoom(&State{
		Code:        "BRBRPS",
		HostUserID:  "st1",
		ActiveMyths: []string{"grim_fair_coin"},
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, Connected: true},
		},
	}, nil)
	stClient := &Client{ID: "st1", Name: "ST", IsStoryteller: true, Send: make(chan []byte, 8)}
	p1Client := &Client{ID: "p1", Name: "Alice", Send: make(chan []byte, 8)}

	// Player toggles own BRB on and ST can clear it
	sendAction(room, p1Client, ActionMessage{Type: "toggle_brb"})
	if !room.State.Players[0].IsBRB {
		t.Fatalf("expected Alice IsBRB=true after toggle_brb")
	}
	sendAction(room, stClient, ActionMessage{Type: "toggle_brb", TargetID: "p1"})
	if room.State.Players[0].IsBRB {
		t.Fatalf("expected ST toggle_brb on Alice to clear IsBRB")
	}

	// ST casts Rock-Paper-Scissors via Fair Coin
	sendAction(room, stClient, ActionMessage{Type: "cast_lot", LotKind: "rps", Title: "Roshambo"})
	if room.State.LastLot == nil || room.State.LastLot.Kind != "rps" || room.State.LastLot.Sides != 3 {
		t.Fatalf("expected rps lot with 3 sides, got %+v", room.State.LastLot)
	}
	switch room.State.LastLot.Outcome {
	case "Rock", "Paper", "Scissors":
	default:
		t.Fatalf("unexpected RPS outcome: %q", room.State.LastLot.Outcome)
	}
}
