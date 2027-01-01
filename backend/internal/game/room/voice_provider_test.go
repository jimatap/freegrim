package room

import (
	"encoding/json"
	"testing"
)

func TestSetVoiceProviderStorytellerOnly(t *testing.T) {
	r := NewRoom(&State{
		Code:       "TEST",
		HostUserID: "st1",
		Phase:      "day",
	}, nil)
	st := &Client{ID: "st1", Name: "Storyteller", IsStoryteller: true, Send: make(chan []byte, 16)}
	p1 := &Client{ID: "p1", Name: "Alice", IsStoryteller: false, Send: make(chan []byte, 16)}
	r.clients[st] = true
	r.clients[p1] = true

	// Non-ST cannot switch voice provider.
	rawPlayer, _ := json.Marshal(ActionMessage{Type: "set_voice_provider", VoiceProvider: "cloudflare"})
	r.HandleAction(p1, rawPlayer)
	if r.State.VoiceProvider != "" {
		t.Fatalf("expected non-ST set_voice_provider to be ignored, got %q", r.State.VoiceProvider)
	}

	// ST switches to cloudflare (Cloudveil).
	rawST, _ := json.Marshal(ActionMessage{Type: "set_voice_provider", VoiceProvider: "cloudflare"})
	r.HandleAction(st, rawST)
	if r.State.VoiceProvider != "cloudflare" {
		t.Fatalf("expected VoiceProvider to be cloudflare, got %q", r.State.VoiceProvider)
	}

	// Snapshot preserves VoiceProvider for refreshes and players.
	snap := r.SnapshotFor(p1.ID, false)
	if snap.VoiceProvider != "cloudflare" {
		t.Fatalf("expected player snapshot to include cloudflare VoiceProvider, got %q", snap.VoiceProvider)
	}

	// ST switches back to livekit (Lantern).
	rawBack, _ := json.Marshal(ActionMessage{Type: "set_voice_provider", VoiceProvider: "livekit"})
	r.HandleAction(st, rawBack)
	if r.State.VoiceProvider != "livekit" {
		t.Fatalf("expected VoiceProvider to be livekit, got %q", r.State.VoiceProvider)
	}
}
