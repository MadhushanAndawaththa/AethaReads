package handlers

import (
	"context"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/jmoiron/sqlx"
	"github.com/redis/go-redis/v9"
)

type HealthHandler struct {
	db  *sqlx.DB
	rdb *redis.Client
}

func NewHealthHandler(db *sqlx.DB, rdb *redis.Client) *HealthHandler {
	return &HealthHandler{db: db, rdb: rdb}
}

// Check is called every few seconds by Docker, for as long as the site runs. It
// uses Ping, which always gives its connection back: a query whose result is not
// read keeps one, and after 50 checks the whole site would stand still.
func (h *HealthHandler) Check(c *fiber.Ctx) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	postgresOK := h.db != nil && h.db.PingContext(ctx) == nil
	redisOK := h.rdb != nil && h.rdb.Ping(ctx).Err() == nil

	status, code := "ok", fiber.StatusOK
	if !postgresOK || !redisOK {
		status, code = "degraded", fiber.StatusServiceUnavailable
	}
	return c.Status(code).JSON(fiber.Map{
		"status":    status,
		"service":   "aetha-backend",
		"version":   "1.0.0",
		"postgres":  postgresOK,
		"redis":     redisOK,
		"timestamp": time.Now().UTC(),
	})
}
