// API Types matching the Go backend models
import type { Locale } from './i18n';

export type NovelLanguage = Locale | 'bilingual';

/** What people write: a story in chapters, or one text to be read in one go. */
export const NOVEL_TYPES = ['web_novel', 'short_story', 'poetry'] as const;
export type NovelType = (typeof NOVEL_TYPES)[number];

export interface Novel {
  id: string;
  title: string;
  slug: string;
  author: string;
  author_id?: string;
  artist: string;
  description: string;
  cover_url: string;
  status: string;
  language: NovelLanguage;
  novel_type: NovelType;
  year: number;
  rating: number;
  rating_count: number;
  views: number;
  chapter_count: number;
  follower_count: number;
  word_count: number;
  tags: string[];
  featured: boolean;
  /** Carries the sexual-content warning. Lists leave these out unless asked. */
  adult: boolean;
  /** The first lines of a poem, or of a story without a description. */
  opening?: string;
  hidden?: boolean;
  hidden_reason?: string;
  first_published_at?: string | null;
  last_chapter_at?: string | null;
  author_username?: string;
  author_avatar?: string;
  support_url?: string;
  created_at: string;
  updated_at: string;
}

export interface Genre {
  id: string;
  name: string;
  slug: string;
  name_si: string;
  name_ta: string;
}

export interface ContentWarning {
  id: string;
  name: string;
  slug: string;
  description: string;
}

export interface NovelUpdate extends Novel {
  latest_chapter_number: number;
  latest_chapter_title: string;
}

export interface RankedNovel extends Novel {
  period_views: number;
}

export type RankingPeriod = 'rising' | 'daily' | 'weekly' | 'monthly' | 'all';

export interface Challenge {
  id: string;
  slug: string;
  title: string;
  description: string;
  language: '' | NovelLanguage;
  min_words: number;
  starts_at: string;
  ends_at: string;
  entry_count: number;
}

/** A story entered in a challenge, with the place it won, if any. */
export interface ChallengeEntry extends Novel {
  place: number | null;
}

/** A story of the writer who looks at a challenge: it is entered, or it could be. */
export interface ChallengeWork {
  id: string;
  title: string;
  chapter_count: number;
  word_count: number;
  entered: boolean;
}

export interface Award {
  challenge_title: string;
  challenge_slug: string;
  place: number;
}

export interface ReadingStreak {
  current: number;
  longest: number;
  read_today: boolean;
}

export interface NovelWithGenres extends Novel {
  genres: Genre[];
  warnings: ContentWarning[];
  awards?: Award[];
}

/** A work as its writer sees it. */
export interface MyNovel {
  novel: NovelWithGenres;
  pending_corrections: number;
  /** The running challenge that it is entered in. */
  challenge: Challenge | null;
}

export interface AuthorProfileSettings {
  user_id: string;
  brand_color: string;
  website_url: string;
  support_url: string;
  social_links: string;
  total_views: number;
  total_followers: number;
  created_at: string;
  updated_at: string;
}

export interface Chapter {
  id: string;
  novel_id: string;
  chapter_number: number;
  title: string;
  content: string;
  content_md?: string;
  /** What the writer says to readers after the chapter. Not part of the story. */
  author_note: string;
  word_count: number;
  views: number;
  like_count: number;
  status: string;
  published_at?: string;
  created_at: string;
  updated_at: string;
}

export interface ChapterListItem {
  id: string;
  novel_id: string;
  chapter_number: number;
  title: string;
  word_count: number;
  views: number;
  like_count: number;
  status: string;
  published_at?: string;
  created_at: string;
}

export type ChapterBulkAction = 'publish' | 'draft' | 'delete';

export interface BulkChapterActionResponse {
  message: string;
  count: number;
}

export interface ValidatedCover {
  cover_url: string;
  provider: string;
  is_local: boolean;
}

export interface PaginatedResponse<T> {
  data: T[];
  page: number;
  per_page: number;
  total: number;
  total_pages: number;
}

export interface NovelDetailResponse {
  novel: NovelWithGenres;
  chapters: ChapterListItem[];
}

export interface ChapterReadResponse {
  chapter: Chapter;
  novel_title: string;
  novel_slug: string;
  novel_language: NovelLanguage;
  novel_status: string;
  novel_type: NovelType;
  novel_cover_url: string;
  adult: boolean;
  /** The whole work is this one text. */
  one_part: boolean;
  /** Sent with a work in one part, whose readers never saw the page of the story. */
  warnings?: ContentWarning[];
  author: string;
  author_username?: string;
  author_avatar: string;
  /** The beginning of what the writer says about themselves. */
  author_bio: string;
  /** How many other works by this writer there are. */
  author_others: number;
  support_url?: string;
  prev_chapter: number | null;
  next_chapter: number | null;
  total_chapters: number;
  comment_count: number;
}

export interface SearchResponse {
  data: Novel[];
  writers: WriterFound[];
  query: string;
}

// ===================== Auth & User =====================

export interface User {
  id: string;
  email: string;
  username: string;
  display_name: string;
  avatar_url: string;
  role: string;
  bio: string;
  email_verified: boolean;
  /** False for people who only ever signed in with Google. */
  has_password: boolean;
  /** Of the site. Empty for people who never chose one. */
  language: Locale | '';
  created_at: string;
  suspended_at?: string | null;
}

export interface AuthResponse {
  user: User;
  access_token?: string;
  csrf_token?: string;
}

// ===================== Community =====================

export interface Comment {
  id: string;
  chapter_id: string;
  /** Null when the account is gone. */
  user_id: string | null;
  parent_id?: string;
  path: string;
  depth: number;
  body: string;
  username: string;
  display_name: string;
  avatar_url: string;
  /** Written by the author of this story. */
  is_author: boolean;
  /** Only its place is left, because of the answers below it. */
  removed?: boolean;
  hidden?: boolean;
  hidden_reason?: string;
  created_at: string;
  updated_at: string;
}

export interface Review {
  id: string;
  novel_id: string;
  user_id: string;
  overall_rating: number;
  title: string;
  body: string;
  helpful_count: number;
  username: string;
  display_name: string;
  avatar_url: string;
  hidden?: boolean;
  hidden_reason?: string;
  created_at: string;
  updated_at: string;
}

export interface Report {
  id: string;
  reporter_id: string | null;
  target_type: string;
  target_id: string;
  reason: string;
  details: string;
  status: string;
  reviewed_by?: string | null;
  reporter_username?: string;
  reporter_display_name?: string;
  target_preview?: string;
  target_link?: string;
  created_at: string;
  resolved_at?: string | null;
}

/** Who did what, and to which story, challenge or person. The person wrote the story, comment or review. */
export interface AuditEntry {
  id: string;
  action: string;
  kind: string;
  actor: string;
  person: string;
  title: string;
  details: { hidden?: boolean; featured?: boolean; stories?: number; action?: string; reason?: string; email?: string; before?: string; ip?: string };
  created_at: string;
}

export interface HealthStatus {
  status: string;
  service: string;
  version: string;
  postgres: boolean;
  redis: boolean;
  timestamp: string;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  is_read: boolean;
  created_at: string;
}

export interface ReadingProgress {
  id: string;
  user_id: string;
  novel_id: string;
  novel_slug: string;
  novel_title: string;
  novel_author: string;
  novel_language: NovelLanguage;
  novel_status: string;
  novel_cover_url: string;
  chapter_count: number;
  unread_chapters: number;
  chapter_number: number;
  scroll_position: number;
  finished: boolean;
  updated_at: string;
}

/** A reader's own shelf. The one without a name is "Read later". */
export interface ReadingList {
  id: string;
  name: string;
  is_public: boolean;
  count: number;
  /** Holds the story that was asked about. */
  has: boolean;
  /** Its newest stories. Only sent for the page of its owner. */
  covers?: Pick<Novel, 'title' | 'author' | 'cover_url'>[];
}

export interface ReadingListPage extends ReadingList {
  owner_id: string;
  owner_name: string;
  owner_username: string;
  mine: boolean;
  novels: Novel[];
}

export interface FollowedAuthor {
  username: string;
  display_name: string;
  avatar_url: string;
}

export interface WriterFound extends FollowedAuthor {
  works: number;
}

/** What somebody wrote about a story, for the page of that person. */
export interface ReviewByReader {
  id: string;
  overall_rating: number;
  body: string;
  created_at: string;
  novel_title: string;
  novel_slug: string;
  novel_author: string;
  novel_cover_url: string;
}

/** A mistake a reader pointed out. Only the writer of the story sees it. */
export interface Correction {
  id: string;
  chapter_id: string;
  chapter_number: number;
  chapter_title: string;
  original: string;
  suggestion: string;
  text_before: string;
  text_after: string;
  reader: string;
  created_at: string;
}

export interface NovelStats {
  days: { day: string; reads: number }[];
  chapters: { number: number; title: string; reads: number; likes: number; comments: number }[];
  followers: number;
  saves: number;
}

export interface Usage {
  feature: string;
  uses: number;
  /** Null when the site does not know who used it. */
  people: number | null;
}

export interface UserProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string;
  role: string;
  bio: string;
  created_at: string;
  author_profile?: AuthorProfileSettings;
}

export interface CurrentProfileResponse {
  user: User;
  author_profile: AuthorProfileSettings;
  /** The address that takes over as soon as the link in its mailbox is opened. */
  new_email: string;
  /** A new address has to be confirmed. Otherwise it counts at once. */
  email_links: boolean;
}

export type ReadingTheme = 'light' | 'dark' | 'sepia';

export interface ReadingSettings {
  fontSize: number;
  lineHeight: number;
  fontFamily: 'sans' | 'serif';
  maxWidth: number;
}
