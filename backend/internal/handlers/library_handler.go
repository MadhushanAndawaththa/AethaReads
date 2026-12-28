package handlers

import (
	"strings"

	"aetha-backend/internal/middleware"
	"aetha-backend/internal/models"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
)

// LibraryHandler serves the shelves readers make for themselves.
type LibraryHandler struct {
	repo      *repository.LibraryRepository
	novelRepo *repository.NovelRepository
}

func NewLibraryHandler(lr *repository.LibraryRepository, nr *repository.NovelRepository) *LibraryHandler {
	return &LibraryHandler{repo: lr, novelRepo: nr}
}

// GET /api/user/lists?novel=slug — my lists, and which of them hold this story
func (h *LibraryHandler) GetMyLists(c *fiber.Ctx) error {
	novelID := ""
	if slug := c.Query("novel"); slug != "" {
		novel, err := h.novelRepo.GetBySlug(c.Context(), slug)
		if err != nil {
			return missing(c, err, "Story")
		}
		novelID = novel.ID
	}
	lists, err := h.repo.GetLists(c.Context(), middleware.GetUserID(c), novelID)
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch your lists"})
	}
	return c.JSON(fiber.Map{"data": lists})
}

func listName(raw string) (string, string) {
	name := strings.Join(strings.Fields(raw), " ")
	if n := len([]rune(name)); n < 1 || n > 80 {
		return "", "List names must be 1 to 80 characters"
	}
	return name, ""
}

// POST /api/user/lists
func (h *LibraryHandler) CreateList(c *fiber.Ctx) error {
	var req struct {
		Name string `json:"name"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	name, problem := listName(req.Name)
	if problem != "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: problem})
	}
	list, err := h.repo.CreateList(c.Context(), middleware.GetUserID(c), name)
	if err != nil {
		return refused(c, err)
	}
	return c.Status(201).JSON(list)
}

// PUT /api/user/lists/:id
func (h *LibraryHandler) UpdateList(c *fiber.Ctx) error {
	var req struct {
		Name     string `json:"name"`
		IsPublic bool   `json:"is_public"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	name, problem := listName(req.Name)
	if problem != "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: problem})
	}
	if err := h.repo.UpdateList(c.Context(), middleware.GetUserID(c), c.Params("id"), name, req.IsPublic); err != nil {
		return missing(c, err, "List")
	}
	return c.JSON(fiber.Map{"message": "List saved"})
}

// DELETE /api/user/lists/:id
func (h *LibraryHandler) DeleteList(c *fiber.Ctx) error {
	if err := h.repo.DeleteList(c.Context(), middleware.GetUserID(c), c.Params("id")); err != nil {
		return missing(c, err, "List")
	}
	return c.JSON(fiber.Map{"message": "List deleted"})
}

// PUT and DELETE /api/user/lists/:id/novels/:slug — the id "later" is "Read later"
func (h *LibraryHandler) SetSaved(saved bool) fiber.Handler {
	return func(c *fiber.Ctx) error {
		novel, err := h.novelRepo.GetBySlug(c.Context(), c.Params("slug"))
		if err != nil {
			return missing(c, err, "Story")
		}
		change := h.repo.RemoveFromList
		if saved {
			change = h.repo.AddToList
		}
		if err := change(c.Context(), middleware.GetUserID(c), c.Params("id"), novel.ID); err != nil {
			return refused(c, err)
		}
		return c.JSON(fiber.Map{"saved": saved})
	}
}

// GET /api/lists/:id — a public list, or one of my own
func (h *LibraryHandler) GetList(c *fiber.Ctx) error {
	list, err := h.repo.GetList(c.Context(), c.Params("id"), middleware.GetUserID(c), forAdults(c))
	if err != nil {
		return missing(c, err, "List")
	}
	return c.JSON(list)
}
