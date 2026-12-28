package handlers

import (
	"log"
	"slices"
	"time"

	"aetha-backend/internal/middleware"
	"aetha-backend/internal/models"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/utils"
)

// languages are those of the site, in the order in which it offers them.
var languages = []string{"si", "en", "ta"}

const allLanguages = "all"

// What somebody prefers is kept in two cookies, because the frontend makes its pages on the
// server, and with the account, so that it counts on the next device too. The server sets
// the cookies, not a script in the page: Safari has deleted those of scripts after a week.
const (
	siteCookie    = "aetha_lang"
	storiesCookie = "aetha_stories"
)

// languageChoice is what somebody prefers. "" stands for "never chosen".
type languageChoice struct {
	Site    string `json:"language"`
	Stories string `json:"stories"` // in lists: one language, or "all"
}

func isLanguage(value string) bool { return slices.Contains(languages, value) }

func isStoryLanguage(value string) bool { return value == allLanguages || isLanguage(value) }

// chosenHere is what somebody has chosen on this device.
func chosenHere(c *fiber.Ctx) languageChoice {
	here := languageChoice{Site: utils.CopyString(c.Cookies(siteCookie)), Stories: utils.CopyString(c.Cookies(storiesCookie))}
	if !isLanguage(here.Site) {
		here.Site = ""
	}
	if !isStoryLanguage(here.Stories) {
		here.Stories = ""
	}
	return here
}

func setLanguageCookie(c *fiber.Ctx, name, value string, secure bool) {
	expires := time.Now().AddDate(1, 0, 0)
	if value == "" {
		expires = time.Now().Add(-time.Hour)
	}
	c.Cookie(&fiber.Cookie{Name: name, Value: value, Path: "/", Expires: expires, Secure: secure, SameSite: "Lax"})
}

// listLanguage is the language a list was asked for, or "" for all of them.
func listLanguage(c *fiber.Ctx) string {
	if language := c.Query("language"); language != allLanguages {
		return utils.CopyString(language)
	}
	return ""
}

// storiesFirst is the language whose stories this reader wants to see before the others, or
// "". The frontend has the same rule for its lists (storyDefault in i18n.ts).
func storiesFirst(c *fiber.Ctx) string {
	here := chosenHere(c)
	if here.Stories == allLanguages {
		return ""
	}
	if here.Stories != "" {
		return here.Stories
	}
	if language := readerLanguage(c, ""); here.Site != "" || language != "en" {
		return language
	}
	return "" // English is only what is left when a browser says nothing we know
}

type LanguageHandler struct {
	users  *repository.UserRepository
	usage  *repository.UsageRepository
	secure bool
}

func NewLanguageHandler(users *repository.UserRepository, usage *repository.UsageRepository, secureCookies bool) *LanguageHandler {
	return &LanguageHandler{users: users, usage: usage, secure: secureCookies}
}

// PUT /api/language — remember the language somebody prefers, with or without an account
func (h *LanguageHandler) Choose(c *fiber.Ctx) error {
	var choice languageChoice
	err := c.BodyParser(&choice)
	if err != nil || choice == (languageChoice{}) || choice.Site != "" && !isLanguage(choice.Site) || choice.Stories != "" && !isStoryLanguage(choice.Stories) {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Unknown language"})
	}
	if userID := middleware.GetUserID(c); userID != "" {
		if err := h.users.SetLanguage(c.Context(), userID, choice.Site, choice.Stories); err != nil {
			return middleware.AccountError(c, err)
		}
	}
	if choice.Site != "" {
		setLanguageCookie(c, siteCookie, choice.Site, h.secure)
		h.count(c, "language_"+choice.Site)
	}
	if choice.Stories != "" {
		setLanguageCookie(c, storiesCookie, choice.Stories, h.secure)
		h.count(c, "story_language")
	}
	return c.JSON(fiber.Map{"message": "Saved"})
}

func (h *LanguageHandler) count(c *fiber.Ctx, feature string) {
	if err := h.usage.Count(c.Context(), feature); err != nil {
		log.Printf("count use error: %v", err)
	}
}

// shareLanguage runs when somebody signs in. What the account prefers counts on this device
// too, and an account that has no preference yet learns it from the device.
func (h *AuthHandler) shareLanguage(c *fiber.Ctx, user *models.User) {
	if user.Language != "" || user.StoryLanguage != "" {
		if user.Language != "" {
			setLanguageCookie(c, siteCookie, user.Language, h.cfg.CookieSecure)
		}
		setLanguageCookie(c, storiesCookie, user.StoryLanguage, h.cfg.CookieSecure)
		return
	}
	here := chosenHere(c)
	if here == (languageChoice{}) {
		return
	}
	if err := h.userRepo.SetLanguage(c.Context(), user.ID, here.Site, here.Stories); err != nil {
		log.Printf("save language error: %v", err)
		return
	}
	user.Language, user.StoryLanguage = here.Site, here.Stories
}
