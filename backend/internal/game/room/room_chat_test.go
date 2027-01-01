package room

import (
	"testing"
)

func TestRoomChatScopedToOccupantsAndStoryteller(t *testing.T) {
	r := NewRoom(&State{
		Code:       "RCH1",
		Name:       "Room Chat Test",
		HostUserID: "st",
		HostName:   "Storyteller",
		Phase:      "day",
		DayNumber:  1,
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, HasGhostVote: true},
			{ID: "p2", Name: "Bob", Seat: 1, HasGhostVote: true},
			{ID: "p3", Name: "Cara", Seat: 2, HasGhostVote: true},
		},
	}, nil)

	st := &Client{ID: "st", Name: "Storyteller", IsStoryteller: true, Send: make(chan []byte, 16)}
	p1 := &Client{ID: "p1", Name: "Alice", Send: make(chan []byte, 16)}
	p2 := &Client{ID: "p2", Name: "Bob", Send: make(chan []byte, 16)}
	p3 := &Client{ID: "p3", Name: "Cara", Send: make(chan []byte, 16)}

	// Alice cannot post to whisper-1 before joining it.
	sendAction(r, p1, ActionMessage{Type: "send_room_chat", RoomID: "whisper-1", Body: "Before joining"})
	if len(r.State.RoomChat) != 0 {
		t.Fatalf("expected chat rejected before joining room, got %d messages", len(r.State.RoomChat))
	}

	// Alice and Bob enter whisper-1; Cara enters town-square.
	sendAction(r, p1, ActionMessage{Type: "set_voice_room", RoomID: "whisper-1"})
	sendAction(r, p2, ActionMessage{Type: "set_voice_room", RoomID: "whisper-1"})
	sendAction(r, p3, ActionMessage{Type: "set_voice_room", RoomID: "town-square"})

	// Alice sends a message in whisper-1.
	sendAction(r, p1, ActionMessage{Type: "send_room_chat", RoomID: "whisper-1", Body: "Meet me in whisper 1"})
	if len(r.State.RoomChat) != 1 {
		t.Fatalf("expected 1 room chat message, got %d", len(r.State.RoomChat))
	}

	// Alice, Bob, and ST see it; Cara (in town-square) does NOT.
	if got := len(r.State.ViewFor(p1.ID, false).RoomChat); got != 1 {
		t.Fatalf("expected Alice to see 1 room chat message, got %d", got)
	}
	if got := len(r.State.ViewFor(p2.ID, false).RoomChat); got != 1 {
		t.Fatalf("expected Bob to see 1 room chat message, got %d", got)
	}
	if got := len(r.State.ViewFor(st.ID, true).RoomChat); got != 1 {
		t.Fatalf("expected ST to see 1 room chat message, got %d", got)
	}
	if got := len(r.State.ViewFor(p3.ID, false).RoomChat); got != 0 {
		t.Fatalf("expected Cara in town-square to see 0 whisper-1 messages, got %d", got)
	}

	// Spectators cannot post to room chat.
	spec := &Client{ID: "spec1", Name: "Watcher", IsSpectator: true, Send: make(chan []byte, 16)}
	sendAction(r, spec, ActionMessage{Type: "send_room_chat", RoomID: "whisper-1", Body: "Spectator msg"})
	if len(r.State.RoomChat) != 1 {
		t.Fatalf("expected spectator room chat to be ignored, got %d messages", len(r.State.RoomChat))
	}

	// Non-ST cannot kick another player from a breakout room.
	sendAction(r, p2, ActionMessage{Type: "kick_from_voice_room", TargetID: p1.ID})
	if r.State.VoicePresence[p1.ID] != "whisper-1" {
		t.Fatalf("expected non-ST kick_from_voice_room to be rejected, got %q", r.State.VoicePresence[p1.ID])
	}

	// ST kicks Alice from whisper-1 back to town-square.
	r.AddClient(p1)
	sendAction(r, st, ActionMessage{Type: "kick_from_voice_room", TargetID: p1.ID})
	if r.State.VoicePresence[p1.ID] != "town-square" {
		t.Fatalf("expected Alice moved to town-square after ST kick, got %q", r.State.VoicePresence[p1.ID])
	}
}
