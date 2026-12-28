package router

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"
)

func TestOnlyBodiesTheSiteSendsAreAccepted(t *testing.T) {
	app := fiber.New()
	app.Use(acceptedBodies)
	app.All("/*", func(c *fiber.Ctx) error { return c.SendStatus(http.StatusNoContent) })

	for _, tc := range []struct {
		name, path, kind, encoding, body string
		want                             int
	}{
		{"no body", "/api/use/listen", "", "", "", http.StatusNoContent},
		{"JSON", "/api/auth/login", "application/json", "", "{}", http.StatusNoContent},
		{"JSON with a charset", "/api/auth/login", "application/json; charset=utf-8", "", "{}", http.StatusNoContent},
		{"a form on another page", "/api/auth/login", "application/x-www-form-urlencoded", "", "email=a&password=b", http.StatusUnsupportedMediaType},
		{"JSON sent by a form as plain text", "/api/auth/login", "text/plain", "", `{"email":"a"}`, http.StatusUnsupportedMediaType},
		{"no type", "/api/auth/login", "", "", "{}", http.StatusUnsupportedMediaType},
		{"compressed", "/api/auth/login", "application/json", "gzip", "x", http.StatusUnsupportedMediaType},
		{"a cover", "/api/author/covers", "multipart/form-data; boundary=x", "", "--x--", http.StatusNoContent},
		{"a compressed cover", "/api/author/covers", "multipart/form-data; boundary=x", "gzip", "--x--", http.StatusUnsupportedMediaType},
		{"a file in another place", "/api/auth/login", "multipart/form-data; boundary=x", "", "--x--", http.StatusUnsupportedMediaType},
		{"a huge text", "/api/author/preview", "application/json", "", strings.Repeat(" ", maxJSONBody+1), http.StatusRequestEntityTooLarge},
	} {
		req := httptest.NewRequest(http.MethodPost, tc.path, strings.NewReader(tc.body))
		req.Header.Set("Content-Type", tc.kind)
		if tc.encoding != "" {
			req.Header.Set("Content-Encoding", tc.encoding)
		}
		resp, err := app.Test(req, -1)
		if err != nil {
			t.Fatalf("%s: %v", tc.name, err)
		}
		if resp.StatusCode != tc.want {
			t.Errorf("%s got %d, want %d", tc.name, resp.StatusCode, tc.want)
		}
	}
}
