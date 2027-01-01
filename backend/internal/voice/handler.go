package voice

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	lkauth "github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	"github.com/twitchtv/twirp"

	"freegrim/backend/internal/auth"
)

var defaultSubrooms = []string{
	"town-square",
	"whisper-1",
	"whisper-2",
	"whisper-3",
	"sanctum",
}

var validSubrooms = map[string]bool{
	"town-square": true,
	"whisper-1":   true,
	"whisper-2":   true,
	"whisper-3":   true,
	"sanctum":     true,
}

var safeRoomCodeRe = regexp.MustCompile(`^[A-Z0-9_-]{2,24}$`)
var privateSubroomRe = regexp.MustCompile(`^private-[a-z0-9]{4,16}$`)

func isValidSubroom(subroom string) bool {
	return validSubrooms[subroom] || privateSubroomRe.MatchString(subroom)
}

func livekitHTTPURL(raw string) string {
	u := strings.TrimRight(strings.TrimSpace(raw), "/")
	switch {
	case strings.HasPrefix(u, "wss://"):
		return "https://" + strings.TrimPrefix(u, "wss://")
	case strings.HasPrefix(u, "ws://"):
		return "http://" + strings.TrimPrefix(u, "ws://")
	default:
		return u
	}
}

type RoomAccess struct {
	RoomExists          bool
	Member              bool
	Banned              bool
	IsStoryteller       bool
	IsSpectator         bool
	CanSeeGrim          bool
	WhisperCurfewActive bool
	CanJoinSubroom      bool
}

type AccessChecker func(ctx context.Context, gameCode, identity, subroom string) RoomAccess

type Handler struct {
	url           string
	apiKey        string
	apiSecret     string
	httpClient    *http.Client
	accessChecker AccessChecker
	cf            *cfState
}

func NewHandler(url, apiKey, apiSecret string) *Handler {
	return &Handler{
		url:        strings.TrimSpace(url),
		apiKey:     strings.TrimSpace(apiKey),
		apiSecret:  strings.TrimSpace(apiSecret),
		httpClient: &http.Client{Timeout: 8 * time.Second},
		cf:         newCFState(),
	}
}

func (h *Handler) SetAccessChecker(fn AccessChecker) {
	h.accessChecker = fn
}

func (h *Handler) Configured() bool {
	return h.url != "" && h.apiKey != "" && h.apiSecret != ""
}

type tokenRequest struct {
	GameCode  string `json:"gameCode"`
	Room      string `json:"room"`
	Identity  string `json:"identity"`
	Name      string `json:"name"`
	Spectator bool   `json:"spectator"`
}

func (h *Handler) Token(c *gin.Context) {
	if !h.Configured() {
		c.JSON(http.StatusOK, gin.H{
			"configured": false,
			"error":      "LiveKit is not configured on the server (set LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET)",
		})
		return
	}

	var req tokenRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	code := strings.ToUpper(strings.TrimSpace(req.GameCode))
	if !safeRoomCodeRe.MatchString(code) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid gameCode"})
		return
	}

	subroom := strings.ToLower(strings.TrimSpace(req.Room))
	if subroom == "" {
		subroom = "town-square"
	}
	if !isValidSubroom(subroom) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid voice room"})
		return
	}

	claims := auth.GetClaims(c)
	if claims == nil || strings.TrimSpace(claims.UserID) == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required to join voice"})
		return
	}
	// Always bind LiveKit participant identity to the verified JWT subject so callers
	// cannot spoof other players or bypass table bans.
	identity := claims.UserID
	name := strings.TrimSpace(req.Name)
	if name == "" {
		name = strings.TrimSpace(claims.DisplayName)
	}
	if name == "" {
		name = "Traveler"
	}

	hiddenSpectator := req.Spectator
	canSeeGrim := false
	isStoryteller := false
	if h.accessChecker != nil {
		access := h.accessChecker(c.Request.Context(), code, identity, subroom)
		if !access.RoomExists {
			c.JSON(http.StatusNotFound, gin.H{"error": "game room not found"})
			return
		}
		if access.Banned {
			c.JSON(http.StatusForbidden, gin.H{"error": "You have been banned from this table."})
			return
		}
		if !access.Member {
			c.JSON(http.StatusForbidden, gin.H{"error": "Join the table before connecting to voice."})
			return
		}
		isStoryteller = access.IsStoryteller
		if access.IsSpectator {
			hiddenSpectator = true
		}
		canSeeGrim = access.CanSeeGrim
		if access.WhisperCurfewActive && !isStoryteller && subroom != "town-square" && !(subroom == "sanctum" && access.CanJoinSubroom) {
			c.JSON(http.StatusForbidden, gin.H{"error": "Private voice rooms are closed during Whisper Curfew."})
			return
		}
		if !access.CanJoinSubroom {
			c.JSON(http.StatusForbidden, gin.H{"error": "An invitation or approval is required to join that private voice room."})
			return
		}
	}

	if hiddenSpectator && !canSeeGrim && subroom != "town-square" {
		c.JSON(http.StatusForbidden, gin.H{"error": "Grimoire access is required to listen in on private voice rooms."})
		return
	}

	lkRoom := fmt.Sprintf("grimcircle_%s_%s", code, subroom)
	canPublish := !hiddenSpectator
	canSubscribe := true
	canPublishData := !hiddenSpectator

	at := lkauth.NewAccessToken(h.apiKey, h.apiSecret)
	grant := &lkauth.VideoGrant{
		RoomJoin:       true,
		Room:           lkRoom,
		CanPublish:     &canPublish,
		CanSubscribe:   &canSubscribe,
		CanPublishData: &canPublishData,
		Hidden:         hiddenSpectator,
	}
	at.SetVideoGrant(grant).
		SetIdentity(identity).
		SetName(name).
		SetValidFor(6 * time.Hour)

	jwt, err := at.ToJWT()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate LiveKit token"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"configured": true,
		"url":        h.url,
		"token":      jwt,
		"room":       lkRoom,
		"hidden":     hiddenSpectator,
	})
}

func collectSubrooms(activeSubrooms []string) []string {
	seen := make(map[string]struct{}, len(defaultSubrooms)+len(activeSubrooms))
	subrooms := make([]string, 0, len(defaultSubrooms)+len(activeSubrooms))
	add := func(sr string) {
		sr = strings.ToLower(strings.TrimSpace(sr))
		if sr == "" || !isValidSubroom(sr) {
			return
		}
		if _, ok := seen[sr]; ok {
			return
		}
		seen[sr] = struct{}{}
		subrooms = append(subrooms, sr)
	}
	for _, sr := range activeSubrooms {
		add(sr)
	}
	for _, sr := range defaultSubrooms {
		add(sr)
	}
	return subrooms
}

// KickParticipant removes the given identity from all active voice subrooms for a game
// across both LiveKit (Lantern) and Cloudflare Realtime SFU (Cloudveil).
func (h *Handler) KickParticipant(gameCode, identity string, activeSubrooms []string) {
	code := strings.ToUpper(strings.TrimSpace(gameCode))
	identity = strings.TrimSpace(identity)
	if !safeRoomCodeRe.MatchString(code) || identity == "" {
		return
	}
	h.cfKickParticipant(code, identity)
	if !h.Configured() {
		return
	}

	subrooms := collectSubrooms(activeSubrooms)

	httpURL := livekitHTTPURL(h.url)
	if httpURL == "" {
		return
	}
	client := livekit.NewRoomServiceProtobufClient(httpURL, h.httpClient)

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var wg sync.WaitGroup
	for _, sr := range subrooms {
		lkRoom := fmt.Sprintf("grimcircle_%s_%s", code, sr)
		wg.Add(1)
		go func(roomName string) {
			defer wg.Done()
			at := lkauth.NewAccessToken(h.apiKey, h.apiSecret)
			at.SetVideoGrant(&lkauth.VideoGrant{
				RoomAdmin: true,
				Room:      roomName,
			}).SetValidFor(2 * time.Minute)
			jwt, err := at.ToJWT()
			if err != nil {
				return
			}
			reqCtx, err := twirp.WithHTTPRequestHeaders(ctx, http.Header{
				"Authorization": []string{"Bearer " + jwt},
			})
			if err != nil {
				return
			}
			_, err = client.RemoveParticipant(reqCtx, &livekit.RoomParticipantIdentity{
				Room:     roomName,
				Identity: identity,
			})
			if err != nil {
				var twErr twirp.Error
				if errors.As(err, &twErr) && twErr.Code() == twirp.NotFound {
					return
				}
				log.Printf("[voice] failed to remove participant %s from %s: %v", identity, roomName, err)
			}
		}(lkRoom)
	}
	wg.Wait()
}

// DisconnectRoom deletes all active voice subrooms for a game so idle participants
// are cleanly disconnected from voice/video while the game table itself remains open.
func (h *Handler) DisconnectRoom(gameCode string, activeSubrooms []string) {
	code := strings.ToUpper(strings.TrimSpace(gameCode))
	if !safeRoomCodeRe.MatchString(code) {
		return
	}
	h.cfDisconnectRoom(code)
	if !h.Configured() {
		return
	}

	subrooms := collectSubrooms(activeSubrooms)

	httpURL := livekitHTTPURL(h.url)
	if httpURL == "" {
		return
	}
	client := livekit.NewRoomServiceProtobufClient(httpURL, h.httpClient)

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var wg sync.WaitGroup
	for _, sr := range subrooms {
		lkRoom := fmt.Sprintf("grimcircle_%s_%s", code, sr)
		wg.Add(1)
		go func(roomName string) {
			defer wg.Done()
			at := lkauth.NewAccessToken(h.apiKey, h.apiSecret)
			at.SetVideoGrant(&lkauth.VideoGrant{
				RoomCreate: true,
				RoomAdmin:  true,
				Room:       roomName,
			}).SetValidFor(2 * time.Minute)
			jwt, err := at.ToJWT()
			if err != nil {
				return
			}
			reqCtx, err := twirp.WithHTTPRequestHeaders(ctx, http.Header{
				"Authorization": []string{"Bearer " + jwt},
			})
			if err != nil {
				return
			}
			_, err = client.DeleteRoom(reqCtx, &livekit.DeleteRoomRequest{
				Room: roomName,
			})
			if err != nil {
				var twErr twirp.Error
				if errors.As(err, &twErr) && twErr.Code() == twirp.NotFound {
					return
				}
				log.Printf("[voice] failed to delete idle room %s: %v", roomName, err)
			}
		}(lkRoom)
	}
	wg.Wait()
}

type LiveKitRoomStat struct {
	Name            string `json:"name"`
	NumParticipants uint32 `json:"numParticipants"`
	NumPublishers   uint32 `json:"numPublishers"`
	ActiveRecording bool   `json:"activeRecording"`
	CreationTime    int64  `json:"creationTime"`
}

type LiveKitAdminStats struct {
	Configured        bool              `json:"configured"`
	URL               string            `json:"url,omitempty"`
	Reachable         bool              `json:"reachable"`
	Error             string            `json:"error,omitempty"`
	ActiveRooms       int               `json:"activeRooms"`
	TotalParticipants uint32            `json:"totalParticipants"`
	TotalPublishers   uint32            `json:"totalPublishers"`
	Rooms             []LiveKitRoomStat `json:"rooms"`
}

// AdminStats queries LiveKit's RoomService ListRooms API to report live voice/video usage.
func (h *Handler) AdminStats(ctx context.Context) LiveKitAdminStats {
	stats := LiveKitAdminStats{
		Configured: h.Configured(),
		URL:        h.url,
		Rooms:      make([]LiveKitRoomStat, 0),
	}
	if !stats.Configured {
		return stats
	}

	httpURL := livekitHTTPURL(h.url)
	if httpURL == "" {
		stats.Error = "invalid LiveKit URL"
		return stats
	}

	reqCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()

	at := lkauth.NewAccessToken(h.apiKey, h.apiSecret)
	at.SetVideoGrant(&lkauth.VideoGrant{
		RoomList: true,
	}).SetValidFor(2 * time.Minute)
	jwt, err := at.ToJWT()
	if err != nil {
		stats.Error = "failed to sign LiveKit admin token"
		return stats
	}

	twCtx, err := twirp.WithHTTPRequestHeaders(reqCtx, http.Header{
		"Authorization": []string{"Bearer " + jwt},
	})
	if err != nil {
		stats.Error = "failed to build LiveKit request headers"
		return stats
	}

	client := livekit.NewRoomServiceProtobufClient(httpURL, h.httpClient)
	resp, err := client.ListRooms(twCtx, &livekit.ListRoomsRequest{})
	if err != nil {
		stats.Error = err.Error()
		return stats
	}

	stats.Reachable = true
	for _, rm := range resp.Rooms {
		if rm == nil {
			continue
		}
		stats.ActiveRooms++
		stats.TotalParticipants += rm.NumParticipants
		stats.TotalPublishers += rm.NumPublishers
		stats.Rooms = append(stats.Rooms, LiveKitRoomStat{
			Name:            rm.Name,
			NumParticipants: rm.NumParticipants,
			NumPublishers:   rm.NumPublishers,
			ActiveRecording: rm.ActiveRecording,
			CreationTime:    rm.CreationTime,
		})
	}
	return stats
}
