package auth

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

const ContextClaimsKey = "auth_claims"

func ExtractToken(c *gin.Context) string {
	h := c.GetHeader("Authorization")
	if strings.HasPrefix(h, "Bearer ") {
		return strings.TrimSpace(strings.TrimPrefix(h, "Bearer "))
	}
	if q := strings.TrimSpace(c.Query("token")); q != "" {
		return q
	}
	if cookie, err := c.Cookie("wt_token"); err == nil && cookie != "" {
		return cookie
	}
	return ""
}

func OptionalAuth(jwtSecret string) gin.HandlerFunc {
	return func(c *gin.Context) {
		tokenStr := ExtractToken(c)
		if tokenStr != "" {
			if claims, err := ParseToken(jwtSecret, tokenStr); err == nil {
				c.Set(ContextClaimsKey, claims)
			}
		}
		c.Next()
	}
}

func RequireAuth(jwtSecret string) gin.HandlerFunc {
	return func(c *gin.Context) {
		tokenStr := ExtractToken(c)
		if tokenStr == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
			return
		}
		claims, err := ParseToken(jwtSecret, tokenStr)
		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "invalid or expired token"})
			return
		}
		c.Set(ContextClaimsKey, claims)
		c.Next()
	}
}

func RequireAccount(jwtSecret string) gin.HandlerFunc {
	return func(c *gin.Context) {
		tokenStr := ExtractToken(c)
		if tokenStr == "" {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "account sign-in required"})
			return
		}
		claims, err := ParseToken(jwtSecret, tokenStr)
		if err != nil || claims.IsGuest {
			c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "storyteller account required"})
			return
		}
		c.Set(ContextClaimsKey, claims)
		c.Next()
	}
}

func GetClaims(c *gin.Context) *Claims {
	v, ok := c.Get(ContextClaimsKey)
	if !ok {
		return nil
	}
	claims, _ := v.(*Claims)
	return claims
}
