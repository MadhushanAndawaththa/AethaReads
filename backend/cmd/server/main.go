package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"aetha-backend/internal/cache"
	"aetha-backend/internal/config"
	"aetha-backend/internal/database"
	"aetha-backend/internal/email"
	"aetha-backend/internal/handlers"
	"aetha-backend/internal/push"
	"aetha-backend/internal/repository"
	"aetha-backend/internal/router"

	"github.com/gofiber/fiber/v2"
)

func main() {
	cfg := config.Load()
	if err := cfg.Validate(); err != nil {
		log.Fatal(err)
	}

	db := database.Connect(cfg.DB)
	defer db.Close()
	database.RunMigrations(db)

	rdb := database.ConnectRedis(cfg.Redis)
	defer rdb.Close()

	userRepo := repository.NewUserRepository(db)
	novelRepo := repository.NewNovelRepository(db)
	chapterRepo := repository.NewChapterRepository(db)
	authorRepo := repository.NewAuthorRepository(db)
	communityRepo := repository.NewCommunityRepository(db)
	reportRepo := repository.NewReportRepository(db)
	auditRepo := repository.NewAuditRepository(db)
	challengeRepo := repository.NewChallengeRepository(db)
	libraryRepo := repository.NewLibraryRepository(db)
	feedbackRepo := repository.NewFeedbackRepository(db)
	pushRepo := repository.NewPushRepository(db)

	cacheService := cache.NewCacheService(rdb, cfg.Cache.ChapterTTL, cfg.Cache.NovelTTL, cfg.Cache.CatalogTTL)
	author := handlers.NewAuthorHandler(authorRepo, novelRepo, userRepo, feedbackRepo, libraryRepo, communityRepo, challengeRepo, cacheService, cfg.UploadDir, cfg.Auth.RequireEmailVerification)

	ctx := context.Background()
	if len(os.Args) > 1 {
		if err := runCommand(ctx, userRepo, author, os.Args[1:]); err != nil {
			log.Fatal(err)
		}
		return
	}

	if cfg.SeedDemo {
		database.SeedDemo(db)
	}
	if _, err := novelRepo.RefreshSearchKeys(ctx, ""); err != nil {
		log.Fatalf("refreshing the search keys failed: %v", err)
	}
	if converted, err := chapterRepo.RenderPending(ctx); err != nil {
		log.Fatalf("rendering stored chapters failed: %v", err)
	} else if converted > 0 {
		log.Printf("rendered %d chapters from Markdown", converted)
	}

	if recentChapters, err := chapterRepo.GetRecentChapters(ctx, 100); err == nil {
		cacheService.PrewarmChapters(ctx, recentChapters)
	}

	app := fiber.New(fiber.Config{
		AppName:      "Aetha Backend",
		BodyLimit:    6 * 1024 * 1024, // a 5 MB cover plus form overhead
		ReadTimeout:  30 * time.Second,
		WriteTimeout: 30 * time.Second,
		IdleTimeout:  130 * time.Second, // longer than Caddy keeps a connection, so that no request meets one that is closing
		// Visitors arrive through a reverse proxy on the private network. Without
		// this every visitor would share the proxy's address and its rate limits.
		ProxyHeader:             fiber.HeaderXForwardedFor,
		EnableTrustedProxyCheck: true,
		TrustedProxies:          []string{"127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "::1/128", "fc00::/7"},
		EnableIPValidation:      true,
	})

	emailSvc := email.New(cfg.Email.Host, cfg.Email.Port, cfg.Email.Username, cfg.Email.Password, cfg.Email.From, cfg.Email.UseTLS)
	if cfg.Env == "production" && cfg.Email.Host == "" {
		log.Println("WARNING: SMTP_HOST is not set. Password reset emails cannot be sent and email addresses are not verified.")
	}
	pushSvc, err := push.New(ctx, pushRepo, cfg.Auth.FrontendURL)
	if err != nil {
		log.Fatalf("preparing phone notices failed: %v", err)
	}
	usageRepo := repository.NewUsageRepository(db)
	h := &router.Handlers{
		Novel:     handlers.NewNovelHandler(novelRepo, chapterRepo, cacheService),
		Auth:      handlers.NewAuthHandler(userRepo, &cfg.Auth, rdb, emailSvc, auditRepo, author),
		Author:    author,
		Community: handlers.NewCommunityHandler(communityRepo, novelRepo, reportRepo, auditRepo, userRepo, cacheService),
		Admin:     handlers.NewAdminHandler(reportRepo, userRepo, communityRepo, auditRepo, novelRepo, challengeRepo, cacheService),
		Health:    handlers.NewHealthHandler(db, rdb),
		Challenge: handlers.NewChallengeHandler(challengeRepo),
		Library:   handlers.NewLibraryHandler(libraryRepo, novelRepo),
		Feedback:  handlers.NewFeedbackHandler(feedbackRepo, authorRepo, author, &cfg.Auth),
		Push:      handlers.NewPushHandler(pushRepo, pushSvc.PublicKey),
		Usage:     handlers.NewUsageHandler(usageRepo),
		Language:  handlers.NewLanguageHandler(userRepo, usageRepo, cfg.Auth.CookieSecure),
	}
	router.Setup(app, h, userRepo, cfg)

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, os.Interrupt, syscall.SIGTERM)
	go func() {
		<-quit
		log.Println("Shutting down gracefully...")
		if err := app.ShutdownWithTimeout(15 * time.Second); err != nil {
			log.Printf("Server shutdown error: %v", err)
		}
	}()

	go publishScheduledChapters(ctx, authorRepo, cacheService)
	go tidyUp(ctx, author, auditRepo)
	go pushSvc.Run(ctx)

	addr := ":" + cfg.Server.Port
	log.Printf("Aetha backend (%s) starting on %s", cfg.Env, addr)
	if err := app.Listen(addr); err != nil {
		log.Fatalf("Server failed: %v", err)
	}
}

func publishScheduledChapters(ctx context.Context, authorRepo *repository.AuthorRepository, cacheService *cache.CacheService) {
	for ; ; time.Sleep(time.Minute) {
		refs, err := authorRepo.PublishDueChapters(ctx)
		if err != nil {
			log.Printf("scheduled publish error: %v", err)
			continue
		}
		for _, ref := range refs {
			cacheService.InvalidateNovel(ctx, ref.Slug)
			cacheService.InvalidateChapters(ctx, ref.ID)
		}
		if len(refs) > 0 {
			cacheService.InvalidateCatalog(ctx)
			log.Printf("published scheduled chapters in %d novels", len(refs))
		}
	}
}

// tidyUp deletes once a day what nobody needs any more. Covers wait a day after the start,
// so that they are never looked through while somebody restores a backup.
func tidyUp(ctx context.Context, author *handlers.AuthorHandler, auditRepo *repository.AuditRepository) {
	for {
		if err := auditRepo.RemoveOldSignIns(ctx); err != nil {
			log.Printf("removing old sign-ins: %v", err)
		}
		time.Sleep(24 * time.Hour)
		if removed, err := author.RemoveUnusedCovers(ctx); err != nil {
			log.Printf("removing unused covers: %v", err)
		} else if removed > 0 {
			log.Printf("removed %d unused covers", removed)
		}
	}
}

// runCommand does what the site has no page for. make-admin gives the first admin the
// role. delete-account is for people who ask for it by mail, because they cannot sign in.
func runCommand(ctx context.Context, userRepo *repository.UserRepository, author *handlers.AuthorHandler, args []string) error {
	if len(args) != 2 || (args[0] != "make-admin" && args[0] != "delete-account") {
		return fmt.Errorf("usage: server make-admin <email>  or  server delete-account <email>")
	}
	user, err := userRepo.GetByEmail(ctx, strings.ToLower(strings.TrimSpace(args[1])))
	if err != nil {
		return fmt.Errorf("no account with email %s", args[1])
	}
	if args[0] == "delete-account" {
		if err := author.RemoveAccount(ctx, user); err != nil {
			return err
		}
		fmt.Printf("%s (%s) is deleted, with all stories\n", user.Username, user.Email)
		return nil
	}
	if err := userRepo.UpdateRole(ctx, user.ID, "admin"); err != nil {
		return err
	}
	if _, err := userRepo.CreateAuthorProfile(ctx, user.ID); err != nil {
		return err
	}
	fmt.Printf("%s (%s) is now an admin\n", user.Username, user.Email)
	return nil
}
