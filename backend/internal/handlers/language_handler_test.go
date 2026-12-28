package handlers

import (
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"aetha-backend/internal/config"
	"aetha-backend/internal/models"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
)

// cookiesSet lists the cookies of an answer. "name=" stands for one that is deleted.
func cookiesSet(t *testing.T, app *fiber.App, method, body, cookie string) (int, []string) {
	t.Helper()
	req := httptest.NewRequest(method, "/", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Cookie", cookie)
	res, err := app.Test(req, 5000)
	if err != nil {
		t.Fatal(err)
	}
	set := []string{}
	for _, c := range res.Cookies() {
		if kept := c.Expires.After(time.Now()); kept != (c.Value != "") || c.Path != "/" || c.HttpOnly || !c.Secure {
			t.Errorf("wrong cookie: %+v", c)
		}
		set = append(set, c.Name+"="+c.Value)
	}
	slices.Sort(set)
	return res.StatusCode, set
}

func TestChooseLanguage(t *testing.T) {
	// Nobody listens there: a choice counts for the reader even if it cannot be counted.
	db, err := sqlx.Open("postgres", "postgres://127.0.0.1:1/none?sslmode=disable&connect_timeout=1")
	if err != nil {
		t.Fatal(err)
	}
	app := fiber.New()
	app.Put("/", NewLanguageHandler(repository.NewUserRepository(db), repository.NewUsageRepository(db), true).Choose)

	for _, tc := range []struct {
		body   string
		status int
		set    []string
	}{
		{`{"language":"si"}`, 200, []string{"aetha_lang=si"}},
		{`{"stories":"all"}`, 200, []string{"aetha_stories=all"}},
		{`{"language":"ta","stories":"en"}`, 200, []string{"aetha_lang=ta", "aetha_stories=en"}},
		{`{"language":"all"}`, 400, nil}, // the menus are in one language
		{`{"language":"fr"}`, 400, nil},
		{`{"language":"si","stories":"bilingual"}`, 400, nil},
		{`{}`, 400, nil},
		{`si`, 400, nil},
	} {
		if status, set := cookiesSet(t, app, "PUT", tc.body, ""); status != tc.status || !slices.Equal(set, tc.set) {
			t.Errorf("%s: %d %v, want %d %v", tc.body, status, set, tc.status, tc.set)
		}
	}
}

func TestSignInBringsTheLanguageOfTheAccount(t *testing.T) {
	h := &AuthHandler{cfg: &config.AuthConfig{CookieSecure: true}}
	for _, tc := range []struct {
		site, stories, here string
		set                 []string
	}{
		{"si", "en", "", []string{"aetha_lang=si", "aetha_stories=en"}},
		// Stories follow the site on the account, so what this device had chosen goes.
		{"si", "", "aetha_lang=en; aetha_stories=ta", []string{"aetha_lang=si", "aetha_stories="}},
		{"", "si", "aetha_lang=en", []string{"aetha_stories=si"}},
		{"", "", "", []string{}},
		{"", "", "aetha_lang=xx; aetha_stories=<b>", []string{}},
	} {
		app := fiber.New()
		app.Get("/", func(c *fiber.Ctx) error {
			h.shareLanguage(c, &models.User{Language: tc.site, StoryLanguage: tc.stories})
			return nil
		})
		if _, set := cookiesSet(t, app, "GET", "", tc.here); !slices.Equal(set, tc.set) {
			t.Errorf("account %q/%q, device %q: %v, want %v", tc.site, tc.stories, tc.here, set, tc.set)
		}
	}
}

// The site has the same rule and the same cases (i18n.test.ts).
func TestStoriesFirst(t *testing.T) {
	for _, tc := range []struct{ cookies, browser, want string }{
		{"", "en-US,en;q=0.9", ""},
		{"", "", ""},
		{"", "si-LK", "si"},
		{"aetha_lang=en", "si-LK", "en"},
		{"aetha_lang=si", "en-US", "si"},
		{"aetha_lang=si; aetha_stories=en", "", "en"},
		{"aetha_lang=si; aetha_stories=all", "", ""},
		{"aetha_lang=fr; aetha_stories=fr", "", ""},
	} {
		app := fiber.New()
		app.Get("/", func(c *fiber.Ctx) error { return c.SendString(storiesFirst(c)) })
		if got := said(t, app, tc.cookies, tc.browser); got != tc.want {
			t.Errorf("cookies %q, browser %q: got %q, want %q", tc.cookies, tc.browser, got, tc.want)
		}
	}
}
