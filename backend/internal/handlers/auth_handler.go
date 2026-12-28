package handlers

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/mail"
	"net/url"
	"strings"
	"time"
	"unicode"

	"aetha-backend/internal/config"
	"aetha-backend/internal/email"
	"aetha-backend/internal/middleware"
	"aetha-backend/internal/models"
	"aetha-backend/internal/repository"

	"github.com/gofiber/fiber/v2"
	"github.com/redis/go-redis/v9"
)

const pwResetTTL = 15 * time.Minute
const emailVerificationTTL = 24 * time.Hour
const oauthStateCookie = "oauth_state"
const googleNewCookie = "google_new"
const googleNewTTL = 30 * time.Minute
const maxEmailLength = 255

// readName gives a name the form in which others see it, or "" if it cannot be one. Any
// script will do, and so does a pen name.
func readName(typed string) string {
	name := strings.Join(strings.Fields(typed), " ")
	if len([]rune(name)) > 60 || strings.IndexFunc(name, func(r rune) bool { return unicode.IsLetter(r) || unicode.IsNumber(r) }) < 0 {
		return ""
	}
	return name
}

// readEmail gives an address the form in which accounts keep it, or "" if it is none.
func readEmail(typed string) string {
	typed = strings.TrimSpace(strings.ToLower(typed))
	if address, err := mail.ParseAddress(typed); err != nil || address.Address != typed || len(typed) > maxEmailLength {
		return ""
	}
	return typed
}

func validatePassword(password string) error {
	if len(password) < 8 {
		return fmt.Errorf("Password must be at least 8 characters")
	}
	if len(password) > 72 { // bcrypt limit, in bytes
		return fmt.Errorf("Password is too long (72 bytes at most)")
	}
	return nil
}

// GET /api/config — what this installation supports
func (h *AuthHandler) GetConfig(c *fiber.Ctx) error {
	return c.JSON(fiber.Map{"google_login": h.cfg.GoogleClientID != ""})
}

type AuthHandler struct {
	userRepo  *repository.UserRepository
	cfg       *config.AuthConfig
	rdb       *redis.Client
	emailSvc  *email.Service
	auditRepo *repository.AuditRepository
	author    *AuthorHandler
}

func NewAuthHandler(ur *repository.UserRepository, cfg *config.AuthConfig, rdb *redis.Client, emailSvc *email.Service, auditRepo *repository.AuditRepository, author *AuthorHandler) *AuthHandler {
	return &AuthHandler{userRepo: ur, cfg: cfg, rdb: rdb, emailSvc: emailSvc, auditRepo: auditRepo, author: author}
}

// POST /api/auth/register
func (h *AuthHandler) Register(c *fiber.Ctx) error {
	var req models.RegisterRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}

	if req.Name = readName(req.Name); req.Name == "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Enter a name of 1 to 60 letters"})
	}
	if req.Email = readEmail(req.Email); req.Email == "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Enter a valid email address"})
	}
	if err := validatePassword(req.Password); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: err.Error()})
	}
	if _, err := h.userRepo.GetByEmail(c.Context(), req.Email); err == nil {
		return emailTaken(c)
	}

	user, err := h.userRepo.Create(c.Context(), &req)
	if repository.IsTaken(err) {
		return emailTaken(c) // by the same person, who pressed twice
	}
	if err != nil {
		log.Printf("register error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to create account"})
	}
	h.shareLanguage(c, user)

	if !h.cfg.RequireEmailVerification {
		// Nothing to verify against without a mail server.
	} else if token, err := h.userRepo.CreateEmailVerificationToken(c.Context(), user.ID, user.Email, emailVerificationTTL); err == nil {
		h.mayMail(c.Context(), "verify", user.ID) // the first of the messages that are counted
		go h.sendVerificationEmail(user.Email, readerLanguage(c, user.Language), token)
	} else {
		log.Printf("register verification token error: %v", err)
	}
	h.audit(user.ID, "auth.register", "user", user.ID, map[string]any{"email": user.Email})

	return h.issueTokens(c, user)
}

// POST /api/auth/login
func (h *AuthHandler) Login(c *fiber.Ctx) error {
	var req models.LoginRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}

	req.Email = strings.TrimSpace(strings.ToLower(req.Email))
	ip := c.IP()

	if len(req.Email) > maxEmailLength {
		return c.Status(401).JSON(models.ErrorResponse{Error: "Invalid email or password", Code: "wrong_login"})
	}
	if !middleware.CheckLoginAllowed(c.Context(), h.rdb, req.Email, ip) {
		return c.Status(429).JSON(models.ErrorResponse{Error: "Too many failed login attempts. Please try again in 15 minutes."})
	}

	user, err := h.userRepo.GetByEmail(c.Context(), req.Email)
	if err != nil && !repository.IsNotFound(err) {
		return middleware.AccountError(c, err) // nobody guessed a password wrong
	}
	if err != nil {
		middleware.RecordFailedLogin(c.Context(), h.rdb, req.Email, ip)
		h.audit("", "auth.login_failed", "user", "", map[string]any{"email": req.Email, "ip": ip})
		return c.Status(401).JSON(models.ErrorResponse{Error: "Invalid email or password", Code: "wrong_login"})
	}

	if !h.userRepo.CheckPassword(user, req.Password) {
		middleware.RecordFailedLogin(c.Context(), h.rdb, req.Email, ip)
		h.audit(user.ID, "auth.login_failed", "user", user.ID, map[string]any{"ip": ip})
		return c.Status(401).JSON(models.ErrorResponse{Error: "Invalid email or password", Code: "wrong_login"})
	}
	if user.SuspendedAt != nil {
		return middleware.SuspendedError(c, user)
	}

	middleware.ClearLoginAttempts(c.Context(), h.rdb, req.Email, ip)
	h.audit(user.ID, "auth.login", "user", user.ID, map[string]any{"ip": ip})
	h.shareLanguage(c, user)
	return h.issueTokens(c, user)
}

// GET /api/auth/google — redirect to Google OAuth consent screen
func (h *AuthHandler) GoogleRedirect(c *fiber.Ctx) error {
	if h.cfg.GoogleClientID == "" {
		return c.Status(501).JSON(models.ErrorResponse{Error: "Google OAuth not configured"})
	}
	// The state ties the callback to this browser, so nobody can be tricked into
	// signing in to someone else's account.
	stateBytes := make([]byte, 24)
	if _, err := rand.Read(stateBytes); err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to start Google sign-in"})
	}
	state := hex.EncodeToString(stateBytes)
	h.googleCookie(c, oauthStateCookie, state, 10*time.Minute)
	params := url.Values{
		"state":         {state},
		"client_id":     {h.cfg.GoogleClientID},
		"redirect_uri":  {h.cfg.GoogleRedirectURL},
		"response_type": {"code"},
		"scope":         {"openid email profile"},
		"access_type":   {"offline"},
	}
	return c.Redirect("https://accounts.google.com/o/oauth2/v2/auth?" + params.Encode())
}

// GET /api/auth/google/callback — exchange code for tokens
func (h *AuthHandler) GoogleCallback(c *fiber.Ctx) error {
	if h.cfg.GoogleClientID == "" {
		return c.Status(501).JSON(models.ErrorResponse{Error: "Google OAuth not configured"})
	}
	failed := h.cfg.FrontendURL + "/auth/login?error=google"
	state := c.Cookies(oauthStateCookie)
	h.googleCookie(c, oauthStateCookie, "", -time.Hour)
	code := c.Query("code")
	if code == "" || state == "" || subtle.ConstantTimeCompare([]byte(state), []byte(c.Query("state"))) != 1 {
		return c.Redirect(failed)
	}
	client := &http.Client{Timeout: 10 * time.Second}

	// Exchange code for token
	tokenResp, err := client.PostForm("https://oauth2.googleapis.com/token", url.Values{
		"code":          {code},
		"client_id":     {h.cfg.GoogleClientID},
		"client_secret": {h.cfg.GoogleClientSecret},
		"redirect_uri":  {h.cfg.GoogleRedirectURL},
		"grant_type":    {"authorization_code"},
	})
	if err != nil {
		log.Printf("google token exchange error: %v", err)
		return c.Redirect(failed)
	}
	defer tokenResp.Body.Close()

	body, _ := io.ReadAll(tokenResp.Body)
	var tokenData struct {
		AccessToken string `json:"access_token"`
		IDToken     string `json:"id_token"`
	}
	if err := json.Unmarshal(body, &tokenData); err != nil || tokenData.AccessToken == "" {
		log.Printf("google token exchange answered %s", tokenResp.Status)
		return c.Redirect(failed)
	}

	// Fetch user info
	req, _ := http.NewRequest("GET", "https://www.googleapis.com/oauth2/v2/userinfo", nil)
	req.Header.Set("Authorization", "Bearer "+tokenData.AccessToken)
	infoResp, err := client.Do(req)
	if err != nil {
		log.Printf("google user info error: %v", err)
		return c.Redirect(failed)
	}
	defer infoResp.Body.Close()

	var googleUser struct {
		ID       string `json:"id"`
		Email    string `json:"email"`
		Verified bool   `json:"verified_email"`
		Name     string `json:"name"`
	}
	if err := json.NewDecoder(infoResp.Body).Decode(&googleUser); err != nil {
		log.Printf("google user info error: %v", err)
		return c.Redirect(failed)
	}

	if googleUser.ID == "" || googleUser.Email == "" || !googleUser.Verified {
		return c.Redirect(failed)
	}

	newcomer := googleNewcomer{ID: googleUser.ID, Email: strings.ToLower(googleUser.Email), Name: googleUser.Name}
	user, err := h.userRepo.FindOAuth(c.Context(), "google", newcomer.ID, newcomer.Email)
	if repository.IsNotFound(err) {
		if err = h.askForName(c, newcomer); err == nil {
			return c.Redirect(h.cfg.FrontendURL + "/auth/callback?new=1")
		}
	}
	if err != nil {
		log.Printf("google oauth user error: %v", err)
		return c.Redirect(failed)
	}
	if user.SuspendedAt != nil {
		return c.Redirect(h.cfg.FrontendURL + "/auth/login?error=suspended")
	}
	h.audit(user.ID, "auth.oauth_login", "user", user.ID, map[string]any{"provider": "google"})
	h.shareLanguage(c, user)

	// After OAuth, redirect to frontend with user logged in
	if err := h.setTokenCookies(c, user); err != nil {
		log.Printf("google sign-in error: %v", err)
		return c.Redirect(failed)
	}
	return c.Redirect(fmt.Sprintf("%s/auth/callback", h.cfg.FrontendURL))
}

// googleCookie keeps something in the browser that only the way through Google needs.
func (h *AuthHandler) googleCookie(c *fiber.Ctx, name, value string, ttl time.Duration) {
	c.Cookie(&fiber.Cookie{
		Name: name, Value: value, Path: "/api/auth/google", HTTPOnly: true,
		Secure: h.cfg.CookieSecure, SameSite: "Lax", Expires: time.Now().Add(ttl),
	})
}

// googleNewcomer is somebody whom Google has introduced and who has no account yet. At
// Google people use their real name. Many who write use another, so the account is opened
// once they have said which name others see here.
type googleNewcomer struct {
	ID    string `json:"id"`
	Email string `json:"email"`
	Name  string `json:"name"`
}

func googleNewKey(token string) string { return "google:new:" + hashOf(token) }

// askForName remembers a newcomer until the site has asked for the name.
func (h *AuthHandler) askForName(c *fiber.Ctx, newcomer googleNewcomer) error {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return err
	}
	value, err := json.Marshal(newcomer)
	if err != nil {
		return err
	}
	token := hex.EncodeToString(raw)
	h.googleCookie(c, googleNewCookie, token, googleNewTTL)
	return h.rdb.Set(c.Context(), googleNewKey(token), value, googleNewTTL).Err()
}

// waitingNewcomer finds whom askForName remembered. If it is nobody any more, err is sql.ErrNoRows.
func (h *AuthHandler) waitingNewcomer(c *fiber.Ctx) (newcomer googleNewcomer, err error) {
	value, err := h.rdb.Get(c.Context(), googleNewKey(c.Cookies(googleNewCookie))).Bytes()
	if errors.Is(err, redis.Nil) {
		return newcomer, sql.ErrNoRows
	}
	if err != nil {
		return newcomer, err
	}
	return newcomer, json.Unmarshal(value, &newcomer)
}

// GET /api/auth/google/new — who is about to join with Google
func (h *AuthHandler) GoogleNewcomer(c *fiber.Ctx) error {
	newcomer, err := h.waitingNewcomer(c)
	if err != nil {
		return missing(c, err, "Google sign-in")
	}
	return c.JSON(fiber.Map{"email": newcomer.Email, "name": newcomer.Name})
}

// POST /api/auth/google/new — open the account, under the name they chose
func (h *AuthHandler) JoinWithGoogle(c *fiber.Ctx) error {
	var req struct {
		Name string `json:"name"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	name := readName(req.Name)
	if name == "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Enter a name of 1 to 60 letters"})
	}
	newcomer, err := h.waitingNewcomer(c)
	if err != nil {
		return missing(c, err, "Google sign-in")
	}
	// It exists already when the first answer was lost on the way and somebody presses again.
	user, err := h.userRepo.FindOAuth(c.Context(), "google", newcomer.ID, newcomer.Email)
	if repository.IsNotFound(err) {
		user, err = h.userRepo.CreateOAuth(c.Context(), "google", newcomer.ID, newcomer.Email, name)
	}
	if err != nil {
		return refused(c, err)
	}
	if user.SuspendedAt != nil {
		return middleware.SuspendedError(c, user)
	}
	// Enough to press once more after a lost answer. Later, somebody else may be sitting here.
	h.rdb.Expire(c.Context(), googleNewKey(c.Cookies(googleNewCookie)), time.Minute)
	h.audit(user.ID, "auth.register", "user", user.ID, map[string]any{"email": user.Email, "provider": "google"})
	h.shareLanguage(c, user)
	return h.issueTokens(c, user)
}

// POST /api/auth/refresh — rotate refresh token
func (h *AuthHandler) Refresh(c *fiber.Ctx) error {
	refreshToken := c.Cookies("refresh_token")
	if refreshToken == "" {
		return c.Status(401).JSON(models.ErrorResponse{Error: "No refresh token"})
	}

	user, err := h.userRepo.ValidateRefreshToken(c.Context(), refreshToken)
	if errors.Is(err, sql.ErrNoRows) {
		h.clearTokenCookies(c)
	}
	if err != nil {
		return middleware.AccountError(c, err)
	}
	if user.SuspendedAt != nil {
		return middleware.SuspendedError(c, user)
	}

	return h.issueTokens(c, user)
}

// POST /api/auth/logout
func (h *AuthHandler) Logout(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	if userID != "" {
		_ = h.userRepo.RevokeAllRefreshTokens(c.Context(), userID)
		h.audit(userID, "auth.logout", "user", userID, nil)
	}

	h.clearTokenCookies(c)
	return c.JSON(fiber.Map{"message": "Logged out"})
}

func (h *AuthHandler) clearTokenCookies(c *fiber.Ctx) {
	for _, name := range []string{"access_token", "refresh_token"} {
		c.Cookie(&fiber.Cookie{
			Name: name, Path: "/", Domain: h.cfg.CookieDomain, Expires: time.Now().Add(-time.Hour),
			HTTPOnly: true, Secure: h.cfg.CookieSecure, SameSite: "Lax",
		})
	}
}

// GET /api/auth/me — return current user
func (h *AuthHandler) GetMe(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	user, err := h.userRepo.GetByID(c.Context(), userID)
	if err != nil {
		return middleware.AccountError(c, err)
	}

	return c.JSON(models.AuthResponse{
		User:      h.publicUser(user),
		CSRFToken: middleware.GenerateCSRFToken(user.ID, h.cfg.JWTSecret),
	})
}

// POST /api/auth/forgot-password
func (h *AuthHandler) ForgotPassword(c *fiber.Ctx) error {
	var req models.ForgotPasswordRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	req.Email = strings.TrimSpace(strings.ToLower(req.Email))
	if req.Email == "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Email is required"})
	}

	// Always respond with the same message to prevent email enumeration
	user, err := h.userRepo.GetByEmail(c.Context(), req.Email)
	if err != nil && !repository.IsNotFound(err) {
		return middleware.AccountError(c, err)
	}
	// Who joined with Google may have forgotten just that, and gets a password on top of it.
	if err == nil && h.mayMail(c.Context(), "reset", user.ID) {
		token, err := h.createPasswordResetToken(c.Context(), user)
		if err == nil {
			go h.sendPasswordResetEmail(user.Email, readerLanguage(c, user.Language), token)
			h.audit(user.ID, "auth.password_reset_requested", "user", user.ID, nil)
		}
	}

	return c.JSON(fiber.Map{"message": "If this email is registered, a password reset link has been sent."})
}

// POST /api/auth/reset-password
func (h *AuthHandler) ResetPassword(c *fiber.Ctx) error {
	var req models.ResetPasswordRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	if req.Token == "" || req.Password == "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Token and password are required"})
	}
	if err := validatePassword(req.Password); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: err.Error()})
	}

	user, err := h.checkPasswordResetToken(c.Context(), req.Token)
	if err != nil && !repository.IsNotFound(err) {
		return middleware.AccountError(c, err)
	}
	if err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid or expired reset token", Code: "link_expired"})
	}

	if err := h.userRepo.UpdatePassword(c.Context(), user.ID, req.Password); err != nil {
		log.Printf("reset password error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to update password"})
	}
	if !user.EmailVerified {
		// Only the owner of the address could open the link.
		_ = h.userRepo.MarkEmailVerified(c.Context(), user.ID)
	}

	// Revoke all sessions for security
	_ = h.userRepo.RevokeAllRefreshTokens(c.Context(), user.ID)
	// People come here after too many wrong passwords. The new one must work at once.
	middleware.ClearLoginAttempts(c.Context(), h.rdb, user.Email, c.IP())
	h.audit(user.ID, "auth.password_reset_completed", "user", user.ID, nil)

	return c.JSON(fiber.Map{"message": "Password updated successfully. Please log in with your new password.", "email": user.Email})
}

// POST /api/auth/verify-email
func (h *AuthHandler) VerifyEmail(c *fiber.Ctx) error {
	var req models.VerifyEmailRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	if strings.TrimSpace(req.Token) == "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Token is required"})
	}

	confirmed, err := h.userRepo.ConfirmEmail(c.Context(), req.Token)
	if repository.IsTaken(err) {
		return emailTaken(c) // somebody signed up with it while the link was waiting
	}
	if err != nil && !repository.IsNotFound(err) {
		return middleware.AccountError(c, err)
	}
	if err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid or expired verification token", Code: "link_expired"})
	}
	if confirmed.Email == confirmed.Before {
		h.audit(confirmed.UserID, "auth.email_verified", "user", confirmed.UserID, nil)
	} else {
		h.audit(confirmed.UserID, "auth.email_changed", "user", confirmed.UserID, map[string]any{"before": confirmed.Before})
	}

	return c.JSON(fiber.Map{"message": "Email verified successfully."})
}

// POST /api/auth/resend-verification
func (h *AuthHandler) ResendVerification(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	user, err := h.userRepo.GetByID(c.Context(), userID)
	if err != nil {
		return missing(c, err, "User")
	}
	if user.EmailVerified || user.PasswordHash == nil {
		return c.JSON(fiber.Map{"message": "Email verification is already complete."})
	}
	if !h.mayMail(c.Context(), "verify", user.ID) {
		return c.Status(429).JSON(models.ErrorResponse{Error: "We have just sent you an email. Please also look into your spam folder, or try again in a few minutes."})
	}

	token, err := h.userRepo.CreateEmailVerificationToken(c.Context(), user.ID, user.Email, emailVerificationTTL)
	if err != nil {
		log.Printf("resend verification token error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to send verification email"})
	}
	go h.sendVerificationEmail(user.Email, readerLanguage(c, user.Language), token)
	h.audit(user.ID, "auth.email_verification_resent", "user", user.ID, nil)

	return c.JSON(fiber.Map{"message": "Verification email sent."})
}

func emailTaken(c *fiber.Ctx) error {
	return c.Status(409).JSON(models.ErrorResponse{Error: "Email already registered", Code: "email_taken"})
}

// POST /api/user/email — correct or change the address of the own account
//
// An address nobody has confirmed, often one with a typing mistake, makes way at once. A
// confirmed one stays until the link in the new mailbox has been opened, and its owner hears
// of the plan while a new password can still stop it.
func (h *AuthHandler) ChangeEmail(c *fiber.Ctx) error {
	var req models.ChangeEmailRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	if req.Email = readEmail(req.Email); req.Email == "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Enter a valid email address"})
	}
	user, err := h.userRepo.GetByID(c.Context(), middleware.GetUserID(c))
	if err != nil {
		return middleware.AccountError(c, err)
	}
	if user.PasswordHash == nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "This account uses the address of its Google account"})
	}
	if !h.userRepo.CheckPassword(user, req.Password) {
		return c.Status(401).JSON(models.ErrorResponse{Error: "Password is incorrect", Code: "wrong_password"})
	}
	other, err := h.userRepo.GetByEmail(c.Context(), req.Email)
	if err != nil && !repository.IsNotFound(err) {
		return middleware.AccountError(c, err)
	}
	if err == nil && other.ID != user.ID {
		return emailTaken(c)
	}

	mails := h.cfg.RequireEmailVerification // without a mail server there is no link to wait for
	if req.Email == user.Email && (user.EmailVerified || !mails) {
		// Back to the address as it is: the one that was waiting is given up.
		if err := h.userRepo.DropEmailLinks(c.Context(), user.ID, user.Email); err != nil {
			return refused(c, err)
		}
		return c.JSON(fiber.Map{"mailed": false})
	}
	if mails && !h.mayMail(c.Context(), "email", user.ID) {
		return c.Status(429).JSON(models.ErrorResponse{Error: "We have just sent you an email. Please try again in a few minutes."})
	}
	waits := mails && user.EmailVerified
	if !waits && req.Email != user.Email {
		if err := h.userRepo.SetEmail(c.Context(), user.ID, req.Email); repository.IsTaken(err) {
			return emailTaken(c)
		} else if err != nil {
			return refused(c, err)
		}
		h.audit(user.ID, "auth.email_changed", "user", user.ID, map[string]any{"before": user.Email})
	}
	if !mails {
		return c.JSON(fiber.Map{"mailed": false})
	}
	token, err := h.userRepo.CreateEmailVerificationToken(c.Context(), user.ID, req.Email, emailVerificationTTL)
	if err != nil {
		return refused(c, err)
	}
	language := readerLanguage(c, user.Language)
	if waits {
		h.audit(user.ID, "auth.email_change_requested", "user", user.ID, nil)
		go h.sendEmailChange(user, req.Email, language, token)
	} else {
		go h.sendVerificationEmail(req.Email, language, token)
	}
	return c.JSON(fiber.Map{"mailed": true})
}

// POST /api/user/password
func (h *AuthHandler) ChangePassword(c *fiber.Ctx) error {
	userID := middleware.GetUserID(c)
	var req models.ChangePasswordRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	if strings.TrimSpace(req.CurrentPassword) == "" || strings.TrimSpace(req.NewPassword) == "" {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Current and new password are required"})
	}
	if err := validatePassword(req.NewPassword); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: err.Error()})
	}

	user, err := h.userRepo.GetByID(c.Context(), userID)
	if err != nil {
		return missing(c, err, "User")
	}
	if user.PasswordHash == nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Password changes are unavailable for this account"})
	}
	if !h.userRepo.CheckPassword(user, req.CurrentPassword) {
		return c.Status(401).JSON(models.ErrorResponse{Error: "Current password is incorrect", Code: "wrong_password"})
	}
	if err := h.userRepo.UpdatePassword(c.Context(), userID, req.NewPassword); err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to update password"})
	}
	_ = h.userRepo.RevokeAllRefreshTokens(c.Context(), userID)
	h.audit(userID, "auth.password_changed", "user", userID, nil)

	// Every other device is signed out; this one gets a fresh session.
	if err := h.setTokenCookies(c, user); err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Password changed. Please sign in again."})
	}
	return c.JSON(fiber.Map{"message": "Password changed successfully."})
}

// POST /api/user/delete — delete the own account, for good
func (h *AuthHandler) DeleteAccount(c *fiber.Ctx) error {
	var req models.DeleteAccountRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(models.ErrorResponse{Error: "Invalid request body"})
	}
	user, err := h.userRepo.GetByID(c.Context(), middleware.GetUserID(c))
	if err != nil {
		return middleware.AccountError(c, err)
	}
	if user.PasswordHash != nil && !h.userRepo.CheckPassword(user, req.Password) {
		return c.Status(401).JSON(models.ErrorResponse{Error: "Password is incorrect", Code: "wrong_password"})
	}
	if user.PasswordHash == nil && !strings.EqualFold(strings.TrimPrefix(strings.TrimSpace(req.Username), "@"), user.Username) {
		return c.Status(400).JSON(models.ErrorResponse{Error: "This is not your username", Code: "wrong_name"})
	}
	if err := h.author.RemoveAccount(c.Context(), user); err != nil {
		log.Printf("delete account error: %v", err)
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to delete the account"})
	}
	h.clearTokenCookies(c)
	return c.JSON(fiber.Map{"message": "Your account is deleted"})
}

// ===================== Internal helpers =====================

func (h *AuthHandler) issueTokens(c *fiber.Ctx, user *models.User) error {
	if err := h.setTokenCookies(c, user); err != nil {
		return c.Status(500).JSON(models.ErrorResponse{Error: "Failed to generate tokens"})
	}

	accessToken, _ := middleware.GenerateAccessToken(user, h.cfg)
	csrfToken := middleware.GenerateCSRFToken(user.ID, h.cfg.JWTSecret)

	return c.JSON(models.AuthResponse{
		User:        h.publicUser(user),
		AccessToken: accessToken,
		CSRFToken:   csrfToken,
	})
}

func (h *AuthHandler) setTokenCookies(c *fiber.Ctx, user *models.User) error {
	accessToken, err := middleware.GenerateAccessToken(user, h.cfg)
	if err != nil {
		return err
	}

	refreshToken, err := h.userRepo.CreateRefreshToken(c.Context(), user.ID, h.cfg.RefreshTokenExpiry)
	if err != nil {
		return err
	}

	accessCookie := &fiber.Cookie{
		Name:     "access_token",
		Value:    accessToken,
		Expires:  time.Now().Add(h.cfg.AccessTokenExpiry),
		HTTPOnly: true,
		Secure:   h.cfg.CookieSecure,
		SameSite: "Lax",
		Path:     "/",
	}
	refreshCookie := &fiber.Cookie{
		Name:     "refresh_token",
		Value:    refreshToken,
		Expires:  time.Now().Add(h.cfg.RefreshTokenExpiry),
		HTTPOnly: true,
		Secure:   h.cfg.CookieSecure,
		SameSite: "Lax",
		Path:     "/",
	}
	if h.cfg.CookieDomain != "" {
		accessCookie.Domain = h.cfg.CookieDomain
		refreshCookie.Domain = h.cfg.CookieDomain
	}

	c.Cookie(accessCookie)
	c.Cookie(refreshCookie)

	return nil
}

// publicUser reports the email as verified when verification is switched off, so
// the site never asks for a step that cannot be completed.
func (h *AuthHandler) publicUser(u *models.User) models.UserPublic {
	return models.UserPublic{
		ID:            u.ID,
		Email:         u.Email,
		Username:      u.Username,
		DisplayName:   u.DisplayName,
		AvatarURL:     u.AvatarURL,
		Role:          u.Role,
		Bio:           u.Bio,
		EmailVerified: u.EmailVerified || !h.cfg.RequireEmailVerification,
		HasPassword:   u.PasswordHash != nil,
		Language:      u.Language,
		CreatedAt:     u.CreatedAt,
	}
}

// ===================== Links by email =====================

// mayMail spaces the messages of one kind to one person: two minutes at first, a quarter
// of an hour after the third in a day. Anybody can ask for a new password for any address,
// and that must not fill somebody's mailbox. Nobody is locked out by it: the link in the
// last message still works while the next one has to wait.
func (h *AuthHandler) mayMail(ctx context.Context, kind, userID string) bool {
	today := "mail:" + kind + ":" + userID + ":today"
	sent, _ := h.rdb.Get(ctx, today).Int()
	wait := 2 * time.Minute
	if sent >= 3 {
		wait = pwResetTTL
	}
	if first, err := h.rdb.SetNX(ctx, "mail:"+kind+":"+userID, 1, wait).Result(); err != nil || !first {
		return false
	}
	pipe := h.rdb.TxPipeline()
	pipe.SetNX(ctx, today, 0, 24*time.Hour)
	pipe.Incr(ctx, today)
	pipe.Exec(ctx) //nolint:errcheck
	return true
}

func hashOf(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])
}

func pwResetKey(rawToken string) string { return "pwreset:" + hashOf(rawToken) }

// accountState changes with the password and with the address that a link was sent to.
func accountState(user *models.User) string {
	password := ""
	if user.PasswordHash != nil {
		password = *user.PasswordHash
	}
	return hashOf(password + user.Email)
}

// createPasswordResetToken makes a link that works until it runs out or the password or the
// address changes. Links sent before stay good: people ask twice and then open the first mail.
func (h *AuthHandler) createPasswordResetToken(ctx context.Context, user *models.User) (string, error) {
	rawBytes := make([]byte, 32)
	if _, err := rand.Read(rawBytes); err != nil {
		return "", err
	}
	rawToken := hex.EncodeToString(rawBytes)
	return rawToken, h.rdb.Set(ctx, pwResetKey(rawToken), user.ID+":"+accountState(user), pwResetTTL).Err()
}

// checkPasswordResetToken finds whose password a link may change. The link is spent once the
// password has changed, and not before: when something fails on the way, it still works.
func (h *AuthHandler) checkPasswordResetToken(ctx context.Context, rawToken string) (*models.User, error) {
	value, err := h.rdb.Get(ctx, pwResetKey(rawToken)).Result()
	if errors.Is(err, redis.Nil) {
		return nil, sql.ErrNoRows
	}
	if err != nil {
		return nil, err
	}
	userID, state, _ := strings.Cut(value, ":")
	user, err := h.userRepo.GetByID(ctx, userID)
	if err != nil {
		return nil, err
	}
	if accountState(user) != state {
		return nil, sql.ErrNoRows // the password or the address was changed after this link was sent
	}
	return user, nil
}

func (h *AuthHandler) audit(actorID, action, resourceType, resourceID string, details map[string]any) {
	if h.auditRepo == nil {
		return
	}
	var actorPtr *string
	var resourcePtr *string
	if strings.TrimSpace(actorID) != "" {
		actorPtr = &actorID
	}
	if strings.TrimSpace(resourceID) != "" {
		resourcePtr = &resourceID
	}
	if err := h.auditRepo.LogAction(context.Background(), actorPtr, action, resourceType, resourcePtr, details); err != nil {
		log.Printf("audit log error: %v", err)
	}
}
