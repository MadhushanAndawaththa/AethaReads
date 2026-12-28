package handlers

import (
	"context"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	_ "image/png" // register decoder
	"io"
	"log"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"

	"aetha-backend/internal/middleware"
	"aetha-backend/internal/models"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp" // register decoder
)

const (
	maxPictureBytes  = 5 << 20
	maxPicturePixels = 16_000_000 // the site makes pictures smaller before it sends them
	coverWidth       = 600
	coverHeight      = 800
	avatarSize       = 256
	avatarPath       = "/uploads/avatars/"
)

// processPicture decodes an uploaded picture and returns it in the wanted size.
// Decoding and re-encoding drops everything that is not pixels: metadata (including
// the GPS position phones add) and anything hidden in the file.
func processPicture(r io.ReadSeeker, width, height int) (image.Image, error) {
	cfg, _, err := image.DecodeConfig(r)
	if err != nil {
		return nil, fmt.Errorf("upload a JPG, PNG or WebP picture")
	}
	// Checked before decoding: a tiny file can claim to be an enormous picture.
	if cfg.Width < width/3 || cfg.Height < width/3 {
		return nil, fmt.Errorf("this picture is too small; use at least %d x %d pixels", width, height)
	}
	if cfg.Width*cfg.Height > maxPicturePixels {
		return nil, fmt.Errorf("this picture has too many pixels; use 16 megapixels or less")
	}
	if _, err := r.Seek(0, io.SeekStart); err != nil {
		return nil, err
	}
	src, _, err := image.Decode(r)
	if err != nil {
		return nil, fmt.Errorf("this picture could not be read")
	}

	// Keep the middle of the picture in the wanted shape, then scale it.
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w*height > h*width {
		w = h * width / height
	} else {
		h = w * height / width
	}
	x0, y0 := b.Min.X+(b.Dx()-w)/2, b.Min.Y+(b.Dy()-h)/2

	dst := image.NewRGBA(image.Rect(0, 0, width, height))
	draw.Draw(dst, dst.Bounds(), image.NewUniform(color.White), image.Point{}, draw.Src)
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, image.Rect(x0, y0, x0+w, y0+h), draw.Over, nil)
	return dst, nil
}

// savePicture stores the picture a form sent, under a new random name. When it
// returns no name, it has already answered the request.
func (h *AuthorHandler) savePicture(c *fiber.Ctx, field, folder string, width, height int) (string, error) {
	header, err := c.FormFile(field)
	if err != nil {
		return "", c.Status(400).JSON(models.ErrorResponse{Error: "Choose a picture to upload"})
	}
	if header.Size > maxPictureBytes {
		return "", c.Status(413).JSON(models.ErrorResponse{Error: "Pictures can be at most 5 MB"})
	}
	file, err := header.Open()
	if err != nil {
		return "", c.Status(400).JSON(models.ErrorResponse{Error: "This picture could not be read"})
	}
	defer file.Close()

	if !startHeavyTask() {
		return "", busy(c)
	}
	picture, err := processPicture(file, width, height)
	endHeavyTask()
	if err != nil {
		return "", c.Status(400).JSON(models.ErrorResponse{Error: err.Error()})
	}
	name := uuid.NewString() + ".jpg"
	if err := writeJPEG(filepath.Join(h.uploadDir, folder), name, picture); err != nil {
		log.Printf("save picture error: %v", err)
		return "", c.Status(500).JSON(models.ErrorResponse{Error: "Failed to save the picture"})
	}
	return name, nil
}

// POST /api/author/covers — multipart upload, field "cover"
func (h *AuthorHandler) UploadCover(c *fiber.Ctx) error {
	name, err := h.savePicture(c, "cover", "covers", coverWidth, coverHeight)
	if name == "" {
		return err
	}
	return c.Status(201).JSON(models.ValidateCoverResponse{
		CoverURL: "/uploads/covers/" + name, Provider: coverProviderLabel(""), IsLocal: true,
	})
}

// POST /api/user/avatar — multipart upload, field "photo"
func (h *AuthorHandler) UploadAvatar(c *fiber.Ctx) error {
	name, err := h.savePicture(c, "photo", "avatars", avatarSize, avatarSize)
	if name == "" {
		return err
	}
	return h.setAvatar(c, avatarPath+name)
}

// DELETE /api/user/avatar
func (h *AuthorHandler) DeleteAvatar(c *fiber.Ctx) error { return h.setAvatar(c, "") }

// setAvatar changes the profile picture. The old file goes too: a photo somebody
// replaced should not stay reachable.
func (h *AuthorHandler) setAvatar(c *fiber.Ctx, avatarURL string) error {
	userID := middleware.GetUserID(c)
	previous, err := h.userRepo.SetAvatar(c.Context(), userID, avatarURL)
	if err != nil {
		log.Printf("set avatar error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to save the picture"})
	}
	h.removeAvatar(previous)
	h.forgetWriter(c.Context(), userID)
	return c.JSON(fiber.Map{"avatar_url": avatarURL})
}

func (h *AuthorHandler) removeAvatar(avatarURL string) {
	if !strings.HasPrefix(avatarURL, avatarPath) {
		return // none, or the picture of a Google account, which is not stored here
	}
	if err := os.Remove(filepath.Join(h.uploadDir, "avatars", filepath.Base(avatarURL))); err != nil {
		log.Printf("remove old avatar: %v", err)
	}
}

// A cover is stored as soon as it is chosen, and the story may be saved much later.
const unusedCoverAge = 48 * time.Hour

// RemoveUnusedCovers deletes covers no story refers to: the writer chose another picture,
// deleted the story or never saved it. When no story has an uploaded cover, it does
// nothing: then the database is more likely empty by mistake, such as before a restore.
func (h *AuthorHandler) RemoveUnusedCovers(ctx context.Context) (int, error) {
	covers, err := h.novelRepo.GetUploadedCovers(ctx)
	if err != nil || len(covers) == 0 {
		return 0, err
	}
	used := map[string]bool{}
	for _, cover := range covers {
		used[path.Base(cover)] = true
	}
	dir := filepath.Join(h.uploadDir, "covers")
	files, err := os.ReadDir(dir)
	if err != nil {
		return 0, err
	}
	removed := 0
	for _, file := range files {
		info, err := file.Info()
		if err != nil || !info.Mode().IsRegular() || used[file.Name()] || time.Since(info.ModTime()) < unusedCoverAge {
			continue
		}
		if err := os.Remove(filepath.Join(dir, file.Name())); err != nil {
			return removed, err
		}
		removed++
	}
	return removed, nil
}

func writeJPEG(dir, name string, picture image.Image) error {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	out, err := os.Create(filepath.Join(dir, name))
	if err != nil {
		return err
	}
	if err := jpeg.Encode(out, picture, &jpeg.Options{Quality: 82}); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}
