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

	maxForgeRequestBytes       = 256 << 10 // 256 KiB
	maxForgeImportRequestBytes = 512 << 10 // 512 KiB
	maxForgeHistory            = 20
	maxForgeMessageChars       = 4000
	maxForgeImportSourceChars  = 120000
	maxForgeImportNotesChars   = 1000
	forgeRequestTimeout        = 45 * time.Second
	forgeImportTimeout         = 180 * time.Second
	forgeImportMaxTokens       = 32768
	maxForgeRequestsPerWindow  = 20
	forgeRateWindow            = 10 * time.Minute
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
	APIKey       string
	Model        string
	BaseURL      string
	FrontendURL  string
	ProviderOnly string
}

type ScriptForgeMessage struct {
	Role    string `json:"role"` // "user" | "assistant"
	Content string `json:"content"`
}

type ScriptForgeRequest struct {
	Messages []ScriptForgeMessage `json:"messages"`
	Script   *Script              `json:"script,omitempty"`
}

type ScriptForgeImportRequest struct {
	Source   string `json:"source"`
	Filename string `json:"filename,omitempty"`
	Notes    string `json:"notes,omitempty"`
}

type ScriptForgeResponse struct {
	Reply  string  `json:"reply"`
	Script *Script `json:"script,omitempty"`
	Model  string  `json:"model"`
}

type ScriptForge struct {
	cfg          ScriptForgeConfig
	providerOnly []string
	client       *http.Client

	mu       sync.Mutex
	requests map[string][]time.Time
}

func parseProviderList(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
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
		cfg:          cfg,
		providerOnly: parseProviderList(cfg.ProviderOnly),
		client: &http.Client{
			Timeout: forgeImportTimeout,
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

type openRouterProvider struct {
	Only           []string `json:"only,omitempty"`
	AllowFallbacks bool     `json:"allow_fallbacks"`
}

type openRouterResponseFormat struct {
	Type string `json:"type"`
}

type openRouterRequest struct {
	Model          string                    `json:"model"`
	Messages       []openRouterMessage       `json:"messages"`
	MaxTokens      int                       `json:"max_tokens"`
	Temperature    float64                   `json:"temperature"`
	ResponseFormat *openRouterResponseFormat `json:"response_format,omitempty"`
	Provider       *openRouterProvider       `json:"provider,omitempty"`
}

type openRouterResponse struct {
	Choices []struct {
		FinishReason string `json:"finish_reason"`
		Message      struct {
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

func buildImportSystemPrompt() string {
	var b strings.Builder
	b.WriteString(`You are Script Forge, a ParlorSpec v0.3 script conversion specialist for FreeGrim.
The user is providing a script exported or copied from another social-deduction platform (such as JSON arrays of role objects or role IDs, YAML, CSV, or plain-text role lists).
Your task is to analyze the input and convert it into a valid, playable ParlorSpec v0.3 JSON script for FreeGrim.

TEAM MAPPING (always map into FreeGrim's standalone teams):
- Good village / investigative / core roles -> "citizen"
- Good quirky / detrimental / outsider roles -> "stranger"
- Evil helper / support / saboteur roles -> "accomplice"
- Evil killer / leader roles -> "fiend"
- Drop-in / neutral / variable roles -> "wanderer"
- Table-wide rule modifiers -> "myth" (optional subtype "rule" or "variant")

RULES:
- Preserve role mechanics, night order numbers, night reminders, reminder tokens, setup flags, jinxes, and custom statuses accurately.
- Where a role wakes at night, include sensible night.first / night.other order numbers (1-99), concise Storyteller reminders, and guided night actions when clearly applicable ("pick_players", "pick_roles", "show_number", "yes_no", "show_info", "board_peek").
- Choose the best thematic iconKey for each role from ONLY this exact list:
`)
	b.WriteString(strings.Join(ValidIconKeys, ", "))
	b.WriteString(`
- Never mention or name third-party games in the output script metadata, abilities, or your reply.
- Never use em dashes in your reply or script text.
- If the source only contains role names or IDs without full ability text, note clearly in "reply" what was inferred or filled in.
- If the source is not a recognizable social-deduction script or cannot be converted into a valid ParlorSpec v0.3 script, set "script" to null and explain clearly in "reply" why it could not be converted.

PARLORSPEC V0.3 TARGET FORMAT FOR "script":
{
  "$schema": "https://parlorspec.org/schemas/v0.3/script.schema.json",
  "parlorspec": "0.3.0",
  "meta": {
    "id": "kebab-case-slug",
    "name": "Script Name",
    "author": "Author or empty string",
    "difficulty": "beginner" | "intermediate" | "advanced" | "expert",
    "description": "1-2 sentence atmospheric summary.",
    "storytellerTitle": "Optional custom host title (omit for default)"
  },
  "x-grimcircle": {
    "accentColor": "#8a2323"
  },
  "roles": [
    {
      "id": "unique_snake_case_id",
      "name": "Role Name",
      "team": "citizen" | "stranger" | "accomplice" | "fiend" | "wanderer" | "myth",
      "subtype": "rule" | "variant" (optional, myth only),
      "ability": "Concise mechanical ability.",
      "setup": false,
      "reminders": ["Short Token Label"],
      "night": {
        "first": { "order": 15, "reminder": "Short Storyteller prompt.", "action": { "kind": "pick_players", "count": 1 } },
        "other": { "order": 20, "reminder": "Short Storyteller prompt.", "action": { "kind": "pick_players", "count": 1 } }
      },
      "x-grimcircle": {
        "iconKey": "one_of_the_valid_icon_keys_above"
      }
    }
  ],
  "jinxes": [
    { "roles": ["role_a", "role_b"], "reason": "Interaction rule." }
  ]
}

OUTPUT FORMAT:
Always respond with a single valid JSON object (no extra text outside the JSON):
{
  "reply": "Concise summary of the converted script, team counts, and any assumptions or notes (or why conversion failed).",
  "script": <full ParlorSpec v0.3 JSON object, or null if it could not be converted>
}`)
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

	return f.sendCompletion(ctx, orMessages, 4096, 0.7, forgeRequestTimeout)
}

func (f *ScriptForge) ImportScript(ctx context.Context, userID string, req ScriptForgeImportRequest) (ScriptForgeResponse, error) {
	if !f.Configured() {
		return ScriptForgeResponse{}, ErrScriptForgeNotConfigured
	}
	source := strings.TrimSpace(req.Source)
	if source == "" {
		return ScriptForgeResponse{}, fmt.Errorf("%w: paste or upload a script to convert", ErrScriptForgeBadRequest)
	}
	if !f.checkRateLimit(userID, time.Now()) {
		return ScriptForgeResponse{}, ErrScriptForgeRateLimited
	}

	if len(source) > maxForgeImportSourceChars {
		source = source[:maxForgeImportSourceChars]
	}

	var userPrompt strings.Builder
	userPrompt.WriteString("Convert the following script from another platform into a ParlorSpec v0.3 compatible script for FreeGrim.")
	if fn := strings.TrimSpace(req.Filename); fn != "" {
		userPrompt.WriteString("\nSource filename: ")
		userPrompt.WriteString(fn)
	}
	if notes := strings.TrimSpace(req.Notes); notes != "" {
		if len(notes) > maxForgeImportNotesChars {
			notes = notes[:maxForgeImportNotesChars]
		}
		userPrompt.WriteString("\nAdditional notes: ")
		userPrompt.WriteString(notes)
	}
	userPrompt.WriteString("\n\nSOURCE SCRIPT:\n")
	userPrompt.WriteString(source)

	orMessages := []openRouterMessage{
		{Role: "system", Content: buildImportSystemPrompt()},
		{Role: "user", Content: userPrompt.String()},
	}
	return f.sendCompletion(ctx, orMessages, forgeImportMaxTokens, 0.3, forgeImportTimeout)
}

func (f *ScriptForge) sendCompletion(ctx context.Context, orMessages []openRouterMessage, maxTokens int, temperature float64, timeout time.Duration) (ScriptForgeResponse, error) {
	reqCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	reqBody := openRouterRequest{
		Model:          f.Model(),
		Messages:       orMessages,
		MaxTokens:      maxTokens,
		Temperature:    temperature,
		ResponseFormat: &openRouterResponseFormat{Type: "json_object"},
	}
	if len(f.providerOnly) > 0 {
		reqBody.Provider = &openRouterProvider{
			Only:           f.providerOnly,
			AllowFallbacks: false,
		}
	}
	payload, err := json.Marshal(reqBody)
	if err != nil {
		return ScriptForgeResponse{}, ErrScriptForgeUpstream
	}

	httpReq, err := http.NewRequestWithContext(reqCtx, http.MethodPost, f.cfg.BaseURL+"/chat/completions", bytes.NewReader(payload))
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

	rawContent := parsed.Choices[0].Message.Content
	finishReason := strings.ToLower(strings.TrimSpace(parsed.Choices[0].FinishReason))
	reply, script := parseForgeContent(rawContent)
	if script == nil && finishReason == "length" && looksLikeTruncatedJSON(rawContent) {
		return ScriptForgeResponse{}, fmt.Errorf("%w: the response was cut off before finishing the script. Try again or split into a smaller script", ErrScriptForgeUpstream)
	}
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

func tryParseForgeEnvelope(raw string) (string, *Script, bool) {
	var env forgeEnvelope
	if err := json.Unmarshal([]byte(raw), &env); err != nil {
		return "", nil, false
	}
	if strings.TrimSpace(env.Reply) == "" && len(env.Script) == 0 {
		return "", nil, false
	}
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
	return reply, scPtr, true
}

func parseForgeContent(raw string) (string, *Script) {
	trimmed := strings.TrimSpace(raw)
	candidate := stripCodeFence(trimmed)

	// 1. Preferred structured JSON envelope: {"reply": "...", "script": {...}|null}
	if reply, scPtr, ok := tryParseForgeEnvelope(candidate); ok {
		return reply, scPtr
	}

	// 2. Fallback: raw Script JSON object directly
	if strings.HasPrefix(candidate, "{") {
		if sc, ok := sanitizeGeneratedScript([]byte(candidate)); ok {
			return fmt.Sprintf("Drafted \"%s\" with %d roles. Click Apply to Editor to load it.", sc.Name, len(sc.Roles)), &sc
		}
	}

	// 3. Fallback: prose with an embedded ```json ... ``` fenced block (envelope or raw script)
	if block, prose, found := extractFencedJSON(trimmed); found {
		if reply, scPtr, ok := tryParseForgeEnvelope(block); ok {
			if reply == "" && prose != "" {
				reply = prose
			}
			return reply, scPtr
		}
		if sc, ok := sanitizeGeneratedScript([]byte(block)); ok {
			if prose == "" {
				prose = fmt.Sprintf("Drafted \"%s\" with %d roles. Click Apply to Editor to load it.", sc.Name, len(sc.Roles))
			}
			return prose, &sc
		}
	}

	// 4. Fallback: model omitted outer braces around "reply": ..., "script": {...}
	if strings.HasPrefix(candidate, `"reply"`) {
		wrapped := "{" + candidate + "}"
		if reply, scPtr, ok := tryParseForgeEnvelope(wrapped); ok {
			return reply, scPtr
		}
		if reply, scPtr, ok := tryParseForgeEnvelope("{" + candidate); ok {
			return reply, scPtr
		}
	}

	// 5. Fallback: outermost balanced JSON object surrounded by prose (unfenced)
	if obj, ok := extractOutermostJSONObject(candidate); ok {
		if reply, scPtr, ok := tryParseForgeEnvelope(obj); ok {
			return reply, scPtr
		}
		if sc, ok := sanitizeGeneratedScript([]byte(obj)); ok {
			return fmt.Sprintf("Drafted \"%s\" with %d roles. Click Apply to Editor to load it.", sc.Name, len(sc.Roles)), &sc
		}
	}

	return trimmed, nil
}

func looksLikeTruncatedJSON(s string) bool {
	trimmed := strings.TrimSpace(s)
	return strings.Contains(trimmed, `"script"`) || strings.HasPrefix(trimmed, "{") || strings.HasPrefix(trimmed, "```")
}

func extractOutermostJSONObject(s string) (string, bool) {
	start := strings.IndexByte(s, '{')
	if start == -1 {
		return "", false
	}
	depth := 0
	inString := false
	escaped := false
	for i := start; i < len(s); i++ {
		ch := s[i]
		if inString {
			if escaped {
				escaped = false
				continue
			}
			if ch == '\\' {
				escaped = true
				continue
			}
			if ch == '"' {
				inString = false
			}
			continue
		}
		switch ch {
		case '"':
			inString = true
		case '{':
			depth++
		case '}':
			depth--
			if depth == 0 {
				return strings.TrimSpace(s[start : i+1]), true
			}
		}
	}
	return "", false
}

func sanitizeGeneratedScript(raw []byte) (Script, bool) {
	sc, err := ParseScript(raw)
	if err != nil {
		return Script{}, false
	}
	for i := range sc.Roles {
		team := strings.ToLower(strings.TrimSpace(sc.Roles[i].Team))
		switch team {
		case "townsfolk", "villager":
			team = "citizen"
		case "outsider":
			team = "stranger"
		case "minion":
			team = "accomplice"
		case "demon", "werewolf":
			team = "fiend"
		case "traveler", "traveller":
			team = "wanderer"
		case "fabled", "loric":
			team = "myth"
		}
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
