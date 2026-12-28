package handlers

import (
	"database/sql"
	"errors"
	"fmt"
	"io"
	"net/http/httptest"
	"strings"
	"testing"

	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
	"github.com/lib/pq"
)

// Only what is meant for people may reach them. A page that is "not found" while the
// database restarts would be dropped by search engines.
func TestAnswers(t *testing.T) {
	down := errors.New("dial tcp 172.18.0.2:5432: connect: connection refused")
	noID := &pq.Error{Code: "22P02", Message: `invalid input syntax for type uuid: "x"`}
	reason := repository.Refusal("a list can hold at most 500 stories")

	for _, tc := range []struct {
		name   string
		answer func(*fiber.Ctx) error
		status int
		says   string
	}{
		{"no such row", func(c *fiber.Ctx) error { return missing(c, sql.ErrNoRows, "Novel") }, 404, "Novel not found"},
		{"not an id", func(c *fiber.Ctx) error { return missing(c, noID, "Novel") }, 404, "Novel not found"},
		{"not for this person", func(c *fiber.Ctx) error { return missing(c, nil, "User") }, 404, "User not found"},
		{"refused by the repository", func(c *fiber.Ctx) error { return missing(c, reason, "List") }, 404, "List not found"},
		{"database away", func(c *fiber.Ctx) error { return missing(c, down, "Novel") }, 503, "busy"},
		{"a reason", func(c *fiber.Ctx) error { return refused(c, reason) }, 400, "at most 500 stories"},
		{"a reason with more around it", func(c *fiber.Ctx) error { return refused(c, fmt.Errorf("saving: %w", reason)) }, 400, "at most 500 stories"},
		{"changed elsewhere", func(c *fiber.Ctx) error { return refused(c, repository.ErrChapterChanged) }, 409, "changed somewhere else"},
		{"database away while saving", func(c *fiber.Ctx) error { return refused(c, down) }, 503, "busy"},
		{"a wrong statement", func(c *fiber.Ctx) error { return refused(c, noID) }, 503, "busy"},
	} {
		app := fiber.New()
		app.Get("/", tc.answer)
		res, err := app.Test(httptest.NewRequest("GET", "/", nil))
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(res.Body)
		if res.StatusCode != tc.status || !strings.Contains(string(body), tc.says) || strings.Contains(string(body), "tcp") || strings.Contains(string(body), "syntax") {
			t.Errorf("%s: %d %s", tc.name, res.StatusCode, body)
		}
	}
}

func TestIsTaken(t *testing.T) {
	taken := &pq.Error{Code: "23505", Message: `duplicate key value violates unique constraint "users_email_key"`}
	if !repository.IsTaken(fmt.Errorf("saving: %w", taken)) || repository.IsTaken(sql.ErrNoRows) || repository.IsTaken(nil) {
		t.Error("only a value that exists already is taken")
	}
}
