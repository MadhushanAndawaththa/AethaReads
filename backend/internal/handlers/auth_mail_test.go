package handlers

import (
	"io"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"
)

// said is the answer to somebody with these cookies and this browser language.
func said(t *testing.T, app *fiber.App, cookies, browser string) string {
	t.Helper()
	req := httptest.NewRequest("GET", "/", nil)
	req.Header.Set("Cookie", cookies)
	req.Header.Set("Accept-Language", browser)
	res, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(res.Body)
	return string(body)
}

func TestReaderLanguage(t *testing.T) {
	for _, tc := range []struct{ cookies, account, browser, want string }{
		{"aetha_lang=si", "", "en-US,en;q=0.9", "si"},
		{"aetha_lang=en", "si", "ta", "en"},
		{"", "si", "en-US", "si"},
		{"", "", "ta-LK,ta;q=0.9", "ta"},
		{"", "", "si", "si"},
		{"aetha_lang=fr", "", "de-DE", "en"},
		{"", "", "", "en"},
	} {
		app := fiber.New()
		app.Get("/", func(c *fiber.Ctx) error { return c.SendString(readerLanguage(c, tc.account)) })
		if got := said(t, app, tc.cookies, tc.browser); got != tc.want {
			t.Errorf("cookies %q, account %q, browser %q: got %q, want %q", tc.cookies, tc.account, tc.browser, got, tc.want)
		}
	}
}

// A slip in one translation would send people a message without its link.
func TestEveryMailHasNamesAndLink(t *testing.T) {
	for kind, mails := range map[string]map[string]mailText{
		"verify": verifyMail, "reset": resetMail, "new address": newEmailMail, "old address": oldEmailMail,
	} {
		for _, language := range []string{"en", "si", "ta"} {
			subject, body := mails[language].fill("nimali_w", "https://aetha.lk/x?token=1", "කතා")
			if !strings.Contains(subject, "කතා") || !strings.Contains(body, "nimali_w") ||
				!strings.Contains(body, "\n\nhttps://aetha.lk/x?token=1\n\n") || strings.Contains(subject+body, "%") {
				t.Errorf("%s mail in %q is wrong: %q\n%s", kind, language, subject, body)
			}
		}
	}
}
