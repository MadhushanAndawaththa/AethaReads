package handlers

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"log"
	"strings"
	"time"

	"aetha-backend/internal/config"
	"aetha-backend/internal/content"
	"aetha-backend/internal/middleware"
	"aetha-backend/internal/models"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
)

// FeedbackHandler takes hearts and corrections from readers.
type FeedbackHandler struct {
	repo       *repository.FeedbackRepository
	authorRepo *repository.AuthorRepository
	author     *AuthorHandler
	cfg        *config.AuthConfig
}

func NewFeedbackHandler(fr *repository.FeedbackRepository, ar *repository.AuthorRepository, author *AuthorHandler, cfg *config.AuthConfig) *FeedbackHandler {
	return &FeedbackHandler{repo: fr, authorRepo: ar, author: author, cfg: cfg}
}

// ===================== Hearts =====================

const guestCookie = "aetha_guest"

// reader identifies who gives a heart. Most readers have no account, and an address
// does not tell them apart: a family on one Wi-Fi shares it, and so do many phones on a
// mobile network. So a guest gets a random number in a cookie with the first heart, and
// until then this is "". Only a keyed hash of the number is kept, different for every
// chapter: nobody can tell from it who a guest is or what else they liked.
func (h *FeedbackHandler) reader(c *fiber.Ctx, chapterID string, givesHeart bool) string {
	if userID := middleware.GetUserID(c); userID != "" {
		return "u:" + userID
	}
	guest := c.Cookies(guestCookie)
	if guest == "" {
		if !givesHeart {
			return ""
		}
		guest = rand.Text()
		c.Cookie(&fiber.Cookie{
			Name: guestCookie, Value: guest, Path: "/api/chapters", HTTPOnly: true,
			Secure: h.cfg.CookieSecure, SameSite: "Lax", Expires: time.Now().AddDate(1, 0, 0),
		})
	}
	mac := hmac.New(sha256.New, []byte(h.cfg.JWTSecret))
	mac.Write([]byte("heart|" + chapterID + "|" + guest))
	return "g:" + hex.EncodeToString(mac.Sum(nil)[:16])
}

// GET /api/chapters/:id/like
func (h *FeedbackHandler) GetLike(c *fiber.Ctx) error {
	like, err := h.repo.GetLike(c.Context(), c.Params("id"), h.reader(c, c.Params("id"), false))
	if err != nil {
		return missing(c, err, "Chapter")
	}
	return c.JSON(like)
}

// POST and DELETE /api/chapters/:id/like
func (h *FeedbackHandler) SetLike(liked bool) fiber.Handler {
	return func(c *fiber.Ctx) error {
		like, err := h.repo.SetLike(c.Context(), c.Params("id"), h.reader(c, c.Params("id"), liked), liked)
		if err != nil {
			return missing(c, err, "Chapter")
		}
		return c.JSON(like)
	}
}

// ===================== Corrections =====================

const (
	maxCorrectionRunes = 300
	maxAddedRunes      = 60 // enough for a missing word, too little for a letter to the writer
	maxContextRunes    = 60
)

func validateCorrection(req *models.CorrectionRequest) string {
	original, suggestion := []rune(req.Original), []rune(req.Suggestion)
	switch {
	case strings.TrimSpace(req.Original) == "" || len(original) > maxCorrectionRunes:
		return "Select a few words, up to 300 letters"
	case req.Original == req.Suggestion:
		return "Change something in the text first"
	case len(suggestion) > len(original)+maxAddedRunes:
		return "Keep to the mistake itself. For longer thoughts, write a comment"
	case strings.ContainsAny(req.Suggestion, "\n\r"):
		return "A correction must stay on one line"
	case len([]rune(req.TextBefore)) > maxContextRunes || len([]rune(req.TextAfter)) > maxContextRunes:
		return "Invalid request body"
	}
	return ""
}

// POST /api/chapters/:id/corrections — only the writer will see it
func (h *FeedbackHandler) CreateCorrection(c *fiber.Ctx) error {
	var req models.CorrectionRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	if problem := validateCorrection(&req); problem != "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: problem})
	}
	if err := h.repo.CreateCorrection(c.Context(), c.Params("id"), middleware.GetUserID(c), &req); err != nil {
		return refused(c, err)
	}
	return c.Status(201).JSON(fiber.Map{"message": "Sent to the writer"})
}

// GET /api/author/novels/:id/corrections
func (h *FeedbackHandler) GetCorrections(c *fiber.Ctx) error {
	corrections, err := h.repo.GetCorrections(c.Context(), middleware.GetUserID(c), c.Params("id"))
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch corrections"})
	}
	return c.JSON(fiber.Map{"data": corrections})
}

// PUT /api/author/corrections/:id
//
// "apply" changes the chapter, "done" says the writer changed it by hand, and
// "decline" drops the suggestion.
func (h *FeedbackHandler) ResolveCorrection(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	var req struct {
		Action string `json:"action"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	correction, err := h.repo.GetCorrection(c.Context(), userID, c.Params("id"))
	if err != nil {
		return missing(c, err, "Correction")
	}

	switch req.Action {
	case "apply":
		chapter, err := h.authorRepo.GetChapterByID(c.Context(), correction.ChapterID, userID)
		if err != nil {
			return missing(c, err, "Chapter")
		}
		text, ok := content.Correction{
			Original: correction.Original, Suggestion: correction.Suggestion,
			Before: correction.TextBefore, After: correction.TextAfter,
		}.Apply(chapter.ContentMD)
		if !ok {
			return c.Status(409).JSON(models.ErrorResponse{Error: "These words are no longer in the chapter, or appear in more than one place"})
		}
		if _, err := h.authorRepo.UpdateChapter(c.Context(), chapter.ID, userID, &models.UpdateChapterRequest{Base: &chapter.UpdatedAt, ContentMD: &text}); err != nil {
			if errors.Is(err, repository.ErrChapterChanged) {
				return refused(c, err)
			}
			log.Printf("apply correction error: %v", err)
			return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to change the chapter"})
		}
		h.author.invalidateNovel(c.Context(), chapter.NovelID, h.author.getNovelSlug(c.Context(), chapter.NovelID, userID))
	case "done", "decline":
	default:
		return c.Status(400).JSON(models.ErrorResponse{Error: "Unknown action"})
	}

	if err := h.repo.ResolveCorrection(c.Context(), correction, req.Action != "decline"); err != nil {
		log.Printf("resolve correction error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to save"})
	}
	return c.JSON(fiber.Map{"message": "Saved"})
}
