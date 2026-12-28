package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/url"
	"regexp"
	"strings"
	"time"

	"aetha-backend/internal/cache"
	"aetha-backend/internal/content"
	"aetha-backend/internal/manuscript"
	"aetha-backend/internal/middleware"
	"aetha-backend/internal/models"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
)

type AuthorHandler struct {
	authorRepo    *repository.AuthorRepository
	novelRepo     *repository.NovelRepository
	userRepo      *repository.UserRepository
	feedbackRepo  *repository.FeedbackRepository
	libraryRepo   *repository.LibraryRepository
	communityRepo *repository.CommunityRepository
	challengeRepo *repository.ChallengeRepository
	cache         *cache.CacheService
	uploadDir     string
	verifyEmail   bool
}

// Rendering already strips every tag; this only tells authors early that pasted
// HTML will not work, instead of silently dropping part of their chapter.
var suspiciousChapterHTMLPattern = regexp.MustCompile(`(?i)</?(script|iframe|object|embed|form|input|button|style|link|meta)[\s/>]`)

const (
	maxChapterRunes = 200_000
	maxNoteRunes    = 1000
	maxLinkedLabels = 20 // genres or content warnings of one story
	maxBulkChapters = 500
	maxExportBytes  = 50 << 20 // as much as ten very long novels
)

func validateNovelText(title, description string) error {
	if strings.TrimSpace(title) == "" {
		return fmt.Errorf("title is required")
	}
	if len([]rune(title)) > 200 {
		return fmt.Errorf("titles can be at most 200 characters")
	}
	if len([]rune(description)) > 5000 {
		return fmt.Errorf("descriptions can be at most 5000 characters")
	}
	return nil
}

var markdownNoisePattern = regexp.MustCompile(`[>#*_~\-\[\]\(\)!\x60]`)

func NewAuthorHandler(ar *repository.AuthorRepository, nr *repository.NovelRepository, ur *repository.UserRepository, fr *repository.FeedbackRepository, lr *repository.LibraryRepository, cr *repository.CommunityRepository, chr *repository.ChallengeRepository, cs *cache.CacheService, uploadDir string, verifyEmail bool) *AuthorHandler {
	return &AuthorHandler{authorRepo: ar, novelRepo: nr, userRepo: ur, feedbackRepo: fr, libraryRepo: lr, communityRepo: cr, challengeRepo: chr, cache: cs, uploadDir: uploadDir, verifyEmail: verifyEmail}
}

// Reading a large picture and writing a long story as a Word file take up to a hundred
// megabytes of memory. Only two such tasks run at the same time, so that a small server
// survives them; others wait for their turn.
var heavyTasks = make(chan struct{}, 2)

const heavyTaskWait = 10 * time.Second

// startHeavyTask reports whether it is this task's turn. If so, call endHeavyTask after it.
func startHeavyTask() bool {
	select {
	case heavyTasks <- struct{}{}:
		return true
	case <-time.After(heavyTaskWait):
		return false
	}
}

func endHeavyTask() { <-heavyTasks }

// mayPublish reports whether this person may make something public. That takes a
// confirmed email address: with a mistyped one, a writer who forgets the password never
// gets back to their stories, and with invented ones, anybody could flood the site.
func (h *AuthorHandler) mayPublish(c *fiber.Ctx, status string) bool {
	status = strings.ToLower(strings.TrimSpace(status))
	if !h.verifyEmail || (status != "published" && status != "scheduled") {
		return true
	}
	user, err := h.userRepo.GetByID(c.Context(), middleware.GetUserID(c))
	return err == nil && user.EmailVerified
}

func confirmEmailFirst(c *fiber.Ctx) error {
	return c.Status(403).JSON(models.ErrorResponse{Error: "Please confirm your email address before you publish", Code: "confirm_email"})
}

func hasMeaningfulChapterContent(content string) bool {
	cleaned := suspiciousChapterHTMLPattern.ReplaceAllString(content, " ")
	cleaned = markdownNoisePattern.ReplaceAllString(cleaned, " ")
	cleaned = strings.Join(strings.Fields(cleaned), "")
	return len([]rune(cleaned)) >= 20
}

func validateChapterSubmission(title, content, note, status string, publishAt *string) error {
	if len([]rune(note)) > maxNoteRunes {
		return fmt.Errorf("notes to readers can be at most %d characters", maxNoteRunes)
	}
	title = strings.TrimSpace(title)
	content = strings.TrimSpace(content)
	status = strings.ToLower(strings.TrimSpace(status))

	if title == "" || content == "" {
		return fmt.Errorf("title and content are required")
	}
	if len([]rune(title)) > 300 {
		return fmt.Errorf("titles can be at most 300 characters")
	}
	if len([]rune(content)) > maxChapterRunes {
		return fmt.Errorf("this text is too long; split it into parts of up to %d characters", maxChapterRunes)
	}

	if status == "published" || status == "scheduled" {
		if suspiciousChapterHTMLPattern.MatchString(content) {
			return fmt.Errorf("this text contains HTML code, which is not supported; use the formatting buttons instead")
		}
		if !hasMeaningfulChapterContent(content) {
			return fmt.Errorf("this text is too short to publish; write at least 20 letters")
		}
	}

	if status == "scheduled" {
		if publishAt == nil || strings.TrimSpace(*publishAt) == "" {
			return fmt.Errorf("publish_at is required for scheduled chapters")
		}
		parsed, err := time.Parse(time.RFC3339, strings.TrimSpace(*publishAt))
		if err != nil {
			return fmt.Errorf("publish_at must be a valid ISO8601 timestamp")
		}
		if !parsed.After(time.Now()) {
			return fmt.Errorf("scheduled publish time must be in the future")
		}
	}

	return nil
}

// POST /api/author/preview — render a chapter exactly as readers will see it
func (h *AuthorHandler) PreviewChapter(c *fiber.Ctx) error {
	var req struct {
		ContentMD string `json:"content_md"`
	}
	if err := c.BodyParser(&req); err != nil || len([]rune(req.ContentMD)) > maxChapterRunes {
		return c.Status(400).JSON(models.ErrorResponse{Error: "This chapter cannot be previewed"})
	}
	return c.JSON(fiber.Map{"content": content.Render(req.ContentMD)})
}

// invalidateNovel drops everything cached for a novel after its author changed it.
func (h *AuthorHandler) invalidateNovel(ctx context.Context, novelID, slug string) {
	h.cache.InvalidateCatalog(ctx)
	h.cache.InvalidateChapters(ctx, novelID)
	if slug != "" {
		h.cache.InvalidateNovel(ctx, slug)
	}
}

// forgetStories drops everything cached about several novels.
func forgetStories(ctx context.Context, cs *cache.CacheService, stories []repository.NovelRef) {
	for _, story := range stories {
		cs.InvalidateNovel(ctx, story.Slug)
		cs.InvalidateChapters(ctx, story.ID)
	}
	cs.InvalidateCatalog(ctx)
}

// forgetWriter drops the cached pages that show a writer: the name, the picture and the
// support link are on every page of the stories.
func (h *AuthorHandler) forgetWriter(ctx context.Context, userID string) {
	if novels, err := h.authorRepo.GetAuthorNovels(ctx, userID); err == nil {
		for _, novel := range novels {
			h.cache.InvalidateNovel(ctx, novel.Slug)
		}
	}
	h.cache.InvalidateCatalog(ctx)
}

// RemoveAccount deletes an account with everything that belongs to it.
func (h *AuthorHandler) RemoveAccount(ctx context.Context, user *models.User) error {
	changed, err := h.userRepo.Delete(ctx, user)
	if err != nil {
		return err
	}
	h.removeAvatar(user.AvatarURL)
	forgetStories(ctx, h.cache, changed)
	return nil
}

func (h *AuthorHandler) getNovelSlug(ctx context.Context, novelID, authorID string) string {
	novel, err := h.authorRepo.GetAuthorNovel(ctx, novelID, authorID)
	if err != nil {
		return ""
	}
	return novel.Slug
}

// POST /api/author/novels — create a new novel, or a whole short story or poem
func (h *AuthorHandler) CreateNovel(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)

	var req models.CreateNovelRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}

	if err := validateNovelText(req.Title, req.Description); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: err.Error()})
	}
	if len(req.GenreIDs) > maxLinkedLabels || len(req.WarningIDs) > maxLinkedLabels {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Too many genres or content warnings"})
	}

	normalizedCoverURL, err := normalizeOptionalCoverURL(req.CoverURL)
	if err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: err.Error()})
	}
	req.CoverURL = normalizedCoverURL

	if text := req.Chapter; text != nil {
		// One text under one title, and nothing more to come.
		text.Title, req.Status = req.Title, "completed"
		if err := validateChapterSubmission(text.Title, text.ContentMD, text.AuthorNote, text.Status, &text.PublishAt); err != nil {
			return c.Status(400).JSON(models.ErrorResponse{Error: err.Error()})
		}
		if !h.mayPublish(c, text.Status) {
			return confirmEmailFirst(c)
		}
	}

	// Whoever writes is a writer. From now on the site leads them to their own works.
	user, err := h.userRepo.GetByID(c.Context(), userID)
	if err != nil {
		return middleware.AccountError(c, err)
	}
	if user.Role == "reader" {
		_ = h.userRepo.UpdateRole(c.Context(), userID, "author")
		_, _ = h.userRepo.CreateAuthorProfile(c.Context(), userID)
	}

	created := models.CreatedNovel{}
	if created.Novel, err = h.authorRepo.CreateNovel(c.Context(), userID, &req); err != nil {
		return refused(c, err)
	}
	if req.Chapter != nil {
		// If this fails, the browser sends everything again, with the same two ids.
		if created.Chapter, err = h.authorRepo.CreateChapter(c.Context(), created.ID, userID, req.Chapter); err != nil {
			return refused(c, err)
		}
	}
	if req.Challenge != "" {
		created.EntryRefused = h.enterChallenge(c.Context(), req.Challenge, created.ID, userID)
	}

	h.invalidateNovel(c.Context(), created.ID, created.Slug)
	return c.Status(201).JSON(created)
}

// enterChallenge takes a new story into the challenge it was written for. If that is not
// possible it gives the code of the reason, and the story is there all the same.
func (h *AuthorHandler) enterChallenge(ctx context.Context, slug, novelID, userID string) string {
	challenge, err := h.challengeRepo.GetBySlug(ctx, slug)
	if err == nil {
		err = h.challengeRepo.Enter(ctx, challenge, novelID, userID)
	}
	if err == nil {
		return ""
	}
	var reason repository.Refusal
	if errors.As(err, &reason) && refusalCodes[reason] != "" {
		return refusalCodes[reason]
	}
	log.Printf("entering %s in %s failed: %v", novelID, slug, err)
	return refusalCodes[repository.EntryClosed]
}

// PUT /api/author/novels/:id — update a novel
func (h *AuthorHandler) UpdateNovel(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	novelID := c.Params("id")

	var req models.UpdateNovelRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	title, description := "unchanged", ""
	if req.Title != nil {
		title = *req.Title
	}
	if req.Description != nil {
		description = *req.Description
	}
	if err := validateNovelText(title, description); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: err.Error()})
	}
	if len(req.GenreIDs) > maxLinkedLabels || len(req.WarningIDs) > maxLinkedLabels {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Too many genres or content warnings"})
	}
	if req.CoverURL != nil {
		normalizedCoverURL, err := normalizeOptionalCoverURL(*req.CoverURL)
		if err != nil {
			return c.Status(400).JSON(models.ErrorResponse{Error: err.Error()})
		}
		req.CoverURL = &normalizedCoverURL
	}

	novel, err := h.authorRepo.UpdateNovel(c.Context(), novelID, userID, &req)
	if err != nil {
		return refused(c, err)
	}

	h.invalidateNovel(c.Context(), novel.ID, novel.Slug)
	return c.JSON(novel)
}

// POST /api/author/covers/validate — validate and normalize cover input
func (h *AuthorHandler) ValidateCover(c *fiber.Ctx) error {
	var req models.ValidateCoverRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}

	normalizedCoverURL, provider, isLocal, err := normalizeCoverURL(req.CoverURL)
	if err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: err.Error()})
	}
	if normalizedCoverURL == "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: "cover_url is required"})
	}

	return c.JSON(models.ValidateCoverResponse{
		CoverURL: normalizedCoverURL,
		Provider: provider,
		IsLocal:  isLocal,
	})
}

// GET /api/author/novels — list author's novels
func (h *AuthorHandler) GetMyNovels(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	novels, err := h.authorRepo.GetAuthorNovels(c.Context(), userID)
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch novels"})
	}
	return c.JSON(fiber.Map{"data": novels})
}

// GET /api/author/novels/:id — fetch a single author-owned novel with genres
func (h *AuthorHandler) GetMyNovel(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	novelID := c.Params("id")

	novel, err := h.authorRepo.GetAuthorNovel(c.Context(), novelID, userID)
	if err != nil {
		return missing(c, err, "Novel")
	}

	challenge, err := h.challengeRepo.OpenFor(c.Context(), novelID)
	if err != nil {
		return refused(c, err)
	}
	return c.JSON(fiber.Map{"novel": novel, "pending_corrections": h.feedbackRepo.CountCorrections(c.Context(), novelID), "challenge": challenge})
}

// GET /api/author/novels/:id/stats — who is reading, and where they stop
func (h *AuthorHandler) GetNovelStats(c *fiber.Ctx) error {
	stats, err := h.authorRepo.GetNovelStats(c.Context(), c.Params("id"), middleware.GetUserID(c))
	if err != nil {
		return missing(c, err, "Novel")
	}
	return c.JSON(stats)
}

// GET /api/author/novels/:id/export — the whole story as a Word document
func (h *AuthorHandler) ExportNovel(c *fiber.Ctx) error {
	if !startHeavyTask() {
		return busy(c)
	}
	defer endHeavyTask()

	novel, chapters, err := h.authorRepo.GetManuscript(c.Context(), c.Params("id"), middleware.GetUserID(c), maxExportBytes)
	if errors.Is(err, repository.ErrStoryTooLong) {
		return c.Status(413).JSON(models.ErrorResponse{Error: err.Error()})
	}
	if err != nil {
		return missing(c, err, "Novel")
	}
	story := manuscript.Story{Title: novel.Title, Author: novel.Author}
	for _, chapter := range chapters {
		story.Chapters = append(story.Chapters, manuscript.Chapter{Title: chapter.Title, Markdown: chapter.ContentMD})
	}
	var doc bytes.Buffer
	if err := manuscript.WriteDocx(&doc, story); err != nil {
		log.Printf("export error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to prepare the file"})
	}
	c.Attachment(novel.Slug + ".docx")
	c.Set(fiber.HeaderContentType, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
	return c.Send(doc.Bytes())
}

// DELETE /api/author/novels/:id
func (h *AuthorHandler) DeleteNovel(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	novelID := c.Params("id")
	slug := h.getNovelSlug(c.Context(), novelID, userID)

	if err := h.authorRepo.DeleteNovel(c.Context(), novelID, userID); err != nil {
		return refused(c, err)
	}

	h.invalidateNovel(c.Context(), novelID, slug)
	return c.JSON(fiber.Map{"message": "Novel deleted"})
}

// POST /api/author/novels/:id/chapters — create chapter
func (h *AuthorHandler) CreateChapter(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	novelID := c.Params("id")

	var req models.CreateChapterRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	if err := validateChapterSubmission(req.Title, req.ContentMD, req.AuthorNote, req.Status, &req.PublishAt); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: err.Error()})
	}
	if !h.mayPublish(c, req.Status) {
		return confirmEmailFirst(c)
	}

	chapter, err := h.authorRepo.CreateChapter(c.Context(), novelID, userID, &req)
	if err != nil {
		return refused(c, err)
	}

	h.invalidateNovel(c.Context(), novelID, h.getNovelSlug(c.Context(), novelID, userID))

	return c.Status(201).JSON(chapter)
}

// GET /api/author/chapters/:id — fetch chapter for editing
func (h *AuthorHandler) GetChapterForEdit(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	chapterID := c.Params("id")

	chapter, err := h.authorRepo.GetChapterByID(c.Context(), chapterID, userID)
	if err != nil {
		return missing(c, err, "Chapter")
	}

	return c.JSON(chapter)
}

// PUT /api/author/chapters/:id — update chapter
func (h *AuthorHandler) UpdateChapter(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	chapterID := c.Params("id")

	var req models.UpdateChapterRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}

	existingChapter, err := h.authorRepo.GetChapterByID(c.Context(), chapterID, userID)
	if err != nil {
		return missing(c, err, "Chapter")
	}

	title := existingChapter.Title
	if req.Title != nil {
		title = *req.Title
	}

	content := existingChapter.ContentMD
	if strings.TrimSpace(content) == "" {
		content = existingChapter.Content
	}
	if req.ContentMD != nil {
		content = *req.ContentMD
	}

	note := ""
	if req.AuthorNote != nil {
		note = *req.AuthorNote
	}

	status := existingChapter.Status
	if req.Status != nil {
		status = *req.Status
	}

	var publishAtValue *string
	if req.PublishAt != nil {
		publishAtValue = req.PublishAt
	} else if existingChapter.PublishedAt != nil {
		formatted := existingChapter.PublishedAt.UTC().Format(time.RFC3339)
		publishAtValue = &formatted
	}

	if err := validateChapterSubmission(title, content, note, status, publishAtValue); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: err.Error()})
	}
	if !h.mayPublish(c, status) {
		return confirmEmailFirst(c)
	}

	chapter, err := h.authorRepo.UpdateChapter(c.Context(), chapterID, userID, &req)
	if err != nil {
		return refused(c, err)
	}

	h.invalidateNovel(c.Context(), chapter.NovelID, h.getNovelSlug(c.Context(), chapter.NovelID, userID))

	return c.JSON(chapter)
}

// POST /api/author/novels/:id/chapters/bulk — publish/draft/delete selected chapters
func (h *AuthorHandler) BulkChapterAction(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	novelID := c.Params("id")

	var req models.BulkChapterActionRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}

	if len(req.ChapterIDs) > maxBulkChapters {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Too many chapters at once"})
	}
	if strings.EqualFold(strings.TrimSpace(req.Action), "publish") && !h.mayPublish(c, "published") {
		return confirmEmailFirst(c)
	}

	count, err := h.authorRepo.BulkChapterAction(c.Context(), novelID, userID, &req)
	if err != nil {
		return refused(c, err)
	}

	h.invalidateNovel(c.Context(), novelID, h.getNovelSlug(c.Context(), novelID, userID))

	return c.JSON(models.BulkChapterActionResponse{
		Message: "Bulk chapter action applied",
		Count:   count,
	})
}

// GET /api/author/novels/:id/chapters — list all chapters (including drafts)
func (h *AuthorHandler) GetMyChapters(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	novelID := c.Params("id")

	chapters, err := h.authorRepo.GetChaptersByNovel(c.Context(), novelID, userID)
	if err != nil {
		return missing(c, err, "Novel")
	}

	return c.JSON(fiber.Map{"data": chapters})
}

// DELETE /api/author/chapters/:id
func (h *AuthorHandler) DeleteChapter(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	chapterID := c.Params("id")
	ref, _ := h.authorRepo.GetNovelRefByChapterID(c.Context(), chapterID, userID)

	if err := h.authorRepo.DeleteChapter(c.Context(), chapterID, userID); err != nil {
		return refused(c, err)
	}
	h.invalidateNovel(c.Context(), ref.ID, ref.Slug)
	return c.JSON(fiber.Map{"message": "Chapter deleted"})
}

// GET /api/author/stats — author analytics
func (h *AuthorHandler) GetStats(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	stats, err := h.authorRepo.GetStats(c.Context(), userID)
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch stats"})
	}
	return c.JSON(stats)
}

// GET /api/user/profile — current user profile and author settings
func (h *AuthorHandler) GetMyProfile(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	user, err := h.userRepo.GetByID(c.Context(), userID)
	if err != nil {
		return missing(c, err, "User")
	}

	newEmail, err := h.userRepo.GetNewEmail(c.Context(), userID)
	if err != nil {
		return refused(c, err)
	}
	authorProfile, _ := h.userRepo.CreateAuthorProfile(c.Context(), userID)

	return c.JSON(fiber.Map{
		"user":           user,
		"author_profile": authorProfile,
		"new_email":      newEmail,      // waits until the link in that mailbox is opened
		"email_links":    h.verifyEmail, // or else a new address counts at once
	})
}

// PUT /api/user/profile — update current user profile and author settings
func (h *AuthorHandler) UpdateMyProfile(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)

	var req models.UpdateUserProfileRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}

	if err := validateProfile(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: err.Error()})
	}

	user, err := h.userRepo.UpdateProfile(c.Context(), userID, &req)
	if err != nil {
		return missing(c, err, "User")
	}

	if req.DisplayName != nil || req.SupportURL != nil {
		if _, err := h.novelRepo.RefreshSearchKeys(c.Context(), userID); err != nil {
			log.Printf("refresh search keys error: %v", err)
		}
		h.forgetWriter(c.Context(), userID)
	}

	authorProfile, _ := h.userRepo.CreateAuthorProfile(c.Context(), userID)

	return c.JSON(fiber.Map{
		"user":           user,
		"author_profile": authorProfile,
	})
}

// Where the "Support the writer" button may lead: payment pages that writers here can
// use. Anywhere else, readers could be sent to a page made to trick them.
var supportHosts = []string{"paypal.me", "paypal.com", "ko-fi.com", "buymeacoffee.com", "patreon.com", "payhere.lk"}

func validSupportURL(raw string) bool {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return true
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Scheme != "https" || parsed.User != nil || parsed.Port() != "" || len(raw) > 300 {
		return false
	}
	host := strings.ToLower(parsed.Host)
	for _, allowed := range supportHosts {
		if host == allowed || strings.HasSuffix(host, "."+allowed) {
			return true
		}
	}
	return false
}

var brandColorPattern = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// validateProfile rejects links that are not plain web addresses: they are shown
// as links on a public page, where a javascript: URL would run for every visitor.
func validateProfile(req *models.UpdateUserProfileRequest) error {
	webURL := func(raw string) error {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			return nil
		}
		parsed, err := url.Parse(raw)
		if err != nil || parsed.Host == "" || (parsed.Scheme != "https" && parsed.Scheme != "http") || len(raw) > 500 {
			return fmt.Errorf("links must be full web addresses starting with https://")
		}
		return nil
	}
	if req.DisplayName != nil {
		if *req.DisplayName = readName(*req.DisplayName); *req.DisplayName == "" {
			return fmt.Errorf("a name has 1 to 60 letters")
		}
	}
	if req.Bio != nil && len([]rune(*req.Bio)) > 1000 {
		return fmt.Errorf("bio can be at most 1000 characters")
	}
	if req.BrandColor != nil && !brandColorPattern.MatchString(strings.TrimSpace(*req.BrandColor)) {
		return fmt.Errorf("brand color must look like #b3372b")
	}
	if req.WebsiteURL != nil {
		if err := webURL(*req.WebsiteURL); err != nil {
			return err
		}
	}
	if req.SupportURL != nil && !validSupportURL(*req.SupportURL) {
		return fmt.Errorf("the support link must be a page on PayPal, Ko-fi, Buy Me a Coffee, Patreon or PayHere, starting with https://")
	}
	if req.SocialLinks != nil {
		links := map[string]string{}
		if len(*req.SocialLinks) > 5000 || json.Unmarshal([]byte(*req.SocialLinks), &links) != nil || len(links) > 10 {
			return fmt.Errorf("social links are not valid")
		}
		for _, link := range links {
			if err := webURL(link); err != nil {
				return err
			}
		}
	}
	return nil
}

// How many reviews the page of a reader shows.
const profileReviews = 20

// GET /api/users/:username — public user profile
func (h *AuthorHandler) GetUserProfile(c *fiber.Ctx) error {
	username := c.Params("username")
	if username == "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Username is required"})
	}

	user, err := h.userRepo.GetByUsername(c.Context(), username)
	if err != nil || user.SuspendedAt != nil {
		return missing(c, err, "User")
	}

	// Public view — omit sensitive fields
	profile := fiber.Map{
		"id":           user.ID,
		"username":     user.Username,
		"display_name": user.DisplayName,
		"avatar_url":   user.AvatarURL,
		"role":         user.Role,
		"bio":          user.Bio,
		"created_at":   user.CreatedAt,
	}

	if user.Role == "author" || user.Role == "admin" {
		if authorProfile, err := h.userRepo.GetAuthorProfile(c.Context(), user.ID); err == nil {
			profile["author_profile"] = authorProfile
		}
	}

	novels, leftOut, err := h.authorRepo.GetPublicAuthorNovels(c.Context(), user.ID, forAdults(c))
	if err != nil {
		log.Printf("author novels error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch this page"})
	}
	lists, err := h.libraryRepo.GetPublicLists(c.Context(), user.ID)
	if err != nil {
		log.Printf("public lists error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch this page"})
	}
	awards, err := h.novelRepo.GetWriterAwards(c.Context(), user.ID, forAdults(c))
	if err != nil {
		return refused(c, err)
	}
	reviews, err := h.communityRepo.GetReviewsByReader(c.Context(), user.ID, forAdults(c), profileReviews)
	if err != nil {
		return refused(c, err)
	}

	return c.JSON(fiber.Map{
		"user":         profile,
		"novels":       novels,
		"hidden_adult": leftOut, // stories for adults that are not in the list
		"lists":        lists,
		"awards":       awards,
		"reviews":      reviews,
	})
}
