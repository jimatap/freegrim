package auth

import (
	"testing"
	"time"
)

func TestNormalizeViewAs(t *testing.T) {
	cases := []struct {
		in    string
		want  string
		valid bool
	}{
		{"", "", true},
		{"none", "", true},
		{"admin", "", true},
		{"off", "", true},
		{"guest", "guest", true},
		{"FREE", "free", true},
		{"player_pro", "player_pro", true},
		{"storyteller", "storyteller", true},
		{"invalid_tier", "", false},
	}
	for _, tc := range cases {
		got, ok := NormalizeViewAs(tc.in)
		if ok != tc.valid || got != tc.want {
			t.Fatalf("NormalizeViewAs(%q) = (%q, %v), want (%q, %v)", tc.in, got, ok, tc.want, tc.valid)
		}
	}
}

func TestEffectiveTierForClaimsWithViewAs(t *testing.T) {
	// Real admin normally gets storyteller + canHost + hasPro.
	eff, canHost, hasPro := EffectiveTierForClaims(&Claims{Role: "admin"}, "admin", "none", "none")
	if eff != "storyteller" || !canHost || !hasPro {
		t.Fatalf("expected admin default entitlements, got (%q, %v, %v)", eff, canHost, hasPro)
	}

	// Admin previewing free account loses hosting and pro.
	eff, canHost, hasPro = EffectiveTierForClaims(&Claims{Role: "player", ViewAs: "free"}, "admin", "storyteller", "storyteller")
	if eff != "none" || canHost || hasPro {
		t.Fatalf("expected free preview entitlements, got (%q, %v, %v)", eff, canHost, hasPro)
	}

	// Admin previewing Inner Circle gets hasPro but not canHost.
	eff, canHost, hasPro = EffectiveTierForClaims(&Claims{Role: "player", ViewAs: "player_pro"}, "admin", "none", "none")
	if eff != "player_pro" || canHost || !hasPro {
		t.Fatalf("expected player_pro preview entitlements, got (%q, %v, %v)", eff, canHost, hasPro)
	}

	// Admin previewing Storyteller gets both canHost and hasPro.
	eff, canHost, hasPro = EffectiveTierForClaims(&Claims{Role: "player", ViewAs: "storyteller"}, "admin", "none", "none")
	if eff != "storyteller" || !canHost || !hasPro {
		t.Fatalf("expected storyteller preview entitlements, got (%q, %v, %v)", eff, canHost, hasPro)
	}

	// Admin previewing guest loses everything.
	eff, canHost, hasPro = EffectiveTierForClaims(&Claims{Role: "guest", IsGuest: true, ViewAs: "guest"}, "admin", "storyteller", "storyteller")
	if eff != "none" || canHost || hasPro {
		t.Fatalf("expected guest preview entitlements, got (%q, %v, %v)", eff, canHost, hasPro)
	}
}

func TestViewAsJWTRoundTrip(t *testing.T) {
	secret := "test-secret"
	token, err := SignToken(secret, Claims{
		UserID:      "user-1",
		DisplayName: "Admin",
		Role:        "player",
		PlanTier:    "free",
		IsGuest:     false,
		ViewAs:      "free",
	}, time.Hour)
	if err != nil {
		t.Fatalf("SignToken failed: %v", err)
	}
	parsed, err := ParseToken(secret, token)
	if err != nil {
		t.Fatalf("ParseToken failed: %v", err)
	}
	if parsed.ViewAs != "free" || parsed.Role != "player" || parsed.IsGuest {
		t.Fatalf("unexpected parsed claims: %+v", parsed)
	}
}

func TestSelfHostedUnlockAll(t *testing.T) {
	prev := SelfHostedUnlockAll()
	defer SetSelfHostedUnlockAll(prev)

	SetSelfHostedUnlockAll(true)

	// Regular signed-in player gets full hosting + pro perks in self-hosted mode.
	eff, canHost, hasPro := EffectiveTier("player", "none", "none")
	if eff != "storyteller" || !canHost || !hasPro {
		t.Fatalf("expected self-hosted unlock-all entitlements, got (%q, %v, %v)", eff, canHost, hasPro)
	}

	// Admin ViewAs preview still overrides self-hosted unlock-all for testing.
	eff, canHost, hasPro = EffectiveTierForClaims(&Claims{Role: "player", ViewAs: "free"}, "admin", "none", "none")
	if eff != "none" || canHost || hasPro {
		t.Fatalf("expected ViewAs free override to remain active, got (%q, %v, %v)", eff, canHost, hasPro)
	}
}

func TestSingleTierPatreonClassification(t *testing.T) {
	prev := SelfHostedUnlockAll()
	defer SetSelfHostedUnlockAll(prev)
	SetSelfHostedUnlockAll(false)

	// Legacy player_pro grants full access (including hosting) under single-tier model.
	_, canHost, hasPro := EffectiveTier("player", "player_pro", "none")
	if !canHost || !hasPro {
		t.Fatalf("expected legacy player_pro to unlock hosting and pro, got (%v, %v)", canHost, hasPro)
	}

	// Comma-separated tier IDs + legacy ProTierID all map to storyteller.
	h := &Handler{
		patreon: PatreonConfig{
			StorytellerTierID: "new_4_tier, 30395285",
			ProTierID:         "legacy_3_tier",
		},
	}
	if got := h.classifyPatreonTier([]string{"new_4_tier"}, 400); got != "storyteller" {
		t.Fatalf("expected storyteller for new $4 tier, got %q", got)
	}
	if got := h.classifyPatreonTier([]string{"30395285"}, 0); got != "storyteller" {
		t.Fatalf("expected storyteller for active free-trial tier ID, got %q", got)
	}
	if got := h.classifyPatreonTier([]string{"legacy_3_tier"}, 300); got != "storyteller" {
		t.Fatalf("expected storyteller for legacy ProTierID, got %q", got)
	}
	if got := h.classifyPatreonTier([]string{"other_tier"}, 400); got != "none" {
		t.Fatalf("expected none for unmatched tier ID, got %q", got)
	}

	// Fallback by amount when no tier IDs configured.
	hFallback := &Handler{}
	if got := hFallback.classifyPatreonTier(nil, 400); got != "storyteller" {
		t.Fatalf("expected storyteller for $4 pledge fallback, got %q", got)
	}
	if got := hFallback.classifyPatreonTier(nil, 300); got != "storyteller" {
		t.Fatalf("expected storyteller for $3 legacy pledge fallback, got %q", got)
	}
	if got := hFallback.classifyPatreonTier(nil, 200); got != "none" {
		t.Fatalf("expected none for $2 pledge fallback, got %q", got)
	}
}
