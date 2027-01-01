package game

import (
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"

	"freegrim/backend/internal/auth"
	gameroom "freegrim/backend/internal/game/room"
	"freegrim/backend/internal/scripts"
)

const (
	maxWSMessageBytes = 1 << 20 // 1 MiB cap on incoming WebSocket frames
	wsPongWait        = 70 * time.Second
	wsPingPeriod      = 25 * time.Second
	wsWriteWait       = 10 * time.Second
)

type Handler struct {
	hub            *Hub
	allowedOrigins map[string]bool
	upgrader       websocket.Upgrader
	knockLimiter   *knockRateLimiter
}

func NewHandler(hub *Hub, allowedOrigins ...[]string) *Handler {
	originSet := make(map[string]bool)
	for _, list := range allowedOrigins {
		for _, raw := range list {
			if norm := normalizeOrigin(raw); norm != "" {
				originSet[norm] = true
			}
		}
	}
	h := &Handler{
		hub:            hub,
		allowedOrigins: originSet,
		knockLimiter:   newKnockRateLimiter(),
	}
	h.upgrader = websocket.Upgrader{
		CheckOrigin: h.checkWSOrigin,
	}
	return h
}

func normalizeOrigin(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme == "" || u.Host == "" {
		return ""
	}
	return strings.ToLower(u.Scheme) + "://" + strings.ToLower(u.Host)
}

func (h *Handler) checkWSOrigin(r *http.Request) bool {
	origin := strings.TrimSpace(r.Header.Get("Origin"))
	if origin == "" {
		return true
	}
	norm := normalizeOrigin(origin)
	if norm == "" {
		return false
	}
	if u, err := url.Parse(norm); err == nil && strings.EqualFold(u.Host, r.Host) {
		return true
	}
	return h.allowedOrigins[norm]
}

type createGameRequest struct {
	Name             string          `json:"name"`
	ScriptID         string          `json:"scriptId"`
	Script           *scripts.Script `json:"script,omitempty"`
	HostName         string          `json:"hostName"`
	SecretKnock      string          `json:"secretKnock,omitempty"`
	SecretKnockScope string          `json:"secretKnockScope,omitempty"`
}

func (h *Handler) Create(c *gin.Context) {
	var req createGameRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	claims := auth.GetClaims(c)
	if claims == nil || claims.IsGuest {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "sign in with a Storyteller account to host a table"})
		return
	}
	var canHost bool
	var err error
	if _, ch, _, ok := auth.ViewAsTier(claims.ViewAs); ok {
		canHost = ch
	} else {
		canHost, err = h.hub.CanHost(c.Request.Context(), claims.UserID)
	}
	if err != nil || !canHost {
		c.JSON(http.StatusForbidden, gin.H{"error": "hosting requires a Supporter ($4/mo) Patreon membership"})
		return
	}

	hostID := claims.UserID
	hostName := strings.TrimSpace(req.HostName)
	if hostName == "" {
		hostName = claims.DisplayName
	}
	if hostName == "" {
		hostName = "Storyteller"
	}

	room, err := h.hub.CreateGame(c.Request.Context(), hostID, hostName, req.Name, req.ScriptID, req.Script, req.SecretKnock, req.SecretKnockScope)
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, ErrScriptRequired) {
			status = http.StatusBadRequest
		}
		c.JSON(status, gin.H{"error": err.Error()})
		return
	}

	view := room.SnapshotFor(hostID, true)

	c.JSON(http.StatusCreated, gin.H{
		"code":   view.Code,
		"hostId": hostID,
		"state":  view,
	})
}

func (h *Handler) Get(c *gin.Context) {
	code := strings.ToUpper(strings.TrimSpace(c.Param("code")))
	room, ok := h.hub.GetRoom(c.Request.Context(), code)
	if !ok {
		c.JSON(http.StatusNotFound, gin.H{"error": "game room not found"})
		return
	}

	claims := auth.GetClaims(c)
	viewerID := ""
	isST := false
	if claims != nil {
		viewerID = claims.UserID
		isST = claims.UserID == room.State.HostUserID || room.IsCoHost(claims.UserID)
	}

	view := room.SnapshotFor(viewerID, isST)
	knock := strings.TrimSpace(c.Query("knock"))
	asSpectator := c.Query("spectator") == "true" && !isST

	if view.HasSecretKnock && !isST && knock != "" {
		if allowed, retryAfter := h.knockLimiter.Check(c.ClientIP(), code, time.Now()); !allowed {
			secs := int(retryAfter.Seconds())
			if secs < 1 {
				secs = 1
			}
			c.Header("Retry-After", strconv.Itoa(secs))
			c.JSON(http.StatusTooManyRequests, gin.H{
				"error": "Too many incorrect Secret Knock attempts. Please wait a few minutes and try again.",
				"code":  "secret_knock_rate_limited",
			})
			return
		}
	}

	knockValid := room.VerifySecretKnock(viewerID, isST, asSpectator, knock)
	if view.HasSecretKnock && !isST && knock != "" && !knockValid {
		h.knockLimiter.RecordFailure(c.ClientIP(), code, time.Now())
	}

	c.JSON(http.StatusOK, gin.H{
		"state":            view,
		"hasSecretKnock":   view.HasSecretKnock,
		"secretKnockScope": view.SecretKnockScope,
		"knockValid":       knockValid,
	})
}

func (h *Handler) ServeWS(c *gin.Context) {
	code := strings.ToUpper(strings.TrimSpace(c.Param("code")))
	room, ok := h.hub.GetRoom(c.Request.Context(), code)
	if !ok {
		c.JSON(http.StatusNotFound, gin.H{"error": "game room not found"})
		return
	}

	claims := auth.GetClaims(c)
	if claims == nil || strings.TrimSpace(claims.UserID) == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}

	// Never trust query-supplied playerId or host=true. Derive identity and Storyteller
	// authority strictly from the verified JWT and server-side room state.
	clientID := claims.UserID
	clientName := strings.TrimSpace(c.Query("name"))
	if clientName == "" {
		clientName = strings.TrimSpace(claims.DisplayName)
	}
	if clientName == "" {
		clientName = "Traveler"
	}
	clientPronouns := strings.TrimSpace(c.Query("pronouns"))
	if len(clientPronouns) > 32 {
		clientPronouns = clientPronouns[:32]
	}

	isST := room.State.HostUserID != "" && clientID == room.State.HostUserID
	isSpectator := c.Query("spectator") == "true" && !isST
	coStToken := strings.TrimSpace(c.Query("cost"))

	clientAvatar := ""
	clientWaxSeal := "crimson"
	clientSpeakingColor := "amber"
	clientNameplateTheme := "none"
	clientNameplateStyle := "halo"
	clientSupporterTier := ""
	if !claims.IsGuest {
		var dbPronouns string
		clientAvatar, clientWaxSeal, clientSpeakingColor, clientNameplateTheme, clientNameplateStyle, clientSupporterTier, dbPronouns = h.hub.GetUserCosmetics(c.Request.Context(), claims.UserID, claims)
		if clientPronouns == "" && dbPronouns != "" {
			clientPronouns = dbPronouns
		}
	} else {
		clientAvatar = gameroom.NormalizeBaseAvatarURL(c.Query("avatarUrl"))
		clientNameplateTheme = gameroom.NormalizeNameplateTheme(c.Query("nameplateTheme"))
		clientNameplateStyle = gameroom.NormalizeNameplateStyle(c.Query("nameplateStyle"))
	}

	if room.IsCoHost(clientID) {
		isST = true
		isSpectator = false
	} else if coStToken != "" && clientID != room.State.HostUserID {
		if room.AcceptCoHostInvite(clientID, clientName, clientAvatar, clientSpeakingColor, clientSupporterTier, coStToken) {
			isST = true
			isSpectator = false
		}
	}

	if !isST && room.IsBanned(clientID) {
		c.JSON(http.StatusForbidden, gin.H{"error": "you have been banned from this table"})
		return
	}

	knock := strings.TrimSpace(c.Query("knock"))
	if !isST && room.SecretKnockScope() != "" && knock != "" {
		if allowed, retryAfter := h.knockLimiter.Check(c.ClientIP(), code, time.Now()); !allowed {
			secs := int(retryAfter.Seconds())
			if secs < 1 {
				secs = 1
			}
			c.Header("Retry-After", strconv.Itoa(secs))
			c.JSON(http.StatusTooManyRequests, gin.H{
				"error": "Too many incorrect Secret Knock attempts. Please wait a few minutes and try again.",
				"code":  "secret_knock_rate_limited",
			})
			return
		}
	}
	if !room.CheckAndRecordSecretKnock(clientID, isST, isSpectator, knock) {
		if !isST && knock != "" {
			h.knockLimiter.RecordFailure(c.ClientIP(), code, time.Now())
		}
		c.JSON(http.StatusForbidden, gin.H{
			"error":            "secret knock required",
			"code":             "secret_knock_required",
			"secretKnockScope": room.SecretKnockScope(),
		})
		return
	}

	conn, err := h.upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		return
	}
	conn.SetReadLimit(maxWSMessageBytes)
	_ = conn.SetReadDeadline(time.Now().Add(wsPongWait))
	conn.SetPongHandler(func(string) error {
		return conn.SetReadDeadline(time.Now().Add(wsPongWait))
	})

	client := &Client{
		ID:             clientID,
		Name:           clientName,
		Pronouns:       clientPronouns,
		AvatarURL:      clientAvatar,
		WaxSealColor:   clientWaxSeal,
		SpeakingColor:  clientSpeakingColor,
		NameplateTheme: clientNameplateTheme,
		NameplateStyle: clientNameplateStyle,
		SupporterTier:  clientSupporterTier,
		IsStoryteller:  isST,
		IsSpectator:    isSpectator && !isST,
		Conn:           conn,
		Send:           make(chan []byte, 64),
	}

	room.AddClient(client)

	go func() {
		defer func() {
			_ = conn.Close()
		}()
		ticker := time.NewTicker(wsPingPeriod)
		defer ticker.Stop()
		for {
			select {
			case msg, ok := <-client.Send:
				_ = conn.SetWriteDeadline(time.Now().Add(wsWriteWait))
				if !ok {
					_ = conn.WriteMessage(websocket.CloseMessage, []byte{})
					return
				}
				if err := conn.WriteMessage(websocket.TextMessage, msg); err != nil {
					return
				}
			case <-ticker.C:
				_ = conn.SetWriteDeadline(time.Now().Add(wsWriteWait))
				if err := conn.WriteMessage(websocket.PingMessage, nil); err != nil {
					return
				}
			}
		}
	}()

	defer room.RemoveClient(client)
	for {
		_, message, err := conn.ReadMessage()
		if err != nil {
			break
		}
		room.HandleAction(client, message)
	}
}
