package config

import (
	"fmt"
	"net/mail"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

type Config struct {
	Env       string // "development" or "production"
	UploadDir string
	SeedDemo  bool
	DB        DBConfig
	Redis     RedisConfig
	Server    ServerConfig
	Cache     CacheConfig
	Auth      AuthConfig
	Email     EmailConfig
}

type DBConfig struct {
	Host     string
	Port     int
	User     string
	Password string
	Name     string
	SSLMode  string
}

type RedisConfig struct {
	Addr     string
	Password string
	DB       int
}

type ServerConfig struct {
	Port           string
	AllowedOrigins string
}

type CacheConfig struct {
	ChapterTTL time.Duration
	NovelTTL   time.Duration
	CatalogTTL time.Duration
}

type AuthConfig struct {
	SiteName           string // as the emails call it
	JWTSecret          string
	AccessTokenExpiry  time.Duration
	RefreshTokenExpiry time.Duration
	GoogleClientID     string
	GoogleClientSecret string
	GoogleRedirectURL  string
	CookieDomain       string
	CookieSecure       bool
	FrontendURL        string
	// Off when no mail server is configured: nobody could complete it.
	RequireEmailVerification bool
}

type EmailConfig struct {
	Host     string
	Port     string
	Username string
	Password string
	From     string
	UseTLS   bool
}

func Load() *Config {
	_ = godotenv.Load()

	dbPort, _ := strconv.Atoi(getEnv("DB_PORT", "5432"))
	redisDB, _ := strconv.Atoi(getEnv("REDIS_DB", "0"))
	chapterTTL, _ := strconv.Atoi(getEnv("CHAPTER_CACHE_TTL", "3600"))
	novelTTL, _ := strconv.Atoi(getEnv("NOVEL_CACHE_TTL", "60"))
	catalogTTL, _ := strconv.Atoi(getEnv("CATALOG_CACHE_TTL", "60"))
	accessExp, _ := strconv.Atoi(getEnv("ACCESS_TOKEN_EXPIRY_MIN", "15"))
	refreshExp, _ := strconv.Atoi(getEnv("REFRESH_TOKEN_EXPIRY_DAYS", "60"))
	cookieSecure := getEnv("COOKIE_SECURE", "false") == "true"

	smtpHost := getEnv("SMTP_HOST", "")

	return &Config{
		Env:       strings.ToLower(getEnv("APP_ENV", "development")),
		UploadDir: getEnv("UPLOAD_DIR", "./uploads"),
		SeedDemo:  getEnv("SEED_DEMO", "false") == "true",
		DB: DBConfig{
			Host:     getEnv("DB_HOST", "localhost"),
			Port:     dbPort,
			User:     getEnv("DB_USER", "aetha"),
			Password: getEnv("DB_PASSWORD", "aetha_secret"),
			Name:     getEnv("DB_NAME", "aetha_db"),
			SSLMode:  getEnv("DB_SSLMODE", "disable"),
		},
		Redis: RedisConfig{
			Addr:     getEnv("REDIS_ADDR", "localhost:6379"),
			Password: getEnv("REDIS_PASSWORD", ""),
			DB:       redisDB,
		},
		Server: ServerConfig{
			Port:           getEnv("PORT", "8080"),
			AllowedOrigins: getEnv("ALLOWED_ORIGINS", "http://localhost:3000"),
		},
		Cache: CacheConfig{
			ChapterTTL: time.Duration(chapterTTL) * time.Second,
			NovelTTL:   time.Duration(novelTTL) * time.Second,
			CatalogTTL: time.Duration(catalogTTL) * time.Second,
		},
		Auth: AuthConfig{
			SiteName:                 getEnv("SITE_NAME", "Aetha"),
			JWTSecret:                getEnv("JWT_SECRET", defaultJWTSecret),
			AccessTokenExpiry:        time.Duration(accessExp) * time.Minute,
			RefreshTokenExpiry:       time.Duration(refreshExp) * 24 * time.Hour,
			GoogleClientID:           getEnv("GOOGLE_CLIENT_ID", ""),
			GoogleClientSecret:       getEnv("GOOGLE_CLIENT_SECRET", ""),
			GoogleRedirectURL:        getEnv("GOOGLE_REDIRECT_URL", "http://localhost:8080/api/auth/google/callback"),
			CookieDomain:             getEnv("COOKIE_DOMAIN", ""),
			CookieSecure:             cookieSecure,
			FrontendURL:              strings.TrimRight(getEnv("FRONTEND_URL", "http://localhost:3001"), "/"),
			RequireEmailVerification: getEnv("REQUIRE_EMAIL_VERIFICATION", strconv.FormatBool(smtpHost != "")) == "true",
		},
		Email: EmailConfig{
			Host:     smtpHost,
			Port:     getEnv("SMTP_PORT", "587"),
			Username: getEnv("SMTP_USERNAME", ""),
			Password: getEnv("SMTP_PASSWORD", ""),
			From:     getEnv("SMTP_FROM", ""),
			UseTLS:   getEnv("SMTP_USE_TLS", "false") == "true",
		},
	}
}

const defaultJWTSecret = "change-me-in-production-32chars!"

// Validate refuses to start production with settings that are only safe locally.
func (c *Config) Validate() error {
	if c.Env != "production" {
		return nil
	}
	var problems []string
	if c.Auth.JWTSecret == defaultJWTSecret || len(c.Auth.JWTSecret) < 32 {
		problems = append(problems, "JWT_SECRET must be a random value of at least 32 characters")
	}
	if c.DB.Password == "aetha_secret" || c.DB.Password == "" {
		problems = append(problems, "DB_PASSWORD must be changed from the development default")
	}
	if !strings.HasPrefix(c.Auth.FrontendURL, "https://") {
		problems = append(problems, "FRONTEND_URL must be the public https:// address")
	}
	if !c.Auth.CookieSecure {
		problems = append(problems, "COOKIE_SECURE must be true")
	}
	if strings.Contains(c.Server.AllowedOrigins, "*") {
		problems = append(problems, "ALLOWED_ORIGINS must not contain *")
	}
	if c.SeedDemo {
		problems = append(problems, "SEED_DEMO must be off")
	}
	if c.Auth.RequireEmailVerification && c.Email.Host == "" {
		problems = append(problems, "REQUIRE_EMAIL_VERIFICATION needs SMTP_HOST")
	}
	if _, err := mail.ParseAddress(c.Email.From); err != nil && c.Email.Host != "" {
		problems = append(problems, "SMTP_FROM must be an address that your mail provider lets you use, for example "+c.Auth.SiteName+" <hello@your-domain>")
	}
	if len(problems) > 0 {
		return fmt.Errorf("unsafe production configuration:\n  - %s", strings.Join(problems, "\n  - "))
	}
	return nil
}

func getEnv(key, fallback string) string {
	if val, ok := os.LookupEnv(key); ok && val != "" {
		return val
	}
	return fallback
}
