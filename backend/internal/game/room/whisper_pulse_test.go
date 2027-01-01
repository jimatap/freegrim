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

	// 1. Short neighbor whisper with explicit style produces a small pulse carrying that style
	send(ActionMessage{
		Type:              "send_whisper",
		TargetIDs:         []string{"p2"},
		Body:              "hi",
		WhisperTrailStyle: "ink_raven",
	})
	// 2. Long neighbor whisper (> 240 chars) with invalid/empty style falls back to "ember" and caps at 1.85
	send(ActionMessage{
		Type:              "send_whisper",
		TargetIDs:         []string{"p2"},
		Body:              strings.Repeat("secret theory ", 40),
		WhisperTrailStyle: "not_a_real_style",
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
	if shortPulse.Style != "ink_raven" {
		t.Fatalf("expected short pulse style 'ink_raven', got %q", shortPulse.Style)
	}
	if longPulse.Style != "ember" {
		t.Fatalf("expected invalid style to fall back to 'ember', got %q", longPulse.Style)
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
	send(p1Client, ActionMessage{Type: "send_whisper", TargetIDs: []string{"p2"}, Body: "Player secret"})

	if len(r.State.Whispers) != 3 {
		t.Fatalf("expected 3 whispers, got %d", len(r.State.Whispers))
	}
	firstID := r.State.Whispers[0].ID
	playerWhisperID := r.State.Whispers[2].ID

	// Non-Storyteller cannot delete any whisper (even their own)
	send(p1Client, ActionMessage{Type: "delete_whisper", TargetID: firstID})
	send(p1Client, ActionMessage{Type: "delete_whisper", TargetID: playerWhisperID})
	if len(r.State.Whispers) != 3 {
		t.Fatalf("expected non-Storyteller delete_whisper to be ignored, got %d whispers", len(r.State.Whispers))
	}

	// Storyteller cannot delete a player's whisper
	send(stClient, ActionMessage{Type: "delete_whisper", TargetID: playerWhisperID})
	if len(r.State.Whispers) != 3 {
		t.Fatalf("expected Storyteller delete_whisper on player's message to be ignored, got %d whispers", len(r.State.Whispers))
	}

	// Storyteller deletes their own first whisper immediately
	send(stClient, ActionMessage{Type: "delete_whisper", TargetID: firstID})
	if len(r.State.Whispers) != 2 {
		t.Fatalf("expected 2 whispers remaining after Storyteller delete, got %d", len(r.State.Whispers))
	}
	if r.State.Whispers[0].Body != "Second private note" {
		t.Fatalf("expected second whisper to remain, got %q", r.State.Whispers[0].Body)
	}
}
