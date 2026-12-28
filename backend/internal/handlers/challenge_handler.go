package handlers

import (
	"aetha-backend/internal/middleware"
	"aetha-backend/internal/models"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
)

type ChallengeHandler struct {
	repo *repository.ChallengeRepository
}

func NewChallengeHandler(repo *repository.ChallengeRepository) *ChallengeHandler {
	return &ChallengeHandler{repo: repo}
}

// GET /api/challenges
func (h *ChallengeHandler) List(c *fiber.Ctx) error {
	challenges, err := h.repo.List(c.Context())
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch challenges"})
	}
	return c.JSON(fiber.Map{"data": challenges})
}

// GET /api/challenges/:slug
func (h *ChallengeHandler) Get(c *fiber.Ctx) error {
	challenge, err := h.repo.GetBySlug(c.Context(), c.Params("slug"))
	if err != nil {
		return missing(c, err, "Challenge")
	}
	entries, err := h.repo.GetEntries(c.Context(), challenge.ID)
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch entries"})
	}
	return c.JSON(fiber.Map{"challenge": challenge, "entries": entries})
}

// GET /api/author/challenges/:slug/works — my stories that are in it, and those that fit
func (h *ChallengeHandler) GetMyWorks(c *fiber.Ctx) error {
	works, err := h.repo.GetWorks(c.Context(), c.Params("slug"), middleware.GetUserID(c))
	if err != nil {
		return refused(c, err)
	}
	return c.JSON(fiber.Map{"data": works})
}

// POST /api/author/challenges/:slug/enter
func (h *ChallengeHandler) Enter(c *fiber.Ctx) error {
	var req struct {
		NovelID string `json:"novel_id"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	challenge, err := h.repo.GetBySlug(c.Context(), c.Params("slug"))
	if err != nil {
		return missing(c, err, "Challenge")
	}
	if err := h.repo.Enter(c.Context(), challenge, req.NovelID, middleware.GetUserID(c)); err != nil {
		return refused(c, err)
	}
	return c.JSON(fiber.Map{"message": "Your story is entered"})
}
