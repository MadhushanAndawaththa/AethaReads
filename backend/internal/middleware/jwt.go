package middleware

import (
	"database/sql"
	"errors"
	"log"
	"strings"
	"time"

	"aetha-backend/internal/config"
	"aetha-backend/internal/models"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
)

type Claims struct {
	UserID string `json:"uid"`
	Role   string `json:"role"`
	jwt.RegisteredClaims
}

// GenerateAccessToken creates a short-lived JWT access token.
func GenerateAccessToken(user *models.User, cfg *config.AuthConfig) (string, error) {
	claims := Claims{
		UserID: user.ID,
		Role:   user.Role,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(cfg.AccessTokenExpiry)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
			Subject:   user.ID,
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(cfg.JWTSecret))
}

// ParseToken validates a JWT and returns the claims.
func ParseToken(tokenStr string, secret string) (*Claims, error) {
	token, err := jwt.ParseWithClaims(tokenStr, &Claims{}, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fiber.ErrUnauthorized
		}
		return []byte(secret), nil
	})
	if err != nil {
		return nil, err
	}
	claims, ok := token.Claims.(*Claims)
	if !ok || !token.Valid {
		return nil, fiber.ErrUnauthorized
	}
	return claims, nil
}

// RequireAuth is Fiber middleware that validates the JWT from the cookie or header.
func RequireAuth(secret string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		tokenStr := c.Cookies("access_token")
		if tokenStr == "" {
			// Fallback: Authorization: Bearer <token>
			auth := c.Get("Authorization")
			if strings.HasPrefix(auth, "Bearer ") {
				tokenStr = auth[7:]
			}
		}
		if tokenStr == "" {
			return c.Status(401).JSON(models.ErrorResponse{Error: "Authentication required"})
		}

		claims, err := ParseToken(tokenStr, secret)
		if err != nil {
			return c.Status(401).JSON(models.ErrorResponse{Error: "Invalid or expired token"})
		}

		c.Locals("userID", claims.UserID)
		c.Locals("userRole", claims.Role)
		return c.Next()
	}
}

// OptionalAuth extracts user info if present but doesn't block.
func OptionalAuth(secret string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		tokenStr := c.Cookies("access_token")
		if tokenStr == "" {
			auth := c.Get("Authorization")
			if strings.HasPrefix(auth, "Bearer ") {
				tokenStr = auth[7:]
			}
		}
		if tokenStr != "" {
			claims, err := ParseToken(tokenStr, secret)
			if err == nil {
				c.Locals("userID", claims.UserID)
				c.Locals("userRole", claims.Role)
			}
		}
		return c.Next()
	}
}

// RenewSession follows OptionalAuth. It answers 401 to people whose access token has
// run out but who are still signed in, because the site then renews it and asks again.
// Otherwise somebody reading a long chapter would silently turn into a guest.
func RenewSession() fiber.Handler {
	return func(c *fiber.Ctx) error {
		if GetUserID(c) == "" && c.Cookies("refresh_token") != "" {
			return c.Status(401).JSON(models.ErrorResponse{Error: "Session expired"})
		}
		return c.Next()
	}
}

// RequireRole restricts access to users with a specific role.
func RequireRole(roles ...string) fiber.Handler {
	return func(c *fiber.Ctx) error {
		userRole, _ := c.Locals("userRole").(string)
		for _, r := range roles {
			if userRole == r {
				return c.Next()
			}
		}
		return c.Status(403).JSON(models.ErrorResponse{Error: "Insufficient permissions"})
	}
}

func RequireAdmin() fiber.Handler {
	return RequireRole("admin")
}

func RequireActiveUser(userRepo *repository.UserRepository) fiber.Handler {
	return func(c *fiber.Ctx) error {
		userID := GetUserID(c)
		if userID == "" {
			return c.Status(401).JSON(models.ErrorResponse{Error: "Authentication required"})
		}

		user, err := userRepo.GetByID(c.Context(), userID)
		if err != nil {
			return AccountError(c, err)
		}
		if user.SuspendedAt != nil {
			return SuspendedError(c, user)
		}
		// The database decides the role: a token issued before a change must not
		// keep (or lack) the old permissions until it expires.
		c.Locals("userRole", user.Role)
		return c.Next()
	}
}

func RequireVerifiedEmail(userRepo *repository.UserRepository, required bool) fiber.Handler {
	if !required {
		return func(c *fiber.Ctx) error { return c.Next() }
	}
	return func(c *fiber.Ctx) error {
		userID := GetUserID(c)
		if userID == "" {
			return c.Status(401).JSON(models.ErrorResponse{Error: "Authentication required"})
		}

		user, err := userRepo.GetByID(c.Context(), userID)
		if err != nil {
			return AccountError(c, err)
		}
		if user.EmailVerified {
			return c.Next()
		}
		return c.Status(403).JSON(models.ErrorResponse{Error: "Please confirm your email address first", Code: "confirm_email"})
	}
}

// SuspendedError tells a suspended person why: the error is the reason a moderator chose,
// and the site puts it into words.
func SuspendedError(c *fiber.Ctx, user *models.User) error {
	return c.Status(403).JSON(models.ErrorResponse{Error: user.SuspensionReason, Code: "suspended"})
}

// AccountError answers when an account or a session could not be read. On 401 the site
// forgets who is signed in, so that answer is only for an account that does not exist: a
// database that restarts must not sign everybody out.
func AccountError(c *fiber.Ctx, err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return c.Status(401).JSON(models.ErrorResponse{Error: "Please sign in again"})
	}
	log.Printf("reading an account failed: %v", err)
	return c.Status(503).JSON(models.ErrorResponse{Error: "The site is busy. Please try again in a minute."})
}

// GetUserID extracts the authenticated user ID from locals.
func GetUserID(c *fiber.Ctx) string {
	id, _ := c.Locals("userID").(string)
	return id
}
