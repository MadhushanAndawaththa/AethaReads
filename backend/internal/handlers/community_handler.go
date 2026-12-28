package handlers

import (
	"context"
	"log"
	"math"
	"strconv"
	"strings"

	"aetha-backend/internal/cache"
	"aetha-backend/internal/middleware"
	"aetha-backend/internal/models"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
)

type CommunityHandler struct {
	communityRepo *repository.CommunityRepository
	novelRepo     *repository.NovelRepository
	reportRepo    *repository.ReportRepository
	auditRepo     *repository.AuditRepository
	userRepo      *repository.UserRepository
	cache         *cache.CacheService
}

func NewCommunityHandler(cr *repository.CommunityRepository, nr *repository.NovelRepository, rr *repository.ReportRepository, ar *repository.AuditRepository, ur *repository.UserRepository, cs *cache.CacheService) *CommunityHandler {
	return &CommunityHandler{communityRepo: cr, novelRepo: nr, reportRepo: rr, auditRepo: ar, userRepo: ur, cache: cs}
}

// ===================== Comments =====================

// POST /api/chapters/:id/comments
func (h *CommunityHandler) CreateComment(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	chapterID := c.Params("id")

	var req models.CreateCommentRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	req.Body = strings.TrimSpace(req.Body)
	if n := len([]rune(req.Body)); n < 1 || n > 2000 {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Comments must be 1 to 2000 characters"})
	}

	comment, err := h.communityRepo.CreateComment(c.Context(), chapterID, userID, &req)
	if err != nil {
		return refused(c, err)
	}
	return c.Status(201).JSON(comment)
}

// GET /api/chapters/:id/comments
func (h *CommunityHandler) GetComments(c *fiber.Ctx) error {
	chapterID := c.Params("id")
	page, _ := strconv.Atoi(c.Query("page", "1"))
	perPage, _ := strconv.Atoi(c.Query("per_page", "50"))
	if page < 1 {
		page = 1
	}
	if perPage < 1 || perPage > 100 {
		perPage = 50
	}

	result, err := h.communityRepo.GetCommentsByChapter(c.Context(), chapterID, page, perPage)
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch comments"})
	}

	return c.JSON(models.PaginatedResponse{
		Data:       result.Comments,
		Page:       page,
		PerPage:    perPage,
		Total:      result.Visible,
		TotalPages: int(math.Ceil(float64(result.Rows) / float64(perPage))),
	})
}

// DELETE /api/comments/:id
func (h *CommunityHandler) DeleteComment(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	commentID := c.Params("id")
	if err := h.communityRepo.DeleteComment(c.Context(), commentID, userID); err != nil {
		return refused(c, err)
	}
	return c.JSON(fiber.Map{"message": "Comment deleted"})
}

// ===================== Reviews =====================

// POST /api/novels/:slug/reviews — rate a story, or change my rating
func (h *CommunityHandler) SaveReview(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	novel, err := h.novelRepo.GetBySlug(c.Context(), c.Params("slug"))
	if err != nil {
		return missing(c, err, "Novel")
	}

	var req models.SaveReviewRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	if req.Rating < 1 || req.Rating > 5 {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Choose 1 to 5 stars"})
	}
	if req.Body != nil {
		*req.Body = strings.TrimSpace(*req.Body)
		if len([]rune(*req.Body)) > 5000 {
			return c.Status(400).JSON(models.ErrorResponse{Error: "Reviews can be at most 5000 characters"})
		}
	}
	if novel.AuthorID != nil && *novel.AuthorID == userID {
		return c.Status(403).JSON(models.ErrorResponse{Error: "You cannot review your own novel"})
	}
	if !h.communityRepo.HasRead(c.Context(), userID, novel.ID) {
		return c.Status(403).JSON(models.ErrorResponse{Error: "Read a chapter before you rate this story"})
	}

	review, err := h.communityRepo.SaveReview(c.Context(), novel.ID, userID, &req)
	if err != nil {
		log.Printf("save review error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to save your rating"})
	}
	h.cache.InvalidateNovel(c.Context(), novel.Slug)
	return c.Status(201).JSON(review)
}

// GET /api/novels/:slug/reviews/mine — my rating, and whether I may give one
func (h *CommunityHandler) GetMyReview(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	novel, err := h.novelRepo.GetBySlug(c.Context(), c.Params("slug"))
	if err != nil {
		return missing(c, err, "Novel")
	}
	return c.JSON(fiber.Map{
		"review":   h.communityRepo.GetMyReview(c.Context(), novel.ID, userID),
		"has_read": h.communityRepo.HasRead(c.Context(), userID, novel.ID),
	})
}

// DELETE /api/novels/:slug/reviews/mine
func (h *CommunityHandler) DeleteMyReview(c *fiber.Ctx) error {
	novel, err := h.novelRepo.GetBySlug(c.Context(), c.Params("slug"))
	if err != nil {
		return missing(c, err, "Novel")
	}
	if err := h.communityRepo.DeleteReview(c.Context(), novel.ID, middleware.GetUserID(c)); err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to remove your rating"})
	}
	h.cache.InvalidateNovel(c.Context(), novel.Slug)
	return c.JSON(fiber.Map{"message": "Rating removed"})
}

// GET /api/novels/:slug/reviews
func (h *CommunityHandler) GetReviews(c *fiber.Ctx) error {
	slug := c.Params("slug")
	page, _ := strconv.Atoi(c.Query("page", "1"))
	perPage, _ := strconv.Atoi(c.Query("per_page", "20"))
	if page < 1 {
		page = 1
	}
	if perPage < 1 || perPage > 50 {
		perPage = 20
	}

	novel, err := h.novelRepo.GetBySlug(c.Context(), slug)
	if err != nil {
		return missing(c, err, "Novel")
	}

	reviews, total, err := h.communityRepo.GetReviewsByNovel(c.Context(), novel.ID, page, perPage)
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch reviews"})
	}

	return c.JSON(models.PaginatedResponse{
		Data:       reviews,
		Page:       page,
		PerPage:    perPage,
		Total:      total,
		TotalPages: int(math.Ceil(float64(total) / float64(perPage))),
	})
}

// POST /api/reviews/:id/vote
func (h *CommunityHandler) VoteReview(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	reviewID := c.Params("id")

	var body struct {
		Helpful bool `json:"helpful"`
	}
	if err := c.BodyParser(&body); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}

	count, err := h.communityRepo.VoteReview(c.Context(), reviewID, userID, body.Helpful)
	if err != nil {
		return missing(c, err, "Review")
	}
	return c.JSON(fiber.Map{"helpful_count": count})
}

// ===================== Follows =====================

// POST /api/novels/:slug/follow
func (h *CommunityHandler) FollowNovel(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	slug := c.Params("slug")

	novel, err := h.novelRepo.GetBySlug(c.Context(), slug)
	if err != nil {
		return missing(c, err, "Novel")
	}

	if err := h.communityRepo.FollowNovel(c.Context(), userID, novel.ID); err != nil {
		return missing(c, err, "Novel")
	}
	return c.JSON(fiber.Map{"message": "Following", "following": true})
}

// DELETE /api/novels/:slug/follow
func (h *CommunityHandler) UnfollowNovel(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	slug := c.Params("slug")

	novel, err := h.novelRepo.GetBySlug(c.Context(), slug)
	if err != nil {
		return missing(c, err, "Novel")
	}

	if err := h.communityRepo.UnfollowNovel(c.Context(), userID, novel.ID); err != nil {
		return missing(c, err, "Novel")
	}
	return c.JSON(fiber.Map{"message": "Unfollowed", "following": false})
}

// GET /api/user/follows
func (h *CommunityHandler) GetFollowedNovels(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	novels, err := h.communityRepo.GetFollowedNovels(c.Context(), userID)
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch follows"})
	}
	return c.JSON(fiber.Map{"data": novels})
}

// GET /api/novels/:slug/following — check if user follows
func (h *CommunityHandler) CheckFollowing(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	slug := c.Params("slug")
	novel, err := h.novelRepo.GetBySlug(c.Context(), slug)
	if err != nil {
		return missing(c, err, "Novel")
	}
	following := h.communityRepo.IsFollowing(c.Context(), userID, novel.ID)
	return c.JSON(fiber.Map{"following": following})
}

// author finds the writer a request is about.
func (h *CommunityHandler) author(c *fiber.Ctx) (*models.User, error) {
	user, err := h.userRepo.GetByUsername(c.Context(), c.Params("username"))
	if err != nil {
		return nil, missing(c, err, "Writer")
	}
	return user, nil
}

// POST and DELETE /api/users/:username/follow — hear about a writer's new stories
func (h *CommunityHandler) SetFollowAuthor(follow bool) fiber.Handler {
	return func(c *fiber.Ctx) error {
		userID := middleware.GetUserID(c)
		author, err := h.author(c)
		if author == nil {
			return err
		}
		if author.ID == userID {
			return c.Status(400).JSON(models.ErrorResponse{Error: "You cannot follow yourself"})
		}
		change := h.communityRepo.UnfollowAuthor
		if follow {
			change = h.communityRepo.FollowAuthor
		}
		if err := change(c.Context(), userID, author.ID); err != nil {
			return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to save"})
		}
		return c.JSON(fiber.Map{"following": follow})
	}
}

// GET /api/users/:username/following — do I follow this writer?
func (h *CommunityHandler) CheckFollowingAuthor(c *fiber.Ctx) error {
	author, err := h.author(c)
	if author == nil {
		return err
	}
	return c.JSON(fiber.Map{"following": h.communityRepo.IsFollowingAuthor(c.Context(), middleware.GetUserID(c), author.ID)})
}

// GET /api/user/authors — writers I follow
func (h *CommunityHandler) GetFollowedAuthors(c *fiber.Ctx) error {
	authors, err := h.communityRepo.GetFollowedAuthors(c.Context(), middleware.GetUserID(c))
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch the writers you follow"})
	}
	return c.JSON(fiber.Map{"data": authors})
}

// ===================== Notifications =====================

// GET /api/user/notifications
func (h *CommunityHandler) GetNotifications(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	limit, _ := strconv.Atoi(c.Query("limit", "50"))
	if limit < 1 || limit > 100 {
		limit = 50
	}

	notifs, err := h.communityRepo.GetNotifications(c.Context(), userID, limit)
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch notifications"})
	}

	unread, _ := h.communityRepo.GetUnreadCount(c.Context(), userID)

	return c.JSON(fiber.Map{"data": notifs, "unread_count": unread})
}

// POST /api/user/notifications/read
func (h *CommunityHandler) MarkNotificationsRead(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	if err := h.communityRepo.MarkNotificationsRead(c.Context(), userID); err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to mark notifications read"})
	}
	return c.JSON(fiber.Map{"message": "Marked as read"})
}

// ===================== Reading Progress =====================

// PUT /api/novels/:slug/progress
func (h *CommunityHandler) UpdateProgress(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	slug := c.Params("slug")

	novel, err := h.novelRepo.GetBySlug(c.Context(), slug)
	if err != nil {
		return missing(c, err, "Novel")
	}

	var req models.UpdateProgressRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}

	if req.ChapterNumber < 1 {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid chapter number"})
	}
	req.ScrollPosition = math.Min(math.Max(req.ScrollPosition, 0), 100)

	if err := h.communityRepo.UpdateReadingProgress(c.Context(), userID, novel.ID, &req); err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to save progress"})
	}
	return c.JSON(fiber.Map{"message": "Progress saved"})
}

// DELETE /api/novels/:slug/progress — take a story off my reading list
func (h *CommunityHandler) ForgetProgress(c *fiber.Ctx) error {
	novel, err := h.novelRepo.GetBySlug(c.Context(), c.Params("slug"))
	if err != nil {
		return missing(c, err, "Novel")
	}
	if err := h.communityRepo.ForgetProgress(c.Context(), middleware.GetUserID(c), novel.ID); err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to remove it"})
	}
	return c.JSON(fiber.Map{"message": "Removed"})
}

// POST /api/user/progress/import — keep what I read here before signing in
func (h *CommunityHandler) ImportProgress(c *fiber.Ctx) error {
	var items []models.ProgressImport
	if err := c.BodyParser(&items); err != nil || len(items) > 50 {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	for i := range items {
		if items[i].ChapterNumber < 1 {
			return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid chapter number"})
		}
		items[i].ScrollPosition = math.Min(math.Max(items[i].ScrollPosition, 0), 100)
	}
	if err := h.communityRepo.ImportProgress(c.Context(), middleware.GetUserID(c), items); err != nil {
		log.Printf("import progress error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to save your reading"})
	}
	return c.JSON(fiber.Map{"message": "Saved"})
}

// GET /api/novels/:slug/progress
func (h *CommunityHandler) GetProgress(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	slug := c.Params("slug")

	novel, err := h.novelRepo.GetBySlug(c.Context(), slug)
	if err != nil {
		return missing(c, err, "Novel")
	}

	progress, err := h.communityRepo.GetReadingProgress(c.Context(), userID, novel.ID)
	if err != nil {
		return c.JSON(fiber.Map{"progress": nil})
	}
	return c.JSON(fiber.Map{"progress": progress})
}

// GET /api/user/progress
func (h *CommunityHandler) GetAllProgress(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	progress, err := h.communityRepo.GetAllReadingProgress(c.Context(), userID)
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch progress"})
	}
	return c.JSON(fiber.Map{"data": progress})
}

// GET /api/user/streak
func (h *CommunityHandler) GetStreak(c *fiber.Ctx) error {
	streak, err := h.communityRepo.GetReadingStreak(c.Context(), middleware.GetUserID(c))
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch reading streak"})
	}
	return c.JSON(streak)
}

// POST /api/reports
func (h *CommunityHandler) CreateReport(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	var req models.CreateReportRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	req.TargetType = strings.ToLower(strings.TrimSpace(req.TargetType))
	req.TargetID = strings.TrimSpace(req.TargetID)
	req.Reason = strings.TrimSpace(req.Reason)
	if req.TargetID == "" || !models.ReportReason(req.Reason) {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Target and reason are required"})
	}
	switch req.TargetType {
	case "novel", "chapter", "comment", "review", "user":
	default:
		return c.Status(400).JSON(models.ErrorResponse{Error: "Unsupported report target"})
	}

	if len([]rune(req.Details)) > 2000 {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Report details can be at most 2000 characters"})
	}

	report, err := h.reportRepo.CreateReport(c.Context(), userID, &req)
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to create report"})
	}
	h.audit(context.Background(), userID, "moderation.report_created", req.TargetType, req.TargetID, map[string]any{"reason": req.Reason})
	return c.Status(201).JSON(report)
}

func (h *CommunityHandler) audit(ctx context.Context, actorID, action, resourceType, resourceID string, details map[string]any) {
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
	_ = h.auditRepo.LogAction(ctx, actorPtr, action, resourceType, resourcePtr, details)
}
