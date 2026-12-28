package scripts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	defaultOpenRouterBaseURL = "https://openrouter.ai/api/v1"
	defaultOpenRouterModel   = "anthropic/claude-haiku-5.5"

	maxForgeRequestBytes      = 256 << 10 // 256 KiB
	maxForgeHistory           = 20
	maxForgeMessageChars      = 4000
	forgeRequestTimeout       = 45 * time.Second
	maxForgeRequestsPerWindow = 20
	forgeRateWindow           = 10 * time.Minute
)

var (
	ErrScriptForgeNotConfigured = errors.New("Script Forge is not configured on this server yet")
	ErrScriptForgeRateLimited   = errors.New("too many Script Forge requests. Please wait a few minutes and try again")
	ErrScriptForgeBadRequest    = errors.New("invalid Script Forge request")
	ErrScriptForgeUpstream      = errors.New("Script Forge could not complete the request")
)

// ValidIconKeys matches the engraved parchment icon library in frontend/src/components/iconLibrary.tsx.
var ValidIconKeys = []string{
	// Village & Folk
	"soap", "book", "magnifier", "bread", "shovel", "lantern", "torch", "pitchfork",
	"trowel", "bell", "mug", "cup", "candle", "scroll", "quill", "spectacles",
	"needle", "oak", "wheat", "music", "rose", "leaf",
	// Beasts & Moon
	"wolf", "fangs", "claw", "paw", "moon", "full_moon", "raven", "owl",
	"serpent", "spider", "bat", "stag", "moth", "bird", "feather",
	// Arcane & Omens
	"crystal_orb", "eye", "cauldron", "vial", "flask", "hourglass", "mirror",
	"gravestone", "skull", "horns", "halo", "sun", "eclipse", "star", "flame",
	"bolt", "drop", "spiral", "tarot", "cloak",
	// Court, Arms & Craft
	"crown", "tophat", "mask", "dagger", "axe", "crossbow", "bow_heart", "shield",
	"tower", "swords", "fist", "scales", "gavel", "key", "chain", "ring",
	"jester", "chess", "dice", "compass", "anchor", "clock", "gear", "wax_seal",
}

var validIconSet = func() map[string]bool {
	m := make(map[string]bool, len(ValidIconKeys))
	for _, k := range ValidIconKeys {
		m[k] = true
	}
	return m
}()

var validTeams = map[string]bool{
	"citizen":    true,
	"stranger":   true,
	"accomplice": true,
	"fiend":      true,
	"wanderer":   true,
	"myth":       true,
}

type ScriptForgeConfig struct {
	APIKey      string
	Model       string
	BaseURL     string
	FrontendURL string
}

type ScriptForgeMessage struct {
	Role    string `json:"role"` // "user" | "assistant"
	Content string `json:"content"`
}

type ScriptForgeRequest struct {
	Messages []ScriptForgeMessage `json:"messages"`
	Script   *Script              `json:"script,omitempty"`
}

type ScriptForgeResponse struct {
	Reply  string  `json:"reply"`
	Script *Script `json:"script,omitempty"`
	Model  string  `json:"model"`
}

type ScriptForge struct {
	cfg    ScriptForgeConfig
	client *http.Client

	mu       sync.Mutex
	requests map[string][]time.Time
}

func NewScriptForge(cfg ScriptForgeConfig) *ScriptForge {
	if strings.TrimSpace(cfg.BaseURL) == "" {
		cfg.BaseURL = defaultOpenRouterBaseURL
	}
	cfg.BaseURL = strings.TrimRight(strings.TrimSpace(cfg.BaseURL), "/")
	if strings.TrimSpace(cfg.Model) == "" {
		cfg.Model = defaultOpenRouterModel
	}
	return &ScriptForge{
		cfg: cfg,
		client: &http.Client{
			Timeout: forgeRequestTimeout,
		},
		requests: make(map[string][]time.Time),
	}
}

func (f *ScriptForge) Configured() bool {
	return f != nil && strings.TrimSpace(f.cfg.APIKey) != ""
}

func (f *ScriptForge) Model() string {
	if f == nil || strings.TrimSpace(f.cfg.Model) == "" {
		return defaultOpenRouterModel
	}
	return f.cfg.Model
}

func (f *ScriptForge) checkRateLimit(userID string, now time.Time) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	cutoff := now.Add(-forgeRateWindow)
	prev := f.requests[userID]
	kept := prev[:0]
	for _, ts := range prev {
		if ts.After(cutoff) {
			kept = append(kept, ts)
		}
	}
	if len(kept) >= maxForgeRequestsPerWindow {
		f.requests[userID] = kept
		return false
	}
	f.requests[userID] = append(kept, now)
	return true
}

type openRouterMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type openRouterRequest struct {
	Model       string              `json:"model"`
	Messages    []openRouterMessage `json:"messages"`
	MaxTokens   int                 `json:"max_tokens"`
	Temperature float64             `json:"temperature"`
}

type openRouterResponse struct {
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	} `json:"choices"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error,omitempty"`
}

func buildSystemPrompt(draft *Script) string {
	var b strings.Builder
	b.WriteString(`You are the Script Forge assistant, an expert social-deduction tabletop script designer.
Help the user brainstorm, design, balance, and refine custom scripts for FreeGrim.

VOCABULARY & STYLE:
- Always use FreeGrim's standalone vocabulary:
  - Good teams: "citizen" (core village clues & powers), "stranger" (quirky/detrimental good roles)
  - Evil teams: "accomplice" (evil helpers & saboteurs), "fiend" (evil killers & leaders)
  - Special teams: "wanderer" (drop-in neutral/variable), "myth" (table-wide rule modifiers)
- Never name or reference third-party games.
- Keep ability text crisp, evocative, unambiguous, and 1–2 sentences.

AVAILABLE ICON KEYS (choose the best thematic iconKey from ONLY this exact list):
`)
	b.WriteString(strings.Join(ValidIconKeys, ", "))
	b.WriteString(`

SCRIPT JSON SCHEMA:
{
  "id": "kebab-case-slug",
  "name": "Evocative Script Name",
  "author": "Author or empty string",
  "difficulty": "Beginner" | "Intermediate" | "Advanced" | "Custom",
  "description": "1-2 sentence atmospheric summary.",
  "accentColor": "#8a2323",
  "storytellerTitle": "Optional custom host title (e.g. Moderator, Narrator, Game Master; omit for Storyteller)",
  "statuses": [
    { "label": "Optional Script Status", "iconKey": "flask", "color": "#73449e" }
  ],
  "roles": [
    {
      "id": "unique_snake_case_id",
      "name": "Role Name",
      "team": "citizen" | "stranger" | "accomplice" | "fiend" | "wanderer" | "myth",
      "subtype": "rule" | "variant" (optional, only for myth roles),
      "ability": "Concise mechanical ability.",
      "firstNight": 0,
      "firstNightReminder": "",
      "firstNightAction": { "kind": "pick_players" | "pick_roles" | "show_number" | "yes_no" | "show_info" | "grimoire_peek", "count": 2, "reply": "yes_no" } (optional),
      "otherNight": 0,
      "otherNightReminder": "",
      "otherNightAction": { "kind": "pick_players", "count": 1 } (optional),
      "reminders": ["Short Token Label"],
      "setup": false,
      "iconKey": "one_of_the_valid_icon_keys_above"
    }
  ]
}

OUTPUT FORMAT:
Always respond with a single valid JSON object (no extra text outside the JSON):
{
  "reply": "Your helpful, concise explanation of the design choices, balance notes, or answer to the user.",
  "script": <full updated Script JSON object when creating/modifying roles, or null if the user only asked a question without requesting script edits>
}
When updating an existing draft script, preserve existing roles the user didn't ask to remove and return the complete updated script object so the user can apply it with one click.
Keep night order numbers sensible (e.g., 5–60; 0 means the role does not wake on that night).`)

	if draft != nil && (strings.TrimSpace(draft.Name) != "" || len(draft.Roles) > 0) {
		if raw, err := json.Marshal(draft); err == nil && len(raw) <= 64<<10 {
			b.WriteString("\n\nCURRENT EDITOR DRAFT SCRIPT:\n")
			b.Write(raw)
		}
	}
	return b.String()
}

func (f *ScriptForge) Chat(ctx context.Context, userID string, req ScriptForgeRequest) (ScriptForgeResponse, error) {
	if !f.Configured() {
		return ScriptForgeResponse{}, ErrScriptForgeNotConfigured
	}
	if len(req.Messages) == 0 {
		return ScriptForgeResponse{}, fmt.Errorf("%w: at least one message is required", ErrScriptForgeBadRequest)
	}
	if !f.checkRateLimit(userID, time.Now()) {
		return ScriptForgeResponse{}, ErrScriptForgeRateLimited
	}

	// Keep the most recent turns and sanitize roles/lengths.
	history := req.Messages
	if len(history) > maxForgeHistory {
		history = history[len(history)-maxForgeHistory:]
	}

	orMessages := make([]openRouterMessage, 0, len(history)+1)
	orMessages = append(orMessages, openRouterMessage{
		Role:    "system",
		Content: buildSystemPrompt(req.Script),
	})

	userCount := 0
	for _, m := range history {
		role := strings.ToLower(strings.TrimSpace(m.Role))
		if role != "user" && role != "assistant" {
			continue
		}
		content := strings.TrimSpace(m.Content)
		if content == "" {
			continue
		}
		if len(content) > maxForgeMessageChars {
			content = content[:maxForgeMessageChars]
		}
		if role == "user" {
			userCount++
		}
		orMessages = append(orMessages, openRouterMessage{
			Role:    role,
			Content: content,
		})
	}
	if userCount == 0 {
		return ScriptForgeResponse{}, fmt.Errorf("%w: message content cannot be empty", ErrScriptForgeBadRequest)
	}

	payload, err := json.Marshal(openRouterRequest{
		Model:       f.Model(),
		Messages:    orMessages,
		MaxTokens:   4096,
		Temperature: 0.7,
	})
	if err != nil {
		return ScriptForgeResponse{}, ErrScriptForgeUpstream
	}

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, f.cfg.BaseURL+"/chat/completions", bytes.NewReader(payload))
	if err != nil {
		return ScriptForgeResponse{}, ErrScriptForgeUpstream
	}
	httpReq.Header.Set("Authorization", "Bearer "+f.cfg.APIKey)
	httpReq.Header.Set("Content-Type", "application/json")
	if ref := strings.TrimSpace(f.cfg.FrontendURL); ref != "" {
		httpReq.Header.Set("HTTP-Referer", ref)
	}
	httpReq.Header.Set("X-Title", "GrimCircle Script Forge")

	resp, err := f.client.Do(httpReq)
	if err != nil {
		return ScriptForgeResponse{}, fmt.Errorf("%w: Script Forge service unavailable", ErrScriptForgeUpstream)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return ScriptForgeResponse{}, fmt.Errorf("%w: failed to read Script Forge response", ErrScriptForgeUpstream)
	}

	var parsed openRouterResponse
	if err := json.Unmarshal(body, &parsed); err != nil {
		return ScriptForgeResponse{}, fmt.Errorf("%w: invalid response from Script Forge service", ErrScriptForgeUpstream)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		msg := fmt.Sprintf("HTTP %d", resp.StatusCode)
		if parsed.Error != nil && strings.TrimSpace(parsed.Error.Message) != "" {
			msg = parsed.Error.Message
		}
		return ScriptForgeResponse{}, fmt.Errorf("%w: %s", ErrScriptForgeUpstream, msg)
	}
	if len(parsed.Choices) == 0 || strings.TrimSpace(parsed.Choices[0].Message.Content) == "" {
		return ScriptForgeResponse{}, fmt.Errorf("%w: empty Script Forge response", ErrScriptForgeUpstream)
	}

	reply, script := parseForgeContent(parsed.Choices[0].Message.Content)
	return ScriptForgeResponse{
		Reply:  reply,
		Script: script,
		Model:  f.Model(),
	}, nil
}

type forgeEnvelope struct {
	Reply  string          `json:"reply"`
	Script json.RawMessage `json:"script"`
}

func parseForgeContent(raw string) (string, *Script) {
	trimmed := strings.TrimSpace(raw)
	candidate := stripCodeFence(trimmed)

	// 1. Preferred structured JSON envelope: {"reply": "...", "script": {...}|null}
	var env forgeEnvelope
	if err := json.Unmarshal([]byte(candidate), &env); err == nil && (strings.TrimSpace(env.Reply) != "" || len(env.Script) > 0) {
		reply := strings.TrimSpace(env.Reply)
		var scPtr *Script
		if len(env.Script) > 0 && string(bytes.TrimSpace(env.Script)) != "null" {
			if sc, ok := sanitizeGeneratedScript(env.Script); ok {
				scPtr = &sc
			}
		}
		if reply == "" && scPtr != nil {
			reply = fmt.Sprintf("Drafted \"%s\" with %d roles. Click Apply to Editor to load it.", scPtr.Name, len(scPtr.Roles))
		}
		return reply, scPtr
	}

	// 2. Fallback: raw Script JSON object directly
	if strings.HasPrefix(candidate, "{") {
		if sc, ok := sanitizeGeneratedScript([]byte(candidate)); ok {
			return fmt.Sprintf("Drafted \"%s\" with %d roles. Click Apply to Editor to load it.", sc.Name, len(sc.Roles)), &sc
		}
	}

	// 3. Fallback: prose with an embedded ```json ... ``` fenced block
	if block, prose, found := extractFencedJSON(trimmed); found {
		if sc, ok := sanitizeGeneratedScript([]byte(block)); ok {
			if prose == "" {
				prose = fmt.Sprintf("Drafted \"%s\" with %d roles. Click Apply to Editor to load it.", sc.Name, len(sc.Roles))
			}
			return prose, &sc
		}
	}

	return trimmed, nil
}

func sanitizeGeneratedScript(raw []byte) (Script, bool) {
	sc, err := ParseScript(raw)
	if err != nil {
		return Script{}, false
	}
	for i := range sc.Roles {
		team := strings.ToLower(strings.TrimSpace(sc.Roles[i].Team))
		if !validTeams[team] {
			team = "citizen"
		}
		sc.Roles[i].Team = team

		icon := strings.ToLower(strings.TrimSpace(sc.Roles[i].IconKey))
		if !validIconSet[icon] {
			icon = "star"
		}
		sc.Roles[i].IconKey = icon
	}
	return sc, true
}

func stripCodeFence(s string) string {
	if !strings.HasPrefix(s, "```") {
		return s
	}
	nl := strings.IndexByte(s, '\n')
	if nl == -1 {
		return s
	}
	body := s[nl+1:]
	if end := strings.LastIndex(body, "```"); end != -1 {
		return strings.TrimSpace(body[:end])
	}
	return strings.TrimSpace(body)
}

func extractFencedJSON(s string) (jsonBlock string, prose string, ok bool) {
	start := strings.Index(s, "```json")
	tagLen := len("```json")
	if start == -1 {
		start = strings.Index(s, "```")
		tagLen = len("```")
	}
	if start == -1 {
		return "", "", false
	}
	afterTag := s[start+tagLen:]
	endRel := strings.Index(afterTag, "```")
	if endRel == -1 {
		return "", "", false
	}
	jsonBlock = strings.TrimSpace(afterTag[:endRel])
	before := strings.TrimSpace(s[:start])
	after := strings.TrimSpace(afterTag[endRel+3:])
	prose = strings.TrimSpace(strings.TrimSpace(before + "\n\n" + after))
	return jsonBlock, prose, jsonBlock != ""
}
