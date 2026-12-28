package handlers

import (
	"errors"
	"log"
	"math"
	"strconv"
	"strings"
	"time"

	"aetha-backend/internal/cache"
	"aetha-backend/internal/middleware"
	"aetha-backend/internal/models"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/utils"
)

type NovelHandler struct {
	novelRepo   *repository.NovelRepository
	chapterRepo *repository.ChapterRepository
	cache       *cache.CacheService
}

func NewNovelHandler(nr *repository.NovelRepository, cr *repository.ChapterRepository, cs *cache.CacheService) *NovelHandler {
	return &NovelHandler{
		novelRepo:   nr,
		chapterRepo: cr,
		cache:       cs,
	}
}

// forAdults reports whether the visitor has said they are 18 or older. The site sends
// adult=1 for them; everyone else gets lists without those stories.
func forAdults(c *fiber.Ctx) bool { return c.Query("adult") == "1" }

// GET /api/novels - Paginated novel catalog
func (h *NovelHandler) GetNovels(c *fiber.Ctx) error {
	page, _ := strconv.Atoi(c.Query("page", "1"))
	perPage, _ := strconv.Atoi(c.Query("per_page", "20"))

	if page < 1 {
		page = 1
	}
	if perPage < 1 || perPage > 50 {
		perPage = 20
	}

	// Fiber reuses request buffers, so strings that outlive the handler are copied.
	q := func(key, fallback string) string { return utils.CopyString(c.Query(key, fallback)) }
	filter := models.NovelFilter{
		Page: page, PerPage: perPage,
		Sort: q("sort", "updated"), Status: q("status", "all"), Genre: q("genre", ""),
		Language: listLanguage(c), Type: q("type", ""), Tag: strings.ToLower(q("tag", "")),
		Length: q("length", ""), Featured: c.Query("featured") == "1", Adult: forAdults(c),
	}

	// Check cache first
	ctx := c.Context()
	cached, err := h.cache.GetCatalog(ctx, filter)
	if err == nil && cached != nil {
		return c.JSON(cached)
	}

	novels, total, err := h.novelRepo.GetAll(ctx, filter)
	if err != nil {
		log.Printf("error fetching novels: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch novels"})
	}

	totalPages := int(math.Ceil(float64(total) / float64(perPage)))

	resp := &models.PaginatedResponse{
		Data:       novels,
		Page:       page,
		PerPage:    perPage,
		Total:      total,
		TotalPages: totalPages,
	}

	// Cache the result
	_ = h.cache.SetCatalog(ctx, filter, resp)

	return c.JSON(resp)
}

// GET /api/novels/:slug - Novel detail with chapters
func (h *NovelHandler) GetNovelBySlug(c *fiber.Ctx) error {
	slug := c.Params("slug")

	// Check cache
	ctx := c.Context()
	cached, err := h.cache.GetNovel(ctx, slug)
	if err == nil && cached != nil {
		return c.JSON(cached)
	}

	novel, err := h.novelRepo.GetBySlug(ctx, slug)
	if err != nil {
		return missing(c, err, "Novel")
	}

	genres, noGenres := h.novelRepo.GetGenresByNovelID(ctx, novel.ID)
	warnings, noWarnings := h.novelRepo.GetWarningsByNovelID(ctx, novel.ID)
	chapters, noChapters := h.chapterRepo.GetByNovelID(ctx, novel.ID)
	awards, noAwards := h.novelRepo.GetAwards(ctx, novel.ID)
	// Half an answer would stay in the cache, and with it a story without chapters.
	if err := errors.Join(noGenres, noWarnings, noChapters, noAwards); err != nil {
		return missing(c, err, "Novel")
	}

	resp := &models.NovelDetailResponse{
		Novel: models.NovelWithGenres{
			Novel:    *novel,
			Genres:   genres,
			Warnings: warnings,
			Awards:   awards,
		},
		Chapters: chapters,
	}

	// Cache
	_ = h.cache.SetNovel(ctx, slug, resp)

	return c.JSON(resp)
}

// GET /api/novels/:slug/similar - What to read next
func (h *NovelHandler) GetSimilar(c *fiber.Ctx) error {
	novel, err := h.novelRepo.GetBySlug(c.Context(), c.Params("slug"))
	if err != nil {
		return missing(c, err, "Novel")
	}
	novels, err := h.novelRepo.GetSimilar(c.Context(), novel.ID, forAdults(c), 4)
	if err != nil {
		log.Printf("similar stories error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch similar stories"})
	}
	return c.JSON(fiber.Map{"data": novels})
}

// GET /api/novels/:slug/chapters/:number - Read chapter
func (h *NovelHandler) GetChapter(c *fiber.Ctx) error {
	slug := c.Params("slug")
	chapterNum, err := strconv.Atoi(c.Params("number"))
	if err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid chapter number"})
	}

	ctx := c.Context()

	novel, err := h.novelRepo.GetBySlug(ctx, slug)
	if err != nil {
		return missing(c, err, "Novel")
	}

	// Try Redis cache first (hot path - should be <20ms)
	chapter, err := h.cache.GetChapter(ctx, novel.ID, chapterNum)
	if err != nil || chapter == nil {
		// Cache miss - fetch from DB
		chapter, err = h.chapterRepo.GetChapter(ctx, novel.ID, chapterNum)
		if err != nil {
			return missing(c, err, "Chapter")
		}
		// Store in cache
		_ = h.cache.SetChapter(ctx, novel.ID, chapterNum, chapter)
	}

	// Get adjacent chapters for navigation
	prev, next := h.chapterRepo.GetAdjacentChapters(ctx, novel.ID, chapterNum)
	last, _ := h.chapterRepo.GetLastNumber(ctx, novel.ID)
	comments, _ := h.chapterRepo.CountComments(ctx, chapter.ID)

	resp := models.ChapterReadResponse{
		Chapter:        publicChapter(*chapter),
		NovelTitle:     novel.Title,
		NovelSlug:      novel.Slug,
		NovelLanguage:  novel.Language,
		NovelStatus:    novel.Status,
		NovelType:      novel.NovelType,
		NovelCoverURL:  novel.CoverURL,
		OnePart:        novel.OnePart(),
		Adult:          novel.Adult,
		Author:         novel.Author,
		AuthorUsername: novel.AuthorUsername,
		AuthorAvatar:   novel.AuthorAvatar,
		AuthorBio:      novel.AuthorBio,
		AuthorOthers:   novel.AuthorOthers,
		SupportURL:     novel.SupportURL,
		PrevChapter:    prev,
		NextChapter:    next,
		TotalChaps:     last,
		CommentCount:   comments,
	}
	if resp.OnePart {
		if resp.Warnings, err = h.novelRepo.GetWarningsByNovelID(ctx, novel.ID); err != nil {
			return missing(c, err, "Chapter")
		}
	}

	return c.JSON(resp)
}

// publicChapter drops the Markdown source, which readers have no use for and
// which would double the size of every chapter on a mobile connection.
func publicChapter(chapter models.Chapter) models.Chapter {
	chapter.ContentMD = ""
	return chapter
}

// Reads of one chapter that count within twelve hours.
const (
	readsWindow     = 12 * time.Hour
	readsPerAccount = 1
	readsPerAddress = 20
)

// POST /api/novels/:slug/chapters/:number/view - Count a read
//
// The reader page calls this after the chapter has been open for a while, so
// crawlers and accidental taps do not move the rankings.
//
// Guests cannot be told apart here: a family on one Wi-Fi, a class or many phones on a
// mobile network share an address. Their browser remembers what it has counted
// (readCount.ts). The limit per address keeps anyone from pushing a story up by hand
// or with a script.
func (h *NovelHandler) RecordView(c *fiber.Ctx) error {
	chapterNum, err := strconv.Atoi(c.Params("number"))
	if err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid chapter number"})
	}
	ctx := c.Context()
	novel, err := h.novelRepo.GetBySlug(ctx, c.Params("slug"))
	if err != nil {
		return missing(c, err, "Novel")
	}
	chapter, err := h.chapterRepo.GetChapter(ctx, novel.ID, chapterNum)
	if err != nil {
		return missing(c, err, "Chapter")
	}

	reader, most := middleware.GetUserID(c), int64(readsPerAccount)
	if reader == "" {
		reader, most = c.IP(), readsPerAddress
	}
	if h.cache.AmongFirst(ctx, "view:"+chapter.ID+":"+reader, most, readsWindow) {
		if err := h.novelRepo.RecordView(ctx, novel.ID, chapter.ID); err != nil {
			log.Printf("record view error: %v", err)
		}
	}
	return c.SendStatus(fiber.StatusNoContent)
}

// GET /api/updates - Newest chapters, one entry per novel
func (h *NovelHandler) GetUpdates(c *fiber.Ctx) error {
	page, perPage := c.QueryInt("page", 1), c.QueryInt("per_page", 20)
	if page < 1 {
		page = 1
	}
	if perPage < 1 || perPage > 50 {
		perPage = 20
	}
	updates, err := h.novelRepo.GetUpdates(c.Context(), listLanguage(c), forAdults(c), page, perPage)
	if err != nil {
		log.Printf("updates error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch updates"})
	}
	return c.JSON(fiber.Map{"data": updates})
}

// GET /api/rankings?period=rising|daily|weekly|monthly|all
func (h *NovelHandler) GetRankings(c *fiber.Ctx) error {
	limit := c.QueryInt("limit", 20)
	if limit < 1 || limit > 100 {
		limit = 20
	}
	period := c.Query("period", "weekly")
	days, ok := map[string]int{"daily": 1, "weekly": 7, "monthly": 30, "all": 0}[period]
	if !ok && period != "rising" {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Unknown ranking period"})
	}
	var ranked []models.RankedNovel
	var err error
	if period == "rising" {
		ranked, err = h.novelRepo.GetRising(c.Context(), listLanguage(c), forAdults(c), limit)
	} else {
		ranked, err = h.novelRepo.GetRanking(c.Context(), days, listLanguage(c), forAdults(c), limit)
	}
	if err != nil {
		log.Printf("ranking error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch rankings"})
	}
	return c.JSON(fiber.Map{"data": ranked})
}

// GET /api/search?q=... - Search novels and their writers
func (h *NovelHandler) Search(c *fiber.Ctx) error {
	query := strings.TrimSpace(c.Query("q", ""))
	if runes := len([]rune(query)); runes < 2 || runes > 100 {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Search needs 2 to 100 characters"})
	}

	novels, err := h.novelRepo.Search(c.Context(), query, storiesFirst(c), forAdults(c), 20)
	if err != nil {
		log.Printf("search error for query %q: %v", query, err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Search failed"})
	}
	writers, err := h.novelRepo.SearchWriters(c.Context(), query, novels, forAdults(c), 3)
	if err != nil {
		log.Printf("search error for writers like %q: %v", query, err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Search failed"})
	}

	return c.JSON(fiber.Map{"data": novels, "writers": writers, "query": query})
}

// GET /api/genres - List all genres
func (h *NovelHandler) GetGenres(c *fiber.Ctx) error {
	genres, err := h.novelRepo.GetAllGenres(c.Context())
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch genres"})
	}
	return c.JSON(fiber.Map{"data": genres})
}

// GET /api/content-warnings - List all content warnings
func (h *NovelHandler) GetContentWarnings(c *fiber.Ctx) error {
	warnings, err := h.novelRepo.GetAllContentWarnings(c.Context())
	if err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to fetch content warnings"})
	}
	return c.JSON(fiber.Map{"data": warnings})
}
