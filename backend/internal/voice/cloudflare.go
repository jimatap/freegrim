package voice

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"

	"freegrim/backend/internal/auth"
)

const (
	defaultCFSFUBaseURL  = "https://rtc.live.cloudflare.com/v1/apps"
	defaultCFTurnBaseURL = "https://rtc.live.cloudflare.com/v1/turn/keys"
)

type CloudflareConfig struct {
	AppID       string
	APIToken    string
	TurnKeyID   string
	TurnToken   string
	SFUBaseURL  string // optional override for testing
	TurnBaseURL string // optional override for testing
}

type CFPublishedTrack struct {
	TrackName string `json:"trackName"`
	Kind      string `json:"kind"` // "audio" | "video"
	Mid       string `json:"mid,omitempty"`
}

type CFParticipant struct {
	Identity   string             `json:"identity"`
	Name       string             `json:"name"`
	Hidden     bool               `json:"hidden,omitempty"`
	SessionID  string             `json:"sessionId"`
	MicEnabled bool               `json:"micEnabled"`
	CamEnabled bool               `json:"camEnabled"`
	Tracks     []CFPublishedTrack `json:"tracks"`
	UpdatedAt  int64              `json:"updatedAt"`
}

type cfState struct {
	mu          sync.RWMutex
	cfg         CloudflareConfig
	rooms       map[string]map[string]*CFParticipant // roomKey -> identity -> participant
	onUpdate    func(gameCode, subroom string)
}

func newCFState() *cfState {
	return &cfState{
		rooms: make(map[string]map[string]*CFParticipant),
	}
}

func (h *Handler) ConfigureCloudflare(cfg CloudflareConfig) {
	cfg.AppID = strings.TrimSpace(cfg.AppID)
	cfg.APIToken = strings.TrimSpace(cfg.APIToken)
	cfg.TurnKeyID = strings.TrimSpace(cfg.TurnKeyID)
	cfg.TurnToken = strings.TrimSpace(cfg.TurnToken)
	cfg.SFUBaseURL = strings.TrimRight(strings.TrimSpace(cfg.SFUBaseURL), "/")
	cfg.TurnBaseURL = strings.TrimRight(strings.TrimSpace(cfg.TurnBaseURL), "/")
	if cfg.SFUBaseURL == "" {
		cfg.SFUBaseURL = defaultCFSFUBaseURL
	}
	if cfg.TurnBaseURL == "" {
		cfg.TurnBaseURL = defaultCFTurnBaseURL
	}
	h.cf.mu.Lock()
	h.cf.cfg = cfg
	h.cf.mu.Unlock()
}

func (h *Handler) SetCFUpdateNotifier(fn func(gameCode, subroom string)) {
	h.cf.mu.Lock()
	h.cf.onUpdate = fn
	h.cf.mu.Unlock()
}

func (h *Handler) CloudflareConfigured() bool {
	h.cf.mu.RLock()
	defer h.cf.mu.RUnlock()
	return h.cf.cfg.AppID != "" && h.cf.cfg.APIToken != ""
}

func (h *Handler) LiveKitConfigured() bool {
	return h.url != "" && h.apiKey != "" && h.apiSecret != ""
}

func (h *Handler) AnyConfigured() bool {
	return h.LiveKitConfigured() || h.CloudflareConfigured()
}

func (h *Handler) cfConfig() CloudflareConfig {
	h.cf.mu.RLock()
	defer h.cf.mu.RUnlock()
	return h.cf.cfg
}

func (h *Handler) notifyCFUpdate(gameCode, subroom string) {
	h.cf.mu.RLock()
	fn := h.cf.onUpdate
	h.cf.mu.RUnlock()
	if fn != nil {
		go fn(gameCode, subroom)
	}
}

func (h *Handler) cfRoomKey(code, subroom string) string {
	return fmt.Sprintf("grimcircle_%s_%s", code, subroom)
}

func (h *Handler) cfPeersSnapshotLocked(roomKey, excludeIdentity string) []CFParticipant {
	members := h.cf.rooms[roomKey]
	if len(members) == 0 {
		return []CFParticipant{}
	}
	out := make([]CFParticipant, 0, len(members))
	for _, p := range members {
		if p == nil || p.Hidden || p.Identity == excludeIdentity {
			continue
		}
		cp := *p
		if len(p.Tracks) > 0 {
			cp.Tracks = make([]CFPublishedTrack, len(p.Tracks))
			copy(cp.Tracks, p.Tracks)
		} else {
			cp.Tracks = []CFPublishedTrack{}
		}
		out = append(out, cp)
	}
	return out
}

func (h *Handler) cfAuthorize(c *gin.Context, rawGameCode, rawRoom string, reqSpectator bool) (code, subroom, identity, displayName string, hiddenSpectator bool, ok bool) {
	code = strings.ToUpper(strings.TrimSpace(rawGameCode))
	if !safeRoomCodeRe.MatchString(code) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid gameCode"})
		return "", "", "", "", false, false
	}

	subroom = strings.ToLower(strings.TrimSpace(rawRoom))
	if subroom == "" {
		subroom = "town-square"
	}
	if !isValidSubroom(subroom) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid voice room"})
		return "", "", "", "", false, false
	}

	claims := auth.GetClaims(c)
	if claims == nil || strings.TrimSpace(claims.UserID) == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required to join voice"})
		return "", "", "", "", false, false
	}
	identity = claims.UserID
	displayName = strings.TrimSpace(claims.DisplayName)
	if displayName == "" {
		displayName = "Traveler"
	}

	hiddenSpectator = reqSpectator
	canSeeGrim := false
	isStoryteller := false
	if h.accessChecker != nil {
		access := h.accessChecker(c.Request.Context(), code, identity, subroom)
		if !access.RoomExists {
			c.JSON(http.StatusNotFound, gin.H{"error": "game room not found"})
			return "", "", "", "", false, false
		}
		if access.Banned {
			c.JSON(http.StatusForbidden, gin.H{"error": "You have been banned from this table."})
			return "", "", "", "", false, false
		}
		if !access.Member {
			c.JSON(http.StatusForbidden, gin.H{"error": "Join the table before connecting to voice."})
			return "", "", "", "", false, false
		}
		isStoryteller = access.IsStoryteller
		if access.IsSpectator {
			hiddenSpectator = true
		}
		canSeeGrim = access.CanSeeGrim
		if access.WhisperCurfewActive && !isStoryteller && subroom != "town-square" && !(subroom == "sanctum" && access.CanJoinSubroom) {
			c.JSON(http.StatusForbidden, gin.H{"error": "Private voice rooms are closed during Whisper Curfew."})
			return "", "", "", "", false, false
		}
		if !access.CanJoinSubroom {
			c.JSON(http.StatusForbidden, gin.H{"error": "An invitation or approval is required to join that private voice room."})
			return "", "", "", "", false, false
		}
	}

	if hiddenSpectator && !canSeeGrim && subroom != "town-square" {
		c.JSON(http.StatusForbidden, gin.H{"error": "Grimoire access is required to listen in on private voice rooms."})
		return "", "", "", "", false, false
	}

	return code, subroom, identity, displayName, hiddenSpectator, true
}

func (h *Handler) cfDoSFU(ctx context.Context, method, path string, payload any) ([]byte, int, error) {
	cfg := h.cfConfig()
	if cfg.AppID == "" || cfg.APIToken == "" {
		return nil, http.StatusServiceUnavailable, fmt.Errorf("Cloudflare Realtime SFU is not configured")
	}

	var payloadBytes []byte
	if payload != nil {
		b, err := json.Marshal(payload)
		if err != nil {
			return nil, http.StatusInternalServerError, err
		}
		payloadBytes = b
	}

	endpoint := fmt.Sprintf("%s/%s%s", cfg.SFUBaseURL, cfg.AppID, path)
	retryDelays := []time.Duration{200 * time.Millisecond, 500 * time.Millisecond}
	maxAttempts := 1 + len(retryDelays)

	var lastBody []byte
	var lastStatus int
	var lastErr error

	for attempt := 0; attempt < maxAttempts; attempt++ {
		if attempt > 0 {
			delay := retryDelays[attempt-1]
			timer := time.NewTimer(delay)
			select {
			case <-ctx.Done():
				timer.Stop()
				if lastErr != nil {
					return nil, http.StatusBadGateway, lastErr
				}
				return lastBody, lastStatus, nil
			case <-timer.C:
			}
		}

		var body io.Reader
		if payloadBytes != nil {
			body = bytes.NewReader(payloadBytes)
		}

		req, err := http.NewRequestWithContext(ctx, method, endpoint, body)
		if err != nil {
			return nil, http.StatusInternalServerError, err
		}
		req.Header.Set("Authorization", "Bearer "+cfg.APIToken)
		if method == http.MethodPost || method == http.MethodPut || payloadBytes != nil {
			req.Header.Set("Content-Type", "application/json")
		}

		resp, err := h.httpClient.Do(req)
		if err != nil {
			lastErr = err
			log.Printf("[voice/cf] %s %s attempt %d/%d transport error: %v", method, path, attempt+1, maxAttempts, err)
			continue
		}

		respBody, readErr := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
		cfRay := resp.Header.Get("Cf-Ray")
		resp.Body.Close()
		if readErr != nil {
			lastErr = readErr
			log.Printf("[voice/cf] %s %s attempt %d/%d read error (cf-ray=%s): %v", method, path, attempt+1, maxAttempts, cfRay, readErr)
			continue
		}

		lastBody = respBody
		lastStatus = resp.StatusCode
		lastErr = nil

		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			return respBody, resp.StatusCode, nil
		}

		snippet := strings.TrimSpace(string(respBody))
		if len(snippet) > 256 {
			snippet = snippet[:256] + "..."
		}
		log.Printf("[voice/cf] %s %s attempt %d/%d failed status=%d cf-ray=%s body=%s", method, path, attempt+1, maxAttempts, resp.StatusCode, cfRay, snippet)

		// Only retry transient 5xx responses from Cloudflare SFU; return 4xx immediately.
		if resp.StatusCode < 500 {
			return respBody, resp.StatusCode, nil
		}
	}

	if lastErr != nil {
		return nil, http.StatusBadGateway, lastErr
	}
	return lastBody, lastStatus, nil
}

type iceServerEntry struct {
	URLs       any    `json:"urls"`
	Username   string `json:"username,omitempty"`
	Credential string `json:"credential,omitempty"`
}

func defaultSTUNServers() []iceServerEntry {
	return []iceServerEntry{
		{URLs: []string{"stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"}},
	}
}

func (h *Handler) fetchCFIceServers(ctx context.Context) []iceServerEntry {
	cfg := h.cfConfig()
	if cfg.TurnKeyID == "" || cfg.TurnToken == "" {
		return defaultSTUNServers()
	}

	endpoint := fmt.Sprintf("%s/%s/credentials/generate-ice-servers", cfg.TurnBaseURL, cfg.TurnKeyID)
	body := bytes.NewReader([]byte(`{"ttl":86400}`))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, body)
	if err != nil {
		return defaultSTUNServers()
	}
	req.Header.Set("Authorization", "Bearer "+cfg.TurnToken)
	req.Header.Set("Content-Type", "application/json")

	resp, err := h.httpClient.Do(req)
	if err != nil {
		log.Printf("[voice/cf] failed to fetch Cloudflare TURN ICE servers, falling back to STUN: %v", err)
		return defaultSTUNServers()
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 256<<10))
	if err != nil || resp.StatusCode < 200 || resp.StatusCode >= 300 {
		log.Printf("[voice/cf] Cloudflare TURN returned status %d, falling back to STUN", resp.StatusCode)
		return defaultSTUNServers()
	}

	var parsed struct {
		IceServers []iceServerEntry `json:"iceServers"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil || len(parsed.IceServers) == 0 {
		return defaultSTUNServers()
	}
	return parsed.IceServers
}

type cfSessionRequest struct {
	GameCode  string `json:"gameCode"`
	Room      string `json:"room"`
	Name      string `json:"name"`
	Spectator bool   `json:"spectator"`
}

// CFSession creates a new Cloudflare Realtime SFU session for the caller in the requested subroom.
func (h *Handler) CFSession(c *gin.Context) {
	if !h.CloudflareConfigured() {
		c.JSON(http.StatusOK, gin.H{
			"configured": false,
			"error":      "Cloudveil voice relay is not configured on this server.",
		})
		return
	}

	var req cfSessionRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	code, subroom, identity, displayName, hiddenSpectator, ok := h.cfAuthorize(c, req.GameCode, req.Room, req.Spectator)
	if !ok {
		return
	}
	if name := strings.TrimSpace(req.Name); name != "" {
		displayName = name
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), 8*time.Second)
	defer cancel()

	raw, status, err := h.cfDoSFU(ctx, http.MethodPost, "/sessions/new", nil)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": fmt.Sprintf("Cloudveil relay unreachable: %v", err)})
		return
	}
	if status < 200 || status >= 300 {
		c.JSON(http.StatusBadGateway, gin.H{"error": fmt.Sprintf("Cloudveil session error (%d): %s", status, strings.TrimSpace(string(raw)))})
		return
	}

	var sfuResp struct {
		SessionID string `json:"sessionId"`
	}
	if err := json.Unmarshal(raw, &sfuResp); err != nil || strings.TrimSpace(sfuResp.SessionID) == "" {
		c.JSON(http.StatusBadGateway, gin.H{"error": "Cloudveil relay returned an invalid session response"})
		return
	}

	iceServers := h.fetchCFIceServers(ctx)
	roomKey := h.cfRoomKey(code, subroom)

	// Remove this user from any other subroom in the same game before registering in the new one.
	var staleSubrooms []string
	prefix := fmt.Sprintf("grimcircle_%s_", code)

	h.cf.mu.Lock()
	for rk, members := range h.cf.rooms {
		if rk != roomKey && strings.HasPrefix(rk, prefix) {
			if _, exists := members[identity]; exists {
				delete(members, identity)
				if len(members) == 0 {
					delete(h.cf.rooms, rk)
				}
				staleSubrooms = append(staleSubrooms, strings.TrimPrefix(rk, prefix))
			}
		}
	}
	if h.cf.rooms[roomKey] == nil {
		h.cf.rooms[roomKey] = make(map[string]*CFParticipant)
	}
	h.cf.rooms[roomKey][identity] = &CFParticipant{
		Identity:   identity,
		Name:       displayName,
		Hidden:     hiddenSpectator,
		SessionID:  sfuResp.SessionID,
		MicEnabled: false,
		CamEnabled: false,
		Tracks:     []CFPublishedTrack{},
		UpdatedAt:  time.Now().UnixMilli(),
	}
	peers := h.cfPeersSnapshotLocked(roomKey, identity)
	h.cf.mu.Unlock()

	for _, oldSR := range staleSubrooms {
		h.notifyCFUpdate(code, oldSR)
	}
	if !hiddenSpectator {
		h.notifyCFUpdate(code, subroom)
	}

	c.JSON(http.StatusOK, gin.H{
		"configured": true,
		"sessionId":  sfuResp.SessionID,
		"room":       roomKey,
		"hidden":     hiddenSpectator,
		"iceServers": iceServers,
		"peers":      peers,
	})
}

// CFPeers returns the current list of non-hidden Cloudveil participants and their published tracks in a subroom.
func (h *Handler) CFPeers(c *gin.Context) {
	if !h.CloudflareConfigured() {
		c.JSON(http.StatusOK, gin.H{"peers": []CFParticipant{}})
		return
	}

	code, subroom, identity, _, _, ok := h.cfAuthorize(c, c.Query("gameCode"), c.Query("room"), false)
	if !ok {
		return
	}

	roomKey := h.cfRoomKey(code, subroom)
	h.cf.mu.RLock()
	peers := h.cfPeersSnapshotLocked(roomKey, identity)
	h.cf.mu.RUnlock()

	c.JSON(http.StatusOK, gin.H{"peers": peers})
}

type cfSessionDescription struct {
	Type string `json:"type"`
	SDP  string `json:"sdp"`
}

type cfTrackRequestItem struct {
	Location  string `json:"location"`
	TrackName string `json:"trackName"`
	Mid       string `json:"mid,omitempty"`
	SessionID string `json:"sessionId,omitempty"`
	Kind      string `json:"kind,omitempty"`
}

type cfTracksPushRequest struct {
	GameCode           string                `json:"gameCode"`
	Room               string                `json:"room"`
	SessionID          string                `json:"sessionId"`
	SessionDescription *cfSessionDescription `json:"sessionDescription,omitempty"`
	Tracks             []cfTrackRequestItem  `json:"tracks"`
	MicEnabled         *bool                 `json:"micEnabled,omitempty"`
	CamEnabled         *bool                 `json:"camEnabled,omitempty"`
}

// CFTracksPush publishes local audio/video tracks to Cloudflare Realtime SFU and registers them for peers.
func (h *Handler) CFTracksPush(c *gin.Context) {
	if !h.CloudflareConfigured() {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Cloudveil relay is not configured"})
		return
	}

	var req cfTracksPushRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	sessionID := strings.TrimSpace(req.SessionID)
	if sessionID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "sessionId is required"})
		return
	}

	code, subroom, identity, _, hiddenSpectator, ok := h.cfAuthorize(c, req.GameCode, req.Room, false)
	if !ok {
		return
	}
	if hiddenSpectator {
		c.JSON(http.StatusForbidden, gin.H{"error": "Hidden spectators cannot publish media tracks."})
		return
	}

	sfuTracks := make([]map[string]any, 0, len(req.Tracks))
	for _, tr := range req.Tracks {
		item := map[string]any{
			"location":  "local",
			"trackName": tr.TrackName,
		}
		if tr.Mid != "" {
			item["mid"] = tr.Mid
		}
		sfuTracks = append(sfuTracks, item)
	}
	payload := map[string]any{
		"tracks": sfuTracks,
	}
	if req.SessionDescription != nil {
		payload["sessionDescription"] = req.SessionDescription
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), 12*time.Second)
	defer cancel()

	raw, status, err := h.cfDoSFU(ctx, http.MethodPost, "/sessions/"+sessionID+"/tracks/new", payload)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": fmt.Sprintf("Cloudveil relay unreachable: %v", err)})
		return
	}
	if status < 200 || status >= 300 {
		c.JSON(http.StatusBadGateway, gin.H{"error": fmt.Sprintf("Cloudveil push error (%d): %s", status, strings.TrimSpace(string(raw)))})
		return
	}

	roomKey := h.cfRoomKey(code, subroom)
	h.cf.mu.Lock()
	if members := h.cf.rooms[roomKey]; members != nil {
		if p := members[identity]; p != nil && p.SessionID == sessionID {
			for _, tr := range req.Tracks {
				kind := strings.ToLower(strings.TrimSpace(tr.Kind))
				if kind != "audio" && kind != "video" {
					if strings.Contains(strings.ToLower(tr.TrackName), "video") || strings.Contains(strings.ToLower(tr.TrackName), "cam") {
						kind = "video"
					} else {
						kind = "audio"
					}
				}
				replaced := false
				for i := range p.Tracks {
					if p.Tracks[i].TrackName == tr.TrackName {
						p.Tracks[i].Mid = tr.Mid
						p.Tracks[i].Kind = kind
						replaced = true
						break
					}
				}
				if !replaced {
					p.Tracks = append(p.Tracks, CFPublishedTrack{
						TrackName: tr.TrackName,
						Kind:      kind,
						Mid:       tr.Mid,
					})
				}
			}
			if req.MicEnabled != nil {
				p.MicEnabled = *req.MicEnabled
			}
			if req.CamEnabled != nil {
				p.CamEnabled = *req.CamEnabled
			}
			p.UpdatedAt = time.Now().UnixMilli()
		}
	}
	h.cf.mu.Unlock()

	h.notifyCFUpdate(code, subroom)

	c.Data(http.StatusOK, "application/json", raw)
}

type cfTracksPullRequest struct {
	GameCode  string               `json:"gameCode"`
	Room      string               `json:"room"`
	SessionID string               `json:"sessionId"`
	Tracks    []cfTrackRequestItem `json:"tracks"`
}

// CFTracksPull subscribes the caller's session to remote peer tracks in Cloudflare Realtime SFU.
func (h *Handler) CFTracksPull(c *gin.Context) {
	if !h.CloudflareConfigured() {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Cloudveil relay is not configured"})
		return
	}

	var req cfTracksPullRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	sessionID := strings.TrimSpace(req.SessionID)
	if sessionID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "sessionId is required"})
		return
	}

	_, _, _, _, _, ok := h.cfAuthorize(c, req.GameCode, req.Room, false)
	if !ok {
		return
	}

	sfuTracks := make([]map[string]any, 0, len(req.Tracks))
	for _, tr := range req.Tracks {
		sfuTracks = append(sfuTracks, map[string]any{
			"location":  "remote",
			"sessionId": tr.SessionID,
			"trackName": tr.TrackName,
		})
	}
	payload := map[string]any{
		"tracks": sfuTracks,
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), 12*time.Second)
	defer cancel()

	raw, status, err := h.cfDoSFU(ctx, http.MethodPost, "/sessions/"+sessionID+"/tracks/new", payload)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": fmt.Sprintf("Cloudveil relay unreachable: %v", err)})
		return
	}
	if status < 200 || status >= 300 {
		c.JSON(http.StatusBadGateway, gin.H{"error": fmt.Sprintf("Cloudveil pull error (%d): %s", status, strings.TrimSpace(string(raw)))})
		return
	}

	c.Data(http.StatusOK, "application/json", raw)
}

type cfRenegotiateRequest struct {
	GameCode           string               `json:"gameCode"`
	Room               string               `json:"room"`
	SessionID          string               `json:"sessionId"`
	SessionDescription cfSessionDescription `json:"sessionDescription"`
}

// CFRenegotiate completes an SFU-initiated SDP offer/answer exchange.
func (h *Handler) CFRenegotiate(c *gin.Context) {
	if !h.CloudflareConfigured() {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Cloudveil relay is not configured"})
		return
	}

	var req cfRenegotiateRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	sessionID := strings.TrimSpace(req.SessionID)
	if sessionID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "sessionId is required"})
		return
	}

	_, _, _, _, _, ok := h.cfAuthorize(c, req.GameCode, req.Room, false)
	if !ok {
		return
	}

	payload := map[string]any{
		"sessionDescription": req.SessionDescription,
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), 8*time.Second)
	defer cancel()

	raw, status, err := h.cfDoSFU(ctx, http.MethodPut, "/sessions/"+sessionID+"/renegotiate", payload)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": fmt.Sprintf("Cloudveil relay unreachable: %v", err)})
		return
	}
	if status < 200 || status >= 300 {
		c.JSON(http.StatusBadGateway, gin.H{"error": fmt.Sprintf("Cloudveil renegotiate error (%d): %s", status, strings.TrimSpace(string(raw)))})
		return
	}

	c.Data(http.StatusOK, "application/json", raw)
}

type cfCloseTrackItem struct {
	Mid       string `json:"mid"`
	TrackName string `json:"trackName,omitempty"`
}

type cfTracksCloseRequest struct {
	GameCode           string                `json:"gameCode"`
	Room               string                `json:"room"`
	SessionID          string                `json:"sessionId"`
	Tracks             []cfCloseTrackItem    `json:"tracks"`
	SessionDescription *cfSessionDescription `json:"sessionDescription,omitempty"`
	Force              bool                  `json:"force"`
	MicEnabled         *bool                 `json:"micEnabled,omitempty"`
	CamEnabled         *bool                 `json:"camEnabled,omitempty"`
}

// CFTracksClose closes one or more published/subscribed tracks in Cloudflare Realtime SFU.
func (h *Handler) CFTracksClose(c *gin.Context) {
	if !h.CloudflareConfigured() {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Cloudveil relay is not configured"})
		return
	}

	var req cfTracksCloseRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	sessionID := strings.TrimSpace(req.SessionID)
	if sessionID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "sessionId is required"})
		return
	}

	code, subroom, identity, _, _, ok := h.cfAuthorize(c, req.GameCode, req.Room, false)
	if !ok {
		return
	}

	sfuTracks := make([]map[string]any, 0, len(req.Tracks))
	closedNames := make(map[string]bool, len(req.Tracks))
	closedMids := make(map[string]bool, len(req.Tracks))
	for _, tr := range req.Tracks {
		if tr.Mid != "" {
			sfuTracks = append(sfuTracks, map[string]any{"mid": tr.Mid})
			closedMids[tr.Mid] = true
		}
		if tr.TrackName != "" {
			closedNames[tr.TrackName] = true
		}
	}

	payload := map[string]any{
		"tracks": sfuTracks,
		"force":  req.Force,
	}
	if req.SessionDescription != nil {
		payload["sessionDescription"] = req.SessionDescription
	}

	ctx, cancel := context.WithTimeout(c.Request.Context(), 8*time.Second)
	defer cancel()

	raw, status, err := h.cfDoSFU(ctx, http.MethodPut, "/sessions/"+sessionID+"/tracks/close", payload)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"error": fmt.Sprintf("Cloudveil relay unreachable: %v", err)})
		return
	}
	if status < 200 || status >= 300 {
		c.JSON(http.StatusBadGateway, gin.H{"error": fmt.Sprintf("Cloudveil close track error (%d): %s", status, strings.TrimSpace(string(raw)))})
		return
	}

	roomKey := h.cfRoomKey(code, subroom)
	changed := false
	h.cf.mu.Lock()
	if members := h.cf.rooms[roomKey]; members != nil {
		if p := members[identity]; p != nil && p.SessionID == sessionID {
			kept := make([]CFPublishedTrack, 0, len(p.Tracks))
			for _, pt := range p.Tracks {
				if closedNames[pt.TrackName] || (pt.Mid != "" && closedMids[pt.Mid]) {
					changed = true
					continue
				}
				kept = append(kept, pt)
			}
			p.Tracks = kept
			if req.MicEnabled != nil && p.MicEnabled != *req.MicEnabled {
				p.MicEnabled = *req.MicEnabled
				changed = true
			}
			if req.CamEnabled != nil && p.CamEnabled != *req.CamEnabled {
				p.CamEnabled = *req.CamEnabled
				changed = true
			}
			p.UpdatedAt = time.Now().UnixMilli()
		}
	}
	h.cf.mu.Unlock()

	if changed {
		h.notifyCFUpdate(code, subroom)
	}

	c.Data(http.StatusOK, "application/json", raw)
}

type cfMediaStateRequest struct {
	GameCode   string `json:"gameCode"`
	Room       string `json:"room"`
	SessionID  string `json:"sessionId"`
	MicEnabled *bool  `json:"micEnabled,omitempty"`
	CamEnabled *bool  `json:"camEnabled,omitempty"`
}

// CFState updates a participant's mic/cam enabled flags (e.g. instant Push-to-Talk mute/unmute).
func (h *Handler) CFState(c *gin.Context) {
	if !h.CloudflareConfigured() {
		c.JSON(http.StatusOK, gin.H{"ok": true})
		return
	}

	var req cfMediaStateRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	code, subroom, identity, _, _, ok := h.cfAuthorize(c, req.GameCode, req.Room, false)
	if !ok {
		return
	}

	roomKey := h.cfRoomKey(code, subroom)
	changed := false
	h.cf.mu.Lock()
	if members := h.cf.rooms[roomKey]; members != nil {
		if p := members[identity]; p != nil && (req.SessionID == "" || p.SessionID == req.SessionID) {
			if req.MicEnabled != nil && p.MicEnabled != *req.MicEnabled {
				p.MicEnabled = *req.MicEnabled
				changed = true
			}
			if req.CamEnabled != nil && p.CamEnabled != *req.CamEnabled {
				p.CamEnabled = *req.CamEnabled
				changed = true
			}
			if changed {
				p.UpdatedAt = time.Now().UnixMilli()
			}
		}
	}
	h.cf.mu.Unlock()

	if changed {
		h.notifyCFUpdate(code, subroom)
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}

type cfLeaveRequest struct {
	GameCode  string `json:"gameCode"`
	Room      string `json:"room"`
	SessionID string `json:"sessionId"`
}

// CFLeave removes the caller's session from the Cloudveil subroom registry.
func (h *Handler) CFLeave(c *gin.Context) {
	var req cfLeaveRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	code := strings.ToUpper(strings.TrimSpace(req.GameCode))
	subroom := strings.ToLower(strings.TrimSpace(req.Room))
	claims := auth.GetClaims(c)
	if claims == nil || strings.TrimSpace(claims.UserID) == "" || !safeRoomCodeRe.MatchString(code) || !isValidSubroom(subroom) {
		c.JSON(http.StatusOK, gin.H{"ok": true})
		return
	}
	identity := claims.UserID
	roomKey := h.cfRoomKey(code, subroom)

	removed := false
	wasHidden := false
	h.cf.mu.Lock()
	if members := h.cf.rooms[roomKey]; members != nil {
		if p := members[identity]; p != nil && (req.SessionID == "" || p.SessionID == req.SessionID) {
			wasHidden = p.Hidden
			delete(members, identity)
			if len(members) == 0 {
				delete(h.cf.rooms, roomKey)
			}
			removed = true
		}
	}
	h.cf.mu.Unlock()

	if removed && !wasHidden {
		h.notifyCFUpdate(code, subroom)
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}

func (h *Handler) cfKickParticipant(code, identity string) {
	prefix := fmt.Sprintf("grimcircle_%s_", code)
	var affected []string

	h.cf.mu.Lock()
	for rk, members := range h.cf.rooms {
		if !strings.HasPrefix(rk, prefix) {
			continue
		}
		if _, exists := members[identity]; exists {
			delete(members, identity)
			if len(members) == 0 {
				delete(h.cf.rooms, rk)
			}
			affected = append(affected, strings.TrimPrefix(rk, prefix))
		}
	}
	h.cf.mu.Unlock()

	for _, sr := range affected {
		h.notifyCFUpdate(code, sr)
	}
}

func (h *Handler) cfDisconnectRoom(code string) {
	prefix := fmt.Sprintf("grimcircle_%s_", code)
	var affected []string

	h.cf.mu.Lock()
	for rk := range h.cf.rooms {
		if strings.HasPrefix(rk, prefix) {
			delete(h.cf.rooms, rk)
			affected = append(affected, strings.TrimPrefix(rk, prefix))
		}
	}
	h.cf.mu.Unlock()

	for _, sr := range affected {
		h.notifyCFUpdate(code, sr)
	}
}
