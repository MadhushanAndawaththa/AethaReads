package handlers

import (
	"log"

	"aetha-backend/internal/models"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
)

// UsageHandler shows an editor which parts of the site people use.
type UsageHandler struct {
	repo *repository.UsageRepository
}

func NewUsageHandler(repo *repository.UsageRepository) *UsageHandler {
	return &UsageHandler{repo: repo}
}

// POST /api/use/:feature — count one use of a tool, without saying whose
func (h *UsageHandler) Count(c *fiber.Ctx) error {
	if err := h.repo.Count(c.Context(), c.Params("feature")); err != nil {
		log.Printf("count use error: %v", err)
	}
	return c.SendStatus(fiber.StatusNoContent)
}

// GET /api/admin/usage
func (h *UsageHandler) Report(c *fiber.Ctx) error {
	usage, err := h.repo.Report(c.Context())
	if err != nil {
		log.Printf("usage report error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch usage"})
	}
	return c.JSON(fiber.Map{"data": usage})
}
