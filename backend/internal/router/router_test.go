package router

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"aetha-backend/internal/middleware"

	"github.com/gofiber/fiber/v2"
)

func TestAuthWriteLimiterBlocksBurstRequests(t *testing.T) {
	app := fiber.New()
	app.Post("/api/auth/register", authWriteLimiter(), func(c *fiber.Ctx) error {
		return c.SendStatus(http.StatusNoContent)
	})

	for i := 0; i < 30; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/auth/register", nil)
		resp, err := app.Test(req, -1)
		if err != nil {
			t.Fatalf("request %d failed: %v", i+1, err)
		}
		if resp.StatusCode != http.StatusNoContent {
			t.Fatalf("request %d returned %d, want %d", i+1, resp.StatusCode, http.StatusNoContent)
		}
	}

	req := httptest.NewRequest(http.MethodPost, "/api/auth/register", nil)
	resp, err := app.Test(req, -1)
	if err != nil {
		t.Fatalf("limit request failed: %v", err)
	}
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("limit request returned %d, want %d", resp.StatusCode, http.StatusTooManyRequests)
	}
}

func TestAPILimiterIgnoresPageRendererButLimitsVisitors(t *testing.T) {
	// app.Test connects from 0.0.0.0, so only the header half of the rule is
	// exercised here: a request that came through a proxy is never exempt.
	app := fiber.New(fiber.Config{ProxyHeader: fiber.HeaderXForwardedFor})
	app.Use(apiLimiter())
	app.Get("/api/novels", func(c *fiber.Ctx) error { return c.SendStatus(http.StatusNoContent) })

	hit := func(ip string) int {
		req := httptest.NewRequest(http.MethodGet, "/api/novels", nil)
		req.Header.Set("X-Forwarded-For", ip)
		resp, err := app.Test(req, -1)
		if err != nil {
			t.Fatal(err)
		}
		return resp.StatusCode
	}
	for i := 0; i < 600; i++ {
		hit("203.0.113.1")
	}
	if got := hit("203.0.113.1"); got != http.StatusTooManyRequests {
		t.Fatalf("busy visitor got %d, want 429", got)
	}
	if got := hit("203.0.113.2"); got != http.StatusNoContent {
		t.Fatalf("other visitor got %d, want 204", got)
	}
}

func TestCommunityWriteLimiterScopesByUserAndRoute(t *testing.T) {
	app := fiber.New()
	setUser := func(c *fiber.Ctx) error {
		c.Locals("userID", c.Get("X-User-ID"))
		return c.Next()
	}

	app.Post("/api/chapters/:id/comments", setUser, communityWriteLimiter(), func(c *fiber.Ctx) error {
		return c.SendStatus(http.StatusNoContent)
	})
	app.Post("/api/novels/:slug/follow", setUser, communityWriteLimiter(), func(c *fiber.Ctx) error {
		return c.SendStatus(http.StatusNoContent)
	})

	for i := 0; i < 20; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/chapters/123/comments", nil)
		req.Header.Set("X-User-ID", "user-1")
		resp, err := app.Test(req, -1)
		if err != nil {
			t.Fatalf("comment request %d failed: %v", i+1, err)
		}
		if resp.StatusCode != http.StatusNoContent {
			t.Fatalf("comment request %d returned %d, want %d", i+1, resp.StatusCode, http.StatusNoContent)
		}
	}

	blockedReq := httptest.NewRequest(http.MethodPost, "/api/chapters/123/comments", nil)
	blockedReq.Header.Set("X-User-ID", "user-1")
	blockedResp, err := app.Test(blockedReq, -1)
	if err != nil {
		t.Fatalf("blocked comment request failed: %v", err)
	}
	if blockedResp.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("blocked comment request returned %d, want %d", blockedResp.StatusCode, http.StatusTooManyRequests)
	}

	otherRouteReq := httptest.NewRequest(http.MethodPost, "/api/novels/test-slug/follow", nil)
	otherRouteReq.Header.Set("X-User-ID", "user-1")
	otherRouteResp, err := app.Test(otherRouteReq, -1)
	if err != nil {
		t.Fatalf("follow request failed: %v", err)
	}
	if otherRouteResp.StatusCode != http.StatusNoContent {
		t.Fatalf("follow request returned %d, want %d", otherRouteResp.StatusCode, http.StatusNoContent)
	}

	otherUserReq := httptest.NewRequest(http.MethodPost, "/api/chapters/123/comments", nil)
	otherUserReq.Header.Set("X-User-ID", "user-2")
	otherUserResp, err := app.Test(otherUserReq, -1)
	if err != nil {
		t.Fatalf("other user request failed: %v", err)
	}
	if otherUserResp.StatusCode != http.StatusNoContent {
		t.Fatalf("other user request returned %d, want %d", otherUserResp.StatusCode, http.StatusNoContent)
	}
}

func TestExpiredSessionIsRenewedInsteadOfBecomingAGuest(t *testing.T) {
	app := fiber.New()
	app.Get("/like", middleware.OptionalAuth("secret"), middleware.RenewSession(), func(c *fiber.Ctx) error {
		return c.SendStatus(http.StatusNoContent)
	})
	for cookie, want := range map[string]int{
		"":                                      http.StatusNoContent,    // a guest
		"refresh_token=x":                       http.StatusUnauthorized, // the access cookie ran out
		"access_token=expired; refresh_token=x": http.StatusUnauthorized,
	} {
		req := httptest.NewRequest(http.MethodGet, "/like", nil)
		if cookie != "" {
			req.Header.Set("Cookie", cookie)
		}
		resp, err := app.Test(req, -1)
		if err != nil {
			t.Fatal(err)
		}
		if resp.StatusCode != want {
			t.Errorf("cookies %q got %d, want %d", cookie, resp.StatusCode, want)
		}
	}
}

func TestSecurityHeadersAddsProductionDefaults(t *testing.T) {
	app := fiber.New()
	app.Use(securityHeaders())
	app.Get("/api/health", func(c *fiber.Ctx) error {
		return c.SendStatus(http.StatusNoContent)
	})

	req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	resp, err := app.Test(req, -1)
	if err != nil {
		t.Fatalf("health request failed: %v", err)
	}

	if got := resp.Header.Get("Content-Security-Policy"); got == "" {
		t.Fatal("missing Content-Security-Policy header")
	}
	if got := resp.Header.Get("Referrer-Policy"); got != "strict-origin-when-cross-origin" {
		t.Fatalf("Referrer-Policy = %q, want %q", got, "strict-origin-when-cross-origin")
	}
	if got := resp.Header.Get("X-Content-Type-Options"); got != "nosniff" {
		t.Fatalf("X-Content-Type-Options = %q, want %q", got, "nosniff")
	}
	if got := resp.Header.Get("X-Frame-Options"); got != "DENY" {
		t.Fatalf("X-Frame-Options = %q, want %q", got, "DENY")
	}
}
