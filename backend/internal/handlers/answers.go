package handlers

import (
	"errors"
	"log"

	"aetha-backend/internal/models"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
)

// busy answers when the server itself could not do its part. The site then asks people to
// try again, and a writer's text is kept until it has arrived.
func busy(c *fiber.Ctx) error {
	return c.Status(503).JSON(models.ErrorResponse{Error: "The site is busy. Please try again in a minute."})
}

// missing answers when something could not be found, or is not for this person (then err is
// nil). Only a clear "no" from the database is a 404, because search engines forget the
// page then.
func missing(c *fiber.Ctx, err error, what string) error {
	var reason repository.Refusal
	if err == nil || repository.IsNotFound(err) || errors.As(err, &reason) {
		return c.Status(404).JSON(models.ErrorResponse{Error: what + " not found"})
	}
	log.Printf("%s could not be loaded: %v", what, err)
	return busy(c)
}

// refusalCodes are for reasons that people meet often, so that the site can say them in the
// language of the reader. See errors.ts.
var refusalCodes = map[repository.Refusal]string{
	repository.EntryAdult:    "entry_adult",
	repository.EntryLanguage: "entry_language",
	repository.EntryClosed:   "entry_closed",
}

// refused passes on why a request was turned down. A fault of the server has no reason
// that would help anybody, so it goes to the log.
func refused(c *fiber.Ctx, err error) error {
	var reason repository.Refusal
	if !errors.As(err, &reason) {
		log.Printf("%s %s failed: %v", c.Method(), c.Path(), err)
		return busy(c)
	}
	status := 400
	if errors.Is(err, repository.ErrChapterChanged) {
		status = 409
	}
	return c.Status(status).JSON(models.ErrorResponse{Error: reason.Error(), Code: refusalCodes[reason]})
}
