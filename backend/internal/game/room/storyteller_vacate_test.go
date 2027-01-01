package room

import (
	"encoding/json"
	"testing"
	"time"
)

func TestStorytellerVacateClaimAndCloseRoom(t *testing.T) {
	r := NewRoom(&State{
		Code:       "STV1",
		Name:       "Vacate Test",
		HostUserID: "st1",
		HostName:   "Original ST",
		Phase:      "day",
		DayNumber:  1,
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, HasGhostVote: true, RoleID: "empath", Reminders: []ReminderToken{}},
		},
	}, nil)

	st := &Client{ID: "st1", Name: "Original ST", IsStoryteller: true, Send: make(chan []byte, 16)}
	p1 := &Client{ID: "p1", Name: "Alice", Send: make(chan []byte, 16)}
	r.AddClient(st)
	r.AddClient(p1)

	// While Original ST is connected, Alice cannot claim Storyteller.
	sendAction(r, p1, ActionMessage{Type: "claim_storyteller"})
	if r.State.HostUserID != "st1" || p1.IsStoryteller {
		t.Fatalf("expected claim_storyteller to be rejected while host is connected")
	}

	// Original ST vacates Storyteller seat.
	sendAction(r, st, ActionMessage{Type: "vacate_storyteller"})
	if !r.State.HostVacant || r.State.HostUserID != "" || r.State.HostConnected {
		t.Fatalf("expected host seat to be vacant after vacate_storyteller")
	}
	if st.IsStoryteller || !st.IsSpectator {
		t.Fatalf("expected vacated ST client to become spectator")
	}

	// Alice claims Storyteller; her seat is preserved as an open seat with her role intact.
	sendAction(r, p1, ActionMessage{Type: "claim_storyteller"})
	if r.State.HostUserID != "p1" || r.State.HostName != "Alice" || r.State.HostVacant || !r.State.HostConnected {
		t.Fatalf("expected Alice to become primary Storyteller, got id=%q name=%q vacant=%v connected=%v",
			r.State.HostUserID, r.State.HostName, r.State.HostVacant, r.State.HostConnected)
	}
	if !p1.IsStoryteller || p1.IsSpectator {
		t.Fatalf("expected Alice's client to be Storyteller")
	}
	if len(r.State.Players) != 1 || !r.State.Players[0].IsEmpty || r.State.Players[0].RoleID != "empath" {
		t.Fatalf("expected Alice's old seat to remain open with role preserved")
	}

	// Alice disconnects -> Original ST (now a spectator) can claim Storyteller while Alice is offline.
	r.RemoveClient(p1)
	if r.State.HostConnected {
		t.Fatalf("expected HostConnected to be false after Alice disconnects")
	}
	sendAction(r, st, ActionMessage{Type: "claim_storyteller"})
	if r.State.HostUserID != "st1" || !st.IsStoryteller || !r.State.HostConnected {
		t.Fatalf("expected Original ST to reclaim Storyteller while host was disconnected")
	}

	// Close room fires hook and broadcasts room_closed.
	closedCode := make(chan string, 1)
	r.SetCloseRoomHook(func(code string) {
		closedCode <- code
	})
	// Drain buffered state frames from st.Send first.
	for len(st.Send) > 0 {
		<-st.Send
	}
	sendAction(r, st, ActionMessage{Type: "close_room"})
	select {
	case code := <-closedCode:
		if code != "STV1" {
			t.Fatalf("expected closed code STV1, got %q", code)
		}
	case <-time.After(2 * time.Second):
		t.Fatalf("expected onCloseRoom hook to be called")
	}

	select {
	case raw := <-st.Send:
		var ev map[string]any
		if err := json.Unmarshal(raw, &ev); err != nil || ev["type"] != "room_closed" {
			t.Fatalf("expected room_closed event, got %s", string(raw))
		}
	case <-time.After(2 * time.Second):
		t.Fatalf("expected room_closed payload to be sent to client")
	}
}
