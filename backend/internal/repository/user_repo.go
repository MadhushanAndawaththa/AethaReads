package repository

import (
	"context"
	crand "crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"math"
	"math/rand/v2"
	"strconv"
	"strings"
	"time"

	"aetha-backend/internal/models"
	"aetha-backend/internal/phonetic"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
	"golang.org/x/crypto/bcrypt"
)

type UserRepository struct {
	db *sqlx.DB
}

func NewUserRepository(db *sqlx.DB) *UserRepository {
	return &UserRepository{db: db}
}

// ===================== User CRUD =====================

// usernameFrom makes the address of somebody's page out of their name, so that nobody has to
// invent one: නිමල් පෙරේරා becomes nimal_perera. From the second try on it has a number.
func usernameFrom(name string, try int) string {
	username := strings.ReplaceAll(phonetic.Address(name, 24), "-", "_")
	if len(username) < 3 {
		username = "reader"
	}
	if try > 0 {
		username += "_" + strconv.Itoa(1+rand.IntN(int(math.Pow10(try+2))))
	}
	return username
}

const usernameTries = 6

// openAccount calls open with one username after another until nobody else has it.
func openAccount(name string, open func(username string) error) error {
	var err error
	for try := range usernameTries {
		err = open(usernameFrom(name, try))
		var wrong *pq.Error
		taken := errors.Is(err, sql.ErrNoRows) || errors.As(err, &wrong) && wrong.Constraint == "users_username_key"
		if !taken {
			break
		}
	}
	return err
}

// Upper and lower case make no difference in the address of a page.
const usernameFree = "NOT EXISTS (SELECT 1 FROM users WHERE LOWER(username) = LOWER($3::varchar))"

func (r *UserRepository) Create(ctx context.Context, req *models.RegisterRequest) (*models.User, error) {
	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		return nil, err
	}
	user := &models.User{}
	err = openAccount(req.Name, func(username string) error {
		return r.db.GetContext(ctx, user, `
			INSERT INTO users (id, email, username, display_name, password_hash, role)
			SELECT $1, $2, $3::varchar, $4, $5, 'reader' WHERE `+usernameFree+`
			RETURNING *`, uuid.New().String(), req.Email, username, req.Name, string(hash))
	})
	return user, err
}

func (r *UserRepository) GetByID(ctx context.Context, id string) (*models.User, error) {
	user := &models.User{}
	err := r.db.GetContext(ctx, user, "SELECT * FROM users WHERE id = $1 AND deleted_at IS NULL", id)
	return user, err
}

func (r *UserRepository) GetByEmail(ctx context.Context, email string) (*models.User, error) {
	user := &models.User{}
	err := r.db.GetContext(ctx, user, "SELECT * FROM users WHERE email = $1 AND deleted_at IS NULL", email)
	return user, err
}

func (r *UserRepository) GetByUsername(ctx context.Context, username string) (*models.User, error) {
	user := &models.User{}
	err := r.db.GetContext(ctx, user, "SELECT * FROM users WHERE LOWER(username) = LOWER($1) AND deleted_at IS NULL", username)
	return user, err
}

// ListForAdmin searches accounts by name or email.
func (r *UserRepository) ListForAdmin(ctx context.Context, query string, limit int) ([]models.User, error) {
	users := []models.User{}
	err := r.db.SelectContext(ctx, &users, `
		SELECT * FROM users
		WHERE deleted_at IS NULL AND ($1 = '' OR username ILIKE '%' || $1 || '%' OR display_name ILIKE '%' || $1 || '%' OR email ILIKE '%' || $1 || '%')
		ORDER BY created_at DESC LIMIT $2`, escapeLike(query), limit)
	return users, err
}

func (r *UserRepository) UpdateRole(ctx context.Context, userID, role string) error {
	_, err := r.db.ExecContext(ctx, "UPDATE users SET role = $1, updated_at = NOW() WHERE id = $2", role, userID)
	return err
}

func (r *UserRepository) UpdatePassword(ctx context.Context, userID, newPassword string) error {
	hash, err := bcrypt.GenerateFromPassword([]byte(newPassword), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	// Whoever fears for their account chooses a new password. That also stops a change of
	// the email address that has not been confirmed yet.
	_, err = r.db.ExecContext(ctx, `
		WITH stopped AS (
			DELETE FROM email_verification_tokens t USING users u
			WHERE u.id = $2 AND t.user_id = u.id AND t.email <> u.email)
		UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
		string(hash), userID)
	return err
}

// SetEmail gives an account another address, which nobody has confirmed yet.
func (r *UserRepository) SetEmail(ctx context.Context, userID, email string) error {
	_, err := r.db.ExecContext(ctx, `
		UPDATE users SET email = $2, email_verified = FALSE, email_verified_at = NULL, updated_at = NOW()
		WHERE id = $1`, userID, email)
	return err
}

// GetNewEmail returns the address that waits to replace the one of the account, or "".
func (r *UserRepository) GetNewEmail(ctx context.Context, userID string) (string, error) {
	var email string
	err := r.db.GetContext(ctx, &email, `
		SELECT COALESCE((SELECT t.email FROM email_verification_tokens t JOIN users u ON u.id = t.user_id
			WHERE u.id = $1 AND t.email <> u.email AND t.expires_at > NOW()
			ORDER BY t.created_at DESC LIMIT 1), '')`, userID)
	return email, err
}

func (r *UserRepository) UpdateProfile(ctx context.Context, userID string, req *models.UpdateUserProfileRequest) (*models.User, error) {
	sets := []string{}
	args := []any{}
	idx := 1

	if req.DisplayName != nil {
		sets = append(sets, "display_name = $"+strconv.Itoa(idx))
		args = append(args, strings.TrimSpace(*req.DisplayName))
		idx++
	}
	if req.Bio != nil {
		sets = append(sets, "bio = $"+strconv.Itoa(idx))
		args = append(args, strings.TrimSpace(*req.Bio))
		idx++
	}

	if len(sets) > 0 {
		sets = append(sets, "updated_at = NOW()")
		query := "UPDATE users SET " + strings.Join(sets, ", ") + " WHERE id = $" + strconv.Itoa(idx)
		args = append(args, userID)
		if _, err := r.db.ExecContext(ctx, query, args...); err != nil {
			return nil, err
		}
	}
	if req.DisplayName != nil {
		// novels.author is a denormalised byline
		if _, err := r.db.ExecContext(ctx, `
			UPDATE novels n SET author = COALESCE(NULLIF(u.display_name, ''), u.username)
			FROM users u WHERE u.id = $1 AND n.author_id = u.id`, userID); err != nil {
			return nil, err
		}
	}

	if req.BrandColor != nil || req.WebsiteURL != nil || req.SupportURL != nil || req.SocialLinks != nil {
		if _, err := r.CreateAuthorProfile(ctx, userID); err != nil {
			return nil, err
		}

		authorSets := []string{}
		authorArgs := []any{}
		authorIdx := 1

		if req.BrandColor != nil {
			authorSets = append(authorSets, "brand_color = $"+strconv.Itoa(authorIdx))
			authorArgs = append(authorArgs, strings.TrimSpace(*req.BrandColor))
			authorIdx++
		}
		if req.WebsiteURL != nil {
			authorSets = append(authorSets, "website_url = $"+strconv.Itoa(authorIdx))
			authorArgs = append(authorArgs, strings.TrimSpace(*req.WebsiteURL))
			authorIdx++
		}
		if req.SupportURL != nil {
			authorSets = append(authorSets, "support_url = $"+strconv.Itoa(authorIdx))
			authorArgs = append(authorArgs, strings.TrimSpace(*req.SupportURL))
			authorIdx++
		}
		if req.SocialLinks != nil {
			authorSets = append(authorSets, "social_links = $"+strconv.Itoa(authorIdx))
			authorArgs = append(authorArgs, strings.TrimSpace(*req.SocialLinks))
			authorIdx++
		}

		if len(authorSets) > 0 {
			authorSets = append(authorSets, "updated_at = NOW()")
			query := "UPDATE author_profiles SET " + strings.Join(authorSets, ", ") + " WHERE user_id = $" + strconv.Itoa(authorIdx)
			authorArgs = append(authorArgs, userID)
			if _, err := r.db.ExecContext(ctx, query, authorArgs...); err != nil {
				return nil, err
			}
		}
	}

	return r.GetByID(ctx, userID)
}

// SetLanguage keeps the language somebody prefers. What is empty stays as it was.
func (r *UserRepository) SetLanguage(ctx context.Context, userID, site, stories string) error {
	_, err := r.db.ExecContext(ctx, `
		UPDATE users SET language = COALESCE(NULLIF($2, ''), language), story_language = COALESCE(NULLIF($3, ''), story_language)
		WHERE id = $1`, userID, site, stories)
	return err
}

// SetAvatar stores the address of a profile picture and returns the one it replaces.
func (r *UserRepository) SetAvatar(ctx context.Context, userID, avatarURL string) (string, error) {
	var previous string
	err := r.db.GetContext(ctx, &previous, `
		UPDATE users u SET avatar_url = $2, updated_at = NOW()
		FROM (SELECT id, avatar_url FROM users WHERE id = $1 FOR UPDATE) old
		WHERE u.id = old.id RETURNING old.avatar_url`, userID, avatarURL)
	return previous, err
}

// ===================== OAuth Accounts =====================

// FindOAuth returns the account of somebody whom Google, for example, has recognised. An
// account with the same address is theirs too. IsNotFound(err) means that they are new.
func (r *UserRepository) FindOAuth(ctx context.Context, provider, providerID, email string) (*models.User, error) {
	var userID string
	err := r.db.GetContext(ctx, &userID,
		"SELECT user_id FROM oauth_accounts WHERE provider = $1 AND provider_id = $2", provider, providerID)
	if err == nil {
		return r.GetByID(ctx, userID)
	}
	if !IsNotFound(err) {
		return nil, err
	}

	existing, err := r.GetByEmail(ctx, email)
	if err != nil {
		return nil, err
	}
	if _, err := r.db.ExecContext(ctx,
		"INSERT INTO oauth_accounts (id, user_id, provider, provider_id, email) VALUES ($1, $2, $3, $4, $5)",
		uuid.New().String(), existing.ID, provider, providerID, email); err != nil {
		return nil, err
	}
	if !existing.EmailVerified {
		// Nobody proved they own this address before now, so whoever set the
		// password may not be its owner: drop the password and old sessions.
		if _, err := r.db.ExecContext(ctx, `
			UPDATE users SET password_hash = NULL, email_verified = TRUE, email_verified_at = NOW(), updated_at = NOW()
			WHERE id = $1`, existing.ID); err != nil {
			return nil, err
		}
		if err := r.RevokeAllRefreshTokens(ctx, existing.ID); err != nil {
			return nil, err
		}
	}
	return r.GetByID(ctx, existing.ID)
}

// CreateOAuth opens an account that needs no password.
func (r *UserRepository) CreateOAuth(ctx context.Context, provider, providerID, email, name string) (*models.User, error) {
	user := &models.User{}
	err := openAccount(name, func(username string) error {
		tx, err := r.db.BeginTxx(ctx, nil)
		if err != nil {
			return err
		}
		defer tx.Rollback()
		if err := tx.GetContext(ctx, user, `
			INSERT INTO users (id, email, username, display_name, role, email_verified, email_verified_at)
			SELECT $1, $2, $3::varchar, $4, 'reader', TRUE, NOW() WHERE `+usernameFree+`
			RETURNING *`, uuid.New().String(), email, username, name); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx,
			"INSERT INTO oauth_accounts (id, user_id, provider, provider_id, email) VALUES ($1, $2, $3, $4, $5)",
			uuid.New().String(), user.ID, provider, providerID, email); err != nil {
			return err
		}
		return tx.Commit()
	})
	return user, err
}

// ===================== Refresh Tokens =====================

func (r *UserRepository) CreateRefreshToken(ctx context.Context, userID string, expiry time.Duration) (string, error) {
	// Generate a random token
	rawBytes := make([]byte, 32)
	if _, err := crand.Read(rawBytes); err != nil {
		return "", err
	}
	rawToken := hex.EncodeToString(rawBytes)

	// Store hash of the token
	hash := sha256.Sum256([]byte(rawToken))
	tokenHash := hex.EncodeToString(hash[:])

	id := uuid.New().String()
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
		VALUES ($1, $2, $3, $4)`,
		id, userID, tokenHash, time.Now().Add(expiry))
	if err != nil {
		return "", err
	}
	return rawToken, nil
}

func (r *UserRepository) ValidateRefreshToken(ctx context.Context, rawToken string) (*models.User, error) {
	hash := sha256.Sum256([]byte(rawToken))
	tokenHash := hex.EncodeToString(hash[:])

	var rt models.RefreshToken
	err := r.db.GetContext(ctx, &rt, `
		SELECT * FROM refresh_tokens 
		WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > NOW()`,
		tokenHash)
	if err != nil {
		return nil, err
	}

	// The next request should use the new token. The old one stays good for a day: on a
	// weak connection the answer with the new one gets lost, and two tabs opened together
	// both send the old one. Without that day such readers would be signed out.
	if _, err := r.db.ExecContext(ctx,
		"UPDATE refresh_tokens SET expires_at = LEAST(expires_at, NOW() + INTERVAL '1 day') WHERE id = $1", rt.ID); err != nil {
		return nil, err
	}
	if _, err := r.db.ExecContext(ctx,
		"DELETE FROM refresh_tokens WHERE user_id = $1 AND expires_at < NOW()", rt.UserID); err != nil {
		return nil, err
	}

	return r.GetByID(ctx, rt.UserID)
}

func (r *UserRepository) RevokeAllRefreshTokens(ctx context.Context, userID string) error {
	_, err := r.db.ExecContext(ctx,
		"UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
		userID)
	return err
}

// CreateEmailVerificationToken makes a link that confirms one address: that of the account,
// or the one that is to take its place. Links to other addresses stop working.
func (r *UserRepository) CreateEmailVerificationToken(ctx context.Context, userID, email string, expiry time.Duration) (string, error) {
	rawBytes := make([]byte, 32)
	if _, err := crand.Read(rawBytes); err != nil {
		return "", err
	}
	rawToken := hex.EncodeToString(rawBytes)
	hash := sha256.Sum256([]byte(rawToken))

	if err := r.DropEmailLinks(ctx, userID, email); err != nil {
		return "", err
	}
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO email_verification_tokens (user_id, email, token_hash, expires_at)
		VALUES ($1, $2, $3, $4)`,
		userID, email, hex.EncodeToString(hash[:]), time.Now().Add(expiry))
	return rawToken, err
}

// DropEmailLinks forgets the links that went to other addresses than this one.
func (r *UserRepository) DropEmailLinks(ctx context.Context, userID, except string) error {
	_, err := r.db.ExecContext(ctx,
		"DELETE FROM email_verification_tokens WHERE user_id = $1 AND (email <> $2 OR expires_at < NOW())", userID, except)
	return err
}

// ConfirmedEmail says whose account a link belonged to, and which address that had before.
type ConfirmedEmail struct {
	UserID string `db:"user_id"`
	Email  string `db:"email"`
	Before string `db:"old_email"`
}

// ConfirmEmail makes the address a link was sent to the confirmed address of the account. The
// link works until it runs out, not only once: people open it on the phone and again on the
// computer.
func (r *UserRepository) ConfirmEmail(ctx context.Context, rawToken string) (*ConfirmedEmail, error) {
	hash := sha256.Sum256([]byte(rawToken))
	confirmed := &ConfirmedEmail{}
	err := r.db.GetContext(ctx, confirmed, `
		WITH link AS (
			SELECT t.user_id, t.email, u.email AS old_email, u.email_verified_at AS since
			FROM email_verification_tokens t JOIN users u ON u.id = t.user_id
			WHERE t.token_hash = $1 AND t.expires_at > NOW()
		)
		UPDATE users u SET email = link.email, email_verified = TRUE, updated_at = NOW(),
			email_verified_at = CASE WHEN link.email = link.old_email THEN COALESCE(link.since, NOW()) ELSE NOW() END
		FROM link WHERE u.id = link.user_id
		RETURNING link.user_id, link.email, link.old_email`, hex.EncodeToString(hash[:]))
	return confirmed, err
}

func (r *UserRepository) MarkEmailVerified(ctx context.Context, userID string) error {
	_, err := r.db.ExecContext(ctx, `
		UPDATE users
		SET email_verified = TRUE,
			email_verified_at = COALESCE(email_verified_at, NOW()),
			updated_at = NOW()
		WHERE id = $1`, userID)
	return err
}

// suspendedReason marks what disappeared together with an account. Only that comes back
// with it: what a moderator took down for another reason stays down.
const suspendedReason = "The account is suspended"

// SetSuspended closes an account or opens it again. The stories, comments and ratings of
// this person go and come back with it, so that one press cleans up after a spammer. It
// returns every story whose page changed.
func (r *UserRepository) SetSuspended(ctx context.Context, userID string, suspended bool, reason string) ([]NovelRef, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	account := "suspended_at = NULL"
	change := "hidden = FALSE, hidden_reason = '' WHERE hidden AND hidden_reason = $2"
	if suspended {
		account = "suspended_at = NOW()"
		change = "hidden = TRUE, hidden_reason = $2 WHERE NOT hidden"
	}
	res, err := tx.ExecContext(ctx,
		"UPDATE users SET "+account+", suspension_reason = $2, updated_at = NOW() WHERE id = $1", userID, strings.TrimSpace(reason))
	if err := oneRow(res, err, "account not found"); err != nil {
		return nil, err
	}
	stories := []NovelRef{}
	if err := tx.SelectContext(ctx, &stories,
		"UPDATE novels SET "+change+" AND author_id = $1 RETURNING id, slug", userID, suspendedReason); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, "UPDATE comments SET "+change+" AND user_id = $1", userID, suspendedReason); err != nil {
		return nil, err
	}
	rated := []NovelRef{}
	if err := tx.SelectContext(ctx, &rated, `
		WITH changed AS (UPDATE reviews SET `+change+` AND user_id = $1 RETURNING novel_id)
		SELECT n.id, n.slug FROM changed JOIN novels n ON n.id = changed.novel_id`, userID, suspendedReason); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	for _, story := range rated {
		NewCommunityRepository(r.db).updateNovelRating(ctx, story.ID)
	}
	return append(stories, rated...), nil
}

// Delete removes an account for good. The stories, ratings, lists, follows and places in
// stories of this person go with it. Two things stay without a name: the empty place of a
// comment that others answered, and reports (see the foreign keys in migration 7). An
// admin who misses stories finds a line in the history that says how many went, not whose.
// It returns every story whose page changed.
func (r *UserRepository) Delete(ctx context.Context, user *models.User) ([]NovelRef, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	changed := []NovelRef{}
	if err := tx.SelectContext(ctx, &changed, `
		SELECT id, slug FROM novels WHERE author_id = $1 OR id IN (
			SELECT novel_id FROM follows WHERE user_id = $1
			UNION SELECT novel_id FROM reviews WHERE user_id = $1
			UNION SELECT r.novel_id FROM review_votes v JOIN reviews r ON r.id = v.review_id WHERE v.user_id = $1
			UNION SELECT c.novel_id FROM chapter_likes l JOIN chapters c ON c.id = l.chapter_id WHERE l.reader = 'u:' || $1::text
			UNION SELECT c.novel_id FROM comments m JOIN chapters c ON c.id = m.chapter_id WHERE m.user_id = $1)`, user.ID); err != nil {
		return nil, err
	}
	for _, change := range []string{
		`INSERT INTO audit_logs (action, resource_type, details) SELECT 'auth.account_deleted', 'user',
			jsonb_build_object('stories', COUNT(*)) FROM novels WHERE author_id = $1 AND first_published_at IS NOT NULL`,
		"DELETE FROM novels WHERE author_id = $1",
		`WITH gone AS (DELETE FROM chapter_likes WHERE reader = 'u:' || $1::text RETURNING chapter_id)
		UPDATE chapters SET like_count = like_count - 1 WHERE id IN (SELECT chapter_id FROM gone)`,
		`WITH gone AS (DELETE FROM review_votes WHERE user_id = $1 RETURNING review_id, helpful)
		UPDATE reviews SET helpful_count = helpful_count - 1 WHERE id IN (SELECT review_id FROM gone WHERE helpful)`,
		"UPDATE comments SET body = '', hidden_reason = '', deleted_at = COALESCE(deleted_at, NOW()) WHERE user_id = $1",
		`DELETE FROM audit_logs WHERE action LIKE 'auth.%' AND (actor_id = $1 OR resource_id = $1 OR details->>'email' IN (
			SELECT email FROM users WHERE id = $1
			UNION SELECT details->>'before' FROM audit_logs WHERE resource_id = $1 AND action = 'auth.email_changed'))`,
	} {
		if _, err := tx.ExecContext(ctx, change, user.ID); err != nil {
			return nil, err
		}
	}
	res, err := tx.ExecContext(ctx, "DELETE FROM users WHERE id = $1", user.ID)
	if err := oneRow(res, err, "account not found"); err != nil {
		return nil, err
	}
	ids := make([]string, len(changed))
	for i, story := range changed {
		ids[i] = story.ID
	}
	if _, err := tx.ExecContext(ctx,
		"UPDATE novels n SET follower_count = (SELECT COUNT(*) FROM follows WHERE novel_id = n.id) WHERE id = ANY($1)", pq.Array(ids)); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	for _, id := range ids {
		NewCommunityRepository(r.db).updateNovelRating(ctx, id)
	}
	return changed, nil
}

// ===================== Password Verification =====================

func (r *UserRepository) CheckPassword(user *models.User, password string) bool {
	if user.PasswordHash == nil {
		return false
	}
	return bcrypt.CompareHashAndPassword([]byte(*user.PasswordHash), []byte(password)) == nil
}

// ===================== Author Profile =====================

// writerFollowers counts who follows the writer $1 or one of the stories. Somebody who
// follows three stories is still one person.
const writerFollowers = `(SELECT COUNT(*) FROM (
	SELECT user_id FROM author_follows WHERE author_id = $1
	UNION
	SELECT f.user_id FROM follows f JOIN novels n ON n.id = f.novel_id WHERE n.author_id = $1 AND n.hidden = FALSE
) readers)`

func (r *UserRepository) GetAuthorProfile(ctx context.Context, userID string) (*models.AuthorProfile, error) {
	profile := &models.AuthorProfile{}
	err := r.db.GetContext(ctx, profile, `
		SELECT ap.user_id, ap.brand_color, ap.website_url, ap.support_url, ap.social_links, ap.created_at, ap.updated_at,
			COALESCE((SELECT SUM(views) FROM novels WHERE author_id = $1 AND hidden = FALSE), 0) AS total_views,
			`+writerFollowers+` AS total_followers
		FROM author_profiles ap WHERE ap.user_id = $1`, userID)
	return profile, err
}

func (r *UserRepository) CreateAuthorProfile(ctx context.Context, userID string) (*models.AuthorProfile, error) {
	profile := &models.AuthorProfile{}
	err := r.db.GetContext(ctx, profile, `
		INSERT INTO author_profiles (user_id) 
		VALUES ($1) 
		ON CONFLICT (user_id) DO NOTHING
		RETURNING *`, userID)
	if err != nil {
		// If ON CONFLICT fired, just fetch it
		return r.GetAuthorProfile(ctx, userID)
	}
	return profile, nil
}
