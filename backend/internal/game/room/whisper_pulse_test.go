package room

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestWhisperPulseScalingAndPrivacy(t *testing.T) {
	st := &State{
		Code:       "WPTEST",
		HostUserID: "st1",
		Phase:      "day",
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, Connected: true},
			{ID: "p2", Name: "Bram", Seat: 1, Connected: true},
			{ID: "p3", Name: "Clara", Seat: 2, Connected: true},
		},
	}
	r := NewRoom(st, nil)
	c1 := &Client{ID: "p1", Name: "Alice", Send: make(chan []byte, 8)}

	send := func(m ActionMessage) {
		raw, err := json.Marshal(m)
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		r.HandleAction(c1, raw)
	}

	// 1. Short neighbor whisper produces a small pulse
	send(ActionMessage{
		Type:      "send_whisper",
		TargetIDs: []string{"p2"},
		Body:      "hi",
	})
	// 2. Long neighbor whisper (> 240 chars) produces a larger pulse capped at 1.85
	send(ActionMessage{
		Type:      "send_whisper",
		TargetIDs: []string{"p2"},
		Body:      strings.Repeat("secret theory ", 40),
	})

	// 3. Third player (Clara) sees both pulses in SnapshotFor, but zero private whisper messages
	claraSnap := r.State.ViewFor("p3", false, false)
	if len(claraSnap.Whispers) != 0 {
		t.Fatalf("expected Clara to receive 0 private whisper messages, got %d", len(claraSnap.Whispers))
	}
	if len(claraSnap.WhisperPulses) != 2 {
		t.Fatalf("expected Clara to see 2 whisper pulses, got %d", len(claraSnap.WhisperPulses))
	}
	shortPulse := claraSnap.WhisperPulses[0]
	longPulse := claraSnap.WhisperPulses[1]
	if shortPulse.FromSeatID != "p1" || shortPulse.ToSeatID != "p2" {
		t.Fatalf("unexpected pulse endpoints: %+v", shortPulse)
	}
	if shortPulse.Scale >= longPulse.Scale {
		t.Fatalf("expected longer message to scale larger: short=%v long=%v", shortPulse.Scale, longPulse.Scale)
	}
	if longPulse.Scale != 1.85 {
		t.Fatalf("expected long whisper pulse scale to cap at 1.85, got %v", longPulse.Scale)
	}
}

func TestDeleteWhisperStorytellerOnly(t *testing.T) {
	st := &State{
		Code:       "WPDEL1",
		HostUserID: "st1",
		Phase:      "day",
		Players: []*Player{
			{ID: "p1", Name: "Alice", Seat: 0, Connected: true},
			{ID: "p2", Name: "Bram", Seat: 1, Connected: true},
		},
	}
	r := NewRoom(st, nil)
	stClient := &Client{ID: "st1", Name: "Storyteller", IsStoryteller: true, Send: make(chan []byte, 8)}
	p1Client := &Client{ID: "p1", Name: "Alice", Send: make(chan []byte, 8)}

	send := func(c *Client, m ActionMessage) {
		raw, err := json.Marshal(m)
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		r.HandleAction(c, raw)
	}

	send(stClient, ActionMessage{Type: "send_whisper", TargetIDs: []string{"p1"}, Body: "First private note"})
	send(stClient, ActionMessage{Type: "send_whisper", TargetIDs: []string{"p1"}, Body: "Second private note"})

	if len(r.State.Whispers) != 2 {
		t.Fatalf("expected 2 whispers, got %d", len(r.State.Whispers))
	}
	firstID := r.State.Whispers[0].ID

	// Non-Storyteller cannot delete a whisper
	send(p1Client, ActionMessage{Type: "delete_whisper", TargetID: firstID})
	if len(r.State.Whispers) != 2 {
		t.Fatalf("expected non-Storyteller delete_whisper to be ignored, got %d whispers", len(r.State.Whispers))
	}

	// Storyteller deletes the first whisper immediately
	send(stClient, ActionMessage{Type: "delete_whisper", TargetID: firstID})
	if len(r.State.Whispers) != 1 {
		t.Fatalf("expected 1 whisper remaining after Storyteller delete, got %d", len(r.State.Whispers))
	}
	if r.State.Whispers[0].Body != "Second private note" {
		t.Fatalf("expected second whisper to remain, got %q", r.State.Whispers[0].Body)
	}
}
