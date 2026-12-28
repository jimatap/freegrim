package game

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"

	"freegrim/backend/internal/auth"
	"freegrim/backend/internal/game/room"
	"freegrim/backend/internal/scripts"
)

func TestServeWSAuthorizationAndOriginCheck(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const jwtSecret = "unit-test-ws-jwt-secret-at-least-32-chars"

	hub := NewHub(nil, scripts.NewService(nil))
	rm := room.NewRoom(&State{
		Code:              "SEC123",
		HostUserID:        "host-user",
		HostName:          "HostST",
		CoHostInviteToken: "valid-cohost-secret",
		Phase:             "day",
		DayNumber:         1,
		Script:            scripts.Script{ID: "s1", Name: "Test"},
		Players: []*Player{
			{ID: "player-1", Name: "Alice", RoleID: "fiend"},
		},
		Bluffs: []string{"baker", "seer", "friar"},
	}, nil)
	hub.rooms["SEC123"] = rm

	h := NewHandler(hub, []string{"https://app.example.com"})
	r := gin.New()
	r.Use(auth.OptionalAuth(jwtSecret))
	r.GET("/ws/games/:code", h.ServeWS)

	srv := httptest.NewServer(r)
	defer srv.Close()
	wsURL := "ws" + strings.TrimPrefix(srv.URL, "http")

	mintJWT := func(uid, name string) string {
		tok, err := auth.SignToken(jwtSecret, auth.Claims{
			UserID:      uid,
			DisplayName: name,
			Role:        "player",
		}, time.Hour)
		if err != nil {
			t.Fatalf("sign jwt: %v", err)
		}
		return tok
	}

	// 1. Unauthenticated connection (even with ?host=true&playerId=host-user) is rejected with 401.
	{
		_, resp, err := websocket.DefaultDialer.Dial(wsURL+"/ws/games/SEC123?host=true&playerId=host-user", nil)
		if err == nil {
			t.Fatal("expected unauthenticated WS dial to fail")
		}
		if resp == nil || resp.StatusCode != http.StatusUnauthorized {
			t.Fatalf("expected 401 Unauthorized, got %v", resp)
		}
	}

	// 2. Disallowed cross-origin Origin header is rejected with 403.
	{
		hdr := http.Header{}
		hdr.Set("Origin", "https://evil.attacker.example")
		_, resp, err := websocket.DefaultDialer.Dial(wsURL+"/ws/games/SEC123?token="+mintJWT("player-2", "Bob"), hdr)
		if err == nil {
			t.Fatal("expected cross-origin WS dial to fail")
		}
		if resp == nil || resp.StatusCode != http.StatusForbidden {
			t.Fatalf("expected 403 Forbidden for bad origin, got %v", resp)
		}
	}

	// 3. Regular player passing ?host=true&playerId=host-user does NOT become Storyteller and cannot see host secrets.
	{
		hdr := http.Header{}
		hdr.Set("Origin", "https://app.example.com")
		conn, _, err := websocket.DefaultDialer.Dial(wsURL+"/ws/games/SEC123?host=true&playerId=host-user&token="+mintJWT("player-2", "Bob"), hdr)
		if err != nil {
			t.Fatalf("expected allowed-origin player WS dial to succeed: %v", err)
		}
		defer conn.Close()

		var msg struct {
			Type          string `json:"type"`
			You           string `json:"you"`
			IsStoryteller bool   `json:"isStoryteller"`
			State         State  `json:"state"`
		}
		if err := conn.ReadJSON(&msg); err != nil {
			t.Fatalf("read initial state: %v", err)
		}
		if msg.You != "player-2" {
			t.Fatalf("expected identity player-2, got %q", msg.You)
		}
		if msg.IsStoryteller {
			t.Fatal("non-host player must NOT gain Storyteller privileges via ?host=true")
		}
		if len(msg.State.Bluffs) != 0 || msg.State.CoHostInviteToken != "" {
			t.Fatal("non-host player must NOT receive bluffs or coHostInviteToken")
		}
		if len(msg.State.Players) > 0 && msg.State.Players[0].RoleID != "" {
			t.Fatalf("non-host player must NOT see Alice's secret role, got %q", msg.State.Players[0].RoleID)
		}
	}
}

func TestRoomCheckVoiceAccessAndEviction(t *testing.T) {
	hub := NewHub(nil, scripts.NewService(nil))
	rm := room.NewRoom(&State{
		Code:       "VOX001",
		HostUserID: "host-1",
		Players: []*Player{
			{ID: "p1", Name: "Alice"},
			{ID: "p2", Name: "Bob"},
		},
		VoicePresence: map[string]string{
			"p1": "private-secret12",
		},
	}, nil)
	hub.rooms["VOX001"] = rm

	// Outsider is not a member.
	if res := rm.CheckVoiceAccess("outsider", "town-square"); res.Member {
		t.Fatal("outsider should not be treated as room member")
	}
	// Seated player p2 cannot jump into p1's occupied private room without an invite.
	if res := rm.CheckVoiceAccess("p2", "private-secret12"); res.CanJoinSubroom {
		t.Fatal("uninvited player must not be allowed into occupied private voice room")
	}
	// Host Storyteller can enter any private room.
	if res := rm.CheckVoiceAccess("host-1", "private-secret12"); !res.CanJoinSubroom || !res.IsStoryteller {
		t.Fatalf("host storyteller should be allowed into private room, got %+v", res)
	}
	// Empty room past idle TTL is evicted by EvictIdleRooms.
	rm.SetLastActivity(time.Now().Add(-2 * time.Hour))
	if evicted := hub.EvictIdleRooms(30 * time.Minute); evicted != 1 {
		t.Fatalf("expected 1 evicted room, got %d", evicted)
	}
	if _, exists := hub.rooms["VOX001"]; exists {
		t.Fatal("expected idle room to be removed from hub map")
	}
}
