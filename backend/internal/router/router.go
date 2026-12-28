package router

import (
	"fmt"
	"net"
	"strings"
	"time"

	"aetha-backend/internal/config"
	"aetha-backend/internal/handlers"
	"aetha-backend/internal/middleware"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/compress"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/gofiber/fiber/v2/middleware/limiter"
	"github.com/gofiber/fiber/v2/middleware/logger"
	"github.com/gofiber/fiber/v2/middleware/recover"
)

type Handlers struct {
	Novel     *handlers.NovelHandler
	Auth      *handlers.AuthHandler
	Author    *handlers.AuthorHandler
	Community *handlers.CommunityHandler
	Admin     *handlers.AdminHandler
	Health    *handlers.HealthHandler
	Challenge *handlers.ChallengeHandler
	Library   *handlers.LibraryHandler
	Feedback  *handlers.FeedbackHandler
	Push      *handlers.PushHandler
	Usage     *handlers.UsageHandler
	Language  *handlers.LanguageHandler
}

func newScopedLimiter(scope string, max int, expiration time.Duration, keyFn func(*fiber.Ctx) string) fiber.Handler {
	return limiter.New(limiter.Config{
		Max:               max,
		Expiration:        expiration,
		LimiterMiddleware: limiter.SlidingWindow{},
		KeyGenerator:      keyFn,
		LimitReached: func(c *fiber.Ctx) error {
			return c.Status(429).JSON(fiber.Map{
				"error": fmt.Sprintf("Too many %s requests. Please slow down.", scope),
			})
		},
	})
}

func routeKey(c *fiber.Ctx, actor string) string {
	routePath := c.Path()
	if route := c.Route(); route != nil && route.Path != "" {
		routePath = route.Path
	}
	return fmt.Sprintf("%s:%s:%s", c.Method(), routePath, actor)
}

func apiLimiter() fiber.Handler {
	return limiter.New(limiter.Config{
		Max:               600,
		Expiration:        time.Minute,
		LimiterMiddleware: limiter.SlidingWindow{},
		Next:              isInternalRequest,
		KeyGenerator:      func(c *fiber.Ctx) string { return "ip:" + c.IP() },
		LimitReached: func(c *fiber.Ctx) error {
			return c.Status(429).JSON(fiber.Map{"error": "Too many requests. Please slow down."})
		},
	})
}

// isInternalRequest recognises the Next.js server rendering a page: it calls from
// the private network without the forwarding header every proxied visitor carries.
// Limiting it would put all readers of the site into one bucket.
func isInternalRequest(c *fiber.Ctx) bool {
	ip := net.ParseIP(c.Context().RemoteIP().String())
	return c.Get(fiber.HeaderXForwardedFor) == "" && ip != nil && (ip.IsPrivate() || ip.IsLoopback())
}

func authWriteLimiter() fiber.Handler {
	// Generous on purpose: whole schools and mobile networks share one address.
	// Password guessing is stopped separately, per account (see bruteforce.go).
	return newScopedLimiter("auth", 30, 5*time.Minute, func(c *fiber.Ctx) string {
		return routeKey(c, "ip:"+c.IP())
	})
}

func refreshLimiter() fiber.Handler {
	return newScopedLimiter("session", 300, 5*time.Minute, func(c *fiber.Ctx) string {
		return routeKey(c, "ip:"+c.IP())
	})
}

func communityWriteLimiter() fiber.Handler {
	return newScopedLimiter("community", 20, time.Minute, func(c *fiber.Ctx) string {
		actor := middleware.GetUserID(c)
		if actor == "" {
			actor = "ip:" + c.IP()
		} else {
			actor = "user:" + actor
		}
		return routeKey(c, actor)
	})
}

func progressWriteLimiter() fiber.Handler {
	return newScopedLimiter("progress", 120, time.Minute, func(c *fiber.Ctx) string {
		actor := middleware.GetUserID(c)
		if actor == "" {
			actor = "ip:" + c.IP()
		} else {
			actor = "user:" + actor
		}
		return routeKey(c, actor)
	})
}

// writerLimiter bounds what one account can add, so that a flood stays small enough to
// clean up. The numbers are far above what a person writes, and enough for a poet who
// brings a whole notebook in one day. Refused requests do not count.
func writerLimiter(scope string, max int, expiration time.Duration) fiber.Handler {
	return limiter.New(limiter.Config{
		Max:                max,
		Expiration:         expiration,
		LimiterMiddleware:  limiter.SlidingWindow{},
		SkipFailedRequests: true,
		KeyGenerator:       func(c *fiber.Ctx) string { return "user:" + middleware.GetUserID(c) },
		LimitReached: func(c *fiber.Ctx) error {
			return c.Status(429).JSON(fiber.Map{"error": fmt.Sprintf("You have added many %s in a short time. Please go on later.", scope)})
		},
	})
}

// A chapter of the greatest length takes about 600 KB in Sinhala.
const maxJSONBody = 2 << 20

// acceptedBodies refuses bodies that the site never sends. The server unpacks compressed
// ones without a limit, so 200 KB could fill 200 MB of memory. And a form on another page
// can send every type except JSON to this site without asking the browser first.
func acceptedBodies(c *fiber.Ctx) error {
	kind, _, _ := strings.Cut(strings.ToLower(c.Get(fiber.HeaderContentType)), ";")
	kind = strings.TrimSpace(kind)
	switch {
	case c.Get(fiber.HeaderContentEncoding) != "":
		return c.Status(415).JSON(fiber.Map{"error": "Compressed requests are not supported"})
	case kind == fiber.MIMEMultipartForm && (c.Path() == "/api/author/covers" || c.Path() == "/api/user/avatar"):
	case len(c.Request().Body()) == 0:
	case kind != fiber.MIMEApplicationJSON:
		return c.Status(415).JSON(fiber.Map{"error": "Requests must be JSON"})
	case len(c.Request().Body()) > maxJSONBody:
		return c.Status(413).JSON(fiber.Map{"error": "This is too long. Please split it into parts."})
	}
	return c.Next()
}

func securityHeaders() fiber.Handler {
	return func(c *fiber.Ctx) error {
		c.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
		c.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		c.Set("X-Content-Type-Options", "nosniff")
		c.Set("X-Frame-Options", "DENY")
		return c.Next()
	}
}

func Setup(app *fiber.App, h *Handlers, userRepo *repository.UserRepository, cfg *config.Config) {
	jwtSecret := cfg.Auth.JWTSecret

	// Global middleware
	app.Use(recover.New())
	app.Use(logger.New(logger.Config{
		Format: "${time} | ${status} | ${latency} | ${method} ${path}\n",
	}))
	app.Use(cors.New(cors.Config{
		AllowOrigins:     cfg.Server.AllowedOrigins,
		AllowMethods:     "GET,POST,PUT,DELETE,OPTIONS",
		AllowHeaders:     "Origin,Content-Type,Accept,Authorization,X-CSRF-Token",
		AllowCredentials: true,
	}))
	app.Use(compress.New(compress.Config{
		Level: compress.LevelBestSpeed,
	}))
	app.Use(securityHeaders())

	// Uploaded pictures. File names are random and never reused, so browsers may keep
	// them. The server forgets them quickly, or a removed photo could still be opened.
	// They come before the limit below: one page can show thirty covers, and a school
	// that shares an address would soon see none.
	app.Static("/uploads", cfg.UploadDir, fiber.Static{MaxAge: 31536000, CacheDuration: time.Second})

	app.Use(apiLimiter())
	app.Use(acceptedBodies)

	authRequired := middleware.RequireAuth(jwtSecret)
	activeUser := middleware.RequireActiveUser(userRepo)
	verifiedEmail := middleware.RequireVerifiedEmail(userRepo, cfg.Auth.RequireEmailVerification)
	optionalAuth := middleware.OptionalAuth(jwtSecret)

	csrf := middleware.RequireCSRF(jwtSecret)
	renewSession := middleware.RenewSession()

	// API routes
	api := app.Group("/api")
	{
		api.Get("/health", h.Health.Check)

		// ── Public novel/chapter routes ────────────────
		api.Get("/novels", h.Novel.GetNovels)
		api.Get("/novels/:slug", h.Novel.GetNovelBySlug)
		api.Get("/novels/:slug/similar", h.Novel.GetSimilar)
		api.Get("/novels/:slug/chapters/:number", h.Novel.GetChapter)
		api.Post("/novels/:slug/chapters/:number/view", optionalAuth, h.Novel.RecordView)
		api.Get("/updates", h.Novel.GetUpdates)
		api.Get("/rankings", h.Novel.GetRankings)
		api.Get("/challenges", h.Challenge.List)
		api.Get("/challenges/:slug", h.Challenge.Get)
		api.Get("/config", h.Auth.GetConfig)
		api.Get("/search", h.Novel.Search)
		api.Get("/genres", h.Novel.GetGenres)
		api.Get("/content-warnings", h.Novel.GetContentWarnings)
		api.Get("/lists/:id", optionalAuth, renewSession, h.Library.GetList)
		api.Post("/use/:feature", progressWriteLimiter(), h.Usage.Count)
		api.Put("/language", optionalAuth, renewSession, csrf, progressWriteLimiter(), h.Language.Choose)

		// Hearts: most readers have no account, so none is needed.
		api.Get("/chapters/:id/like", optionalAuth, renewSession, h.Feedback.GetLike)
		api.Post("/chapters/:id/like", optionalAuth, renewSession, csrf, progressWriteLimiter(), h.Feedback.SetLike(true))
		api.Delete("/chapters/:id/like", optionalAuth, renewSession, csrf, progressWriteLimiter(), h.Feedback.SetLike(false))

		// Notices on the phone
		api.Get("/push/key", h.Push.Key)
		api.Post("/push/off", communityWriteLimiter(), h.Push.Unsubscribe)

		// Must come before the "/user" group: its sign-in check matches by prefix,
		// so it would also guard "/users/...".
		api.Get("/users/:username", h.Author.GetUserProfile)
		api.Post("/users/:username/follow", authRequired, activeUser, verifiedEmail, csrf, communityWriteLimiter(), h.Community.SetFollowAuthor(true))
		api.Delete("/users/:username/follow", authRequired, activeUser, verifiedEmail, csrf, communityWriteLimiter(), h.Community.SetFollowAuthor(false))
		api.Get("/users/:username/following", authRequired, h.Community.CheckFollowingAuthor)

		// ── Auth routes ────────────────
		auth := api.Group("/auth")
		auth.Post("/register", authWriteLimiter(), h.Auth.Register)
		auth.Post("/login", authWriteLimiter(), h.Auth.Login)
		auth.Get("/google", h.Auth.GoogleRedirect)
		auth.Get("/google/callback", h.Auth.GoogleCallback)
		auth.Post("/refresh", refreshLimiter(), h.Auth.Refresh)
		auth.Post("/logout", authRequired, csrf, communityWriteLimiter(), h.Auth.Logout)
		auth.Get("/me", authRequired, h.Auth.GetMe)
		auth.Post("/forgot-password", authWriteLimiter(), h.Auth.ForgotPassword)
		auth.Post("/reset-password", authWriteLimiter(), h.Auth.ResetPassword)
		auth.Post("/verify-email", authWriteLimiter(), h.Auth.VerifyEmail)
		auth.Post("/resend-verification", authWriteLimiter(), authRequired, csrf, activeUser, h.Auth.ResendVerification)

		// ── Author routes (auth required) ────────────────
		author := api.Group("/author", authRequired, activeUser)

		// Become author — any authenticated user
		author.Post("/become", csrf, h.Author.BecomeAuthor)

		pictureLimiter := writerLimiter("pictures", 30, time.Hour)
		authorProtected := author.Group("", middleware.RequireRole("author", "admin"), csrf)
		authorProtected.Get("/novels", h.Author.GetMyNovels)
		authorProtected.Post("/covers/validate", h.Author.ValidateCover)
		authorProtected.Post("/covers", communityWriteLimiter(), pictureLimiter, h.Author.UploadCover)
		authorProtected.Post("/challenges/:slug/enter", communityWriteLimiter(), h.Challenge.Enter)
		authorProtected.Post("/preview", communityWriteLimiter(), h.Author.PreviewChapter)
		authorProtected.Get("/novels/:id", h.Author.GetMyNovel)
		authorProtected.Post("/novels", writerLimiter("stories", 50, 24*time.Hour), h.Author.CreateNovel)
		authorProtected.Put("/novels/:id", h.Author.UpdateNovel)
		authorProtected.Delete("/novels/:id", h.Author.DeleteNovel)
		authorProtected.Get("/novels/:id/stats", h.Author.GetNovelStats)
		authorProtected.Get("/novels/:id/export", communityWriteLimiter(), h.Author.ExportNovel)
		authorProtected.Get("/novels/:id/corrections", h.Feedback.GetCorrections)
		authorProtected.Put("/corrections/:id", h.Feedback.ResolveCorrection)
		authorProtected.Get("/novels/:id/chapters", h.Author.GetMyChapters)
		authorProtected.Post("/novels/:id/chapters", writerLimiter("chapters", 60, time.Hour), h.Author.CreateChapter)
		authorProtected.Post("/novels/:id/chapters/bulk", h.Author.BulkChapterAction)
		authorProtected.Get("/chapters/:id", h.Author.GetChapterForEdit)
		authorProtected.Put("/chapters/:id", progressWriteLimiter(), h.Author.UpdateChapter)
		authorProtected.Delete("/chapters/:id", h.Author.DeleteChapter)
		authorProtected.Get("/stats", h.Author.GetStats)

		// ── Community routes ────────────────
		// Comments (public read, auth write)
		api.Get("/chapters/:id/comments", h.Community.GetComments)
		api.Post("/chapters/:id/comments", authRequired, activeUser, verifiedEmail, csrf, communityWriteLimiter(), h.Community.CreateComment)
		api.Delete("/comments/:id", authRequired, activeUser, verifiedEmail, csrf, communityWriteLimiter(), h.Community.DeleteComment)

		// Corrections go to the writer only
		api.Post("/chapters/:id/corrections", authRequired, activeUser, verifiedEmail, csrf, communityWriteLimiter(), h.Feedback.CreateCorrection)

		// Reviews (public read, auth write)
		api.Get("/novels/:slug/reviews", h.Community.GetReviews)
		api.Get("/novels/:slug/reviews/mine", authRequired, h.Community.GetMyReview)
		api.Post("/novels/:slug/reviews", authRequired, activeUser, verifiedEmail, csrf, communityWriteLimiter(), h.Community.SaveReview)
		api.Delete("/novels/:slug/reviews/mine", authRequired, activeUser, csrf, communityWriteLimiter(), h.Community.DeleteMyReview)
		api.Post("/reviews/:id/vote", authRequired, activeUser, verifiedEmail, csrf, communityWriteLimiter(), h.Community.VoteReview)

		// Follows
		api.Post("/novels/:slug/follow", authRequired, activeUser, verifiedEmail, csrf, communityWriteLimiter(), h.Community.FollowNovel)
		api.Delete("/novels/:slug/follow", authRequired, activeUser, verifiedEmail, csrf, communityWriteLimiter(), h.Community.UnfollowNovel)
		api.Get("/novels/:slug/following", authRequired, activeUser, h.Community.CheckFollowing)
		api.Post("/reports", authRequired, activeUser, verifiedEmail, csrf, communityWriteLimiter(), h.Community.CreateReport)

		// Reading progress
		api.Put("/novels/:slug/progress", authRequired, activeUser, csrf, progressWriteLimiter(), h.Community.UpdateProgress)
		api.Get("/novels/:slug/progress", authRequired, activeUser, h.Community.GetProgress)
		api.Delete("/novels/:slug/progress", authRequired, activeUser, csrf, progressWriteLimiter(), h.Community.ForgetProgress)

		// ── User routes (auth required) ────────────────
		user := api.Group("/user", authRequired)
		user.Get("/follows", h.Community.GetFollowedNovels)
		user.Get("/authors", h.Community.GetFollowedAuthors)
		user.Get("/lists", h.Library.GetMyLists)
		user.Post("/lists", activeUser, csrf, communityWriteLimiter(), h.Library.CreateList)
		user.Put("/lists/:id", activeUser, verifiedEmail, csrf, communityWriteLimiter(), h.Library.UpdateList)
		user.Delete("/lists/:id", activeUser, csrf, communityWriteLimiter(), h.Library.DeleteList)
		user.Put("/lists/:id/novels/:slug", activeUser, csrf, progressWriteLimiter(), h.Library.SetSaved(true))
		user.Delete("/lists/:id/novels/:slug", activeUser, csrf, progressWriteLimiter(), h.Library.SetSaved(false))
		user.Post("/push", activeUser, csrf, communityWriteLimiter(), h.Push.Subscribe)
		user.Get("/notifications", h.Community.GetNotifications)
		user.Post("/notifications/read", activeUser, csrf, communityWriteLimiter(), h.Community.MarkNotificationsRead)
		user.Get("/progress", h.Community.GetAllProgress)
		user.Post("/progress/import", activeUser, csrf, communityWriteLimiter(), h.Community.ImportProgress)
		user.Get("/streak", h.Community.GetStreak)
		user.Get("/profile", h.Author.GetMyProfile)
		user.Put("/profile", activeUser, csrf, communityWriteLimiter(), h.Author.UpdateMyProfile)
		user.Post("/avatar", activeUser, csrf, communityWriteLimiter(), pictureLimiter, h.Author.UploadAvatar)
		user.Delete("/avatar", activeUser, csrf, communityWriteLimiter(), h.Author.DeleteAvatar)
		user.Post("/email", activeUser, csrf, authWriteLimiter(), h.Auth.ChangeEmail)
		user.Post("/password", activeUser, csrf, authWriteLimiter(), h.Auth.ChangePassword)
		user.Post("/delete", activeUser, csrf, authWriteLimiter(), h.Auth.DeleteAccount)

		admin := api.Group("/admin", authRequired, activeUser, middleware.RequireAdmin(), csrf)
		admin.Get("/novels", h.Admin.ListNovels)
		admin.Put("/novels/:id/hidden", h.Admin.SetNovelHidden)
		admin.Put("/novels/:id/featured", h.Admin.SetNovelFeatured)
		admin.Post("/challenges", h.Admin.CreateChallenge)
		admin.Delete("/challenges/:id", h.Admin.DeleteChallenge)
		admin.Put("/challenges/:id/winners", h.Admin.SetWinners)
		admin.Get("/usage", h.Usage.Report)
		admin.Get("/users", h.Admin.ListUsers)
		admin.Get("/reports", h.Admin.GetReports)
		admin.Put("/reports/:id", h.Admin.UpdateReport)
		admin.Get("/audit-logs", h.Admin.GetAuditLogs)
		admin.Get("/users/:id", h.Admin.GetUser)
		admin.Put("/users/:id/suspend", h.Admin.SuspendUser)
		admin.Delete("/users/:id/suspend", h.Admin.UnsuspendUser)
	}
}
