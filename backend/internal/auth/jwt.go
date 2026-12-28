package auth

import (
	"errors"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const SessionTokenSubject = "session"

type Claims struct {
	UserID      string `json:"uid"`
	DisplayName string `json:"name"`
	Role        string `json:"role"`             // "guest" | "player" | "storyteller" | "admin"
	PlanTier    string `json:"planTier"`         // "free" | "storyteller_pro"
	IsGuest     bool   `json:"isGuest"`
	ViewAs      string `json:"viewAs,omitempty"` // "" | "guest" | "free" | "player_pro" | "storyteller"
	jwt.RegisteredClaims
}

// NormalizeViewAs validates an admin preview mode string.
// Returns "" for normal (non-preview) mode.
func NormalizeViewAs(v string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(v)) {
	case "", "none", "admin", "off":
		return "", true
	case "guest", "free", "player_pro", "storyteller":
		return strings.ToLower(strings.TrimSpace(v)), true
	default:
		return "", false
	}
}

// ViewAsTier returns the simulated (effectiveTier, canHost, hasPro) for an active ViewAs claim.
// Returns ok=false when viewAs is empty or unrecognized.
func ViewAsTier(viewAs string) (effective string, canHost bool, hasPro bool, ok bool) {
	switch strings.ToLower(strings.TrimSpace(viewAs)) {
	case "guest", "free":
		return "none", false, false, true
	case "player_pro":
		return "player_pro", false, true, true
	case "storyteller":
		return "storyteller", true, true, true
	default:
		return "", false, false, false
	}
}

// EffectiveTierForClaims resolves entitlements taking an admin ViewAs preview claim into account.
func EffectiveTierForClaims(claims *Claims, role, patreonTier, gratisTier string) (effective string, canHost bool, hasPro bool) {
	if claims != nil && claims.ViewAs != "" {
		if eff, ch, hp, ok := ViewAsTier(claims.ViewAs); ok {
			return eff, ch, hp
		}
	}
	return EffectiveTier(role, patreonTier, gratisTier)
}

func SignToken(secret string, claims Claims, ttl time.Duration) (string, error) {
	now := time.Now()
	claims.RegisteredClaims = jwt.RegisteredClaims{
		Subject:   SessionTokenSubject,
		IssuedAt:  jwt.NewNumericDate(now),
		ExpiresAt: jwt.NewNumericDate(now.Add(ttl)),
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(secret))
}

func ParseToken(secret, tokenStr string) (*Claims, error) {
	token, err := jwt.ParseWithClaims(tokenStr, &Claims{}, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, errors.New("unexpected signing method")
		}
		return []byte(secret), nil
	})
	if err != nil {
		return nil, err
	}
	claims, ok := token.Claims.(*Claims)
	if !ok || !token.Valid {
		return nil, errors.New("invalid token")
	}
	if claims.Subject != SessionTokenSubject || strings.TrimSpace(claims.UserID) == "" {
		return nil, errors.New("invalid session token")
	}
	return claims, nil
}
