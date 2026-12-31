package auth

import "testing"

func TestNormalizeTableTheme(t *testing.T) {
	tests := []struct {
		name   string
		input  string
		hasPro bool
		want   string
	}{
		{name: "default for free user", input: "parchment_wax", hasPro: false, want: "parchment_wax"},
		{name: "brass_slate gated for free user", input: "brass_slate", hasPro: false, want: "parchment_wax"},
		{name: "woodcut_soot gated for free user", input: "woodcut_soot", hasPro: false, want: "parchment_wax"},
		{name: "velvet_silver gated for free user", input: "velvet_silver", hasPro: false, want: "parchment_wax"},
		{name: "brass_slate allowed for supporter", input: "brass_slate", hasPro: true, want: "brass_slate"},
		{name: "woodcut_soot allowed for supporter", input: "woodcut_soot", hasPro: true, want: "woodcut_soot"},
		{name: "velvet_silver allowed for supporter", input: "velvet_silver", hasPro: true, want: "velvet_silver"},
		{name: "trims and lowercases", input: "  Velvet_Silver  ", hasPro: true, want: "velvet_silver"},
		{name: "unknown falls back to parchment_wax", input: "neon_cyber", hasPro: true, want: "parchment_wax"},
		{name: "empty falls back to parchment_wax", input: "", hasPro: true, want: "parchment_wax"},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := normalizeTableTheme(tc.input, tc.hasPro)
			if got != tc.want {
				t.Fatalf("normalizeTableTheme(%q, %v) = %q, want %q", tc.input, tc.hasPro, got, tc.want)
			}
		})
	}
}

func TestValidateAndNormalizeAvatarURL(t *testing.T) {
	validPNG := "data:image/png;base64,iVBORw0KGgo="
	validJPEG := "data:image/jpeg;base64,/9j/4AAQ"
	validWebP := "data:image/webp;base64,UklGRg=="

	if got, err := validateAvatarURL(""); err != nil || got != "" {
		t.Fatalf("expected empty avatar to be valid, got %q, %v", got, err)
	}
	for _, sample := range []string{validPNG, validJPEG, validWebP} {
		if got, err := validateAvatarURL(sample); err != nil || got != sample {
			t.Fatalf("expected %q to be valid, got %q, %v", sample, got, err)
		}
		if got := normalizeAvatarURL(sample, true); got != sample {
			t.Fatalf("expected supporter to keep avatar, got %q", got)
		}
		if got := normalizeAvatarURL(sample, false); got != "" {
			t.Fatalf("expected free user avatar to normalize to empty, got %q", got)
		}
	}

	for _, invalid := range []string{
		"https://example.com/avatar.png",
		"data:image/svg+xml;base64,PHN2Zz4=",
		"data:image/png;base64,not-valid-base64!!!",
		"data:image/png;base64,",
	} {
		if _, err := validateAvatarURL(invalid); err == nil {
			t.Fatalf("expected %q to be rejected", invalid)
		}
	}
}

func TestNormalizeWaxSealColor(t *testing.T) {
	if got := normalizeWaxSealColor("royal_purple", false); got != "crimson" {
		t.Fatalf("expected free user wax seal to normalize to crimson, got %q", got)
	}
	for _, valid := range []string{"crimson", "royal_purple", "emerald", "midnight_blue", "antique_gold", "obsidian"} {
		if got := normalizeWaxSealColor(valid, true); got != valid {
			t.Fatalf("expected supporter wax seal %q, got %q", valid, got)
		}
	}
	if got := normalizeWaxSealColor("neon_pink", true); got != "crimson" {
		t.Fatalf("expected unknown wax seal to fall back to crimson, got %q", got)
	}
}

func TestNormalizeSpeakingColor(t *testing.T) {
	if got := normalizeSpeakingColor("amethyst", false); got != "amber" {
		t.Fatalf("expected free user speaking color to normalize to amber, got %q", got)
	}
	for _, valid := range []string{"amber", "crimson", "amethyst", "sapphire", "rose", "emerald"} {
		if got := normalizeSpeakingColor(valid, true); got != valid {
			t.Fatalf("expected supporter speaking color %q, got %q", valid, got)
		}
	}
	if got := normalizeSpeakingColor("neon_green", true); got != "amber" {
		t.Fatalf("expected unknown speaking color to fall back to amber, got %q", got)
	}
}

func TestNormalizeNameplatePreferences(t *testing.T) {
	validThemes := []string{
		"none", "progress", "philadelphia", "rainbow", "trans", "nonbinary", "bi", "pan", "ace",
		"lesbian", "aromantic", "genderfluid", "intersex", "aboriginal", "juneteenth", "disability",
		"neurodiversity", "mentalhealth", "pollinators", "monarch", "oceans", "forest", "aurora",
		"wildflower", "darkskies", "hearth", "moonlit", "autumn",
	}
	for _, valid := range validThemes {
		if got := normalizeNameplateTheme(valid); got != valid {
			t.Fatalf("expected nameplate theme %q, got %q", valid, got)
		}
	}
	if got := normalizeNameplateTheme("unknown_theme"); got != "none" {
		t.Fatalf("expected unsupported theme to fall back to none, got %q", got)
	}
	for _, style := range []string{"pod", "halo", "bar"} {
		if got := normalizeNameplateStyle(style); got != style {
			t.Fatalf("expected nameplate style %q, got %q", style, got)
		}
	}
	if got := normalizeNameplateStyle("weird"); got != "halo" {
		t.Fatalf("expected unknown nameplate style to fall back to halo, got %q", got)
	}
}
