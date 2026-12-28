package cache

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"time"

	"aetha-backend/internal/models"

	"github.com/redis/go-redis/v9"
)

type CacheService struct {
	rdb        *redis.Client
	chapterTTL time.Duration
	novelTTL   time.Duration
	catalogTTL time.Duration
}

func NewCacheService(rdb *redis.Client, chapterTTL, novelTTL, catalogTTL time.Duration) *CacheService {
	return &CacheService{
		rdb:        rdb,
		chapterTTL: chapterTTL,
		novelTTL:   novelTTL,
		catalogTTL: catalogTTL,
	}
}

// --- Chapter cache ---

func chapterKey(novelID string, chapterNum int) string {
	return fmt.Sprintf("chapter:%s:%d", novelID, chapterNum)
}

func (c *CacheService) GetChapter(ctx context.Context, novelID string, chapterNum int) (*models.Chapter, error) {
	key := chapterKey(novelID, chapterNum)
	data, err := c.rdb.Get(ctx, key).Bytes()
	if err != nil {
		return nil, err
	}

	var chapter models.Chapter
	if err := json.Unmarshal(data, &chapter); err != nil {
		return nil, err
	}
	return &chapter, nil
}

func (c *CacheService) SetChapter(ctx context.Context, novelID string, chapterNum int, chapter *models.Chapter) error {
	key := chapterKey(novelID, chapterNum)
	data, err := json.Marshal(chapter)
	if err != nil {
		return err
	}
	return c.rdb.Set(ctx, key, data, c.chapterTTL).Err()
}

// --- Novel cache ---

func novelKey(slug string) string {
	return fmt.Sprintf("novel:%s", slug)
}

func (c *CacheService) GetNovel(ctx context.Context, slug string) (*models.NovelDetailResponse, error) {
	key := novelKey(slug)
	data, err := c.rdb.Get(ctx, key).Bytes()
	if err != nil {
		return nil, err
	}

	var resp models.NovelDetailResponse
	if err := json.Unmarshal(data, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

func (c *CacheService) SetNovel(ctx context.Context, slug string, resp *models.NovelDetailResponse) error {
	key := novelKey(slug)
	data, err := json.Marshal(resp)
	if err != nil {
		return err
	}
	return c.rdb.Set(ctx, key, data, c.novelTTL).Err()
}

// --- Catalog cache ---

func catalogKey(f models.NovelFilter) string {
	return fmt.Sprintf("catalog:%+v", f)
}

func (c *CacheService) GetCatalog(ctx context.Context, f models.NovelFilter) (*models.PaginatedResponse, error) {
	data, err := c.rdb.Get(ctx, catalogKey(f)).Bytes()
	if err != nil {
		return nil, err
	}

	var resp models.PaginatedResponse
	if err := json.Unmarshal(data, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}

func (c *CacheService) SetCatalog(ctx context.Context, f models.NovelFilter, resp *models.PaginatedResponse) error {
	data, err := json.Marshal(resp)
	if err != nil {
		return err
	}
	return c.rdb.Set(ctx, catalogKey(f), data, c.catalogTTL).Err()
}

// --- Prewarming ---

func (c *CacheService) PrewarmChapters(ctx context.Context, chapters []models.Chapter) {
	for _, ch := range chapters {
		if err := c.SetChapter(ctx, ch.NovelID, ch.ChapterNumber, &ch); err != nil {
			log.Printf("Cache prewarm error for chapter %s:%d: %v", ch.NovelID, ch.ChapterNumber, err)
		}
	}
	log.Printf("🔥 Prewarmed %d chapters into Redis", len(chapters))
}

// --- Invalidation ---

func (c *CacheService) InvalidateNovel(ctx context.Context, slug string) {
	c.rdb.Del(ctx, novelKey(slug))
}

// InvalidateChapters drops every cached chapter of a novel, so an edited,
// unpublished or deleted chapter stops being served immediately.
func (c *CacheService) InvalidateChapters(ctx context.Context, novelID string) {
	c.deleteByPattern(ctx, fmt.Sprintf("chapter:%s:*", novelID))
}

func (c *CacheService) InvalidateCatalog(ctx context.Context) {
	c.deleteByPattern(ctx, "catalog:*")
}

func (c *CacheService) deleteByPattern(ctx context.Context, pattern string) {
	iter := c.rdb.Scan(ctx, 0, pattern, 200).Iterator()
	for iter.Next(ctx) {
		c.rdb.Del(ctx, iter.Val())
	}
	if err := iter.Err(); err != nil {
		log.Printf("cache invalidation error for %s: %v", pattern, err)
	}
}

// AmongFirst reports whether this is one of the first max calls for a key. The window
// starts with the first call. It fails closed: without Redis the answer is no.
func (c *CacheService) AmongFirst(ctx context.Context, key string, max int64, window time.Duration) bool {
	var calls *redis.IntCmd
	_, err := c.rdb.TxPipelined(ctx, func(p redis.Pipeliner) error {
		p.SetNX(ctx, key, 0, window)
		calls = p.Incr(ctx, key)
		return nil
	})
	return err == nil && calls.Val() <= max
}
