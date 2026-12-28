package room

import "strings"

func NormalizePointerStyle(p string) string {
	switch strings.ToLower(strings.TrimSpace(p)) {
	case "clock_hand", "axe", "dagger":
		return strings.ToLower(strings.TrimSpace(p))
	default:
		return "clock_hand"
	}
}

func NormalizeWaxSealColor(c string) string {
	switch strings.ToLower(strings.TrimSpace(c)) {
	case "crimson", "royal_purple", "emerald", "midnight_blue", "antique_gold", "obsidian":
		return strings.ToLower(strings.TrimSpace(c))
	default:
		return "crimson"
	}
}

func NormalizeSpeakingColor(c string) string {
	switch strings.ToLower(strings.TrimSpace(c)) {
	case "amber", "crimson", "amethyst", "sapphire", "rose", "emerald":
		return strings.ToLower(strings.TrimSpace(c))
	default:
		return "amber"
	}
}

func NormalizeNameplateTheme(t string) string {
	switch strings.ToLower(strings.TrimSpace(t)) {
	case "progress", "philadelphia", "rainbow", "trans", "nonbinary", "bi", "pan", "ace", "aboriginal", "disability":
		return strings.ToLower(strings.TrimSpace(t))
	default:
		return "none"
	}
}

func NormalizeNameplateStyle(s string) string {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "pod", "halo", "bar":
		return strings.ToLower(strings.TrimSpace(s))
	default:
		return "halo"
	}
}

func normalizePointerStyle(p string) string   { return NormalizePointerStyle(p) }
func normalizeWaxSealColor(c string) string   { return NormalizeWaxSealColor(c) }
func normalizeSpeakingColor(c string) string  { return NormalizeSpeakingColor(c) }
func normalizeNameplateTheme(t string) string { return NormalizeNameplateTheme(t) }
func normalizeNameplateStyle(s string) string { return NormalizeNameplateStyle(s) }
