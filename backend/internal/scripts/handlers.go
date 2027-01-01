package scripts

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/gin-gonic/gin"

	"freegrim/backend/internal/auth"
)

type Handler struct {
	service *Service
	fetcher *URLFetcher
	forge   *ScriptForge
}

func NewHandler(service *Service, forgeCfg ...ScriptForgeConfig) *Handler {
	var cfg ScriptForgeConfig
	if len(forgeCfg) > 0 {
		cfg = forgeCfg[0]
	}
	return &Handler{
		service: service,
		fetcher: NewURLFetcher(),
		forge:   NewScriptForge(cfg),
	}
}

func (h *Handler) List(c *gin.Context) {
	claims := auth.GetClaims(c)
	if claims == nil || claims.Role == "guest" {
		c.JSON(http.StatusOK, gin.H{"scripts": []Summary{}})
		return
	}
	list, err := h.service.ListForUser(c.Request.Context(), claims.UserID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load saved scripts"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"scripts": list})
}

func (h *Handler) Get(c *gin.Context) {
	claims := auth.GetClaims(c)
	if claims == nil || claims.Role == "guest" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "sign in to access saved scripts"})
		return
	}
	id := c.Param("id")
	sc, ok, err := h.service.GetForUser(c.Request.Context(), claims.UserID, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load script"})
		return
	}
	if !ok {
		c.JSON(http.StatusNotFound, gin.H{"error": "script not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"script": sc})
}

func (h *Handler) Upload(c *gin.Context) {
	raw, err := io.ReadAll(io.LimitReader(c.Request.Body, MaxScriptBytes+1))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "failed to read script payload"})
		return
	}
	if len(raw) > MaxScriptBytes {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": ErrScriptTooLarge.Error()})
		return
	}
	sc, err := ParseScript(raw)
	if err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, ErrScriptTooLarge) {
			status = http.StatusRequestEntityTooLarge
		}
		c.JSON(status, gin.H{"error": err.Error()})
		return
	}

	claims := auth.GetClaims(c)
	saved := false
	if claims != nil && !claims.IsGuest && claims.Role != "guest" {
		stored, err := h.service.SaveForUser(c.Request.Context(), claims.UserID, sc)
		if err != nil {
			if errors.Is(err, ErrScriptLimitReached) {
				c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to save script to account"})
			return
		}
		sc = stored
		saved = true
	}

	c.JSON(http.StatusCreated, gin.H{
		"script": sc,
		"saved":  saved,
	})
}

type loadFromURLRequest struct {
	URL string `json:"url"`
}

func (h *Handler) LoadFromURL(c *gin.Context) {
	claims := auth.GetClaims(c)
	if claims == nil || claims.IsGuest || claims.Role == "guest" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "sign in to load scripts from a URL"})
		return
	}

	var req loadFromURLRequest
	dec := json.NewDecoder(io.LimitReader(c.Request.Body, maxURLRequestBytes))
	if err := dec.Decode(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request payload"})
		return
	}

	sc, err := h.fetcher.FetchScript(c.Request.Context(), req.URL)
	if err != nil {
		status := http.StatusBadRequest
		switch {
		case errors.Is(err, ErrScriptTooLarge):
			status = http.StatusRequestEntityTooLarge
		case errors.Is(err, ErrUpstreamFetch):
			status = http.StatusBadGateway
		}
		c.JSON(status, gin.H{"error": err.Error()})
		return
	}

	stored, err := h.service.SaveForUser(c.Request.Context(), claims.UserID, sc)
	if err != nil {
		if errors.Is(err, ErrScriptLimitReached) {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to save script to account"})
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"script": stored,
		"saved":  true,
	})
}

func (h *Handler) Delete(c *gin.Context) {
	claims := auth.GetClaims(c)
	if claims == nil || claims.Role == "guest" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "sign in to manage saved scripts"})
		return
	}
	id := c.Param("id")
	if err := h.service.DeleteForUser(c.Request.Context(), claims.UserID, id); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to delete script"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"deleted": true})
}

func (h *Handler) ScriptForgeStatus(c *gin.Context) {
	claims := auth.GetClaims(c)
	allowed := false
	if claims != nil && !claims.IsGuest && claims.Role != "guest" {
		if _, _, hp, ok := auth.ViewAsTier(claims.ViewAs); ok {
			allowed = hp
		} else if ok, err := h.service.HasPro(c.Request.Context(), claims.UserID); err == nil && ok {
			allowed = true
		}
	}
	c.JSON(http.StatusOK, gin.H{
		"configured": h.forge.Configured(),
		"model":      h.forge.Model(),
		"allowed":    allowed,
	})
}

func (h *Handler) ScriptForgeChat(c *gin.Context) {
	claims := auth.GetClaims(c)
	if claims == nil || claims.IsGuest || claims.Role == "guest" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "sign in to use Script Forge"})
		return
	}

	var hasPro bool
	var err error
	if _, _, hp, ok := auth.ViewAsTier(claims.ViewAs); ok {
		hasPro = hp
	} else {
		hasPro, err = h.service.HasPro(c.Request.Context(), claims.UserID)
	}
	if err != nil || !hasPro {
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Script Forge is available to Supporter ($4/mo) Patreon members. Connect Patreon from the Lobby to unlock it.",
		})
		return
	}

	if !h.forge.Configured() {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": ErrScriptForgeNotConfigured.Error()})
		return
	}

	var req ScriptForgeRequest
	dec := json.NewDecoder(io.LimitReader(c.Request.Body, maxForgeRequestBytes))
	if err := dec.Decode(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid Script Forge payload"})
		return
	}

	resp, err := h.forge.Chat(c.Request.Context(), claims.UserID, req)
	if err != nil {
		status := http.StatusBadGateway
		switch {
		case errors.Is(err, ErrScriptForgeBadRequest):
			status = http.StatusBadRequest
		case errors.Is(err, ErrScriptForgeRateLimited):
			status = http.StatusTooManyRequests
		case errors.Is(err, ErrScriptForgeNotConfigured):
			status = http.StatusServiceUnavailable
		}
		c.JSON(status, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, resp)
}

func (h *Handler) ScriptForgeImport(c *gin.Context) {
	claims := auth.GetClaims(c)
	if claims == nil || claims.IsGuest || claims.Role == "guest" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "sign in to use Script Forge"})
		return
	}

	var hasPro bool
	var err error
	if _, _, hp, ok := auth.ViewAsTier(claims.ViewAs); ok {
		hasPro = hp
	} else {
		hasPro, err = h.service.HasPro(c.Request.Context(), claims.UserID)
	}
	if err != nil || !hasPro {
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Script Forge is available to Supporter ($4/mo) Patreon members. Connect Patreon from the Lobby to unlock it.",
		})
		return
	}

	if !h.forge.Configured() {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": ErrScriptForgeNotConfigured.Error()})
		return
	}

	var req ScriptForgeImportRequest
	dec := json.NewDecoder(io.LimitReader(c.Request.Body, maxForgeImportRequestBytes))
	if err := dec.Decode(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid Script Forge import payload"})
		return
	}

	resp, err := h.forge.ImportScript(c.Request.Context(), claims.UserID, req)
	if err != nil {
		status := http.StatusBadGateway
		switch {
		case errors.Is(err, ErrScriptForgeBadRequest):
			status = http.StatusBadRequest
		case errors.Is(err, ErrScriptForgeRateLimited):
			status = http.StatusTooManyRequests
		case errors.Is(err, ErrScriptForgeNotConfigured):
			status = http.StatusServiceUnavailable
		}
		c.JSON(status, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, resp)
}
