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
	case "progress", "philadelphia", "rainbow", "trans", "nonbinary", "bi", "pan", "ace", "lesbian", "aromantic", "genderfluid", "intersex", "aboriginal", "juneteenth", "disability", "neurodiversity", "mentalhealth", "pollinators", "monarch", "oceans", "forest", "aurora", "wildflower", "darkskies", "hearth", "moonlit", "autumn":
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

var baseAvatarURLs = map[string]bool{
	"/images/avatars/fox_lantern.webp":      true,
	"/images/avatars/owl_keys.webp":         true,
	"/images/avatars/black_cat_glass.webp":  true,
	"/images/avatars/raven_seal.webp":       true,
	"/images/avatars/badger_watchman.webp":  true,
	"/images/avatars/squirrel_scroll.webp":  true,
	"/images/avatars/hound_alchemist.webp":  true,
	"/images/avatars/hourglass_seal.webp":   true,
	"/images/avatars/stag_mist.webp":        true,
	"/images/avatars/plague_herbalist.webp": true,
	"/images/avatars/crow_magnifier.webp":   true,
	"/images/avatars/tarot_stranger.webp":   true,
	"/images/avatars/tuxedo_cat_cloak.webp": true,
	"/images/avatars/wolf_tavern.webp":      true,
	"/images/avatars/hare_bell.webp":        true,
	"/images/avatars/toad_vial.webp":        true,
}

// NormalizeBaseAvatarURL returns raw if it matches one of the 16 free built-in portraits, or "".
func NormalizeBaseAvatarURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if baseAvatarURLs[trimmed] {
		return trimmed
	}
	return ""
}

func normalizePointerStyle(p string) string   { return NormalizePointerStyle(p) }
func normalizeWaxSealColor(c string) string   { return NormalizeWaxSealColor(c) }
func normalizeSpeakingColor(c string) string  { return NormalizeSpeakingColor(c) }
func normalizeNameplateTheme(t string) string { return NormalizeNameplateTheme(t) }
func normalizeNameplateStyle(s string) string { return NormalizeNameplateStyle(s) }
func normalizeBaseAvatarURL(u string) string  { return NormalizeBaseAvatarURL(u) }
