package room

import (
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"freegrim/backend/internal/scripts"
)

func newTestRoomWithPlayers(ids ...string) *Room {
	players := make([]*Player, len(ids))
	for i, id := range ids {
		players[i] = &Player{
			ID:   id,
			Name: "Player-" + id,
			Seat: i,
		}
	}
	return NewRoom(&State{
		Code:       "TEST",
		HostUserID: "st",
		HostName:   "Storyteller",
		Phase:      "day",
		DayNumber:  1,
		Players:    players,
	}, nil)
}

func sendAction(r *Room, c *Client, msg ActionMessage) {
	raw, _ := json.Marshal(msg)
	r.HandleAction(c, raw)
}

func TestWhisperLeftRightAndPublicChat(t *testing.T) {
	// Circle order: p0 -> p1 -> p2 -> p3 -> p4 -> p0
	// For p0: left is p1, right is p4. Non-neighbors are p2, p3, st.
	r := newTestRoomWithPlayers("p0", "p1", "p2", "p3", "p4")
	c0 := &Client{ID: "p0", Name: "Player-p0"}
	st := &Client{ID: "st", Name: "Storyteller", IsStoryteller: true}

	// 1. Public chat works and is visible to everyone.
	sendAction(r, c0, ActionMessage{Type: "send_whisper", Public: true, Body: "Hello town!"})
	if len(r.State.Whispers) != 1 {
		t.Fatalf("expected 1 public message, got %d", len(r.State.Whispers))
	}
	if !r.State.Whispers[0].IsPublic || r.State.Whispers[0].ThreadKey != "public" {
		t.Fatalf("expected public message metadata, got %+v", r.State.Whispers[0])
	}
	for _, viewer := range []string{"p0", "p1", "p2", "p3", "p4"} {
		view := r.State.ViewFor(viewer, false)
		if len(view.Whispers) != 1 {
			t.Fatalf("expected viewer %s to see public message, got %d", viewer, len(view.Whispers))
		}
	}

	// 2. Whisper left neighbor (p1) succeeds.
	sendAction(r, c0, ActionMessage{Type: "send_whisper", TargetIDs: []string{"p1"}, Body: "Psst left"})
	if len(r.State.Whispers) != 2 {
		t.Fatalf("expected left whisper to be accepted, got %d messages", len(r.State.Whispers))
	}

	// 3. Whisper right neighbor (p4, wrap-around) succeeds.
	sendAction(r, c0, ActionMessage{Type: "send_whisper", TargetIDs: []string{"p4"}, Body: "Psst right"})
	if len(r.State.Whispers) != 3 {
		t.Fatalf("expected right whisper to be accepted, got %d messages", len(r.State.Whispers))
	}

	// 4. Whisper non-neighbor (p2) is rejected.
	sendAction(r, c0, ActionMessage{Type: "send_whisper", TargetIDs: []string{"p2"}, Body: "Should fail"})
	if len(r.State.Whispers) != 3 {
		t.Fatalf("expected non-neighbor whisper to be rejected, got %d messages", len(r.State.Whispers))
	}

	// 5. Group whisper to both neighbors (p1, p4) is rejected for players.
	sendAction(r, c0, ActionMessage{Type: "send_whisper", TargetIDs: []string{"p1", "p4"}, Body: "No group"})
	if len(r.State.Whispers) != 3 {
		t.Fatalf("expected group whisper to be rejected, got %d messages", len(r.State.Whispers))
	}

	// 6. Direct message to the Storyteller is allowed for players and private between player & ST.
	sendAction(r, c0, ActionMessage{Type: "send_whisper", TargetIDs: []string{"st"}, Body: "Question for ST"})
	if len(r.State.Whispers) != 4 {
		t.Fatalf("expected ST DM to be accepted for player, got %d messages", len(r.State.Whispers))
	}

	// 7. Visibility check: p2 only sees public chat; p1 sees public + p0-p1 (not ST DM); p0 sees all 4; ST sees all 4.
	if got := len(r.State.ViewFor("p2", false).Whispers); got != 1 {
		t.Fatalf("expected p2 to see 1 message (public only), got %d", got)
	}
	if got := len(r.State.ViewFor("p1", false).Whispers); got != 2 {
		t.Fatalf("expected p1 to see 2 messages (public + left whisper), got %d", got)
	}
	if got := len(r.State.ViewFor("p0", false).Whispers); got != 4 {
		t.Fatalf("expected p0 to see 4 messages (public + left + right + ST DM), got %d", got)
	}
	if got := len(r.State.ViewFor("st", true).Whispers); got != 4 {
		t.Fatalf("expected ST to see all 4 messages, got %d", got)
	}

	// 8. Storyteller can send public chat.
	sendAction(r, st, ActionMessage{Type: "send_whisper", Public: true, Body: "Night falls."})
	if len(r.State.Whispers) != 5 || !r.State.Whispers[4].IsPublic {
		t.Fatalf("expected ST public chat to succeed, got %+v", r.State.Whispers)
	}
}

func TestStorytellerPingAndPrivacy(t *testing.T) {
	r := newTestRoomWithPlayers("p0", "p1")
	c0 := &Client{ID: "p0", Name: "Player-p0"}
	st := &Client{ID: "st", Name: "Storyteller", IsStoryteller: true}

	// Storyteller pinging themselves is a no-op.
	sendAction(r, st, ActionMessage{Type: "ping_storyteller"})
	if len(r.State.StorytellerPings) != 0 {
		t.Fatalf("expected ST self-ping to be ignored, got %d", len(r.State.StorytellerPings))
	}

	// Player pings the Storyteller.
	sendAction(r, c0, ActionMessage{Type: "ping_storyteller"})
	if len(r.State.StorytellerPings) != 1 {
		t.Fatalf("expected 1 ping, got %d", len(r.State.StorytellerPings))
	}
	ping := r.State.StorytellerPings[0]
	if ping.SenderID != "p0" {
		t.Fatalf("expected ping sender p0, got %q", ping.SenderID)
	}

	// Privacy: ST and p0 see the ping; p1 does not.
	if got := len(r.State.ViewFor("st", true).StorytellerPings); got != 1 {
		t.Fatalf("expected ST to see ping, got %d", got)
	}
	if got := len(r.State.ViewFor("p0", false).StorytellerPings); got != 1 {
		t.Fatalf("expected sender p0 to see own ping, got %d", got)
	}
	if got := len(r.State.ViewFor("p1", false).StorytellerPings); got != 0 {
		t.Fatalf("expected p1 NOT to see p0's ping, got %d", got)
	}

	// Non-storyteller cannot dismiss pings.
	sendAction(r, c0, ActionMessage{Type: "dismiss_ping", TargetID: ping.ID})
	if len(r.State.StorytellerPings) != 1 {
		t.Fatalf("expected player dismiss_ping to be ignored")
	}

	// Storyteller dismisses the ping.
	sendAction(r, st, ActionMessage{Type: "dismiss_ping", TargetID: ping.ID})
	if len(r.State.StorytellerPings) != 0 {
		t.Fatalf("expected ping to be dismissed, got %d", len(r.State.StorytellerPings))
	}
}

func TestWhisperTwoPlayers(t *testing.T) {
	r := newTestRoomWithPlayers("p0", "p1")
	c0 := &Client{ID: "p0", Name: "Player-p0"}

	sendAction(r, c0, ActionMessage{Type: "send_whisper", TargetIDs: []string{"p1"}, Body: "Hey neighbor"})
	if len(r.State.Whispers) != 1 {
		t.Fatalf("expected whisper in 2-player game to succeed, got %d", len(r.State.Whispers))
	}
}

func TestAddAndRemoveVisualReminderToken(t *testing.T) {
	r := newTestRoomWithPlayers("p0", "p1")
	st := &Client{ID: "st", Name: "Storyteller", IsStoryteller: true}
	p0 := &Client{ID: "p0", Name: "Player-p0"}

	// Players cannot add Storyteller reminders.
	sendAction(r, p0, ActionMessage{
		Type:     "add_reminder",
		TargetID: "p1",
		Label:    "Impaired",
		Color:    "#73449e",
		IconKey:  "flask",
	})
	if len(r.State.Players[1].Reminders) != 0 {
		t.Fatalf("expected player add_reminder to be ignored")
	}

	// Storyteller adds a visual reminder token with iconKey and roleId.
	sendAction(r, st, ActionMessage{
		Type:     "add_reminder",
		TargetID: "p1",
		Label:    "Shielded",
		Color:    "#24629c",
		IconKey:  "shield",
		RoleID:   "friar",
	})
	if len(r.State.Players[1].Reminders) != 1 {
		t.Fatalf("expected 1 reminder, got %d", len(r.State.Players[1].Reminders))
	}
	rem := r.State.Players[1].Reminders[0]
	if rem.Label != "Shielded" || rem.Color != "#24629c" || rem.IconKey != "shield" || rem.RoleID != "friar" || rem.IsCustom {
		t.Fatalf("unexpected reminder token metadata: %+v", rem)
	}

	// Storyteller adds a custom reminder token.
	sendAction(r, st, ActionMessage{
		Type:     "add_reminder",
		TargetID: "p1",
		Label:    "Custom Note",
		Color:    "#b01c24",
		IconKey:  "feather",
		IsCustom: true,
	})
	if len(r.State.Players[1].Reminders) != 2 {
		t.Fatalf("expected 2 reminders, got %d", len(r.State.Players[1].Reminders))
	}
	customRem := r.State.Players[1].Reminders[1]
	if !customRem.IsCustom || customRem.Label != "Custom Note" {
		t.Fatalf("expected custom reminder token with IsCustom=true, got %+v", customRem)
	}

	// Privacy check: seated player does not see Storyteller reminders; ST does.
	if len(r.State.ViewFor("p1", false).Players[1].Reminders) != 0 {
		t.Fatalf("seated player must not see storyteller reminders")
	}
	if len(r.State.ViewFor("st", true).Players[1].Reminders) != 2 {
		t.Fatalf("storyteller must see reminder tokens")
	}

	// Storyteller removes the first reminder.
	sendAction(r, st, ActionMessage{
		Type:       "remove_reminder",
		TargetID:   "p1",
		ReminderID: rem.ID,
	})
	if len(r.State.Players[1].Reminders) != 1 || r.State.Players[1].Reminders[0].ID != customRem.ID {
		t.Fatalf("expected first reminder to be removed")
	}
}

func TestLivePreferenceUpdatesInActiveRoom(t *testing.T) {
	r := newTestRoomWithPlayers("p0", "p1")
	r.State.PointerStyle = "dagger"
	r.State.Spectators = []*Spectator{{ID: "spec1", Name: "Watcher", Connected: true}}

	c0 := &Client{ID: "p0", Name: "Player-p0"}
	spec := &Client{ID: "spec1", Name: "Watcher", IsSpectator: true}
	st := &Client{ID: "st", Name: "Storyteller", IsStoryteller: true}

	// Non-Storyteller cannot change nomination pointer style.
	sendAction(r, c0, ActionMessage{Type: "set_pointer_style", PointerStyle: "clock_hand"})
	if r.State.PointerStyle != "dagger" {
		t.Fatalf("expected player set_pointer_style to be ignored, got %q", r.State.PointerStyle)
	}

	// Storyteller switches pointer from dagger to clock_hand live.
	sendAction(r, st, ActionMessage{Type: "set_pointer_style", PointerStyle: "clock_hand"})
	if r.State.PointerStyle != "clock_hand" {
		t.Fatalf("expected pointerStyle to update to clock_hand, got %q", r.State.PointerStyle)
	}

	// Storyteller switches to axe.
	sendAction(r, st, ActionMessage{Type: "set_pointer_style", PointerStyle: "axe"})
	if r.State.PointerStyle != "axe" {
		t.Fatalf("expected pointerStyle to update to axe, got %q", r.State.PointerStyle)
	}

	// rename_self updates Storyteller HostName, seated player Name, and spectator Name.
	sendAction(r, st, ActionMessage{Type: "rename_self", Name: "Grand Narrator"})
	if r.State.HostName != "Grand Narrator" {
		t.Fatalf("expected HostName to update to Grand Narrator, got %q", r.State.HostName)
	}
	sendAction(r, c0, ActionMessage{Type: "rename_self", Name: "Rowan"})
	if r.State.Players[0].Name != "Rowan" {
		t.Fatalf("expected player name to update to Rowan, got %q", r.State.Players[0].Name)
	}
	sendAction(r, spec, ActionMessage{Type: "rename_self", Name: "Owl"})
	if r.State.Spectators[0].Name != "Owl" {
		t.Fatalf("expected spectator name to update to Owl, got %q", r.State.Spectators[0].Name)
	}

	// Room.ApplyUserProfileUpdate syncs host and player profile changes in active rooms.
	r.ApplyUserProfileUpdate("st", "Archivist", "they/them", "clock_hand", "data:image/png;base64,iVBORw0KGgo=", "antique_gold", "amethyst", "none", "halo", "storyteller")
	if r.State.HostName != "Archivist" || r.State.PointerStyle != "clock_hand" || r.State.HostAvatarURL != "data:image/png;base64,iVBORw0KGgo=" || r.State.HostSpeakingColor != "amethyst" || r.State.HostSupporterTier != "storyteller" {
		t.Fatalf("expected host profile sync (Archivist / clock_hand / avatar / speaking / tier), got %q / %q / %q / %q / %q", r.State.HostName, r.State.PointerStyle, r.State.HostAvatarURL, r.State.HostSpeakingColor, r.State.HostSupporterTier)
	}

	r.ApplyUserProfileUpdate("p0", "Rowan Vance", "she/her", "dagger", "data:image/webp;base64,UklGRg==", "royal_purple", "sapphire", "progress", "pod", "player_pro")
	if r.State.Players[0].Name != "Rowan Vance" || r.State.Players[0].Pronouns != "she/her" || r.State.Players[0].AvatarURL != "data:image/webp;base64,UklGRg==" || r.State.Players[0].WaxSealColor != "royal_purple" || r.State.Players[0].SpeakingColor != "sapphire" || r.State.Players[0].NameplateTheme != "progress" || r.State.Players[0].NameplateStyle != "pod" || r.State.Players[0].SupporterTier != "player_pro" {
		t.Fatalf("expected player profile sync, got %+v", r.State.Players[0])
	}
	// Player's nominationPointer must NOT overwrite the Storyteller's room pointerStyle.
	if r.State.PointerStyle != "clock_hand" {
		t.Fatalf("player profile update must not overwrite room pointerStyle, got %q", r.State.PointerStyle)
	}
}

func TestVoiceRoomInvitesAndPrivacy(t *testing.T) {
	r := newTestRoomWithPlayers("p0", "p1", "p2")
	c0 := &Client{ID: "p0", Name: "Player-p0"}
	c1 := &Client{ID: "p1", Name: "Player-p1"}

	// Invalid room ID is rejected.
	sendAction(r, c0, ActionMessage{Type: "invite_voice_room", TargetID: "p1", RoomID: "bad room!"})
	if len(r.State.VoiceInvites) != 0 {
		t.Fatalf("expected invalid room ID to be rejected")
	}

	// Valid ad-hoc private room invite succeeds.
	sendAction(r, c0, ActionMessage{Type: "invite_voice_room", TargetID: "p1", RoomID: "private-ab12cd", Label: "Private Room"})
	if len(r.State.VoiceInvites) != 1 {
		t.Fatalf("expected 1 voice invite, got %d", len(r.State.VoiceInvites))
	}
	inv := r.State.VoiceInvites[0]
	if inv.RoomID != "private-ab12cd" || inv.TargetID != "p1" || inv.SenderID != "p0" {
		t.Fatalf("unexpected voice invite: %+v", inv)
	}

	// Privacy: p0 (sender), p1 (target), and ST see the invite; p2 does not.
	if len(r.State.ViewFor("p0", false).VoiceInvites) != 1 {
		t.Fatalf("sender should see invite")
	}
	if len(r.State.ViewFor("p1", false).VoiceInvites) != 1 {
		t.Fatalf("target should see invite")
	}
	if len(r.State.ViewFor("st", true).VoiceInvites) != 1 {
		t.Fatalf("storyteller should see invite")
	}
	if len(r.State.ViewFor("p2", false).VoiceInvites) != 0 {
		t.Fatalf("unrelated player p2 must not see invite")
	}

	// Target dismisses the invite.
	sendAction(r, c1, ActionMessage{Type: "dismiss_voice_invite", TargetID: inv.ID})
	if len(r.State.VoiceInvites) != 0 {
		t.Fatalf("expected invite to be dismissed, got %d", len(r.State.VoiceInvites))
	}
}

func TestVoicePresenceAndJoinRequests(t *testing.T) {
	r := newTestRoomWithPlayers("p0", "p1", "p2", "p3")
	c0 := &Client{ID: "p0", Name: "Alice", Send: make(chan []byte, 8)}
	c1 := &Client{ID: "p1", Name: "Bram", Send: make(chan []byte, 8)}
	c2 := &Client{ID: "p2", Name: "Cora", Send: make(chan []byte, 8)}
	c3 := &Client{ID: "p3", Name: "Dorian", Send: make(chan []byte, 8)}
	spec := &Client{ID: "sp1", Name: "Watcher", IsSpectator: true, Send: make(chan []byte, 8)}

	// Alice and Bram join an ad-hoc private whisper room.
	sendAction(r, c0, ActionMessage{Type: "set_voice_room", RoomID: "private-ab12cd34"})
	sendAction(r, c1, ActionMessage{Type: "set_voice_room", RoomID: "private-ab12cd34"})
	sendAction(r, c3, ActionMessage{Type: "set_voice_room", RoomID: "town-square"})

	// Everyone at the table sees voice presence.
	viewP2 := r.State.ViewFor("p2", false)
	if viewP2.VoicePresence["p0"] != "private-ab12cd34" || viewP2.VoicePresence["p1"] != "private-ab12cd34" {
		t.Fatalf("expected p2 to see active private whisper occupants, got %+v", viewP2.VoicePresence)
	}

	// Non-private room and empty private room knocks are ignored.
	sendAction(r, c2, ActionMessage{Type: "request_voice_join", RoomID: "whisper-1"})
	sendAction(r, c2, ActionMessage{Type: "request_voice_join", RoomID: "private-empty999"})
	sendAction(r, spec, ActionMessage{Type: "request_voice_join", RoomID: "private-ab12cd34"})
	if len(r.State.VoiceJoinRequests) != 0 {
		t.Fatalf("expected invalid/spectator join requests to be rejected, got %d", len(r.State.VoiceJoinRequests))
	}

	// Cora knocks on Alice & Bram's private whisper room.
	sendAction(r, c2, ActionMessage{Type: "request_voice_join", RoomID: "private-ab12cd34"})
	if len(r.State.VoiceJoinRequests) != 1 {
		t.Fatalf("expected 1 voice join request, got %d", len(r.State.VoiceJoinRequests))
	}
	req := r.State.VoiceJoinRequests[0]

	// Visibility: occupants (p0, p1), requester (p2), and ST see the knock; p3 in town-square does not.
	if len(r.State.ViewFor("p0", false).VoiceJoinRequests) != 1 {
		t.Fatalf("occupant p0 should see join request")
	}
	if len(r.State.ViewFor("p1", false).VoiceJoinRequests) != 1 {
		t.Fatalf("occupant p1 should see join request")
	}
	if len(r.State.ViewFor("p2", false).VoiceJoinRequests) != 1 {
		t.Fatalf("requester p2 should see own join request")
	}
	if len(r.State.ViewFor("st", true).VoiceJoinRequests) != 1 {
		t.Fatalf("storyteller should see join request")
	}
	if len(r.State.ViewFor("p3", false).VoiceJoinRequests) != 0 {
		t.Fatalf("unrelated player p3 must not see join request")
	}

	// Unrelated player p3 cannot accept or cancel Cora's knock.
	sendAction(r, c3, ActionMessage{Type: "respond_voice_join", TargetID: req.ID, Choice: "accept"})
	sendAction(r, c3, ActionMessage{Type: "respond_voice_join", TargetID: req.ID, Choice: "cancel"})
	if len(r.State.VoiceJoinRequests) != 1 || len(r.State.VoiceInvites) != 0 {
		t.Fatalf("unrelated player must not be able to respond to join request")
	}

	// Alice accepts Cora's knock -> request cleared and invite sent to Cora.
	sendAction(r, c0, ActionMessage{Type: "respond_voice_join", TargetID: req.ID, Choice: "accept"})
	if len(r.State.VoiceJoinRequests) != 0 {
		t.Fatalf("expected join request to be cleared after accept, got %d", len(r.State.VoiceJoinRequests))
	}
	if len(r.State.VoiceInvites) != 1 {
		t.Fatalf("expected 1 voice invite after accept, got %d", len(r.State.VoiceInvites))
	}
	if r.State.VoiceInvites[0].TargetID != "p2" || r.State.VoiceInvites[0].RoomID != "private-ab12cd34" {
		t.Fatalf("unexpected invite generated from accepted knock: %+v", r.State.VoiceInvites[0])
	}

	// Dorian knocks, then both Alice and Bram leave -> stale knock is pruned automatically.
	sendAction(r, c3, ActionMessage{Type: "request_voice_join", RoomID: "private-ab12cd34"})
	if len(r.State.VoiceJoinRequests) != 1 {
		t.Fatalf("expected Dorian's join request to be recorded")
	}
	sendAction(r, c0, ActionMessage{Type: "set_voice_room", RoomID: ""})
	if len(r.State.VoiceJoinRequests) != 1 {
		t.Fatalf("expected join request to remain while Bram is still in room")
	}
	sendAction(r, c1, ActionMessage{Type: "set_voice_room", RoomID: "town-square"})
	if len(r.State.VoiceJoinRequests) != 0 {
		t.Fatalf("expected join request to be pruned when private room empties, got %d", len(r.State.VoiceJoinRequests))
	}
}

func TestNightVoiceRoomsClosedAndHiddenFromOtherPlayers(t *testing.T) {
	r := newTestRoomWithPlayers("p0", "p1", "p2")
	r.State.HostUserID = "st"
	r.State.CoHost = &CoStoryteller{ID: "cost", Name: "CoST"}
	st := &Client{ID: "st", Name: "Storyteller", IsStoryteller: true}
	cost := &Client{ID: "cost", Name: "CoST", IsStoryteller: true}
	c0 := &Client{ID: "p0", Name: "Alice"}
	c1 := &Client{ID: "p1", Name: "Bob"}
	c2 := &Client{ID: "p2", Name: "Clara"}
	r.clients[st] = true
	r.clients[cost] = true
	r.clients[c0] = true
	r.clients[c1] = true
	r.clients[c2] = true

	// During day, p0 and p1 are in whisper-1.
	sendAction(r, c0, ActionMessage{Type: "set_voice_room", RoomID: "whisper-1"})
	sendAction(r, c1, ActionMessage{Type: "set_voice_room", RoomID: "whisper-1"})

	// Switching to Night closes side rooms and returns occupants to town-square.
	sendAction(r, st, ActionMessage{Type: "set_phase", Phase: "night"})
	if r.State.VoicePresence["p0"] != "town-square" || r.State.VoicePresence["p1"] != "town-square" {
		t.Fatalf("expected daytime whisper occupants returned to town-square at night, got %+v", r.State.VoicePresence)
	}

	// Fixed whisper rooms (whisper-1..3) are closed at night; Storyteller Sanctum remains open
	// to Storytellers (and Grimoire-approved spectators) but is closed to uninvited players.
	if res := r.CheckVoiceAccess("p0", "whisper-1"); res.CanJoinSubroom {
		t.Fatalf("expected whisper-1 closed to players at night")
	}
	if res := r.CheckVoiceAccess("p0", "sanctum"); res.CanJoinSubroom {
		t.Fatalf("expected sanctum closed to uninvited players at night")
	}
	if res := r.CheckVoiceAccess("st", "sanctum"); !res.CanJoinSubroom {
		t.Fatalf("expected sanctum open to Storyteller at night")
	}
	sendAction(r, c0, ActionMessage{Type: "set_voice_room", RoomID: "whisper-1"})
	if r.State.VoicePresence["p0"] == "whisper-1" {
		t.Fatalf("expected player blocked from entering whisper-1 at night")
	}

	// Regular players cannot invite other players or open an uninvited private room at night.
	sendAction(r, c0, ActionMessage{Type: "invite_voice_room", TargetID: "p1", RoomID: "private-p2p123"})
	if len(r.State.VoiceInvites) != 0 {
		t.Fatalf("expected player-to-player voice invite blocked at night, got %+v", r.State.VoiceInvites)
	}
	if res := r.CheckVoiceAccess("p0", "private-solo99"); res.CanJoinSubroom {
		t.Fatalf("expected uninvited player blocked from opening empty private room at night")
	}

	// Storyteller invites p0 into a private night whisper, and Co-Storyteller joins too.
	sendAction(r, st, ActionMessage{Type: "invite_voice_room", TargetID: "p0", RoomID: "private-night01"})
	if len(r.State.VoiceInvites) != 1 {
		t.Fatalf("expected ST-to-player night invite allowed, got %+v", r.State.VoiceInvites)
	}
	if res := r.CheckVoiceAccess("p0", "private-night01"); !res.CanJoinSubroom {
		t.Fatalf("expected invited player p0 allowed into night private room")
	}
	sendAction(r, st, ActionMessage{Type: "set_voice_room", RoomID: "private-night01"})
	sendAction(r, cost, ActionMessage{Type: "set_voice_room", RoomID: "private-night01"})
	sendAction(r, c0, ActionMessage{Type: "set_voice_room", RoomID: "private-night01"})

	// A second player (p1) cannot join or be invited into p0's active night whisper, and cannot knock.
	sendAction(r, st, ActionMessage{Type: "invite_voice_room", TargetID: "p1", RoomID: "private-night01"})
	if res := r.CheckVoiceAccess("p1", "private-night01"); res.CanJoinSubroom {
		t.Fatalf("expected second player blocked from joining p0's night whisper")
	}
	sendAction(r, c1, ActionMessage{Type: "request_voice_join", RoomID: "private-night01"})
	if len(r.State.VoiceJoinRequests) != 0 {
		t.Fatalf("expected knocking blocked at night, got %+v", r.State.VoiceJoinRequests)
	}

	// Visibility: p1 and p2 MUST NOT see st, cost, or p0 in private-night01.
	viewP1 := r.State.ViewFor("p1", false, false)
	if viewP1.VoicePresence["p0"] != "" || viewP1.VoicePresence["st"] != "" || viewP1.VoicePresence["cost"] != "" {
		t.Fatalf("expected night ST<->p0 whisper completely hidden from other players, got %+v", viewP1.VoicePresence)
	}
	// p0 (participant) and st (Storyteller) DO see their own night whisper occupants.
	viewP0 := r.State.ViewFor("p0", false, false)
	if viewP0.VoicePresence["p0"] != "private-night01" || viewP0.VoicePresence["st"] != "private-night01" || viewP0.VoicePresence["cost"] != "private-night01" {
		t.Fatalf("expected participant p0 to see own night whisper occupants, got %+v", viewP0.VoicePresence)
	}
	viewST := r.State.ViewFor("st", true, false)
	if viewST.VoicePresence["p0"] != "private-night01" || viewST.VoicePresence["st"] != "private-night01" {
		t.Fatalf("expected Storyteller to see night whisper occupants, got %+v", viewST.VoicePresence)
	}

	// A player CAN initiate a private night whisper with a Storyteller.
	sendAction(r, c2, ActionMessage{Type: "invite_voice_room", TargetID: "st", RoomID: "private-askst01"})
	if res := r.CheckVoiceAccess("p2", "private-askst01"); !res.CanJoinSubroom {
		t.Fatalf("expected player inviting Storyteller allowed into own night private room")
	}
}

func TestStorytellerSeatManagement(t *testing.T) {
	r := newTestRoomWithPlayers("p0", "p1")
	st := &Client{ID: "st", Name: "Storyteller", IsStoryteller: true, Send: make(chan []byte, 8)}
	p0 := &Client{ID: "p0", Name: "p0", Send: make(chan []byte, 8)}

	// Non-Storyteller cannot add a seat.
	sendAction(r, p0, ActionMessage{Type: "add_seat"})
	if len(r.State.Players) != 2 {
		t.Fatalf("expected 2 seats after non-ST add_seat, got %d", len(r.State.Players))
	}

	// Storyteller adds an open seat.
	sendAction(r, st, ActionMessage{Type: "add_seat"})
	if len(r.State.Players) != 3 {
		t.Fatalf("expected 3 seats after add_seat, got %d", len(r.State.Players))
	}
	if !r.State.Players[2].IsEmpty || r.State.Players[2].Seat != 2 || r.State.Players[2].Name != "Seat 3" {
		t.Fatalf("expected empty Seat 3, got %+v", r.State.Players[2])
	}

	// Assign role, death, and reminder to p1, then vacate their seat (remove player, keep seat).
	r.State.Players[1].RoleID = "investigator"
	r.State.Players[1].IsDead = true
	r.State.Players[1].HasGhostVote = false
	r.State.Players[1].Reminders = []ReminderToken{{ID: "rem1", Label: "Poisoned", Color: "#73449e"}}

	sendAction(r, st, ActionMessage{Type: "vacate_seat", TargetID: "p1", Ban: true})
	if len(r.State.Players) != 3 {
		t.Fatalf("vacate_seat must keep seat count at 3, got %d", len(r.State.Players))
	}
	vacated := r.State.Players[1]
	if !vacated.IsEmpty || vacated.ID == "p1" || vacated.Connected {
		t.Fatalf("expected seat 1 to be vacant, got %+v", vacated)
	}
	if vacated.RoleID != "investigator" || !vacated.IsDead || vacated.HasGhostVote || len(vacated.Reminders) != 1 {
		t.Fatalf("vacate_seat must preserve role, death, ghost vote, and reminders; got %+v", vacated)
	}
	if !r.IsBanned("p1") {
		t.Fatalf("expected p1 to be banned when vacate_seat ban=true")
	}

	// New player joins as Spectator first, then requests a seat (since roles are dealt and no winner is declared).
	replacement := &Client{ID: "p_new", Name: "Clara", Pronouns: "she/her", Send: make(chan []byte, 8)}
	r.AddClient(replacement)
	if !replacement.IsSpectator {
		t.Fatalf("expected new joiner to enter as spectator before taking a seat")
	}
	sendAction(r, replacement, ActionMessage{Type: "take_seat"})
	if !replacement.IsSpectator || len(r.State.SeatMoveRequests) != 1 {
		t.Fatalf("expected Clara's mid-game take_seat to queue a seat request, got spec=%v reqs=%+v", replacement.IsSpectator, r.State.SeatMoveRequests)
	}
	sendAction(r, st, ActionMessage{Type: "respond_seat_move", TargetID: r.State.SeatMoveRequests[0].ID, Choice: "approve"})
	if replacement.IsSpectator {
		t.Fatalf("expected Clara to leave spectator mode after ST approves seat request")
	}
	if len(r.State.Players) != 3 {
		t.Fatalf("taking vacant seat must keep seat count at 3, got %d", len(r.State.Players))
	}
	filled := r.State.Players[1]
	if filled.IsEmpty || filled.ID != "p_new" || filled.Name != "Clara" || !filled.Connected {
		t.Fatalf("expected Clara to fill vacant seat 1, got %+v", filled)
	}
	if filled.RoleID != "investigator" || !filled.IsDead || filled.HasGhostVote || len(filled.Reminders) != 1 {
		t.Fatalf("replacement player must inherit seat state, got %+v", filled)
	}

	// Storyteller can remove the empty Seat 3 cleanly.
	emptySeatID := r.State.Players[2].ID
	sendAction(r, st, ActionMessage{Type: "remove_seat", TargetID: emptySeatID})
	if len(r.State.Players) != 2 {
		t.Fatalf("expected 2 seats after removing empty seat, got %d", len(r.State.Players))
	}

	// Storyteller can add and remove empty seats via remove_empty_seat without touching seated players.
	sendAction(r, st, ActionMessage{Type: "add_seat"})
	sendAction(r, st, ActionMessage{Type: "add_seat"})
	if len(r.State.Players) != 4 {
		t.Fatalf("expected 4 seats after adding two empty seats, got %d", len(r.State.Players))
	}
	// Non-Storyteller cannot remove an empty seat.
	sendAction(r, p0, ActionMessage{Type: "remove_empty_seat"})
	if len(r.State.Players) != 4 {
		t.Fatalf("expected non-ST remove_empty_seat to be ignored, got %d seats", len(r.State.Players))
	}
	sendAction(r, st, ActionMessage{Type: "remove_empty_seat"})
	sendAction(r, st, ActionMessage{Type: "remove_empty_seat"})
	if len(r.State.Players) != 2 {
		t.Fatalf("expected 2 seats after removing both empty seats, got %d", len(r.State.Players))
	}
	// Calling remove_empty_seat when all seats are occupied must never remove a seated player.
	sendAction(r, st, ActionMessage{Type: "remove_empty_seat"})
	if len(r.State.Players) != 2 || r.State.Players[0].IsEmpty || r.State.Players[1].IsEmpty {
		t.Fatalf("expected remove_empty_seat to leave all seated players intact, got %+v", r.State.Players)
	}
}

func TestDeclareWinnerRecordsStatsOnce(t *testing.T) {
	u1 := "11111111-1111-1111-1111-111111111111"
	u2 := "22222222-2222-2222-2222-222222222222"
	r := newTestRoomWithPlayers(u1, u2, "guest_abc")
	r.State.Script.Roles = []scripts.Role{
		{ID: "chef", Name: "Chef", Team: "citizen"},
		{ID: "imp", Name: "Imp", Team: "fiend"},
	}
	r.State.Players[0].RoleID = "chef"
	r.State.Players[1].RoleID = "imp"
	r.State.Players[2].RoleID = "chef" // guest without UUID should be skipped

	done := make(chan []GameStatRecord, 2)
	r.SetResultRecorder(func(records []GameStatRecord) {
		done <- records
	})

	st := &Client{ID: "st", Name: "Storyteller", IsStoryteller: true, Send: make(chan []byte, 8)}
	sendAction(r, st, ActionMessage{Type: "declare_winner", Winner: "good", Reveal: true})

	if r.State.Winner != "good" || !r.State.GrimRevealed {
		t.Fatalf("expected winner=good and grimRevealed=true, got winner=%q grim=%v", r.State.Winner, r.State.GrimRevealed)
	}

	records := <-done
	if len(records) != 2 {
		t.Fatalf("expected 2 recorded user stats (skipping guest), got %d", len(records))
	}
	if records[0].UserID != u1 || records[0].Alignment != "good" || !records[0].Won {
		t.Fatalf("expected u1 good win, got %+v", records[0])
	}
	if records[1].UserID != u2 || records[1].Alignment != "evil" || records[1].Won {
		t.Fatalf("expected u2 evil loss, got %+v", records[1])
	}

	// Re-declaring while winner is already set must not double-record.
	sendAction(r, st, ActionMessage{Type: "declare_winner", Winner: "evil"})
	select {
	case extra := <-done:
		t.Fatalf("expected no duplicate stat recording, got %+v", extra)
	default:
	}
}

func TestVoteSweepTimerCountsHandsAsDialPasses(t *testing.T) {
	// Circle order: p0, p1 (nominee), p2, p3
	// Sweep order starts clockwise from nominee p1: p2 -> p3 -> p0 -> p1.
	r := newTestRoomWithPlayers("p0", "p1", "p2", "p3")
	// p3 is dead with a ghost vote; p0 is dead without a ghost vote.
	r.State.Players[3].IsDead = true
	r.State.Players[3].HasGhostVote = true
	r.State.Players[0].IsDead = true
	r.State.Players[0].HasGhostVote = false

	st := &Client{ID: "st", Name: "Storyteller", IsStoryteller: true}
	c0 := &Client{ID: "p0", Name: "Player-p0"}
	c1 := &Client{ID: "p1", Name: "Player-p1"}
	c2 := &Client{ID: "p2", Name: "Player-p2"}
	c3 := &Client{ID: "p3", Name: "Player-p3"}

	// Non-Storyteller cannot configure vote timer.
	sendAction(r, c2, ActionMessage{Type: "set_vote_timer", VoteStepMs: 500})
	if r.State.VoteStepMs != 0 {
		t.Fatalf("expected non-ST set_vote_timer to be ignored, got %d", r.State.VoteStepMs)
	}

	// Storyteller configures 300ms per seat.
	sendAction(r, st, ActionMessage{Type: "set_vote_timer", VoteStepMs: 300})
	if r.State.VoteStepMs != 300 {
		t.Fatalf("expected VoteStepMs=300, got %d", r.State.VoteStepMs)
	}

	// Start nomination on p1.
	sendAction(r, st, ActionMessage{Type: "start_nomination", NomineeID: "p1", NominatorID: "p2"})
	if r.State.Nomination == nil || r.State.Nomination.VoteStatus != "ready" {
		t.Fatalf("expected ready nomination, got %+v", r.State.Nomination)
	}

	// p2 raises hand before sweep starts; p0 (dead, no ghost vote) cannot raise hand to vote.
	sendAction(r, c2, ActionMessage{Type: "toggle_hand"})
	sendAction(r, c0, ActionMessage{Type: "toggle_hand"})
	if !r.State.Players[2].HandRaised {
		t.Fatalf("expected p2 hand raised")
	}
	if r.State.Players[0].HandRaised {
		t.Fatalf("expected dead player without ghost vote to be blocked from raising hand")
	}

	// Start the vote sweep! Existing votes clear until the dial passes each seat, while hands stay up.
	sendAction(r, st, ActionMessage{Type: "start_vote_timer"})
	r.mu.RLock()
	if r.State.Nomination.VoteStatus != "running" || r.State.Nomination.VoteCount != 0 {
		r.mu.RUnlock()
		t.Fatalf("expected running sweep with 0 counted votes at start, got %+v", r.State.Nomination)
	}
	r.mu.RUnlock()

	// Wait for first seat (p2) to be passed (300ms), then pause to assert mid-sweep state deterministically.
	time.Sleep(380 * time.Millisecond)
	sendAction(r, st, ActionMessage{Type: "pause_vote_timer"})

	r.mu.RLock()
	nom := r.State.Nomination
	if nom.VoteStatus != "paused" {
		r.mu.RUnlock()
		t.Fatalf("expected paused status, got %q", nom.VoteStatus)
	}
	if !nom.Counted["p2"] || !nom.Votes["p2"] || nom.VoteCount != 1 {
		r.mu.RUnlock()
		t.Fatalf("expected p2 to be counted with 1 vote, got counted=%v votes=%v count=%d", nom.Counted, nom.Votes, nom.VoteCount)
	}
	if nom.Counted["p3"] || nom.Counted["p1"] {
		r.mu.RUnlock()
		t.Fatalf("expected p3 and p1 not yet counted, got %v", nom.Counted)
	}
	r.mu.RUnlock()

	// p2 tries to lower their hand AFTER the dial passed them -> must be rejected and vote remains counted.
	sendAction(r, c2, ActionMessage{Type: "toggle_hand"})
	r.mu.RLock()
	if !r.State.Nomination.Votes["p2"] || !r.State.Players[2].HandRaised {
		r.mu.RUnlock()
		t.Fatalf("p2 must not be able to undo their vote after the dial passed")
	}
	r.mu.RUnlock()

	// p3 (dead with ghost vote) raises hand BEFORE the dial reaches them; p1 raises then lowers before dial reaches them.
	sendAction(r, c3, ActionMessage{Type: "toggle_hand"})
	sendAction(r, c1, ActionMessage{Type: "toggle_hand"})
	sendAction(r, c1, ActionMessage{Type: "toggle_hand"})

	// Resume sweep and wait for completion (remaining ~3 seats * 300ms = 900ms).
	sendAction(r, st, ActionMessage{Type: "start_vote_timer"})
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		r.mu.RLock()
		locked := r.State.Nomination != nil && r.State.Nomination.Locked
		r.mu.RUnlock()
		if locked {
			break
		}
		time.Sleep(40 * time.Millisecond)
	}

	r.mu.RLock()
	defer r.mu.RUnlock()
	if !r.State.Nomination.Locked || r.State.Nomination.VoteStatus != "locked" {
		t.Fatalf("expected nomination to auto-lock after sweep, got %+v", r.State.Nomination)
	}
	if r.State.Nomination.CountedSeats != 4 {
		t.Fatalf("expected 4 counted seats, got %d", r.State.Nomination.CountedSeats)
	}
	// p2 and p3 voted; p0 (no ghost vote) and p1 (lowered hand before dial) did not.
	if r.State.Nomination.VoteCount != 2 {
		t.Fatalf("expected 2 total votes (p2, p3), got %d (votes=%v)", r.State.Nomination.VoteCount, r.State.Nomination.Votes)
	}
	if r.State.Players[3].HasGhostVote {
		t.Fatalf("expected p3's ghost vote to be spent after voting")
	}
	if len(r.State.VoteHistory) != 1 || r.State.VoteHistory[0].Votes != 2 {
		t.Fatalf("expected vote history recorded with 2 votes, got %+v", r.State.VoteHistory)
	}
}

func TestVoteStepDefaultsAndBounds(t *testing.T) {
	r := newTestRoomWithPlayers("p0", "p1", "p2")
	st := &Client{ID: "st", Name: "Storyteller", IsStoryteller: true}

	// Default nomination step speed should be 1000ms (1s).
	sendAction(r, st, ActionMessage{Type: "start_nomination", NomineeID: "p1", NominatorID: "p0"})
	if r.State.Nomination == nil || r.State.Nomination.VoteStepMs != 1000 {
		t.Fatalf("expected default VoteStepMs=1000, got %+v", r.State.Nomination)
	}

	// Below minimum clamps to 250ms (0.25s).
	sendAction(r, st, ActionMessage{Type: "set_vote_timer", VoteStepMs: 100})
	if r.State.VoteStepMs != 250 || r.State.Nomination.VoteStepMs != 250 {
		t.Fatalf("expected min VoteStepMs=250, got room=%d nom=%d", r.State.VoteStepMs, r.State.Nomination.VoteStepMs)
	}

	// Above maximum clamps to 1500ms (1.5s).
	sendAction(r, st, ActionMessage{Type: "set_vote_timer", VoteStepMs: 5000})
	if r.State.VoteStepMs != 1500 || r.State.Nomination.VoteStepMs != 1500 {
		t.Fatalf("expected max VoteStepMs=1500, got room=%d nom=%d", r.State.VoteStepMs, r.State.Nomination.VoteStepMs)
	}

	// Storyteller cannot raise or lower a player's hand.
	sendAction(r, st, ActionMessage{Type: "toggle_hand", TargetID: "p0"})
	if r.State.Players[0].HandRaised {
		t.Fatalf("expected Storyteller toggle_hand to be ignored")
	}
}

func TestClearGrimoireResetsRoundStateAndKeepsSeats(t *testing.T) {
	r := newTestRoomWithPlayers()
	st := &Client{ID: "st-1", Name: "Storyteller", IsStoryteller: true}
	p1Client := &Client{ID: "p1", Name: "Alice"}
	r.State.Players = []*Player{
		{
			ID:           "p1",
			Name:         "Alice",
			Seat:         0,
			RoleID:       "imp",
			RoleRevealed: true,
			IsDead:       true,
			HasGhostVote: false,
			HandRaised:   true,
			Reminders:    []ReminderToken{{ID: "rem-1", Label: "Poisoned", Color: "green"}},
		},
		{
			ID:           "p2",
			Name:         "Bob",
			Seat:         1,
			RoleID:       "washerwoman",
			RoleRevealed: true,
			IsDead:       false,
			HasGhostVote: true,
			Reminders:    []ReminderToken{{ID: "rem-2", Label: "Red Herring", Color: "red"}},
		},
	}
	r.State.Phase = "night"
	r.State.DayNumber = 4
	r.State.GrimRevealed = true
	r.State.Winner = "evil"
	r.State.Bluffs = []string{"chef", "empath", "monk"}
	r.State.VoteHistory = []VoteRecord{{Day: 2, Nominator: "Alice", Nominee: "Bob", Votes: 1}}
	r.State.Notices = []PlayerNotice{{ID: "n1", TargetID: "p1", Title: "Info"}}
	r.State.Whispers = []WhisperMessage{{ID: "w1", SenderID: "p1", SenderName: "Alice", Body: "Old claim"}}
	r.State.SpectatorChat = []SpectatorMessage{{ID: "sc1", SenderID: "spec1", SenderName: "Spec", Body: "Old spoiler"}}
	r.State.VoiceInvites = []VoiceInvite{{ID: "vi1", RoomID: "whisper-1", SenderID: "p1", TargetID: "p2"}}
	r.State.VoiceJoinRequests = []VoiceJoinRequest{{ID: "vr1", RoomID: "private-1", RequesterID: "p2"}}
	r.State.StorytellerPings = []StorytellerPing{{ID: "ping1", SenderID: "p1", SenderName: "Alice"}}
	r.State.NightMasks = map[string]NightMask{"p1": {IsDead: false, HasGhostVote: true}}
	r.State.ActiveMyths = []string{"doomsayer"}
	r.State.Nomination = &Nomination{Active: true, NominatorID: "p1", NomineeID: "p2"}

	// Non-Storyteller cannot clear the Grimoire.
	sendAction(r, p1Client, ActionMessage{Type: "clear_grimoire"})
	r.mu.RLock()
	if r.State.DayNumber != 4 || r.State.Players[0].RoleID != "imp" {
		r.mu.RUnlock()
		t.Fatalf("non-Storyteller must not be able to clear the Grimoire")
	}
	r.mu.RUnlock()

	// Storyteller clears the Grimoire.
	sendAction(r, st, ActionMessage{Type: "clear_grimoire"})
	r.mu.RLock()
	defer r.mu.RUnlock()

	if r.State.Phase != "day" || r.State.DayNumber != 0 {
		t.Fatalf("expected day 0 after clear, got %s %d", r.State.Phase, r.State.DayNumber)
	}
	if r.State.GrimRevealed || r.State.Winner != "" || r.State.Nomination != nil {
		t.Fatalf("expected reveal/winner/nomination cleared")
	}
	if r.State.GrimResetCount != 1 {
		t.Fatalf("expected GrimResetCount=1 after clear, got %d", r.State.GrimResetCount)
	}
	if len(r.State.Bluffs) != 0 || len(r.State.VoteHistory) != 0 || len(r.State.Notices) != 0 || len(r.State.Whispers) != 0 || len(r.State.SpectatorChat) != 0 || len(r.State.VoiceInvites) != 0 || len(r.State.VoiceJoinRequests) != 0 || len(r.State.StorytellerPings) != 0 || len(r.State.NightMasks) != 0 || len(r.State.ActiveMyths) != 0 {
		t.Fatalf("expected bluffs, vote history, notices, whispers, spectator chat, voice invites/requests, pings, night masks, and myths cleared")
	}
	if len(r.State.Players) != 2 {
		t.Fatalf("expected seated players to remain, got %d", len(r.State.Players))
	}
	for _, p := range r.State.Players {
		if p.RoleID != "" || p.RoleRevealed || p.IsDead || !p.HasGhostVote || p.HandRaised || len(p.Reminders) != 0 {
			t.Fatalf("expected player %s state reset, got %+v", p.ID, p)
		}
	}
}

func TestCustomMythsAndScriptSwitch(t *testing.T) {
	r := NewRoom(&State{
		Code:       "MYTH01",
		HostUserID: "st-1",
		Phase:      "day",
		DayNumber:  1,
		Script: scripts.Script{
			ID:   "script-a",
			Name: "Script A",
			Roles: []scripts.Role{
				{ID: "citizen1", Name: "Citizen", Team: "citizen"},
				{ID: "script_myth", Name: "Script Myth", Team: "myth", Subtype: "rule", Ability: "From script A."},
			},
		},
	}, nil)
	st := &Client{ID: "st-1", Name: "Storyteller", IsStoryteller: true}

	// Activate script myth + platform/custom myth.
	sendAction(r, st, ActionMessage{Type: "toggle_myth", RoleID: "script_myth"})
	sendAction(r, st, ActionMessage{
		Type:   "toggle_myth",
		RoleID: "grim_newcomers_grace",
		Role: &scripts.Role{
			ID:      "grim_newcomers_grace",
			Name:    "Newcomer's Grace",
			Team:    "myth",
			Subtype: "rule",
			Ability: "Protect a newcomer.",
		},
	})

	r.mu.RLock()
	if len(r.State.ActiveMyths) != 2 || len(r.State.CustomMyths) != 1 {
		r.mu.RUnlock()
		t.Fatalf("expected 2 active myths and 1 custom myth, got active=%v custom=%v", r.State.ActiveMyths, r.State.CustomMyths)
	}
	r.mu.RUnlock()

	// Switch to Script B (without script_myth): script_myth is pruned, custom myth persists.
	sendAction(r, st, ActionMessage{
		Type: "set_script",
		Script: &scripts.Script{
			ID:    "script-b",
			Name:  "Script B",
			Roles: []scripts.Role{{ID: "citizen2", Name: "Other Citizen", Team: "citizen"}},
		},
	})
	r.mu.RLock()
	if len(r.State.ActiveMyths) != 1 || r.State.ActiveMyths[0] != "grim_newcomers_grace" {
		r.mu.RUnlock()
		t.Fatalf("expected custom myth preserved after script switch, got %v", r.State.ActiveMyths)
	}
	r.mu.RUnlock()

	// Deactivate custom myth: removed from both ActiveMyths and CustomMyths.
	sendAction(r, st, ActionMessage{Type: "toggle_myth", RoleID: "grim_newcomers_grace"})
	r.mu.RLock()
	defer r.mu.RUnlock()
	if len(r.State.ActiveMyths) != 0 || len(r.State.CustomMyths) != 0 {
		t.Fatalf("expected custom myth cleaned up on deactivate, got active=%v custom=%v", r.State.ActiveMyths, r.State.CustomMyths)
	}
}

func TestDealCustomBagAndBluffAssignments(t *testing.T) {
	r := NewRoom(&State{
		Code:       "BAG001",
		HostUserID: "st-1",
		Phase:      "day",
		DayNumber:  1,
		Script: scripts.Script{
			ID:   "test-script",
			Name: "Test Script",
			Roles: []scripts.Role{
				{ID: "washer", Name: "Washerwoman", Team: "citizen"},
				{ID: "chef", Name: "Chef", Team: "citizen"},
				{ID: "empath", Name: "Empath", Team: "citizen"},
				{ID: "monk", Name: "Monk", Team: "citizen"},
				{ID: "drunk", Name: "Drunk", Team: "stranger"},
				{ID: "poisoner", Name: "Poisoner", Team: "accomplice"},
				{ID: "imp", Name: "Imp", Team: "fiend"},
			},
		},
		Players: []*Player{
			{ID: "p1", Name: "Elena", Seat: 1, IsDead: true, RoleRevealed: true},
			{ID: "p2", Name: "Marcus", Seat: 2},
			{ID: "p3", Name: "Jonah", Seat: 3},
			{ID: "p4", Name: "Claire", Seat: 4},
		},
	}, nil)

	st := &Client{ID: "st-1", Name: "Storyteller", IsStoryteller: true}
	p1Client := &Client{ID: "p1", Name: "Elena", IsStoryteller: false}

	// Non-Storyteller cannot deal custom bag.
	sendAction(r, p1Client, ActionMessage{
		Type:        "deal_custom_bag",
		Assignments: map[string]string{"p1": "imp"},
	})
	r.mu.RLock()
	if r.State.Players[0].RoleID != "" {
		r.mu.RUnlock()
		t.Fatalf("non-Storyteller must not deal custom bag")
	}
	r.mu.RUnlock()

	// Storyteller pins p1 -> empath, p3 -> imp, and shuffles [washer, poisoner] into p2 & p4.
	sendAction(r, st, ActionMessage{
		Type: "deal_custom_bag",
		Assignments: map[string]string{
			"p1": "empath",
			"p3": "imp",
		},
		RoleIDs: []string{"washer", "poisoner"},
	})

	r.mu.RLock()
	if r.State.Players[0].RoleID != "empath" || r.State.Players[0].IsDead || r.State.Players[0].RoleRevealed {
		r.mu.RUnlock()
		t.Fatalf("expected p1 assigned empath and reset, got %+v", r.State.Players[0])
	}
	if r.State.Players[2].RoleID != "imp" {
		r.mu.RUnlock()
		t.Fatalf("expected p3 assigned imp, got %s", r.State.Players[2].RoleID)
	}
	unpinned := map[string]bool{
		r.State.Players[1].RoleID: true,
		r.State.Players[3].RoleID: true,
	}
	if !unpinned["washer"] || !unpinned["poisoner"] {
		r.mu.RUnlock()
		t.Fatalf("expected p2 and p4 to receive shuffled washer and poisoner, got %v", unpinned)
	}
	// Auto-suggested bluffs should only pick unused good roles (chef, monk, drunk).
	if len(r.State.Bluffs) != 3 {
		r.mu.RUnlock()
		t.Fatalf("expected 3 suggested unused bluffs, got %v", r.State.Bluffs)
	}
	for _, b := range r.State.Bluffs {
		if b == "empath" || b == "washer" || b == "poisoner" || b == "imp" {
			r.mu.RUnlock()
			t.Fatalf("bluff %s should not be in-play or evil", b)
		}
	}
	r.mu.RUnlock()

	// Storyteller updates bluffs and sends them directly to Jonah (p3).
	sendAction(r, st, ActionMessage{
		Type:      "update_bluffs",
		Bluffs:    []string{"chef", "monk", "drunk", "monk", "nonexistent"},
		TargetIDs: []string{"p3"},
		Title:     "Your Fiend Bluffs",
		Body:      "Safe roles not in play:",
	})

	r.mu.RLock()
	defer r.mu.RUnlock()
	if len(r.State.Bluffs) != 3 || r.State.Bluffs[0] != "chef" || r.State.Bluffs[1] != "monk" || r.State.Bluffs[2] != "drunk" {
		t.Fatalf("expected deduplicated valid bluffs [chef monk drunk], got %v", r.State.Bluffs)
	}
	if len(r.State.Notices) != 1 {
		t.Fatalf("expected 1 bluff notice sent, got %d", len(r.State.Notices))
	}
	n := r.State.Notices[0]
	if n.TargetID != "p3" || n.Title != "Your Fiend Bluffs" || len(n.RoleIDs) != 3 {
		t.Fatalf("unexpected bluff notice: %+v", n)
	}
}

func TestStartNominationIsStorytellerOnly(t *testing.T) {
	r := newTestRoomWithPlayers()
	st := &Client{ID: "st-1", Name: "Storyteller", IsStoryteller: true}
	coST := &Client{ID: "co-1", Name: "Co-ST", IsStoryteller: true}
	player := &Client{ID: "p1", Name: "Alice"}
	spectator := &Client{ID: "spec-1", Name: "Watcher", IsSpectator: true}

	r.State.Players = []*Player{
		{ID: "p1", Name: "Alice", Seat: 0},
		{ID: "p2", Name: "Bob", Seat: 1},
		{ID: "empty-1", Name: "Seat 3", Seat: 2, IsEmpty: true},
	}

	// Regular players and spectators cannot start nominations.
	sendAction(r, player, ActionMessage{Type: "start_nomination", NomineeID: "p2"})
	if r.State.Nomination != nil {
		t.Fatalf("expected player start_nomination to be ignored, got %+v", r.State.Nomination)
	}
	sendAction(r, spectator, ActionMessage{Type: "start_nomination", NomineeID: "p2"})
	if r.State.Nomination != nil {
		t.Fatalf("expected spectator start_nomination to be ignored, got %+v", r.State.Nomination)
	}

	// Empty seats cannot be nominated even by the Storyteller.
	sendAction(r, st, ActionMessage{Type: "start_nomination", NomineeID: "empty-1"})
	if r.State.Nomination != nil {
		t.Fatalf("expected empty seat nomination to be ignored, got %+v", r.State.Nomination)
	}

	// Primary Storyteller can start a nomination and specify a nominator.
	sendAction(r, st, ActionMessage{Type: "start_nomination", NomineeID: "p2", NominatorID: "p1"})
	if r.State.Nomination == nil || !r.State.Nomination.Active {
		t.Fatalf("expected Storyteller nomination to start, got %+v", r.State.Nomination)
	}
	if r.State.Nomination.NominatorID != "p1" || r.State.Nomination.Nominator != "Alice" || r.State.Nomination.NomineeID != "p2" || r.State.Nomination.Nominee != "Bob" {
		t.Fatalf("unexpected nomination details: %+v", r.State.Nomination)
	}

	// Co-Storyteller can also start a nomination.
	sendAction(r, coST, ActionMessage{Type: "start_nomination", NomineeID: "p1"})
	if r.State.Nomination == nil || r.State.Nomination.NomineeID != "p1" || r.State.Nomination.NominatorID != "co-1" {
		t.Fatalf("expected co-Storyteller nomination to succeed, got %+v", r.State.Nomination)
	}
}

func TestSwapNominationDirection(t *testing.T) {
	r := newTestRoomWithPlayers()
	st := &Client{ID: "st-1", Name: "Storyteller", IsStoryteller: true}
	player := &Client{ID: "p1", Name: "Alice"}

	r.State.Players = []*Player{
		{ID: "p1", Name: "Alice", Seat: 0},
		{ID: "p2", Name: "Bob", Seat: 1},
	}

	// Start nomination: Alice nominates Bob.
	sendAction(r, st, ActionMessage{Type: "start_nomination", NominatorID: "p1", NomineeID: "p2"})

	// Regular players cannot swap.
	sendAction(r, player, ActionMessage{Type: "swap_nomination"})
	if r.State.Nomination.NominatorID != "p1" || r.State.Nomination.NomineeID != "p2" {
		t.Fatalf("expected player swap_nomination to be ignored, got %+v", r.State.Nomination)
	}

	// Storyteller can swap while nomination is ready.
	sendAction(r, st, ActionMessage{Type: "swap_nomination"})
	if r.State.Nomination.NominatorID != "p2" || r.State.Nomination.Nominator != "Bob" ||
		r.State.Nomination.NomineeID != "p1" || r.State.Nomination.Nominee != "Alice" {
		t.Fatalf("expected swapped nomination Bob -> Alice, got %+v", r.State.Nomination)
	}

	// Swap is ignored when nominator is the Storyteller (not a seated player).
	sendAction(r, st, ActionMessage{Type: "start_nomination", NomineeID: "p2"})
	sendAction(r, st, ActionMessage{Type: "swap_nomination"})
	if r.State.Nomination.NominatorID != "st-1" || r.State.Nomination.NomineeID != "p2" {
		t.Fatalf("expected Storyteller-nominated swap to be ignored, got %+v", r.State.Nomination)
	}

	// Swap is ignored once the vote is locked.
	sendAction(r, st, ActionMessage{Type: "start_nomination", NominatorID: "p1", NomineeID: "p2"})
	sendAction(r, st, ActionMessage{Type: "lock_vote"})
	sendAction(r, st, ActionMessage{Type: "swap_nomination"})
	if r.State.Nomination.NominatorID != "p1" || r.State.Nomination.NomineeID != "p2" {
		t.Fatalf("expected locked nomination swap to be ignored, got %+v", r.State.Nomination)
	}
}

func TestSelfNomination(t *testing.T) {
	r := newTestRoomWithPlayers()
	st := &Client{ID: "st-1", Name: "Storyteller", IsStoryteller: true}

	r.State.Players = []*Player{
		{ID: "p1", Name: "Alice", Seat: 0},
		{ID: "p2", Name: "Bob", Seat: 1},
	}

	// Storyteller can start a self-nomination where NominatorID == NomineeID.
	sendAction(r, st, ActionMessage{Type: "start_nomination", NominatorID: "p1", NomineeID: "p1"})
	if r.State.Nomination == nil || !r.State.Nomination.Active {
		t.Fatalf("expected self-nomination to start, got %+v", r.State.Nomination)
	}
	if r.State.Nomination.NominatorID != "p1" || r.State.Nomination.Nominator != "Alice" ||
		r.State.Nomination.NomineeID != "p1" || r.State.Nomination.Nominee != "Alice" {
		t.Fatalf("expected self-nomination Alice -> Alice, got %+v", r.State.Nomination)
	}

	// Swapping a self-nomination keeps Alice -> Alice safely.
	sendAction(r, st, ActionMessage{Type: "swap_nomination"})
	if r.State.Nomination.NominatorID != "p1" || r.State.Nomination.NomineeID != "p1" {
		t.Fatalf("expected self-nomination after swap to remain p1 -> p1, got %+v", r.State.Nomination)
	}
}

func TestVacateAndClaimSeat(t *testing.T) {
	r := newTestRoomWithPlayers()
	st := &Client{ID: "st", Name: "Storyteller", IsStoryteller: true, Send: make(chan []byte, 16)}
	p1 := &Client{ID: "p1", Name: "Alice", Pronouns: "she/her", Send: make(chan []byte, 16)}
	p2 := &Client{ID: "p2", Name: "Bram", Pronouns: "he/him", Send: make(chan []byte, 16)}
	spec := &Client{ID: "spec1", Name: "Iris", Pronouns: "they/them", IsSpectator: true, Send: make(chan []byte, 16)}

	r.AddClient(st)
	r.AddClient(p1)
	r.AddClient(p2)
	r.AddClient(spec)
	// Non-Storyteller cannot create seats via take_seat when no empty seats exist.
	sendAction(r, p1, ActionMessage{Type: "take_seat"})
	if len(r.State.Players) != 0 || !p1.IsSpectator {
		t.Fatalf("expected take_seat with no open seats not to add a seat, got players=%d spec=%v", len(r.State.Players), p1.IsSpectator)
	}
	// Storyteller adds two open seats, then Alice and Bram sit down before roles are dealt.
	sendAction(r, st, ActionMessage{Type: "add_seat"})
	sendAction(r, st, ActionMessage{Type: "add_seat"})
	sendAction(r, p1, ActionMessage{Type: "take_seat"})
	sendAction(r, p2, ActionMessage{Type: "take_seat"})

	// Assign a role and reminder to Alice's seat (seat 0).
	r.State.Players[0].RoleID = "role_watchman"
	r.State.Players[0].Reminders = []ReminderToken{{ID: "rem1", Label: "Checked"}}

	// 1. Seated player (Alice) voluntarily vacates her own seat and moves to Spectator.
	sendAction(r, p1, ActionMessage{Type: "vacate_seat"})
	if !r.State.Players[0].IsEmpty {
		t.Fatalf("expected seat 0 to be open after self-vacate")
	}
	if r.State.Players[0].RoleID != "role_watchman" || len(r.State.Players[0].Reminders) != 1 {
		t.Fatalf("expected vacated seat to preserve role and reminders, got %+v", r.State.Players[0])
	}
	if !p1.IsSpectator {
		t.Fatalf("expected self-vacating player to transition to Spectator")
	}

	// 2. Spectator (Iris) requests the open seat 0 (roles are dealt, so ST must approve) and inherits its role & reminders.
	openSeat0ID := r.State.Players[0].ID
	sendAction(r, spec, ActionMessage{Type: "claim_seat", TargetID: openSeat0ID})
	if !r.State.Players[0].IsEmpty || len(r.State.SeatMoveRequests) != 1 || !r.State.SeatMoveRequests[0].FromSpectator {
		t.Fatalf("expected Iris's mid-game claim_seat to queue a spectator seat request, got reqs=%+v", r.State.SeatMoveRequests)
	}
	sendAction(r, st, ActionMessage{Type: "respond_seat_move", TargetID: r.State.SeatMoveRequests[0].ID, Choice: "approve"})
	if r.State.Players[0].IsEmpty || r.State.Players[0].ID != "spec1" || r.State.Players[0].Name != "Iris" {
		t.Fatalf("expected Iris to claim seat 0 after ST approval, got %+v", r.State.Players[0])
	}
	if r.State.Players[0].RoleID != "role_watchman" || len(r.State.Players[0].Reminders) != 1 {
		t.Fatalf("expected claimed seat to preserve role and reminders, got %+v", r.State.Players[0])
	}
	if spec.IsSpectator {
		t.Fatalf("expected claiming spectator to leave spectator mode")
	}
	for _, sp := range r.State.Spectators {
		if sp.ID == "spec1" {
			t.Fatalf("expected spec1 to be removed from Spectators list after claiming seat")
		}
	}

	// 3. Storyteller vacates Bram (seat 1); Alice (now a spectator) requests seat 1 and ST approves.
	r.State.Players[1].RoleID = "role_healer"
	sendAction(r, st, ActionMessage{Type: "vacate_seat", TargetID: "p2", Ban: false})
	if !r.State.Players[1].IsEmpty {
		t.Fatalf("expected seat 1 to be open after ST vacate_seat")
	}
	openSeat1ID := r.State.Players[1].ID

	// Occupied seat 0 cannot be claimed by Alice.
	sendAction(r, p1, ActionMessage{Type: "claim_seat", TargetID: "spec1"})
	if r.State.Players[0].ID != "spec1" {
		t.Fatalf("claiming an occupied seat must be ignored")
	}

	// Open seat 1 can be requested by Alice and approved by ST.
	sendAction(r, p1, ActionMessage{Type: "claim_seat", TargetID: openSeat1ID})
	if len(r.State.SeatMoveRequests) != 1 {
		t.Fatalf("expected Alice's mid-game claim_seat to queue a request, got %+v", r.State.SeatMoveRequests)
	}
	sendAction(r, st, ActionMessage{Type: "respond_seat_move", TargetID: r.State.SeatMoveRequests[0].ID, Choice: "approve"})
	if r.State.Players[1].IsEmpty || r.State.Players[1].ID != "p1" || r.State.Players[1].RoleID != "role_healer" {
		t.Fatalf("expected Alice to claim seat 1 and inherit role_healer, got %+v", r.State.Players[1])
	}
	if p1.IsSpectator {
		t.Fatalf("expected Alice to be seated after claiming seat 1")
	}

	// 4. Seated player (Iris at seat 0) claims a newly opened seat 2 after tokens are dealt -> requires ST approval.
	sendAction(r, st, ActionMessage{Type: "add_seat"})
	openSeat2ID := r.State.Players[2].ID
	sendAction(r, spec, ActionMessage{Type: "claim_seat", TargetID: openSeat2ID})
	if r.State.Players[0].IsEmpty || r.State.Players[0].ID != "spec1" {
		t.Fatalf("expected Iris to stay in seat 0 until ST approves move, got %+v", r.State.Players[0])
	}
	if len(r.State.SeatMoveRequests) != 1 {
		t.Fatalf("expected 1 pending seat move request, got %d", len(r.State.SeatMoveRequests))
	}
	reqID := r.State.SeatMoveRequests[0].ID
	// Privacy: ST and requester see the request; other seated players do not.
	if len(r.State.ViewFor("st", true).SeatMoveRequests) != 1 {
		t.Fatalf("expected ST to see pending seat move request")
	}
	if len(r.State.ViewFor("spec1", false).SeatMoveRequests) != 1 {
		t.Fatalf("expected requester to see their own pending seat move request")
	}
	if len(r.State.ViewFor("p1", false).SeatMoveRequests) != 0 {
		t.Fatalf("expected other players not to see another player's seat move request")
	}
	// Non-ST cannot approve the request.
	sendAction(r, p1, ActionMessage{Type: "respond_seat_move", TargetID: reqID, Choice: "approve"})
	if len(r.State.SeatMoveRequests) != 1 || r.State.Players[0].ID != "spec1" {
		t.Fatalf("expected non-ST approval to be ignored")
	}
	// ST approves -> Iris moves to seat 2 and seat 0 stays open.
	sendAction(r, st, ActionMessage{Type: "respond_seat_move", TargetID: reqID, Choice: "approve"})
	if len(r.State.SeatMoveRequests) != 0 {
		t.Fatalf("expected seat move request to clear after approval, got %d", len(r.State.SeatMoveRequests))
	}
	if !r.State.Players[0].IsEmpty {
		t.Fatalf("expected Iris's previous seat 0 to stay open after ST-approved move to seat 2")
	}
	if r.State.Players[2].IsEmpty || r.State.Players[2].ID != "spec1" {
		t.Fatalf("expected Iris to now occupy seat 2, got %+v", r.State.Players[2])
	}
}

func TestSeatMoveBeforeAndAfterTokensDealt(t *testing.T) {
	r := newTestRoomWithPlayers()
	st := &Client{ID: "st", Name: "Storyteller", IsStoryteller: true, Send: make(chan []byte, 16)}
	p1 := &Client{ID: "p1", Name: "Alice", IsSpectator: true, Send: make(chan []byte, 16)}
	r.AddClient(st)
	r.AddClient(p1)
	sendAction(r, st, ActionMessage{Type: "add_seat"})
	sendAction(r, p1, ActionMessage{Type: "take_seat"})
	sendAction(r, st, ActionMessage{Type: "add_seat"})

	// Before tokens are dealt, a seated player can move immediately without ST approval.
	if r.State.ViewFor("p1", false).RolesDealt {
		t.Fatalf("expected rolesDealt=false before roles are assigned")
	}
	openSeat1ID := r.State.Players[1].ID
	sendAction(r, p1, ActionMessage{Type: "claim_seat", TargetID: openSeat1ID})
	if !r.State.Players[0].IsEmpty || r.State.Players[1].ID != "p1" || len(r.State.SeatMoveRequests) != 0 {
		t.Fatalf("expected immediate seat move before roles are dealt, got players=%+v reqs=%+v", r.State.Players, r.State.SeatMoveRequests)
	}

	// Deal a role token; now moving seats requires ST approval.
	r.State.Players[1].RoleID = "empath"
	if !r.State.ViewFor("p1", false).RolesDealt {
		t.Fatalf("expected rolesDealt=true after a role is assigned")
	}
	openSeat0ID := r.State.Players[0].ID
	sendAction(r, p1, ActionMessage{Type: "claim_seat", TargetID: openSeat0ID})
	if len(r.State.SeatMoveRequests) != 1 || r.State.Players[1].ID != "p1" {
		t.Fatalf("expected seat move request to be queued after roles are dealt")
	}

	// Requester can cancel their own pending request.
	sendAction(r, p1, ActionMessage{Type: "respond_seat_move", TargetID: r.State.SeatMoveRequests[0].ID, Choice: "cancel"})
	if len(r.State.SeatMoveRequests) != 0 || r.State.Players[1].ID != "p1" {
		t.Fatalf("expected requester cancel to clear request without moving")
	}

	// Request again and have ST decline.
	sendAction(r, p1, ActionMessage{Type: "claim_seat", TargetID: openSeat0ID})
	if len(r.State.SeatMoveRequests) != 1 {
		t.Fatalf("expected 1 seat move request")
	}
	sendAction(r, st, ActionMessage{Type: "respond_seat_move", TargetID: r.State.SeatMoveRequests[0].ID, Choice: "decline"})
	if len(r.State.SeatMoveRequests) != 0 || r.State.Players[1].ID != "p1" {
		t.Fatalf("expected ST decline to clear request and leave player in seat 1")
	}

	// Once a winner is declared, seat approval is no longer required.
	sendAction(r, st, ActionMessage{Type: "declare_winner", Winner: "good"})
	if r.State.ViewFor("p1", false).SeatApprovalRequired {
		t.Fatalf("expected seatApprovalRequired=false after winner is declared")
	}
	sendAction(r, p1, ActionMessage{Type: "claim_seat", TargetID: openSeat0ID})
	if r.State.Players[0].ID != "p1" || !r.State.Players[1].IsEmpty || len(r.State.SeatMoveRequests) != 0 {
		t.Fatalf("expected immediate seat move after winner is declared, got players=%+v reqs=%+v", r.State.Players, r.State.SeatMoveRequests)
	}

	// Resetting the game also clears the seat approval requirement.
	r.State.Winner = ""
	r.State.Players[0].RoleID = "empath"
	if !r.State.ViewFor("p1", false).SeatApprovalRequired {
		t.Fatalf("expected seatApprovalRequired=true while game is active without winner")
	}
	sendAction(r, st, ActionMessage{Type: "clear_grimoire"})
	if r.State.ViewFor("p1", false).SeatApprovalRequired {
		t.Fatalf("expected seatApprovalRequired=false after resetting/clearing grimoire")
	}
}

func TestSwapSeats(t *testing.T) {
	r := newTestRoomWithPlayers()
	st := &Client{ID: "st-1", Name: "Storyteller", IsStoryteller: true}
	coST := &Client{ID: "co-1", Name: "Co-ST", IsStoryteller: true}
	player := &Client{ID: "p1", Name: "Alice"}

	r.State.Players = []*Player{
		{ID: "p1", Name: "Alice", Seat: 0, RoleID: "role_a", Reminders: []ReminderToken{{ID: "r1", Label: "Poisoned"}}},
		{ID: "p2", Name: "Bob", Seat: 1, RoleID: "role_b", IsDead: true},
		{ID: "seat_open", Name: "Seat 3", Seat: 2, IsEmpty: true},
	}

	// Regular players cannot swap seats.
	sendAction(r, player, ActionMessage{Type: "swap_seats", FromID: "p1", ToID: "p2"})
	if r.State.Players[0].ID != "p1" || r.State.Players[1].ID != "p2" {
		t.Fatalf("expected player swap_seats to be ignored, got order [%s, %s, %s]", r.State.Players[0].ID, r.State.Players[1].ID, r.State.Players[2].ID)
	}

	// Storyteller swaps two occupied seats: player state, roles, and reminders move together.
	sendAction(r, st, ActionMessage{Type: "swap_seats", FromID: "p1", ToID: "p2"})
	if r.State.Players[0].ID != "p2" || r.State.Players[0].Seat != 0 || !r.State.Players[0].IsDead {
		t.Fatalf("expected Bob in seat 0 after swap, got %+v", r.State.Players[0])
	}
	if r.State.Players[1].ID != "p1" || r.State.Players[1].Seat != 1 || r.State.Players[1].RoleID != "role_a" || len(r.State.Players[1].Reminders) != 1 {
		t.Fatalf("expected Alice in seat 1 with role and reminders intact, got %+v", r.State.Players[1])
	}

	// Co-Storyteller swaps an occupied seat with an empty seat: empty seat label updates to new seat number.
	sendAction(r, coST, ActionMessage{Type: "swap_seats", FromID: "p2", ToID: "seat_open"})
	if r.State.Players[0].ID != "seat_open" || r.State.Players[0].Seat != 0 || r.State.Players[0].Name != "Seat 1" {
		t.Fatalf("expected empty seat in index 0 to be named Seat 1, got %+v", r.State.Players[0])
	}
	if r.State.Players[2].ID != "p2" || r.State.Players[2].Seat != 2 {
		t.Fatalf("expected Bob in seat 2, got %+v", r.State.Players[2])
	}

	// Swapping is blocked while a vote sweep is running or paused.
	r.State.Nomination = &Nomination{
		NominatorID: "p1",
		NomineeID:   "p2",
		Active:      true,
		VoteStatus:  "running",
	}
	sendAction(r, st, ActionMessage{Type: "swap_seats", FromID: "p1", ToID: "p2"})
	if r.State.Players[1].ID != "p1" || r.State.Players[2].ID != "p2" {
		t.Fatalf("expected swap_seats to be blocked during running vote sweep")
	}

	r.State.Nomination.VoteStatus = "paused"
	sendAction(r, st, ActionMessage{Type: "swap_seats", FromID: "p1", ToID: "p2"})
	if r.State.Players[1].ID != "p1" || r.State.Players[2].ID != "p2" {
		t.Fatalf("expected swap_seats to be blocked during paused vote sweep")
	}

	// Swapping is allowed when nomination is ready (before sweep starts).
	r.State.Nomination.VoteStatus = "ready"
	sendAction(r, st, ActionMessage{Type: "swap_seats", FromID: "p1", ToID: "p2"})
	if r.State.Players[1].ID != "p2" || r.State.Players[2].ID != "p1" {
		t.Fatalf("expected swap_seats to succeed while nomination is ready, got [%s, %s]", r.State.Players[1].ID, r.State.Players[2].ID)
	}
}

func TestMoveSeat(t *testing.T) {
	r := newTestRoomWithPlayers()
	st := &Client{ID: "st-1", Name: "Storyteller", IsStoryteller: true}
	player := &Client{ID: "p1", Name: "Alice"}

	r.State.Players = []*Player{
		{ID: "p0", Name: "Alice", Seat: 0},
		{ID: "p1", Name: "Polly", Seat: 1, RoleID: "role_a", Reminders: []ReminderToken{{ID: "r1", Label: "Drunk"}}},
		{ID: "p2", Name: "Charlie", Seat: 2},
		{ID: "seat_open", Name: "Seat 4", Seat: 3, IsEmpty: true},
		{ID: "p4", Name: "Bob", Seat: 4},
	}

	idx3 := 3
	// Regular players cannot move seats.
	sendAction(r, player, ActionMessage{Type: "move_seat", FromID: "p1", TargetIndex: &idx3})
	if r.State.Players[1].ID != "p1" {
		t.Fatalf("expected player move_seat to be ignored")
	}

	// Move Polly (seat 1) to index 3 (between Seat 4 / open and Bob):
	// expected order: [p0, p2, seat_open, p1, p4]
	sendAction(r, st, ActionMessage{Type: "move_seat", FromID: "p1", TargetIndex: &idx3})
	wantOrder := []string{"p0", "p2", "seat_open", "p1", "p4"}
	for i, wantID := range wantOrder {
		if r.State.Players[i].ID != wantID {
			t.Fatalf("at index %d: got %s, want %s", i, r.State.Players[i].ID, wantID)
		}
		if r.State.Players[i].Seat != i {
			t.Fatalf("at index %d: expected Seat=%d, got %d", i, i, r.State.Players[i].Seat)
		}
	}
	if r.State.Players[2].Name != "Seat 3" {
		t.Fatalf("expected shifted empty seat at index 2 to be renamed Seat 3, got %q", r.State.Players[2].Name)
	}
	if r.State.Players[3].RoleID != "role_a" || len(r.State.Players[3].Reminders) != 1 {
		t.Fatalf("expected moved player to preserve role and reminders, got %+v", r.State.Players[3])
	}

	// Move Bob (index 4) to index 0 (before Alice):
	idx0 := 0
	sendAction(r, st, ActionMessage{Type: "move_seat", FromID: "p4", TargetIndex: &idx0})
	if r.State.Players[0].ID != "p4" || r.State.Players[1].ID != "p0" {
		t.Fatalf("expected Bob at index 0 and Alice at index 1, got [%s, %s]", r.State.Players[0].ID, r.State.Players[1].ID)
	}

	// Blocked while vote sweep is running.
	r.State.Nomination = &Nomination{
		NominatorID: "p0",
		NomineeID:   "p4",
		Active:      true,
		VoteStatus:  "running",
	}
	idx2 := 2
	sendAction(r, st, ActionMessage{Type: "move_seat", FromID: "p4", TargetIndex: &idx2})
	if r.State.Players[0].ID != "p4" {
		t.Fatalf("expected move_seat to be blocked during running vote sweep")
	}
}

func TestDealRandomRolesSetupModifiers(t *testing.T) {
	makePlayers := func(n int) []*Player {
		ps := make([]*Player, n)
		for i := 0; i < n; i++ {
			ps[i] = &Player{ID: "p" + string(rune('a'+i)), Name: "Player", Seat: i}
		}
		return ps
	}

	// 1. 7-player game (base: 5 Citizens, 0 Strangers, 1 Accomplice, 1 Fiend) with Magnate as the only Accomplice:
	// Magnate adds +2 Strangers (replacing 2 Citizens) -> must deal 3 Citizens, 2 Strangers, 1 Accomplice, 1 Fiend.
	r := newTestRoomWithPlayers()
	st := &Client{ID: "st-1", Name: "Storyteller", IsStoryteller: true}
	r.State.Players = makePlayers(7)
	r.State.Script = scripts.Script{
		Name: "Setup Modifier Test",
		Roles: []scripts.Role{
			{ID: "c1", Name: "C1", Team: "citizen"},
			{ID: "c2", Name: "C2", Team: "citizen"},
			{ID: "c3", Name: "C3", Team: "citizen"},
			{ID: "c4", Name: "C4", Team: "citizen"},
			{ID: "c5", Name: "C5", Team: "citizen"},
			{ID: "c6", Name: "C6", Team: "citizen"},
			{ID: "s1", Name: "S1", Team: "stranger", Setup: true, Ability: "You believe you are a Citizen."},
			{ID: "s2", Name: "S2", Team: "stranger"},
			{ID: "s3", Name: "S3", Team: "stranger"},
			{ID: "s4", Name: "S4", Team: "stranger"},
			{ID: "magnate", Name: "Magnate", Team: "accomplice", Setup: true, Ability: "Setup adds two extra Strangers (replacing two Citizens)."},
			{ID: "fiend1", Name: "Fiend", Team: "fiend"},
		},
	}

	sendAction(r, st, ActionMessage{Type: "deal_random_roles"})
	roleByID := make(map[string]scripts.Role, len(r.State.Script.Roles))
	for _, role := range r.State.Script.Roles {
		roleByID[role.ID] = role
	}
	counts := map[string]int{}
	for _, p := range r.State.Players {
		counts[roleByID[p.RoleID].Team]++
	}
	if counts["stranger"] != 2 || counts["citizen"] != 3 || counts["accomplice"] != 1 || counts["fiend"] != 1 {
		t.Fatalf("7-player +2 Stranger game expected 3c/2s/1a/1f, got %+v", counts)
	}

	// 2. 8-player game (base: 5c/1s/1a/1f) with Possessor (+1 Stranger) -> 4c/2s/1a/1f.
	r.State.Players = makePlayers(8)
	r.State.Script.Roles = []scripts.Role{
		{ID: "c1", Name: "C1", Team: "citizen"},
		{ID: "c2", Name: "C2", Team: "citizen"},
		{ID: "c3", Name: "C3", Team: "citizen"},
		{ID: "c4", Name: "C4", Team: "citizen"},
		{ID: "c5", Name: "C5", Team: "citizen"},
		{ID: "c6", Name: "C6", Team: "citizen"},
		{ID: "s1", Name: "S1", Team: "stranger"},
		{ID: "s2", Name: "S2", Team: "stranger"},
		{ID: "s3", Name: "S3", Team: "stranger"},
		{ID: "a1", Name: "A1", Team: "accomplice"},
		{ID: "possessor", Name: "Possessor", Team: "fiend", Setup: true, Ability: "Setup adds one extra Stranger."},
	}
	sendAction(r, st, ActionMessage{Type: "deal_random_roles"})
	roleByID = make(map[string]scripts.Role, len(r.State.Script.Roles))
	for _, role := range r.State.Script.Roles {
		roleByID[role.ID] = role
	}
	counts = map[string]int{}
	for _, p := range r.State.Players {
		counts[roleByID[p.RoleID].Team]++
	}
	if counts["stranger"] != 2 || counts["citizen"] != 4 || counts["accomplice"] != 1 || counts["fiend"] != 1 {
		t.Fatalf("8-player Possessor game expected 4c/2s/1a/1f, got %+v", counts)
	}

	// 3. 8-player game (base: 5c/1s/1a/1f) with Necromancer (-1 Stranger) -> 6c/0s/1a/1f.
	r.State.Players = makePlayers(8)
	r.State.Script.Roles[len(r.State.Script.Roles)-1] = scripts.Role{
		ID: "necro", Name: "Necromancer", Team: "fiend", Setup: true, Ability: "Setup removes one Stranger.",
	}
	sendAction(r, st, ActionMessage{Type: "deal_random_roles"})
	roleByID = make(map[string]scripts.Role, len(r.State.Script.Roles))
	for _, role := range r.State.Script.Roles {
		roleByID[role.ID] = role
	}
	counts = map[string]int{}
	for _, p := range r.State.Players {
		counts[roleByID[p.RoleID].Team]++
	}
	if counts["stranger"] != 0 || counts["citizen"] != 6 || counts["accomplice"] != 1 || counts["fiend"] != 1 {
		t.Fatalf("8-player Necromancer game expected 6c/0s/1a/1f, got %+v", counts)
	}
}

func TestDealRandomRolesNoDuplicatesAndPreservesAssigned(t *testing.T) {
	makePlayers := func(n int) []*Player {
		ps := make([]*Player, n)
		for i := 0; i < n; i++ {
			ps[i] = &Player{ID: fmt.Sprintf("p%d", i+1), Name: fmt.Sprintf("Player %d", i+1), Seat: i, HasGhostVote: true}
		}
		return ps
	}

	sixRoles := []scripts.Role{
		{ID: "c1", Name: "C1", Team: "citizen"},
		{ID: "c2", Name: "C2", Team: "citizen"},
		{ID: "c3", Name: "C3", Team: "citizen"},
		{ID: "s1", Name: "S1", Team: "stranger"},
		{ID: "a1", Name: "A1", Team: "accomplice"},
		{ID: "f1", Name: "F1", Team: "fiend"},
	}

	t.Run("15 players on 6-role script never duplicates roles", func(t *testing.T) {
		r := newTestRoomWithPlayers()
		st := &Client{ID: "st-1", Name: "Storyteller", IsStoryteller: true}
		r.State.Players = makePlayers(15)
		r.State.Script = scripts.Script{ID: "small", Name: "Small Script", Roles: sixRoles}

		sendAction(r, st, ActionMessage{Type: "deal_random_roles"})

		seen := map[string]int{}
		assigned := 0
		unassigned := 0
		for _, p := range r.State.Players {
			if p.RoleID == "" {
				unassigned++
				continue
			}
			assigned++
			seen[p.RoleID]++
			if seen[p.RoleID] > 1 {
				t.Fatalf("duplicate role %q assigned when dealing 15 players on 6-role script", p.RoleID)
			}
		}
		if assigned != 6 || unassigned != 9 {
			t.Fatalf("expected 6 assigned and 9 unassigned seats, got assigned=%d unassigned=%d", assigned, unassigned)
		}
	})

	t.Run("preserves pre-assigned Wanderer and core role", func(t *testing.T) {
		r := newTestRoomWithPlayers()
		st := &Client{ID: "st-1", Name: "Storyteller", IsStoryteller: true}
		r.State.Players = makePlayers(7)
		wandererRole := scripts.Role{ID: "trav_guide", Name: "Guide", Team: "wanderer"}
		r.State.Script = scripts.Script{
			ID:    "preserve",
			Name:  "Preserve Script",
			Roles: append(append([]scripts.Role{}, sixRoles...), wandererRole),
		}
		// Pre-assign Seat 0 as Wanderer and Seat 1 as Fiend.
		r.State.Players[0].RoleID = "trav_guide"
		r.State.Players[0].RoleRevealed = true
		r.State.Players[0].Alignment = "good"
		r.State.Players[0].Reminders = []ReminderToken{{ID: "rem-1", Label: "Marked", Color: "#b88428"}}

		r.State.Players[1].RoleID = "f1"

		sendAction(r, st, ActionMessage{Type: "deal_random_roles"})

		if r.State.Players[0].RoleID != "trav_guide" || !r.State.Players[0].RoleRevealed || r.State.Players[0].Alignment != "good" || len(r.State.Players[0].Reminders) != 1 {
			t.Fatalf("expected pre-assigned Wanderer to remain intact, got %+v", r.State.Players[0])
		}
		if r.State.Players[1].RoleID != "f1" {
			t.Fatalf("expected pre-assigned Fiend f1 to remain intact, got %q", r.State.Players[1].RoleID)
		}
		seen := map[string]int{}
		for _, p := range r.State.Players {
			if p.RoleID == "" {
				t.Fatalf("expected all 7 seats to have unique roles, seat %d is empty", p.Seat)
			}
			seen[p.RoleID]++
			if seen[p.RoleID] > 1 {
				t.Fatalf("duplicate role %q assigned across seats", p.RoleID)
			}
		}
	})
}

func TestDisguisedRolesPrivacyAndSelection(t *testing.T) {
	sc := scripts.Script{
		ID:   "disguise_test",
		Name: "Disguise Test",
		Roles: []scripts.Role{
			{ID: "c1", Name: "Washer", Team: "citizen"},
			{ID: "c2", Name: "Chef", Team: "citizen"},
			{ID: "c3", Name: "Empath", Team: "citizen"},
			{ID: "drunk", Name: "Drunk", Team: "stranger", Setup: true, DisguiseTeams: []string{"citizen"}, Ability: "You believe you are a Citizen."},
			{ID: "lunatic", Name: "Lunatic", Team: "stranger", Setup: true, DisguiseTeams: []string{"fiend"}, Ability: "You believe you are a Fiend."},
			{ID: "a1", Name: "Poisoner", Team: "accomplice"},
			{ID: "f1", Name: "Imp", Team: "fiend"},
			{ID: "f2", Name: "Pukka", Team: "fiend"},
		},
	}
	r := NewRoom(&State{
		Code:       "DSG1",
		Name:       "Disguise Table",
		HostUserID: "st1",
		HostName:   "ST",
		Phase:      "day",
		DayNumber:  1,
		Script:     sc,
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, HasGhostVote: true},
			{ID: "p2", Name: "Bob", Seat: 1, HasGhostVote: true},
			{ID: "p3", Name: "Cara", Seat: 2, HasGhostVote: true},
			{ID: "p4", Name: "Dan", Seat: 3, HasGhostVote: true},
		},
	}, nil)
	st := &Client{ID: "st1", Name: "ST", IsStoryteller: true}

	// Deal custom bag with explicit disguise for Drunk ("c2") and auto-random for Lunatic ("").
	sendAction(r, st, ActionMessage{
		Type: "deal_custom_bag",
		Assignments: map[string]string{
			"p1": "drunk",
			"p2": "lunatic",
			"p3": "c1",
			"p4": "f1",
		},
		PerceivedRoles: map[string]string{
			"drunk": "c2",
		},
	})

	// Storyteller sees true RoleID AND PerceivedRoleID for both disguised seats.
	stView := r.State.ViewFor("st1", true)
	if stView.Players[0].RoleID != "drunk" || stView.Players[0].PerceivedRoleID != "c2" {
		t.Fatalf("ST expected p1 drunk/c2, got %s/%s", stView.Players[0].RoleID, stView.Players[0].PerceivedRoleID)
	}
	if stView.Players[1].RoleID != "lunatic" || stView.Players[1].PerceivedRoleID != "f2" {
		t.Fatalf("ST expected p2 lunatic/f2 (out-of-play fiend), got %s/%s", stView.Players[1].RoleID, stView.Players[1].PerceivedRoleID)
	}

	// Drunk player ONLY sees "c2" as their RoleID and never receives "drunk" or PerceivedRoleID.
	p1View := r.State.ViewFor("p1", false)
	if p1View.Players[0].RoleID != "c2" || p1View.Players[0].PerceivedRoleID != "" {
		t.Fatalf("Drunk player expected to see c2 with empty PerceivedRoleID, got %s/%s", p1View.Players[0].RoleID, p1View.Players[0].PerceivedRoleID)
	}
	if p1View.Players[1].RoleID != "" || p1View.Players[1].PerceivedRoleID != "" {
		t.Fatalf("Drunk player should not see p2 role, got %s/%s", p1View.Players[1].RoleID, p1View.Players[1].PerceivedRoleID)
	}

	// Lunatic player ONLY sees "f2" as their RoleID and never receives "lunatic".
	p2View := r.State.ViewFor("p2", false)
	if p2View.Players[1].RoleID != "f2" || p2View.Players[1].PerceivedRoleID != "" {
		t.Fatalf("Lunatic player expected to see f2 with empty PerceivedRoleID, got %s/%s", p2View.Players[1].RoleID, p2View.Players[1].PerceivedRoleID)
	}

	// Manually assigning Drunk to p3 auto-picks an out-of-play Citizen so p3 is never spoiled.
	sendAction(r, st, ActionMessage{Type: "assign_role", TargetID: "p3", RoleID: "drunk"})
	p3View := r.State.ViewFor("p3", false)
	if p3View.Players[2].RoleID == "" || p3View.Players[2].RoleID == "drunk" {
		t.Fatalf("Manually assigned Drunk must not see drunk token, got %q", p3View.Players[2].RoleID)
	}

	// Storyteller can override perceived role explicitly via set_perceived_role.
	sendAction(r, st, ActionMessage{Type: "set_perceived_role", TargetID: "p3", PerceivedRoleID: "c3"})
	p3View = r.State.ViewFor("p3", false)
	if p3View.Players[2].RoleID != "c3" || p3View.Players[2].PerceivedRoleID != "" {
		t.Fatalf("Expected p3 to see overridden c3, got %s/%s", p3View.Players[2].RoleID, p3View.Players[2].PerceivedRoleID)
	}
}

func TestFairCoinCastLot(t *testing.T) {
	r := NewRoom(&State{
		Code:       "COIN",
		HostUserID: "st1",
		HostName:   "Storyteller",
		Phase:      "day",
		DayNumber:  1,
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 1, HasGhostVote: true},
		},
		Spectators: []*Spectator{
			{ID: "spec1", Name: "Watcher", Connected: true},
		},
	}, nil)
	st := &Client{ID: "st1", Name: "Storyteller", IsStoryteller: true}
	p1 := &Client{ID: "p1", Name: "Alice", IsStoryteller: false}

	// Casting without Fair Coin myth active is ignored.
	sendAction(r, st, ActionMessage{Type: "cast_lot", LotKind: "coin", Title: "Tiebreak"})
	if r.State.LastLot != nil {
		t.Fatalf("expected LastLot to remain nil when Fair Coin myth is inactive")
	}

	// Activate Fair Coin myth.
	sendAction(r, st, ActionMessage{
		Type:   "toggle_myth",
		RoleID: "grim_fair_coin",
		Role: &scripts.Role{
			ID:      "grim_fair_coin",
			Name:    "Fair Coin",
			Team:    "myth",
			Subtype: "rule",
			Ability: "Resolve deadlocks by lot.",
		},
	})

	// Non-storytellers cannot cast lots.
	sendAction(r, p1, ActionMessage{Type: "cast_lot", LotKind: "coin"})
	if r.State.LastLot != nil {
		t.Fatalf("expected non-storyteller cast_lot to be ignored")
	}

	// Storyteller flips a coin.
	sendAction(r, st, ActionMessage{Type: "cast_lot", LotKind: "coin", Title: "Who dies?"})
	if r.State.LastLot == nil {
		t.Fatalf("expected LastLot to be populated after coin flip")
	}
	if r.State.LastLot.Kind != "coin" || r.State.LastLot.Sides != 2 {
		t.Fatalf("unexpected coin lot metadata: %+v", r.State.LastLot)
	}
	if r.State.LastLot.Outcome != "Heads" && r.State.LastLot.Outcome != "Tails" {
		t.Fatalf("expected Heads or Tails, got %q", r.State.LastLot.Outcome)
	}
	if r.State.LastLot.Label != "Who dies?" {
		t.Fatalf("expected label 'Who dies?', got %q", r.State.LastLot.Label)
	}

	// Seated players and spectators both receive LastLot in ViewFor.
	if p1View := r.State.ViewFor("p1", false); p1View.LastLot == nil || p1View.LastLot.ID != r.State.LastLot.ID {
		t.Fatalf("expected seated player to see LastLot")
	}
	if specView := r.State.ViewFor("spec1", false, true); specView.LastLot == nil || specView.LastLot.ID != r.State.LastLot.ID {
		t.Fatalf("expected spectator to see LastLot")
	}

	// Storyteller rolls a d20.
	sendAction(r, st, ActionMessage{Type: "cast_lot", LotKind: "die", LotSides: 20, Title: "Random seat"})
	if r.State.LastLot == nil || r.State.LastLot.Kind != "die" || r.State.LastLot.Sides != 20 {
		t.Fatalf("unexpected die lot: %+v", r.State.LastLot)
	}
	if r.State.LastLot.Result < 1 || r.State.LastLot.Result > 20 {
		t.Fatalf("die result out of range: %d", r.State.LastLot.Result)
	}

	// Storyteller clears lot.
	sendAction(r, st, ActionMessage{Type: "clear_lot"})
	if r.State.LastLot != nil {
		t.Fatalf("expected clear_lot to clear LastLot")
	}

	// Deactivating Fair Coin clears any active lot.
	sendAction(r, st, ActionMessage{Type: "cast_lot", LotKind: "coin"})
	sendAction(r, st, ActionMessage{Type: "toggle_myth", RoleID: "grim_fair_coin"})
	if r.State.LastLot != nil {
		t.Fatalf("expected deactivating Fair Coin to clear LastLot")
	}
}

func TestPlatformMythMechanics(t *testing.T) {
	r := NewRoom(&State{
		Code:       "MYTH",
		HostUserID: "st1",
		HostName:   "Storyteller",
		Phase:      "day",
		DayNumber:  1,
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 1, RoleID: "c1", HasGhostVote: true},
			{ID: "p2", Name: "Bob", Seat: 2, RoleID: "f1", HasGhostVote: true},
		},
		Spectators: []*Spectator{
			{ID: "spec1", Name: "Watcher", Connected: true},
		},
	}, nil)
	st := &Client{ID: "st1", Name: "Storyteller", IsStoryteller: true}
	p1 := &Client{ID: "p1", Name: "Alice", IsStoryteller: false}

	activate := func(id, name string) {
		sendAction(r, st, ActionMessage{
			Type:   "toggle_myth",
			RoleID: id,
			Role:   &scripts.Role{ID: id, Name: name, Team: "myth", Subtype: "rule", Ability: name},
		})
	}

	// 1. Swift Dusk & Hearth Keeper synced timers
	sendAction(r, st, ActionMessage{Type: "start_table_timer", TimerKind: "dusk", DurationSec: 180})
	if r.State.TableTimer != nil {
		t.Fatalf("expected dusk timer ignored when grim_swift_dusk inactive")
	}
	activate("grim_swift_dusk", "Swift Dusk")
	sendAction(r, st, ActionMessage{Type: "start_table_timer", TimerKind: "dusk", DurationSec: 180})
	if r.State.TableTimer == nil || r.State.TableTimer.Kind != "dusk" || r.State.TableTimer.DurationMs != 180_000 {
		t.Fatalf("unexpected dusk timer: %+v", r.State.TableTimer)
	}
	sendAction(r, st, ActionMessage{Type: "pause_table_timer"})
	if !r.State.TableTimer.Paused {
		t.Fatalf("expected timer to be paused")
	}
	sendAction(r, st, ActionMessage{Type: "add_table_timer", DurationSec: 60})
	if r.State.TableTimer.RemainingMs < 200_000 {
		t.Fatalf("expected +60s added to timer, got %d", r.State.TableTimer.RemainingMs)
	}
	sendAction(r, st, ActionMessage{Type: "resume_table_timer"})
	if r.State.TableTimer.Paused {
		t.Fatalf("expected timer to resume")
	}
	activate("grim_hearth_keeper", "Hearth Keeper")
	sendAction(r, st, ActionMessage{Type: "start_table_timer", TimerKind: "recess", DurationSec: 300})
	if r.State.TableTimer == nil || r.State.TableTimer.Kind != "recess" {
		t.Fatalf("expected recess timer, got %+v", r.State.TableTimer)
	}
	sendAction(r, st, ActionMessage{Type: "clear_table_timer"})
	if r.State.TableTimer != nil {
		t.Fatalf("expected clear_table_timer to clear timer")
	}

	// 2. Whisper Curfew: auto-enforces on nomination, blocks neighbor whispers & private voice rooms
	activate("grim_whisper_curfew", "Whisper Curfew")
	sendAction(r, st, ActionMessage{Type: "start_nomination", NominatorID: "p1", NomineeID: "p2"})
	if !r.State.WhisperCurfewActive {
		t.Fatalf("expected Whisper Curfew to activate automatically when nomination starts")
	}
	sendAction(r, p1, ActionMessage{Type: "send_whisper", TargetIDs: []string{"p2"}, Body: "secret"})
	if len(r.State.Whispers) != 0 {
		t.Fatalf("expected neighbor whisper to be blocked during Whisper Curfew")
	}
	// DM to Storyteller and public chat remain allowed.
	sendAction(r, p1, ActionMessage{Type: "send_whisper", TargetIDs: []string{"st1"}, Body: "question for ST"})
	sendAction(r, p1, ActionMessage{Type: "send_whisper", Public: true, Body: "public message"})
	if len(r.State.Whispers) != 2 {
		t.Fatalf("expected ST DM and public chat to succeed during curfew, got %d whispers", len(r.State.Whispers))
	}
	sendAction(r, p1, ActionMessage{Type: "set_voice_room", RoomID: "whisper-1"})
	if r.State.VoicePresence["p1"] == "whisper-1" {
		t.Fatalf("expected private voice room to be blocked during Whisper Curfew")
	}
	// Next day lifts curfew automatically.
	sendAction(r, st, ActionMessage{Type: "set_phase", Phase: "night"})
	sendAction(r, st, ActionMessage{Type: "set_phase", Phase: "day"})
	if r.State.WhisperCurfewActive {
		t.Fatalf("expected Whisper Curfew to reset at dawn of next day")
	}

	// 3. Open Grave: reveals executed player's role token during the day
	activate("grim_open_grave", "Open Grave")
	sendAction(r, st, ActionMessage{Type: "toggle_dead", TargetID: "p2"})
	if !r.State.Players[1].RoleRevealed || r.State.OpenGraveReveal == nil || r.State.OpenGraveReveal.RoleID != "f1" {
		t.Fatalf("expected Open Grave to reveal executed player's role, got revealed=%v reveal=%+v", r.State.Players[1].RoleRevealed, r.State.OpenGraveReveal)
	}
	p1View := r.State.ViewFor("p1", false)
	if p1View.OpenGraveReveal == nil || p1View.Players[1].RoleID != "f1" {
		t.Fatalf("expected seated player to see Open Grave reveal and revealed role token")
	}
	sendAction(r, st, ActionMessage{Type: "clear_open_grave"})
	if r.State.OpenGraveReveal != nil {
		t.Fatalf("expected clear_open_grave to clear OpenGraveReveal")
	}

	// 4. Departed Guest: public badge without revealing role
	activate("grim_departed_guest", "Departed Guest")
	sendAction(r, st, ActionMessage{Type: "toggle_departed", TargetID: "p1"})
	specView := r.State.ViewFor("spec1", false, true)
	if !specView.Players[0].IsDeparted || specView.Players[0].RoleID != "" {
		t.Fatalf("expected Departed badge visible to spectator without leaking role, got departed=%v role=%q", specView.Players[0].IsDeparted, specView.Players[0].RoleID)
	}

	// 5. Silent Witness: self-toggle badge & Storyteller public relay
	activate("grim_silent_witness", "Silent Witness")
	sendAction(r, p1, ActionMessage{Type: "toggle_silent_witness"})
	if !r.State.Players[0].IsSilentWitness {
		t.Fatalf("expected player to toggle own Silent Witness badge")
	}
	prevCount := len(r.State.Whispers)
	sendAction(r, st, ActionMessage{Type: "relay_silent_witness", TargetID: "p1", Body: "I nominate Bob!"})
	if len(r.State.Whispers) != prevCount+1 {
		t.Fatalf("expected relay_silent_witness to append a public message")
	}
	relayed := r.State.Whispers[len(r.State.Whispers)-1]
	if !relayed.IsPublic || relayed.SenderName != "Alice (relayed)" || relayed.Body != "I nominate Bob!" {
		t.Fatalf("unexpected relayed message: %+v", relayed)
	}
}

func drainClientEvents(c *Client) []string {
	var types []string
	for {
		select {
		case raw := <-c.Send:
			var msg struct {
				Type string `json:"type"`
			}
			if err := json.Unmarshal(raw, &msg); err == nil && msg.Type != "" {
				types = append(types, msg.Type)
			}
		default:
			return types
		}
	}
}

func containsString(list []string, target string) bool {
	for _, s := range list {
		if s == target {
			return true
		}
	}
	return false
}

func TestVoiceIdleWarningExtendAndDisconnect(t *testing.T) {
	r := NewRoom(&State{
		Code:       "IDLE01",
		HostUserID: "st1",
		HostName:   "Storyteller",
		Phase:      "day",
		Players:    []*Player{},
	}, nil)

	st := &Client{ID: "st1", Name: "Storyteller", IsStoryteller: true, Send: make(chan []byte, 32)}
	p1 := &Client{ID: "p1", Name: "Alice", Send: make(chan []byte, 32)}
	r.AddClient(st)
	r.AddClient(p1)
	sendAction(r, st, ActionMessage{Type: "add_seat"})
	sendAction(r, p1, ActionMessage{Type: "take_seat"})
	drainClientEvents(st)
	drainClientEvents(p1)

	disconnectCh := make(chan []string, 2)
	r.SetVoiceDisconnectRoomHook(func(gameCode string, activeSubrooms []string) {
		if gameCode == "IDLE01" {
			disconnectCh <- activeSubrooms
		}
	})

	// 1. With no one in voice, idle check does nothing.
	r.SetLastActivity(time.Now().Add(-35 * time.Minute))
	if res := r.CheckVoiceIdle(25*time.Minute, 30*time.Minute); res != "" {
		t.Fatalf("expected no voice idle action when nobody is in voice, got %q", res)
	}

	// 2. Player joins voice -> idle for 26 minutes -> warning sent once.
	sendAction(r, p1, ActionMessage{Type: "set_voice_room", RoomID: "town-square"})
	drainClientEvents(p1)
	r.SetLastActivity(time.Now().Add(-26 * time.Minute))

	if res := r.CheckVoiceIdle(25*time.Minute, 30*time.Minute); res != "warned" {
		t.Fatalf("expected warned at 26m idle, got %q", res)
	}
	if evs := drainClientEvents(p1); !containsString(evs, "voice_idle_warning") {
		t.Fatalf("expected voice_idle_warning event, got %v", evs)
	}
	// Second check during grace window does not re-warn.
	if res := r.CheckVoiceIdle(25*time.Minute, 30*time.Minute); res != "" {
		t.Fatalf("expected no duplicate warning, got %q", res)
	}

	// 3. Any user can extend by 30 minutes, dismissing warning for everyone.
	sendAction(r, p1, ActionMessage{Type: "extend_voice_session"})
	if evs := drainClientEvents(st); !containsString(evs, "voice_idle_extended") {
		t.Fatalf("expected voice_idle_extended broadcast to other clients, got %v", evs)
	}
	drainClientEvents(p1)
	if res := r.CheckVoiceIdle(25*time.Minute, 30*time.Minute); res != "" {
		t.Fatalf("expected idle timer to be reset after extend, got %q", res)
	}

	// 4. Leaving voice does not extend another player's idle timer.
	sendAction(r, st, ActionMessage{Type: "set_voice_room", RoomID: "whisper-1"})
	drainClientEvents(p1)
	drainClientEvents(st)
	r.SetLastActivity(time.Now().Add(-27 * time.Minute))
	sendAction(r, st, ActionMessage{Type: "set_voice_room", RoomID: ""})
	drainClientEvents(p1)
	if res := r.CheckVoiceIdle(25*time.Minute, 30*time.Minute); res != "warned" {
		t.Fatalf("expected leaving voice not to reset idle timer, got %q", res)
	}
	drainClientEvents(p1)

	// 5. At 30+ minutes idle, voice disconnects and LiveKit hook fires while table stays intact.
	r.SetLastActivity(time.Now().Add(-31 * time.Minute))
	if res := r.CheckVoiceIdle(25*time.Minute, 30*time.Minute); res != "disconnected" {
		t.Fatalf("expected disconnected at 31m idle, got %q", res)
	}
	if evs := drainClientEvents(p1); !containsString(evs, "voice_idle_disconnect") {
		t.Fatalf("expected voice_idle_disconnect event, got %v", evs)
	}
	if len(r.State.VoicePresence) != 0 {
		t.Fatalf("expected VoicePresence cleared after idle disconnect, got %+v", r.State.VoicePresence)
	}
	if len(r.State.Players) != 1 || r.State.Players[0].ID != "p1" {
		t.Fatalf("expected game table players to remain intact, got %+v", r.State.Players)
	}
	select {
	case subrooms := <-disconnectCh:
		if !containsString(subrooms, "town-square") {
			t.Fatalf("expected town-square in disconnected subrooms, got %v", subrooms)
		}
	case <-time.After(time.Second):
		t.Fatalf("expected onVoiceDisconnectRoom hook to be invoked")
	}
}

func TestSpectatorFirstOnboardingAndWanderers(t *testing.T) {
	r := NewRoom(&State{
		Code:       "SPEC20",
		HostUserID: "st1",
		HostName:   "Storyteller",
		Phase:      "day",
		Players:    []*Player{},
	}, nil)

	st := &Client{ID: "st1", Name: "Storyteller", IsStoryteller: true, Send: make(chan []byte, 64)}
	r.AddClient(st)

	// Storyteller adds 15 seats; 15 players join as spectators first, then take seats.
	for i := 1; i <= MaxPlayers; i++ {
		sendAction(r, st, ActionMessage{Type: "add_seat"})
	}
	for i := 1; i <= MaxPlayers; i++ {
		cl := &Client{ID: fmt.Sprintf("p%d", i), Name: fmt.Sprintf("Player %d", i), Send: make(chan []byte, 8)}
		r.AddClient(cl)
		if !cl.IsSpectator {
			t.Fatalf("expected player %d to start as spectator", i)
		}
		sendAction(r, cl, ActionMessage{Type: "take_seat"})
		if cl.IsSpectator {
			t.Fatalf("expected player %d to be seated after take_seat", i)
		}
	}
	if len(r.State.Players) != MaxPlayers {
		t.Fatalf("expected %d seated players, got %d", MaxPlayers, len(r.State.Players))
	}

	// 7 more people join: all become spectators (no cap), cannot take_seat past 15,
	// and Storyteller can seat up to 5 of them as Wanderers (20 total seats).
	wandererRole := &scripts.Role{ID: "w_bell", Name: "Bellringer", Team: "wanderer", Ability: "Vote swing."}
	extras := make([]*Client, 7)
	for i := 0; i < 7; i++ {
		cl := &Client{ID: fmt.Sprintf("extra%d", i+1), Name: fmt.Sprintf("Guest %d", i+1), Send: make(chan []byte, 8)}
		r.AddClient(cl)
		extras[i] = cl
		sendAction(r, cl, ActionMessage{Type: "take_seat"})
		if !cl.IsSpectator {
			t.Fatalf("expected extra %d to remain spectator when 15 standard seats are full", i+1)
		}
	}
	if len(r.State.Spectators) != 7 {
		t.Fatalf("expected all 7 overflow joiners in Spectators, got %d", len(r.State.Spectators))
	}

	for i := 0; i < MaxWanderers; i++ {
		sendAction(r, st, ActionMessage{
			Type:      "seat_spectator_as_wanderer",
			TargetID:  extras[i].ID,
			RoleID:    wandererRole.ID,
			Alignment: "good",
			Role:      wandererRole,
		})
	}
	if len(r.State.Players) != MaxTotalSeats {
		t.Fatalf("expected %d total seats (15 + 5 Wanderers), got %d", MaxTotalSeats, len(r.State.Players))
	}
	if len(r.State.Spectators) != 2 {
		t.Fatalf("expected 2 remaining spectators, got %d", len(r.State.Spectators))
	}

	// 6th Wanderer is capped at MaxTotalSeats (20), while remaining spectators stay watching.
	sendAction(r, st, ActionMessage{
		Type:      "seat_spectator_as_wanderer",
		TargetID:  extras[5].ID,
		RoleID:    wandererRole.ID,
		Alignment: "evil",
		Role:      wandererRole,
	})
	if len(r.State.Players) != MaxTotalSeats {
		t.Fatalf("expected Wanderer cap at %d seats, got %d", MaxTotalSeats, len(r.State.Players))
	}
}

func TestVotingOnTheBlockTiesAndTravelerExile(t *testing.T) {
	wandererRole := scripts.Role{ID: "w_bell", Name: "Bellringer", Team: "wanderer", Ability: "Vote swing."}
	players := make([]*Player, 0, 13)
	for i := 0; i < 12; i++ {
		players = append(players, &Player{
			ID:           fmt.Sprintf("p%d", i),
			Name:         fmt.Sprintf("Player %d", i),
			Seat:         i,
			HasGhostVote: true,
			Connected:    true,
			Reminders:    []ReminderToken{},
		})
	}
	// 13th player is a living Traveler/Wanderer -> 13 living players total => majority is 7 (not 6).
	players = append(players, &Player{
		ID:           "w1",
		Name:         "Wanderer One",
		Seat:         12,
		RoleID:       wandererRole.ID,
		RoleRevealed: true,
		HasGhostVote: true,
		Connected:    true,
		Reminders:    []ReminderToken{},
	})

	r := NewRoom(&State{
		Code:            "VOTE13",
		HostUserID:      "st",
		HostName:        "Storyteller",
		Phase:           "day",
		DayNumber:       1,
		Players:         players,
		CustomWanderers: []scripts.Role{wandererRole},
	}, nil)

	st := &Client{ID: "st", Name: "Storyteller", IsStoryteller: true, Send: make(chan []byte, 32)}
	r.AddClient(st)

	// 1. Regular execution nomination with 13 living players (12 + 1 Wanderer) requires 7 votes.
	sendAction(r, st, ActionMessage{Type: "start_nomination", NominatorID: "p0", NomineeID: "p1"})
	if r.State.Nomination == nil || r.State.Nomination.IsExile || r.State.Nomination.Threshold != 7 {
		t.Fatalf("expected non-exile threshold 7 for 13 living players, got %+v", r.State.Nomination)
	}
	for i := 0; i < 7; i++ {
		v := true
		sendAction(r, st, ActionMessage{Type: "cast_vote", TargetID: fmt.Sprintf("p%d", i), Vote: &v})
	}
	sendAction(r, st, ActionMessage{Type: "lock_vote"})
	if r.State.OnTheBlock == nil || r.State.OnTheBlock.Tied || r.State.OnTheBlock.PlayerID != "p1" || r.State.OnTheBlock.Votes != 7 {
		t.Fatalf("expected p1 on the block with 7 votes, got %+v", r.State.OnTheBlock)
	}
	// Players must be able to see OnTheBlock in their view.
	pView := r.State.ViewFor("p0", false)
	if pView.OnTheBlock == nil || pView.OnTheBlock.PlayerID != "p1" || pView.OnTheBlock.Votes != 7 {
		t.Fatalf("expected player view to include onTheBlock, got %+v", pView.OnTheBlock)
	}

	// 2. Next nomination now requires 8 votes to take the block (7 to tie).
	sendAction(r, st, ActionMessage{Type: "start_nomination", NominatorID: "p2", NomineeID: "p3"})
	if r.State.Nomination.Threshold != 8 || r.State.Nomination.TieThreshold != 7 {
		t.Fatalf("expected threshold=8, tieThreshold=7 when 7 is on the block, got %+v", r.State.Nomination)
	}
	// Tie at 7 votes -> nobody on the block, Tied=true, high-water mark remains 7.
	for i := 0; i < 7; i++ {
		v := true
		sendAction(r, st, ActionMessage{Type: "cast_vote", TargetID: fmt.Sprintf("p%d", i), Vote: &v})
	}
	sendAction(r, st, ActionMessage{Type: "lock_vote"})
	if r.State.OnTheBlock == nil || !r.State.OnTheBlock.Tied || r.State.OnTheBlock.PlayerID != "" || r.State.OnTheBlock.Votes != 7 {
		t.Fatalf("expected tied block at 7 votes with no player on block, got %+v", r.State.OnTheBlock)
	}

	// 3. Nomination after a tie at 7 still requires 8 votes to take the block (and tieThreshold=0).
	sendAction(r, st, ActionMessage{Type: "start_nomination", NominatorID: "p4", NomineeID: "p5"})
	if r.State.Nomination.Threshold != 8 || r.State.Nomination.TieThreshold != 0 {
		t.Fatalf("expected threshold=8, tieThreshold=0 after tie at 7, got %+v", r.State.Nomination)
	}
	sendAction(r, st, ActionMessage{Type: "end_nomination"})

	// 4. Mark two players dead and spend one dead player's ghost vote -> 11 alive, 2 dead (13 total seated).
	r.State.Players[8].IsDead = true
	r.State.Players[8].HasGhostVote = false
	r.State.Players[9].IsDead = true
	r.State.Players[9].HasGhostVote = true
	deadSpentClient := &Client{ID: "p8", Name: "Player 8", Send: make(chan []byte, 16)}
	r.AddClient(deadSpentClient)

	// Exile nomination on Wanderer w1 requires half of ALL 13 seated players (7), NOT half of 11 alive (6).
	sendAction(r, st, ActionMessage{Type: "start_nomination", NominatorID: "p0", NomineeID: "w1"})
	if r.State.Nomination == nil || !r.State.Nomination.IsExile || r.State.Nomination.Threshold != 7 {
		t.Fatalf("expected exile nomination with threshold 7 for 13 total seated players, got %+v", r.State.Nomination)
	}
	// Dead player who spent their ghost vote (p8) CAN vote on an exile!
	sendAction(r, deadSpentClient, ActionMessage{Type: "toggle_hand"})
	if !r.State.Nomination.Votes["p8"] || r.State.Nomination.VoteCount != 1 {
		t.Fatalf("expected dead player without ghost vote to be allowed to vote on Traveler exile, got votes=%+v", r.State.Nomination.Votes)
	}
	// Dead player WITH ghost vote (p9) also votes on exile; locking exile must NOT spend p9's ghost vote
	// and must NOT overwrite OnTheBlock.
	vTrue := true
	sendAction(r, st, ActionMessage{Type: "cast_vote", TargetID: "p9", Vote: &vTrue})
	sendAction(r, st, ActionMessage{Type: "lock_vote"})
	if !r.State.Players[9].HasGhostVote {
		t.Fatalf("expected exile vote not to spend dead player's ghost vote")
	}
	if r.State.OnTheBlock == nil || !r.State.OnTheBlock.Tied || r.State.OnTheBlock.Votes != 7 {
		t.Fatalf("expected exile vote not to modify OnTheBlock, got %+v", r.State.OnTheBlock)
	}

	// 5. Day death drops base majority live on an active nomination.
	sendAction(r, st, ActionMessage{Type: "clear_on_the_block"})
	sendAction(r, st, ActionMessage{Type: "start_nomination", NominatorID: "p0", NomineeID: "p1"})
	if r.State.Nomination.Threshold != 6 {
		t.Fatalf("expected threshold 6 for 11 living players, got %d", r.State.Nomination.Threshold)
	}
	// Kill p10 during the day -> 10 living -> threshold drops to 5 live!
	sendAction(r, st, ActionMessage{Type: "toggle_dead", TargetID: "p10"})
	if r.State.Nomination.Threshold != 5 {
		t.Fatalf("expected live threshold to drop to 5 after day death (10 living), got %d", r.State.Nomination.Threshold)
	}

	// 6. Night transition clears OnTheBlock.
	sendAction(r, st, ActionMessage{Type: "end_nomination"})
	r.State.OnTheBlock = &ExecutionBlock{Day: 1, PlayerID: "p1", PlayerName: "Player 1", Votes: 5}
	sendAction(r, st, ActionMessage{Type: "set_phase", Phase: "night"})
	if r.State.OnTheBlock != nil {
		t.Fatalf("expected OnTheBlock cleared when transitioning to night, got %+v", r.State.OnTheBlock)
	}
}
