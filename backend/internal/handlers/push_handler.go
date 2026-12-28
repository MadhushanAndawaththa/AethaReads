package handlers

import (
	"log"

	"aetha-backend/internal/middleware"
	"aetha-backend/internal/models"
	"aetha-backend/internal/push"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
)

// PushHandler keeps the list of devices that want notices.
type PushHandler struct {
	repo      *repository.PushRepository
	publicKey string
}

func NewPushHandler(repo *repository.PushRepository, publicKey string) *PushHandler {
	return &PushHandler{repo: repo, publicKey: publicKey}
}

// GET /api/push/key — what a browser needs to accept notices from this site only
func (h *PushHandler) Key(c *fiber.Ctx) error {
	return c.JSON(fiber.Map{"key": h.publicKey})
}

// The body is what the browser's PushSubscription turns into, plus the menu language.
type pushRequest struct {
	Endpoint string `json:"endpoint"`
	Keys     struct {
		P256dh string `json:"p256dh"`
		Auth   string `json:"auth"`
	} `json:"keys"`
	Language string `json:"language"`
}

// POST /api/user/push — send notices to this device
func (h *PushHandler) Subscribe(c *fiber.Ctx) error {
	var req pushRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	if !push.AllowedEndpoint(req.Endpoint) || !push.ValidKeys(req.Keys.P256dh, req.Keys.Auth) {
		return c.Status(400).JSON(models.ErrorResponse{Error: "This browser's notification service is not supported"})
	}
	device := &repository.PushDevice{Endpoint: req.Endpoint, P256dh: req.Keys.P256dh, Auth: req.Keys.Auth, Language: "en"}
	if isLanguage(req.Language) {
		device.Language = req.Language
	}
	if err := h.repo.Save(c.Context(), middleware.GetUserID(c), device); err != nil {
		log.Printf("save push device error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to turn notifications on"})
	}
	return c.Status(201).JSON(fiber.Map{"message": "Notifications are on"})
}

// POST /api/push/off — stop notices to this device. Knowing its address is proof
// enough, so it also works for somebody who has signed out.
func (h *PushHandler) Unsubscribe(c *fiber.Ctx) error {
	var req pushRequest
	if err := c.BodyParser(&req); err != nil || req.Endpoint == "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	if err := h.repo.Delete(c.Context(), req.Endpoint); err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to turn notifications off"})
	}
	return c.JSON(fiber.Map{"message": "Notifications are off"})
}
