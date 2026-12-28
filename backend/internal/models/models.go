package models

import (
	"encoding/json"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/lib/pq"
)

// ===================== Core Entities =====================

type Novel struct {
	ID            string         `json:"id" db:"id"`
	Title         string         `json:"title" db:"title"`
	Slug          string         `json:"slug" db:"slug"`
	Author        string         `json:"author" db:"author"`
	AuthorID      *string        `json:"author_id" db:"author_id"`
	Artist        string         `json:"artist" db:"artist"`
	Description   string         `json:"description" db:"description"`
	CoverURL      string         `json:"cover_url" db:"cover_url"`
	Status        string         `json:"status" db:"status"`
	Language      string         `json:"language" db:"language"`
	NovelType     string         `json:"novel_type" db:"novel_type"`
	Year          int            `json:"year" db:"year"`
	Rating        float64        `json:"rating" db:"rating"`
	RatingCount   int            `json:"rating_count" db:"rating_count"`
	Views         int64          `json:"views" db:"views"`
	ChapterCount  int            `json:"chapter_count" db:"chapter_count"`
	FollowerCount int            `json:"follower_count" db:"follower_count"`
	WordCount     int64          `json:"word_count" db:"word_count"`
	Tags          pq.StringArray `json:"tags" db:"tags"`
	Featured      bool           `json:"featured" db:"featured"`
	// Adult stories carry the sexual-content warning. Lists leave them out unless
	// the visitor has said they are 18 or older.
	Adult            bool       `json:"adult" db:"adult"`
	Hidden           bool       `json:"hidden,omitempty" db:"hidden"`
	HiddenReason     string     `json:"hidden_reason,omitempty" db:"hidden_reason"`
	SearchKey        string     `json:"-" db:"search_key"`
	FirstPublishedAt *time.Time `json:"first_published_at" db:"first_published_at"`
	LastChapterAt    *time.Time `json:"last_chapter_at" db:"last_chapter_at"`
	// Opening is the beginning of a poem, or of a story without a description.
	Opening string `json:"opening,omitempty" db:"opening"`
	// Only filled by queries that join users.
	AuthorUsername string    `json:"author_username,omitempty" db:"author_username"`
	AuthorAvatar   string    `json:"author_avatar,omitempty" db:"author_avatar"`
	AuthorBio      string    `json:"-" db:"author_bio"`    // these two go with the text, for its end
	AuthorOthers   int       `json:"-" db:"author_others"` // how much else there is to read by this writer
	SupportURL     string    `json:"support_url,omitempty" db:"support_url"`
	CreatedAt      time.Time `json:"created_at" db:"created_at"`
	UpdatedAt      time.Time `json:"updated_at" db:"updated_at"`
}

// OnePart reports whether the whole work is one text, such as a poem. Readers then go
// straight to it, without a page that says "1 chapter" in between. The site has the same
// rule for lists (isOnePart in utils.ts).
func (n *Novel) OnePart() bool { return n.Status == "completed" && n.ChapterCount == 1 }

type NovelWithGenres struct {
	Novel
	Genres   []Genre          `json:"genres"`
	Warnings []ContentWarning `json:"warnings"`
	Awards   []Award          `json:"awards,omitempty"`
}

// Award is a place a story won in a challenge.
type Award struct {
	ChallengeTitle string `json:"challenge_title" db:"challenge_title"`
	ChallengeSlug  string `json:"challenge_slug" db:"challenge_slug"`
	Place          int    `json:"place" db:"place"`
}

type Genre struct {
	ID     string `json:"id" db:"id"`
	Name   string `json:"name" db:"name"`
	Slug   string `json:"slug" db:"slug"`
	NameSi string `json:"name_si" db:"name_si"`
	NameTa string `json:"name_ta" db:"name_ta"`
}

// NovelUpdate is a novel together with its newest published chapter.
type NovelUpdate struct {
	Novel
	LatestChapterNumber int    `json:"latest_chapter_number" db:"latest_chapter_number"`
	LatestChapterTitle  string `json:"latest_chapter_title" db:"latest_chapter_title"`
}

// RankedNovel is a novel with the views it earned in the ranking period.
type RankedNovel struct {
	Novel
	PeriodViews int64 `json:"period_views" db:"period_views"`
}

// NovelFilter describes a catalogue query. It doubles as the cache key.
type NovelFilter struct {
	Page, PerPage                                    int
	Sort, Status, Genre, Language, Type, Tag, Length string
	Featured, Adult                                  bool
}

type Challenge struct {
	ID          string    `json:"id" db:"id"`
	Slug        string    `json:"slug" db:"slug"`
	Title       string    `json:"title" db:"title"`
	Description string    `json:"description" db:"description"`
	Language    string    `json:"language" db:"language"`
	MinWords    int       `json:"min_words" db:"min_words"`
	StartsAt    time.Time `json:"starts_at" db:"starts_at"`
	EndsAt      time.Time `json:"ends_at" db:"ends_at"`
	CreatedBy   *string   `json:"-" db:"created_by"`
	CreatedAt   time.Time `json:"created_at" db:"created_at"`
	EntryCount  int       `json:"entry_count" db:"entry_count"`
}

// ChallengeEntry is a story entered in a challenge, with the place it won, if any.
type ChallengeEntry struct {
	Novel
	Place *int `json:"place" db:"place"`
}

// ChallengeWork is a story of the writer who is looking at a challenge: it is entered, or
// it could be.
type ChallengeWork struct {
	ID           string `json:"id" db:"id"`
	Title        string `json:"title" db:"title"`
	ChapterCount int    `json:"chapter_count" db:"chapter_count"`
	WordCount    int64  `json:"word_count" db:"word_count"`
	Entered      bool   `json:"entered" db:"entered"`
}

type ReadingStreak struct {
	Current   int  `json:"current"`
	Longest   int  `json:"longest"`
	TotalDays int  `json:"total_days"`
	ReadToday bool `json:"read_today"`
}

type ContentWarning struct {
	ID   string `json:"id" db:"id"`
	Name string `json:"name" db:"name"`
	Slug string `json:"slug" db:"slug"`
}

type Chapter struct {
	ID            string     `json:"id" db:"id"`
	NovelID       string     `json:"novel_id" db:"novel_id"`
	ChapterNumber int        `json:"chapter_number" db:"chapter_number"`
	Title         string     `json:"title" db:"title"`
	Content       string     `json:"content" db:"content"`
	ContentMD     string     `json:"content_md,omitempty" db:"content_md"`
	AuthorNote    string     `json:"author_note" db:"author_note"`
	WordCount     int        `json:"word_count" db:"word_count"`
	Views         int64      `json:"views" db:"views"`
	LikeCount     int        `json:"like_count" db:"like_count"`
	Status        string     `json:"status" db:"status"`
	PublishedAt   *time.Time `json:"published_at" db:"published_at"`
	NotifiedAt    *time.Time `json:"-" db:"notified_at"`
	CreatedAt     time.Time  `json:"created_at" db:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at" db:"updated_at"`
}

type ChapterListItem struct {
	ID            string     `json:"id" db:"id"`
	NovelID       string     `json:"novel_id" db:"novel_id"`
	ChapterNumber int        `json:"chapter_number" db:"chapter_number"`
	Title         string     `json:"title" db:"title"`
	WordCount     int        `json:"word_count" db:"word_count"`
	Views         int64      `json:"views" db:"views"`
	LikeCount     int        `json:"like_count" db:"like_count"`
	Status        string     `json:"status" db:"status"`
	PublishedAt   *time.Time `json:"published_at" db:"published_at"`
	CreatedAt     time.Time  `json:"created_at" db:"created_at"`
}

// ===================== User & Auth =====================

type User struct {
	ID               string     `json:"id" db:"id"`
	Email            string     `json:"email" db:"email"`
	Username         string     `json:"username" db:"username"`
	DisplayName      string     `json:"display_name" db:"display_name"`
	PasswordHash     *string    `json:"-" db:"password_hash"`
	AvatarURL        string     `json:"avatar_url" db:"avatar_url"`
	Role             string     `json:"role" db:"role"`
	Bio              string     `json:"bio" db:"bio"`
	EmailVerified    bool       `json:"email_verified" db:"email_verified"`
	EmailVerifiedAt  *time.Time `json:"email_verified_at,omitempty" db:"email_verified_at"`
	SuspendedAt      *time.Time `json:"suspended_at,omitempty" db:"suspended_at"`
	SuspensionReason string     `json:"suspension_reason,omitempty" db:"suspension_reason"`
	Language         string     `json:"language" db:"language"`             // of the site; "" if never chosen
	StoryLanguage    string     `json:"story_language" db:"story_language"` // in lists; "" for the same as the site
	CreatedAt        time.Time  `json:"created_at" db:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at" db:"updated_at"`
	DeletedAt        *time.Time `json:"-" db:"deleted_at"`
}

// UserPublic is what somebody's own browser gets to know about the account.
type UserPublic struct {
	ID            string    `json:"id"`
	Email         string    `json:"email"`
	Username      string    `json:"username"`
	DisplayName   string    `json:"display_name"`
	AvatarURL     string    `json:"avatar_url"`
	Role          string    `json:"role"`
	Bio           string    `json:"bio"`
	EmailVerified bool      `json:"email_verified"`
	HasPassword   bool      `json:"has_password"` // false for people who only sign in with Google
	Language      string    `json:"language"`     // "" if never chosen
	CreatedAt     time.Time `json:"created_at"`
}

type OAuthAccount struct {
	ID         string    `json:"id" db:"id"`
	UserID     string    `json:"user_id" db:"user_id"`
	Provider   string    `json:"provider" db:"provider"`
	ProviderID string    `json:"provider_id" db:"provider_id"`
	Email      string    `json:"email" db:"email"`
	CreatedAt  time.Time `json:"created_at" db:"created_at"`
}

type RefreshToken struct {
	ID        string     `db:"id"`
	UserID    string     `db:"user_id"`
	TokenHash string     `db:"token_hash"`
	ExpiresAt time.Time  `db:"expires_at"`
	CreatedAt time.Time  `db:"created_at"`
	RevokedAt *time.Time `db:"revoked_at"`
}

type AuthorProfile struct {
	UserID         string    `json:"user_id" db:"user_id"`
	BrandColor     string    `json:"brand_color" db:"brand_color"`
	WebsiteURL     string    `json:"website_url" db:"website_url"`
	SupportURL     string    `json:"support_url" db:"support_url"`
	SocialLinks    string    `json:"social_links" db:"social_links"` // JSONB
	TotalViews     int64     `json:"total_views" db:"total_views"`
	TotalFollowers int       `json:"total_followers" db:"total_followers"`
	CreatedAt      time.Time `json:"created_at" db:"created_at"`
	UpdatedAt      time.Time `json:"updated_at" db:"updated_at"`
}

// ===================== Community =====================

type Comment struct {
	ID           string     `json:"id" db:"id"`
	ChapterID    string     `json:"chapter_id" db:"chapter_id"`
	UserID       *string    `json:"user_id" db:"user_id"` // nil when the account was deleted
	ParentID     *string    `json:"parent_id" db:"parent_id"`
	Path         string     `json:"path" db:"path"`
	Depth        int        `json:"depth" db:"depth"`
	Body         string     `json:"body" db:"body"`
	Upvotes      int        `json:"upvotes" db:"upvotes"`
	Downvotes    int        `json:"downvotes" db:"downvotes"`
	Hidden       bool       `json:"hidden" db:"hidden"`
	HiddenReason string     `json:"hidden_reason,omitempty" db:"hidden_reason"`
	CreatedAt    time.Time  `json:"created_at" db:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at" db:"updated_at"`
	DeletedAt    *time.Time `json:"-" db:"deleted_at"`
}

type CommentWithUser struct {
	Comment
	Username    string `json:"username" db:"username"`
	DisplayName string `json:"display_name" db:"display_name"`
	AvatarURL   string `json:"avatar_url" db:"avatar_url"`
	// IsAuthor marks the person who wrote this story, not everyone who writes.
	IsAuthor bool `json:"is_author" db:"is_author"`
	// Removed is a place kept for the answers to a comment that is gone.
	Removed bool `json:"removed,omitempty" db:"-"`
}

type Review struct {
	ID            string     `json:"id" db:"id"`
	NovelID       string     `json:"novel_id" db:"novel_id"`
	UserID        string     `json:"user_id" db:"user_id"`
	OverallRating float64    `json:"overall_rating" db:"overall_rating"`
	Title         string     `json:"title" db:"title"`
	Body          string     `json:"body" db:"body"`
	HelpfulCount  int        `json:"helpful_count" db:"helpful_count"`
	Hidden        bool       `json:"hidden" db:"hidden"`
	HiddenReason  string     `json:"hidden_reason,omitempty" db:"hidden_reason"`
	CreatedAt     time.Time  `json:"created_at" db:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at" db:"updated_at"`
	DeletedAt     *time.Time `json:"-" db:"deleted_at"`
}

type ReviewWithUser struct {
	Review
	Username    string `json:"username" db:"username"`
	DisplayName string `json:"display_name" db:"display_name"`
	AvatarURL   string `json:"avatar_url" db:"avatar_url"`
}

// ReviewByReader is what somebody wrote about a story, for the page of that person.
type ReviewByReader struct {
	ID            string    `json:"id" db:"id"`
	OverallRating float64   `json:"overall_rating" db:"overall_rating"`
	Body          string    `json:"body" db:"body"`
	CreatedAt     time.Time `json:"created_at" db:"created_at"`
	NovelTitle    string    `json:"novel_title" db:"novel_title"`
	NovelSlug     string    `json:"novel_slug" db:"novel_slug"`
	NovelAuthor   string    `json:"novel_author" db:"novel_author"`
	NovelCoverURL string    `json:"novel_cover_url" db:"novel_cover_url"`
}

type Follow struct {
	ID        string    `json:"id" db:"id"`
	UserID    string    `json:"user_id" db:"user_id"`
	NovelID   string    `json:"novel_id" db:"novel_id"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
}

type Notification struct {
	ID        string     `json:"id" db:"id"`
	UserID    string     `json:"user_id" db:"user_id"`
	ActorID   *string    `json:"-" db:"actor_id"` // whom it is about, if anybody
	Type      string     `json:"type" db:"type"`
	Title     string     `json:"title" db:"title"`
	Body      string     `json:"body" db:"body"`
	Link      string     `json:"link" db:"link"`
	IsRead    bool       `json:"is_read" db:"is_read"`
	PushedAt  *time.Time `json:"-" db:"pushed_at"`
	CreatedAt time.Time  `json:"created_at" db:"created_at"`
}

type ReadingProgress struct {
	ID             string    `json:"id" db:"id"`
	UserID         string    `json:"user_id" db:"user_id"`
	NovelID        string    `json:"novel_id" db:"novel_id"`
	NovelSlug      string    `json:"novel_slug" db:"novel_slug"`
	NovelTitle     string    `json:"novel_title" db:"novel_title"`
	NovelAuthor    string    `json:"novel_author" db:"novel_author"`
	NovelLanguage  string    `json:"novel_language" db:"novel_language"`
	NovelStatus    string    `json:"novel_status" db:"novel_status"`
	NovelCoverURL  string    `json:"novel_cover_url" db:"novel_cover_url"`
	ChapterCount   int       `json:"chapter_count" db:"chapter_count"`
	UnreadChapters int       `json:"unread_chapters" db:"unread_chapters"`
	ChapterNumber  int       `json:"chapter_number" db:"chapter_number"`
	ScrollPosition float64   `json:"scroll_position" db:"scroll_position"`
	Finished       bool      `json:"finished" db:"finished"`
	UpdatedAt      time.Time `json:"updated_at" db:"updated_at"`
}

// ReadingList is a reader's own shelf. The one without a name is "Read later".
type ReadingList struct {
	ID       string `json:"id" db:"id"`
	UserID   string `json:"-" db:"user_id"`
	Name     string `json:"name" db:"name"`
	IsPublic bool   `json:"is_public" db:"is_public"`
	Count    int    `json:"count" db:"count"`
	Has      bool   `json:"has" db:"has"` // contains the story that was asked about
	// Covers shows the newest stories of a list on the page of its owner.
	Covers    json.RawMessage `json:"covers,omitempty" db:"covers"`
	CreatedAt time.Time       `json:"created_at" db:"created_at"`
}

// Correction is a mistake a reader pointed out, seen by the story's writer only.
type Correction struct {
	ID            string     `json:"id" db:"id"`
	ChapterID     string     `json:"chapter_id" db:"chapter_id"`
	UserID        string     `json:"-" db:"user_id"`
	Original      string     `json:"original" db:"original"`
	Suggestion    string     `json:"suggestion" db:"suggestion"`
	TextBefore    string     `json:"text_before" db:"text_before"`
	TextAfter     string     `json:"text_after" db:"text_after"`
	Status        string     `json:"status" db:"status"`
	CreatedAt     time.Time  `json:"created_at" db:"created_at"`
	ResolvedAt    *time.Time `json:"-" db:"resolved_at"`
	ChapterNumber int        `json:"chapter_number" db:"chapter_number"`
	ChapterTitle  string     `json:"chapter_title" db:"chapter_title"`
	Reader        string     `json:"reader" db:"reader"`
}

type Report struct {
	ID         string     `json:"id" db:"id"`
	ReporterID *string    `json:"reporter_id" db:"reporter_id"` // nil when the account was deleted
	TargetType string     `json:"target_type" db:"target_type"`
	TargetID   string     `json:"target_id" db:"target_id"`
	Reason     string     `json:"reason" db:"reason"`
	Details    string     `json:"details" db:"details"`
	Status     string     `json:"status" db:"status"`
	ReviewedBy *string    `json:"reviewed_by,omitempty" db:"reviewed_by"`
	CreatedAt  time.Time  `json:"created_at" db:"created_at"`
	ResolvedAt *time.Time `json:"resolved_at,omitempty" db:"resolved_at"`
}

type ReportWithReporter struct {
	Report
	ReporterUsername    string `json:"reporter_username" db:"reporter_username"`
	ReporterDisplayName string `json:"reporter_display_name" db:"reporter_display_name"`
	TargetPreview       string `json:"target_preview" db:"target_preview"`
	TargetLink          string `json:"target_link" db:"target_link"`
}

// AuditEntry says who did what, and to which story, challenge or person. The person is
// whoever wrote the story, comment or review.
type AuditEntry struct {
	ID        string          `json:"id" db:"id"`
	Action    string          `json:"action" db:"action"`
	Kind      string          `json:"kind" db:"kind"`
	Actor     string          `json:"actor" db:"actor"`
	Person    string          `json:"person" db:"person"`
	Title     string          `json:"title" db:"title"`
	Details   json.RawMessage `json:"details" db:"details"`
	CreatedAt time.Time       `json:"created_at" db:"created_at"`
}

// ===================== API Requests =====================

type RegisterRequest struct {
	Email    string `json:"email"`
	Name     string `json:"name"` // what others see, in any script
	Password string `json:"password"`
}

type LoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type ForgotPasswordRequest struct {
	Email string `json:"email"`
}

type ResetPasswordRequest struct {
	Token    string `json:"token"`
	Password string `json:"password"`
}

type VerifyEmailRequest struct {
	Token string `json:"token"`
}

// DeleteAccountRequest proves that the owner of the account asks: with the password or,
// for those who only sign in with Google, by typing the username.
type DeleteAccountRequest struct {
	Password string `json:"password"`
	Username string `json:"username"`
}

type ChangeEmailRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type ChangePasswordRequest struct {
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
}

type CreateNovelRequest struct {
	// ID is made by the browser, like that of a chapter, so that a story which is sent
	// again on a bad connection does not appear twice.
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Description string   `json:"description"`
	CoverURL    string   `json:"cover_url"`
	Status      string   `json:"status"`
	Language    string   `json:"language"`
	NovelType   string   `json:"novel_type"`
	GenreIDs    []string `json:"genre_ids"`
	WarningIDs  []string `json:"warning_ids"`
	Tags        []string `json:"tags"`
	// Chapter is the text of a short story or a poem, which is written and published
	// in one go. It takes its title from the work.
	Chapter *CreateChapterRequest `json:"chapter"`
	// Challenge is the slug of the challenge it is written for, if any.
	Challenge string `json:"challenge"`
}

type UpdateNovelRequest struct {
	Title       *string  `json:"title"`
	Description *string  `json:"description"`
	CoverURL    *string  `json:"cover_url"`
	Status      *string  `json:"status"`
	Language    *string  `json:"language"`
	NovelType   *string  `json:"novel_type"`
	GenreIDs    []string `json:"genre_ids"`
	WarningIDs  []string `json:"warning_ids"`
	Tags        []string `json:"tags"`
}

type UpdateUserProfileRequest struct {
	DisplayName *string `json:"display_name"`
	Bio         *string `json:"bio"`
	BrandColor  *string `json:"brand_color"`
	WebsiteURL  *string `json:"website_url"`
	SupportURL  *string `json:"support_url"`
	SocialLinks *string `json:"social_links"`
}

type CreateChapterRequest struct {
	// ID is made by the browser. On a bad connection the answer to a save can get lost;
	// the browser then sends the chapter again, and it must not appear twice.
	ID         string `json:"id"`
	Title      string `json:"title"`
	ContentMD  string `json:"content_md"`
	AuthorNote string `json:"author_note"`
	Status     string `json:"status"`     // draft, published, scheduled
	PublishAt  string `json:"publish_at"` // ISO8601, for scheduled
}

type UpdateChapterRequest struct {
	// Base is the updated_at of the version that was changed. When the chapter has
	// changed since, for example on the writer's phone, nothing is saved.
	Base       *time.Time `json:"base"`
	Title      *string    `json:"title"`
	ContentMD  *string    `json:"content_md"`
	AuthorNote *string    `json:"author_note"`
	Status     *string    `json:"status"`
	PublishAt  *string    `json:"publish_at"`
}

type BulkChapterActionRequest struct {
	ChapterIDs []string `json:"chapter_ids"`
	Action     string   `json:"action"`
}

type ValidateCoverRequest struct {
	CoverURL string `json:"cover_url"`
}

type CreateCommentRequest struct {
	Body     string  `json:"body"`
	ParentID *string `json:"parent_id"`
}

type SaveReviewRequest struct {
	Rating int `json:"rating"`
	// Body is missing when somebody only taps a star. What they wrote before then stays.
	Body *string `json:"body"`
}

type CorrectionRequest struct {
	Original   string `json:"original"`
	Suggestion string `json:"suggestion"`
	TextBefore string `json:"text_before"`
	TextAfter  string `json:"text_after"`
}

type CreateReportRequest struct {
	TargetType string `json:"target_type"`
	TargetID   string `json:"target_id"`
	Reason     string `json:"reason"`
	Details    string `json:"details"`
}

type UpdateReportStatusRequest struct {
	Status string `json:"status"`
	Action string `json:"action"`
	Reason string `json:"reason"`
}

// Reasons for a report. The site says them in the reader's language (REPORT_REASONS there).
var reportReasons = map[string]bool{"copyright": true, "spam": true, "abuse": true, "spoiler": true, "adult": true, "hate": true, "other": true}

func ReportReason(reason string) bool { return reportReasons[reason] }

// ModeratorReason is one of these or the moderator's own words. The person concerned reads it.
func ModeratorReason(reason string) bool {
	return strings.TrimSpace(reason) != "" && utf8.RuneCountInString(reason) <= 200
}

type SuspendUserRequest struct {
	Reason string `json:"reason"`
}

type HideNovelRequest struct {
	Hidden bool   `json:"hidden"`
	Reason string `json:"reason"`
}

type ChallengeRequest struct {
	Title       string    `json:"title"`
	Description string    `json:"description"`
	Language    string    `json:"language"`
	MinWords    int       `json:"min_words"`
	StartsAt    time.Time `json:"starts_at"`
	EndsAt      time.Time `json:"ends_at"`
}

type UpdateProgressRequest struct {
	ChapterNumber  int     `json:"chapter_number"`
	ScrollPosition float64 `json:"scroll_position"`
}

// ProgressImport is reading done on a device before its owner signed in.
type ProgressImport struct {
	Slug string `json:"slug"`
	UpdateProgressRequest
	UpdatedAt time.Time `json:"updated_at"`
}

// ===================== API Responses =====================

type PaginatedResponse struct {
	Data       any `json:"data"`
	Page       int `json:"page"`
	PerPage    int `json:"per_page"`
	Total      int `json:"total"`
	TotalPages int `json:"total_pages"`
}

// CreatedNovel is a new work, together with its text if that came with it.
type CreatedNovel struct {
	*Novel
	Chapter *Chapter `json:"chapter,omitempty"`
	// EntryRefused is the code of why it does not take part in the challenge it was written for.
	EntryRefused string `json:"entry_refused,omitempty"`
}

type NovelDetailResponse struct {
	Novel    NovelWithGenres   `json:"novel"`
	Chapters []ChapterListItem `json:"chapters"`
}

type BulkChapterActionResponse struct {
	Message string `json:"message"`
	Count   int    `json:"count"`
}

type ValidateCoverResponse struct {
	CoverURL string `json:"cover_url"`
	Provider string `json:"provider"`
	IsLocal  bool   `json:"is_local"`
}

type ChapterReadResponse struct {
	Chapter       Chapter `json:"chapter"`
	NovelTitle    string  `json:"novel_title"`
	NovelSlug     string  `json:"novel_slug"`
	NovelLanguage string  `json:"novel_language"`
	NovelStatus   string  `json:"novel_status"`
	NovelType     string  `json:"novel_type"`
	NovelCoverURL string  `json:"novel_cover_url"`
	Adult         bool    `json:"adult"`
	// A work in one part is opened without seeing its own page first, so the content
	// warnings from there come with the text.
	OnePart        bool             `json:"one_part"`
	Warnings       []ContentWarning `json:"warnings,omitempty"`
	Author         string           `json:"author"`
	AuthorUsername string           `json:"author_username"`
	AuthorAvatar   string           `json:"author_avatar"`
	AuthorBio      string           `json:"author_bio"`
	AuthorOthers   int              `json:"author_others"`
	SupportURL     string           `json:"support_url"`
	PrevChapter    *int             `json:"prev_chapter"`
	NextChapter    *int             `json:"next_chapter"`
	TotalChaps     int              `json:"total_chapters"`
	CommentCount   int              `json:"comment_count"`
}

type AuthResponse struct {
	User        UserPublic `json:"user"`
	AccessToken string     `json:"access_token,omitempty"`
	CSRFToken   string     `json:"csrf_token,omitempty"`
}

type ErrorResponse struct {
	Error string `json:"error"`
	// Code names a reason that people meet often, so that the site can say it in their language.
	Code    string `json:"code,omitempty"`
	Message string `json:"message,omitempty"`
}
