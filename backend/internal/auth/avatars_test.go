package auth

import "testing"

func TestAvatarURLValidationAndNormalization(t *testing.T) {
	if !IsBaseAvatarURL("/images/avatars/fox_lantern.webp") {
		t.Fatal("expected base avatar URL to be accepted")
	}
	if IsBaseAvatarURL("/images/avatars/evil.webp") {
		t.Fatal("expected unknown base avatar URL to be rejected")
	}

	if !IsHostedAvatarURL("/api/avatars/0123456789abcdef") {
		t.Fatal("expected 16-char hex hosted avatar URL to be accepted")
	}
	if IsHostedAvatarURL("/api/avatars/../../etc/passwd") || IsHostedAvatarURL("/api/avatars/short") {
		t.Fatal("expected invalid hosted avatar URLs to be rejected")
	}

	// Base avatars are free for non-pro accounts
	if got := NormalizeAvatarURL("/images/avatars/owl_keys.webp", false); got != "/images/avatars/owl_keys.webp" {
		t.Fatalf("expected free base avatar to survive non-pro normalization, got %q", got)
	}

	// Hosted custom avatars require pro
	if got := NormalizeAvatarURL("/api/avatars/0123456789abcdef", false); got != "" {
		t.Fatalf("expected hosted avatar to be stripped for non-pro user, got %q", got)
	}
	if got := NormalizeAvatarURL("/api/avatars/0123456789abcdef", true); got != "/api/avatars/0123456789abcdef" {
		t.Fatalf("expected hosted avatar to survive pro normalization, got %q", got)
	}

	if _, err := validateAvatarURL("/api/avatars/0123456789abcdef"); err != nil {
		t.Fatalf("expected hosted avatar URL to validate cleanly: %v", err)
	}
}
