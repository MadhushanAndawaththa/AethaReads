package handlers

import (
	"context"
	"log"
	"strconv"
	"strings"

	"aetha-backend/internal/cache"
	"aetha-backend/internal/middleware"
	"aetha-backend/internal/models"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
)

type AdminHandler struct {
	reportRepo    *repository.ReportRepository
	userRepo      *repository.UserRepository
	communityRepo *repository.CommunityRepository
	auditRepo     *repository.AuditRepository
	novelRepo     *repository.NovelRepository
	challengeRepo *repository.ChallengeRepository
	cache         *cache.CacheService
}

func NewAdminHandler(rr *repository.ReportRepository, ur *repository.UserRepository, cr *repository.CommunityRepository, ar *repository.AuditRepository, nr *repository.NovelRepository, chr *repository.ChallengeRepository, cs *cache.CacheService) *AdminHandler {
	return &AdminHandler{reportRepo: rr, userRepo: ur, communityRepo: cr, auditRepo: ar, novelRepo: nr, challengeRepo: chr, cache: cs}
}

// ===================== Novels =====================

// GET /api/admin/novels?q=
func (h *AdminHandler) ListNovels(c *fiber.Ctx) error {
	novels, err := h.novelRepo.ListForAdmin(c.Context(), strings.TrimSpace(c.Query("q")), 100)
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch novels"})
	}
	return c.JSON(fiber.Map{"data": novels})
}

// PUT /api/admin/novels/:id/hidden — take a novel down or restore it
func (h *AdminHandler) SetNovelHidden(c *fiber.Ctx) error {
	var req models.HideNovelRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	if !req.Hidden {
		req.Reason = ""
	} else if !models.ModeratorReason(req.Reason) {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Give a reason of at most 200 characters"})
	}
	if err := h.setNovelHidden(c.Context(), c.Params("id"), req.Hidden, req.Reason); err != nil {
		return missing(c, err, "Novel")
	}
	h.audit(middleware.GetUserID(c), "moderation.novel_visibility", "novel", c.Params("id"), map[string]any{"hidden": req.Hidden, "reason": req.Reason})
	return c.JSON(fiber.Map{"message": "Novel updated"})
}

func (h *AdminHandler) setNovelHidden(ctx context.Context, novelID string, hidden bool, reason string) error {
	slug, err := h.novelRepo.SetHidden(ctx, novelID, hidden, reason)
	if err != nil {
		return err
	}
	h.cache.InvalidateNovel(ctx, slug)
	h.cache.InvalidateChapters(ctx, novelID)
	h.cache.InvalidateCatalog(ctx)
	return nil
}

// PUT /api/admin/novels/:id/featured — editor's pick on the home page
func (h *AdminHandler) SetNovelFeatured(c *fiber.Ctx) error {
	var req struct {
		Featured bool `json:"featured"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	slug, err := h.novelRepo.SetFeatured(c.Context(), c.Params("id"), req.Featured)
	if err != nil {
		return missing(c, err, "Novel")
	}
	h.cache.InvalidateNovel(c.Context(), slug)
	h.cache.InvalidateCatalog(c.Context())
	h.audit(middleware.GetUserID(c), "editorial.novel_featured", "novel", c.Params("id"), map[string]any{"featured": req.Featured})
	return c.JSON(fiber.Map{"message": "Novel updated"})
}

// ===================== Challenges =====================

// POST /api/admin/challenges
func (h *AdminHandler) CreateChallenge(c *fiber.Ctx) error {
	var req models.ChallengeRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	req.Title = strings.TrimSpace(req.Title)
	req.Description = strings.TrimSpace(req.Description)
	req.Language = repository.NormalizeChallengeLanguage(req.Language)
	if n := len([]rune(req.Title)); n < 1 || n > 150 {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Title must be 1 to 150 characters"})
	}
	if req.StartsAt.IsZero() || !req.EndsAt.After(req.StartsAt) {
		return c.Status(400).JSON(models.ErrorResponse{Error: "The end must be after the start"})
	}
	if req.MinWords < 0 {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Minimum words cannot be negative"})
	}
	challenge, err := h.challengeRepo.Create(c.Context(), middleware.GetUserID(c), &req)
	if err != nil {
		log.Printf("create challenge error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to create challenge"})
	}
	h.audit(middleware.GetUserID(c), "editorial.challenge_created", "challenge", challenge.ID, nil)
	return c.Status(201).JSON(challenge)
}

// DELETE /api/admin/challenges/:id
func (h *AdminHandler) DeleteChallenge(c *fiber.Ctx) error {
	title, err := h.challengeRepo.Delete(c.Context(), c.Params("id"))
	if err != nil {
		return missing(c, err, "Challenge")
	}
	h.audit(middleware.GetUserID(c), "editorial.challenge_deleted", "challenge", c.Params("id"), map[string]any{"title": title})
	return c.JSON(fiber.Map{"message": "Challenge deleted"})
}

// PUT /api/admin/challenges/:id/winners — first, second and third place
func (h *AdminHandler) SetWinners(c *fiber.Ctx) error {
	var req struct {
		NovelIDs []string `json:"novel_ids"`
	}
	if err := c.BodyParser(&req); err != nil || len(req.NovelIDs) > 3 {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Choose up to three stories"})
	}
	slugs, err := h.challengeRepo.SetWinners(c.Context(), c.Params("id"), req.NovelIDs)
	if err != nil {
		return refused(c, err)
	}
	for _, slug := range slugs {
		h.cache.InvalidateNovel(c.Context(), slug)
	}
	h.audit(middleware.GetUserID(c), "editorial.challenge_winners", "challenge", c.Params("id"), map[string]any{"novel_ids": req.NovelIDs})
	return c.JSON(fiber.Map{"message": "Winners saved"})
}

// ===================== Reports =====================

func (h *AdminHandler) GetReports(c *fiber.Ctx) error {
	status := strings.TrimSpace(c.Query("status", "pending"))
	limit, _ := strconv.Atoi(c.Query("limit", "50"))
	reports, err := h.reportRepo.ListReports(c.Context(), status, limit)
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch reports"})
	}
	return c.JSON(fiber.Map{"data": reports})
}

func (h *AdminHandler) UpdateReport(c *fiber.Ctx) error {
	adminID := middleware.GetUserID(c)
	reportID := c.Params("id")
	report, err := h.reportRepo.GetReportByID(c.Context(), reportID)
	if err != nil {
		return missing(c, err, "Report")
	}

	var req models.UpdateReportStatusRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}

	action := strings.ToLower(strings.TrimSpace(req.Action))
	reason := req.Reason
	if !models.ModeratorReason(reason) {
		reason = report.Reason
	}
	status := strings.ToLower(strings.TrimSpace(req.Status))
	if status == "" {
		if action == "dismiss" {
			status = "dismissed"
		} else {
			status = "resolved"
		}
	}

	switch action {
	case "", "resolve", "dismiss":
	case "hide":
		if err := h.hideTarget(c.Context(), report.TargetType, report.TargetID, reason); err != nil {
			return refused(c, err)
		}
	case "unhide":
		if err := h.unhideTarget(c.Context(), report.TargetType, report.TargetID); err != nil {
			return refused(c, err)
		}
	case "suspend":
		if report.TargetType != "user" {
			return c.Status(400).JSON(models.ErrorResponse{Error: "Suspend is only supported for user reports"})
		}
		if report.TargetID == adminID {
			return c.Status(400).JSON(models.ErrorResponse{Error: "You cannot suspend yourself"})
		}
		if err := h.setSuspended(c.Context(), report.TargetID, true, reason); err != nil {
			return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to suspend user"})
		}
	case "unsuspend":
		if report.TargetType != "user" {
			return c.Status(400).JSON(models.ErrorResponse{Error: "Unsuspend is only supported for user reports"})
		}
		if err := h.setSuspended(c.Context(), report.TargetID, false, ""); err != nil {
			return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to unsuspend user"})
		}
	default:
		return c.Status(400).JSON(models.ErrorResponse{Error: "Unsupported moderation action"})
	}

	if err := h.reportRepo.UpdateReportStatus(c.Context(), reportID, status, adminID); err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to update report"})
	}
	h.audit(adminID, "moderation.report_updated", "report", reportID, map[string]any{"status": status, "action": action, "reason": reason, "target_type": report.TargetType, "target_id": report.TargetID})

	return c.JSON(fiber.Map{"message": "Report updated"})
}

// GET /api/admin/audit-logs?accounts=1&q=&page= — what moderators decided, or sign-ins
func (h *AdminHandler) GetAuditLogs(c *fiber.Ctx) error {
	const perPage = 50
	page := max(1, c.QueryInt("page", 1))
	entries, total, err := h.auditRepo.List(c.Context(), c.Query("accounts") == "", strings.TrimSpace(c.Query("q")), page, perPage)
	if err != nil {
		log.Printf("audit log error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to load the history"})
	}
	return c.JSON(models.PaginatedResponse{Data: entries, Page: page, PerPage: perPage, Total: total, TotalPages: (total + perPage - 1) / perPage})
}

// GET /api/admin/users?q=
func (h *AdminHandler) ListUsers(c *fiber.Ctx) error {
	users, err := h.userRepo.ListForAdmin(c.Context(), strings.TrimSpace(c.Query("q")), 100)
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch users"})
	}
	return c.JSON(fiber.Map{"data": users})
}

func (h *AdminHandler) GetUser(c *fiber.Ctx) error {
	user, err := h.userRepo.GetByID(c.Context(), c.Params("id"))
	if err != nil {
		return missing(c, err, "User")
	}
	return c.JSON(user)
}

func (h *AdminHandler) SuspendUser(c *fiber.Ctx) error {
	adminID := middleware.GetUserID(c)
	userID := c.Params("id")
	var req models.SuspendUserRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	if userID == adminID {
		return c.Status(400).JSON(models.ErrorResponse{Error: "You cannot suspend yourself"})
	}
	if !models.ModeratorReason(req.Reason) {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Give a reason of at most 200 characters"})
	}
	if err := h.setSuspended(c.Context(), userID, true, req.Reason); err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to suspend user"})
	}
	h.audit(adminID, "moderation.user_suspended", "user", userID, map[string]any{"reason": req.Reason})
	return c.JSON(fiber.Map{"message": "User suspended"})
}

func (h *AdminHandler) UnsuspendUser(c *fiber.Ctx) error {
	adminID := middleware.GetUserID(c)
	userID := c.Params("id")
	if err := h.setSuspended(c.Context(), userID, false, ""); err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to unsuspend user"})
	}
	h.audit(adminID, "moderation.user_unsuspended", "user", userID, nil)
	return c.JSON(fiber.Map{"message": "User unsuspended"})
}

func (h *AdminHandler) setSuspended(ctx context.Context, userID string, suspended bool, reason string) error {
	stories, err := h.userRepo.SetSuspended(ctx, userID, suspended, reason)
	if err != nil {
		log.Printf("suspend account error: %v", err)
		return err
	}
	forgetStories(ctx, h.cache, stories)
	return nil
}

func (h *AdminHandler) setReviewHidden(ctx context.Context, reviewID string, hidden bool, reason string) error {
	slug, err := h.communityRepo.SetReviewHidden(ctx, reviewID, hidden, reason)
	if err == nil {
		h.cache.InvalidateNovel(ctx, slug)
	}
	return err
}

func (h *AdminHandler) hideTarget(ctx context.Context, targetType, targetID, reason string) error {
	switch targetType {
	case "comment":
		return h.communityRepo.HideComment(ctx, targetID, reason)
	case "review":
		return h.setReviewHidden(ctx, targetID, true, reason)
	case "novel":
		return h.setNovelHidden(ctx, targetID, true, reason)
	default:
		return repository.Refusal("hide is only supported for novel, comment and review reports")
	}
}

func (h *AdminHandler) unhideTarget(ctx context.Context, targetType, targetID string) error {
	switch targetType {
	case "comment":
		return h.communityRepo.UnhideComment(ctx, targetID)
	case "review":
		return h.setReviewHidden(ctx, targetID, false, "")
	case "novel":
		return h.setNovelHidden(ctx, targetID, false, "")
	default:
		return repository.Refusal("unhide is only supported for novel, comment and review reports")
	}
}

func (h *AdminHandler) audit(actorID, action, resourceType, resourceID string, details map[string]any) {
	if h.auditRepo == nil {
		return
	}
	var actorPtr *string
	var resourcePtr *string
	if actorID != "" {
		actorPtr = &actorID
	}
	if resourceID != "" {
		resourcePtr = &resourceID
	}
	_ = h.auditRepo.LogAction(context.Background(), actorPtr, action, resourceType, resourcePtr, details)
}
