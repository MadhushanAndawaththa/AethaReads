import { showsAdult } from './adult';
import type { Locale, StoryLanguage } from './i18n';
import type {
  Novel,
  NovelType,
  NovelDetailResponse,
  ChapterReadResponse,
  PaginatedResponse,
  SearchResponse,
  Genre,
  AuthResponse,
  User,
  Comment,
  Review,
  Notification,
  ReadingProgress,
  Chapter,
  ChapterListItem,
  ChapterBulkAction,
  BulkChapterActionResponse,
  ValidatedCover,
  CurrentProfileResponse,
  Report,
  AuditEntry,
  HealthStatus,
  ContentWarning,
  NovelUpdate,
  RankedNovel,
  RankingPeriod,
  Award,
  Challenge,
  ChallengeEntry,
  ChallengeWork,
  ReadingStreak,
  ReadingList,
  ReadingListPage,
  ReviewByReader,
  FollowedAuthor,
  Correction,
  MyNovel,
  NovelStats,
  Usage,
  UserProfile,
} from './types';

// The Next.js server calls the backend directly over the private network. The browser
// uses relative URLs, which the web server (or the Next.js rewrite) forwards.
const API_BASE = typeof window === 'undefined' ? process.env.API_INTERNAL_URL || 'http://localhost:8080' : '';

export class ApiError extends Error {
  /** The status is 0 when no answer came at all. */
  constructor(message: string, public status: number, public code = '') {
    super(message);
  }
}

const send = (url: string, options?: RequestInit): Promise<Response> =>
  fetch(url, options).catch(() => { throw new ApiError('No connection', 0); });

// CSRF token stored in memory. Set after every auth response (login/register/refresh/getMe).
let csrfToken = '';

export function setCsrfToken(token: string) {
  csrfToken = token;
}

let refreshPromise: Promise<boolean> | null = null;

async function fetcher<T>(url: string): Promise<T> {
  const res = await send(`${API_BASE}${url}`, { cache: 'no-store' });
  if (!res.ok) {
    throw new ApiError(`API Error: ${res.status} ${res.statusText}`, res.status);
  }
  return res.json();
}

// Client-side fetcher: relative path so the browser sends the request to the
// Next.js server, which rewrites /api/* → backend via the proxy rule in
// next.config.js. This avoids both CORS issues and Docker hostname resolution.
async function parseClientError(res: Response): Promise<Error> {
  const body = await res.json().catch(() => ({}));
  return new ApiError(body.error ?? `API Error: ${res.status}`, res.status, body.code);
}

function canRetryWithRefresh(url: string, retryAuth: boolean): boolean {
  if (!retryAuth) return false;
  return ![
    '/api/auth/login',
    '/api/auth/register',
    '/api/auth/refresh',
  ].some((path) => url.startsWith(path));
}

/** Asks for a new session. False means that there is none; without an answer, nobody knows. */
async function refreshSession(): Promise<boolean> {
  refreshPromise ??= send('/api/auth/refresh', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  })
    .then(async (res) => {
      if (res.status === 401 || res.status === 403) return false;
      if (!res.ok) throw await parseClientError(res);
      const body = await res.json().catch(() => ({}));
      if (body.csrf_token) setCsrfToken(body.csrf_token);
      return true;
    })
    .finally(() => { refreshPromise = null; });
  return refreshPromise;
}

// Asks who is signed in. The answer also brings the token that every change must carry.
let checking: Promise<AuthResponse> | null = null;

function checkSession(): Promise<AuthResponse> {
  checking ??= authFetcher<AuthResponse>('/api/auth/me')
    .then((answer) => {
      if (answer.csrf_token) setCsrfToken(answer.csrf_token);
      return answer;
    })
    .finally(() => { checking = null; });
  return checking;
}

async function clientFetcher<T>(url: string, options?: RequestInit, retryAuth = true): Promise<T> {
  // On a slow connection people press a button before the page knows who they are.
  if (checking && options?.method && options.method !== 'GET') await checking.catch(() => {});
  // Read the token on every attempt: refreshing the session issues a new one.
  const res = await send(url, {
    credentials: 'include',
    ...options,
    ...(csrfToken && { headers: { ...options?.headers, 'X-CSRF-Token': csrfToken } }),
  });

  if (res.status === 401 && canRetryWithRefresh(url, retryAuth)) {
    const refreshed = await refreshSession();
    if (refreshed) {
      return clientFetcher<T>(url, options, false);
    }
  }

  if (!res.ok) {
    throw await parseClientError(res);
  }
  return res.json();
}

async function authFetcher<T>(url: string, options?: RequestInit): Promise<T> {
  // A browser sets the multipart boundary itself, so uploads must not name a type.
  const type: Record<string, string> = options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' };
  return clientFetcher<T>(url, { ...options, headers: { ...type, ...options?.headers } });
}

interface NovelInput {
  id: string;
  title: string;
  description: string;
  cover_url: string;
  status?: string;
  language: string;
  novel_type: NovelType;
  genre_ids: string[];
  warning_ids: string[];
  tags: string[];
}

export interface ChapterInput {
  title: string;
  content_md: string;
  author_note: string;
  status: string;
  publish_at?: string;
}

type Params = Record<string, string | number | boolean | undefined>;

/** "?a=1&b=2", or nothing. A switch that is on is sent as 1, one that is off not at all. */
function query(params: Params): string {
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== '' && value !== false);
  const text = new URLSearchParams(entries.map(([key, value]) => [key, value === true ? '1' : String(value)])).toString();
  return text && `?${text}`;
}

// Lists leave out stories for adults unless asked. In the browser the visitor's choice
// is at hand; a page made on the server has to pass it.
const withAdult = (params: Params): Params => ({ ...params, adult: params.adult ?? showsAdult() });

export const api = {
  // ── Public Novels ────────────────
  getNovels: (params: {
    page?: number;
    per_page?: number;
    sort?: string;
    status?: string;
    genre?: string;
    language?: string;
    type?: string;
    tag?: string;
    length?: string;
    featured?: boolean;
    adult?: boolean;
  } = {}) =>
    fetcher<PaginatedResponse<Novel>>(`/api/novels${query(withAdult(params))}`),

  getNovelBySlug: (slug: string) =>
    fetcher<NovelDetailResponse>(`/api/novels/${encodeURIComponent(slug)}`),

  getSimilar: (slug: string, adult?: boolean) =>
    fetcher<{ data: Novel[] }>(`/api/novels/${encodeURIComponent(slug)}/similar${query(withAdult({ adult }))}`),

  getChapter: (slug: string, number: number) =>
    fetcher<ChapterReadResponse>(`/api/novels/${encodeURIComponent(slug)}/chapters/${number}`),

  getUpdates: (params: { language?: string; page?: number; per_page?: number; adult?: boolean } = {}) =>
    fetcher<{ data: NovelUpdate[] }>(`/api/updates${query(withAdult(params))}`),

  getRankings: (params: { period?: RankingPeriod; language?: string; limit?: number; adult?: boolean } = {}) =>
    fetcher<{ data: RankedNovel[] }>(`/api/rankings${query(withAdult(params))}`),

  recordView: (slug: string, number: number) =>
    fetch(`/api/novels/${slug}/chapters/${number}/view`, { method: 'POST', credentials: 'include', keepalive: true }),

  /** Counts one use of a tool, without saying whose, so an editor can see which tools earn their place. */
  countUse: (feature: 'listen' | 'quote' | 'offline' | 'translate' | 'import' | 'export' | 'press') => {
    fetch(`/api/use/${feature}`, { method: 'POST', keepalive: true }).catch(() => {});
  },

  getChallenges: () => fetcher<{ data: Challenge[] }>('/api/challenges'),

  getChallenge: (slug: string) =>
    fetcher<{ challenge: Challenge; entries: ChallengeEntry[] }>(`/api/challenges/${encodeURIComponent(slug)}`),

  /** The stories of whoever asks that are in this challenge, and those that fit. */
  getChallengeWorks: (slug: string) =>
    authFetcher<{ data: ChallengeWork[] }>(`/api/author/challenges/${encodeURIComponent(slug)}/works`),

  enterChallenge: (slug: string, novelId: string) =>
    authFetcher<{ message: string }>(`/api/author/challenges/${slug}/enter`, {
      method: 'POST', body: JSON.stringify({ novel_id: novelId }),
    }),

  /** Remembers the language somebody prefers, with or without an account. */
  chooseLanguage: (choice: { language?: Locale; stories?: StoryLanguage }) =>
    authFetcher<{ message: string }>('/api/language', { method: 'PUT', body: JSON.stringify(choice) }),

  getConfig: () => fetcher<{ google_login: boolean }>('/api/config'),

  search: (q: string) =>
    clientFetcher<SearchResponse>(`/api/search${query(withAdult({ q }))}`),

  getGenres: () =>
    fetcher<{ data: Genre[] }>('/api/genres'),

  getContentWarnings: () =>
    fetcher<{ data: ContentWarning[] }>('/api/content-warnings'),

  // ── Auth ────────────────
  register: (email: string, name: string, password: string) =>
    authFetcher<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, name, password }),
    }),

  /** Whom Google has just sent here for the first time. Gone after half an hour. */
  getGoogleNewcomer: () =>
    authFetcher<{ email: string; name: string }>('/api/auth/google/new'),

  joinWithGoogle: (name: string) =>
    authFetcher<AuthResponse>('/api/auth/google/new', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  login: (email: string, password: string) =>
    authFetcher<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  refresh: () =>
    authFetcher<AuthResponse>('/api/auth/refresh', { method: 'POST' }),

  logout: () =>
    authFetcher<{ message: string }>('/api/auth/logout', { method: 'POST' }),

  getMe: checkSession,

  forgotPassword: (email: string) =>
    authFetcher<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (token: string, password: string) =>
    authFetcher<{ message: string; email: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    }),

  verifyEmail: (token: string) =>
    authFetcher<{ message: string }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  resendVerification: () =>
    authFetcher<{ message: string }>('/api/auth/resend-verification', {
      method: 'POST',
    }),

  // ── Author ────────────────
  getMyNovels: () =>
    authFetcher<{ data: Novel[] }>('/api/author/novels'),

  uploadCover: (file: File) => {
    const body = new FormData();
    body.append('cover', file);
    return authFetcher<ValidatedCover>('/api/author/covers', { method: 'POST', body });
  },

  previewChapter: (contentMd: string) =>
    authFetcher<{ content: string }>('/api/author/preview', {
      method: 'POST', body: JSON.stringify({ content_md: contentMd }),
    }),

  getMyNovel: (id: string) =>
    authFetcher<MyNovel>(`/api/author/novels/${id}`),

  /** The id is made here, like that of a chapter. */
  createNovel: (data: NovelInput) =>
    authFetcher<Novel>('/api/author/novels', {
      method: 'POST', body: JSON.stringify(data),
    }),

  /** A short story or a poem, together with its text, and entered in the challenge it was written for. */
  createPiece: (data: NovelInput & { chapter: ChapterInput & { id: string }; challenge?: string }) =>
    authFetcher<Novel & { chapter: Chapter; entry_refused?: string }>('/api/author/novels', {
      method: 'POST', body: JSON.stringify(data),
    }),

  updateNovel: (id: string, data: Record<string, unknown>) =>
    authFetcher<Novel>(`/api/author/novels/${id}`, {
      method: 'PUT', body: JSON.stringify(data),
    }),

  deleteNovel: (id: string) =>
    authFetcher<{ message: string }>(`/api/author/novels/${id}`, { method: 'DELETE' }),

  getMyChapters: (novelId: string) =>
    authFetcher<{ data: ChapterListItem[] }>(`/api/author/novels/${novelId}/chapters`),

  bulkChapterAction: (novelId: string, data: { chapter_ids: string[]; action: ChapterBulkAction }) =>
    authFetcher<BulkChapterActionResponse>(`/api/author/novels/${novelId}/chapters/bulk`, {
      method: 'POST', body: JSON.stringify(data),
    }),

  getNovelStats: (id: string) =>
    authFetcher<NovelStats>(`/api/author/novels/${id}/stats`),

  /** The whole story as a Word file. */
  exportNovel: async (id: string): Promise<Blob> => {
    const get = () => send(`/api/author/novels/${id}/export`, { credentials: 'include' });
    let res = await get();
    if (res.status === 401 && (await refreshSession())) res = await get();
    if (!res.ok) throw await parseClientError(res);
    return res.blob();
  },

  getCorrections: (novelId: string) =>
    authFetcher<{ data: Correction[] }>(`/api/author/novels/${novelId}/corrections`),

  resolveCorrection: (id: string, action: 'apply' | 'done' | 'decline') =>
    authFetcher<{ message: string }>(`/api/author/corrections/${id}`, { method: 'PUT', body: JSON.stringify({ action }) }),

  /** The id is made here, so that sending a chapter again after a lost answer does not add it twice. */
  createChapter: (novelId: string, id: string, data: ChapterInput) =>
    authFetcher<Chapter>(`/api/author/novels/${novelId}/chapters`, {
      method: 'POST', body: JSON.stringify({ id, ...data }),
    }),

  /** `base` is the version that was changed (its updated_at). If the site has a newer one, it answers 409. */
  updateChapter: (chapterId: string, base: string, data: ChapterInput) =>
    authFetcher<Chapter>(`/api/author/chapters/${chapterId}`, {
      method: 'PUT', body: JSON.stringify({ base, ...data }),
    }),

  getChapterForEdit: (chapterId: string) =>
    authFetcher<Chapter>(`/api/author/chapters/${chapterId}`),

  deleteChapter: (chapterId: string) =>
    authFetcher<{ message: string }>(`/api/author/chapters/${chapterId}`, { method: 'DELETE' }),

  getAuthorStats: () =>
    authFetcher<{ total_novels: number; total_chapters: number; total_views: number; total_follows: number }>('/api/author/stats'),

  // ── Comments ────────────────
  getComments: (chapterId: string, page = 1) =>
    clientFetcher<PaginatedResponse<Comment>>(`/api/chapters/${chapterId}/comments?page=${page}`),

  createComment: (chapterId: string, body: string, parentId?: string) =>
    authFetcher<Comment>(`/api/chapters/${chapterId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body, parent_id: parentId }),
    }),

  deleteComment: (commentId: string) =>
    authFetcher<{ message: string }>(`/api/comments/${commentId}`, { method: 'DELETE' }),

  // ── Hearts and corrections ────────────────
  getLike: (chapterId: string) =>
    clientFetcher<{ liked: boolean; count: number }>(`/api/chapters/${chapterId}/like`),

  setLike: (chapterId: string, liked: boolean) =>
    clientFetcher<{ liked: boolean; count: number }>(`/api/chapters/${chapterId}/like`, { method: liked ? 'POST' : 'DELETE' }),

  suggestCorrection: (chapterId: string, data: { original: string; suggestion: string; text_before: string; text_after: string }) =>
    authFetcher<{ message: string }>(`/api/chapters/${chapterId}/corrections`, { method: 'POST', body: JSON.stringify(data) }),

  // ── Ratings ────────────────
  getReviews: (slug: string, page = 1) =>
    clientFetcher<PaginatedResponse<Review>>(`/api/novels/${slug}/reviews?page=${page}`),

  getMyReview: (slug: string) =>
    authFetcher<{ review: Review | null; has_read: boolean }>(`/api/novels/${slug}/reviews/mine`),

  /** Rates a story, or changes the rating given before. Without a body, the words written before stay. */
  saveReview: (slug: string, rating: number, body?: string) =>
    authFetcher<Review>(`/api/novels/${slug}/reviews`, { method: 'POST', body: JSON.stringify({ rating, body }) }),

  deleteMyReview: (slug: string) =>
    authFetcher<{ message: string }>(`/api/novels/${slug}/reviews/mine`, { method: 'DELETE' }),

  voteReview: (reviewId: string, helpful: boolean) =>
    authFetcher<{ helpful_count: number }>(`/api/reviews/${reviewId}/vote`, {
      method: 'POST', body: JSON.stringify({ helpful }),
    }),

  // ── Follows ────────────────
  followNovel: (slug: string) =>
    authFetcher<{ message: string; following: boolean }>(`/api/novels/${slug}/follow`, { method: 'POST' }),

  unfollowNovel: (slug: string) =>
    authFetcher<{ message: string; following: boolean }>(`/api/novels/${slug}/follow`, { method: 'DELETE' }),

  checkFollowing: (slug: string) =>
    authFetcher<{ following: boolean }>(`/api/novels/${slug}/following`),

  getFollowedNovels: () =>
    authFetcher<{ data: Novel[] }>('/api/user/follows'),

  setFollowAuthor: (username: string, on: boolean) =>
    authFetcher<{ following: boolean }>(`/api/users/${encodeURIComponent(username)}/follow`, { method: on ? 'POST' : 'DELETE' }),

  checkFollowingAuthor: (username: string) =>
    authFetcher<{ following: boolean }>(`/api/users/${encodeURIComponent(username)}/following`),

  getFollowedAuthors: () =>
    authFetcher<{ data: FollowedAuthor[] }>('/api/user/authors'),

  // ── Reading lists ────────────────
  /** My lists, "Read later" first. With a story, each says whether it holds it. */
  getMyLists: (novelSlug?: string) =>
    authFetcher<{ data: ReadingList[] }>(`/api/user/lists${query({ novel: novelSlug })}`),

  createList: (name: string) =>
    authFetcher<ReadingList>('/api/user/lists', { method: 'POST', body: JSON.stringify({ name }) }),

  updateList: (id: string, name: string, isPublic: boolean) =>
    authFetcher<{ message: string }>(`/api/user/lists/${id}`, { method: 'PUT', body: JSON.stringify({ name, is_public: isPublic }) }),

  deleteList: (id: string) =>
    authFetcher<{ message: string }>(`/api/user/lists/${id}`, { method: 'DELETE' }),

  /** The list id "later" is "Read later". */
  setSaved: (listId: string, novelSlug: string, saved: boolean) =>
    authFetcher<{ saved: boolean }>(`/api/user/lists/${listId}/novels/${novelSlug}`, { method: saved ? 'PUT' : 'DELETE' }),

  /** A public list, as anybody sees it. */
  getPublicList: (id: string, adult?: boolean) =>
    fetcher<ReadingListPage>(`/api/lists/${encodeURIComponent(id)}${query(withAdult({ adult }))}`),

  /** One of my own lists, private ones included. */
  getMyList: (id: string) =>
    authFetcher<ReadingListPage>(`/api/lists/${id}${query(withAdult({}))}`),

  // ── Notices on this device ────────────────
  getPushKey: () => fetcher<{ key: string }>('/api/push/key'),

  turnPushOn: (subscription: PushSubscriptionJSON, language: Locale) =>
    authFetcher<{ message: string }>('/api/user/push', { method: 'POST', body: JSON.stringify({ ...subscription, language }) }),

  turnPushOff: (endpoint: string) =>
    authFetcher<{ message: string }>('/api/push/off', { method: 'POST', body: JSON.stringify({ endpoint }) }),

  // ── Notifications ────────────────
  getNotifications: (limit = 50) =>
    authFetcher<{ data: Notification[]; unread_count: number }>(`/api/user/notifications?limit=${limit}`),

  markNotificationsRead: () =>
    authFetcher<{ message: string }>('/api/user/notifications/read', { method: 'POST' }),

  getMyProfile: () =>
    authFetcher<CurrentProfileResponse>('/api/user/profile'),

  uploadAvatar: (file: File) => {
    const body = new FormData();
    body.append('photo', file);
    return authFetcher<{ avatar_url: string }>('/api/user/avatar', { method: 'POST', body });
  },

  deleteAvatar: () =>
    authFetcher<{ message: string }>('/api/user/avatar', { method: 'DELETE' }),

  updateMyProfile: (data: {
    display_name?: string;
    bio?: string;
    website_url?: string;
    support_url?: string;
    social_links?: string;
  }) =>
    authFetcher<{ user: User }>('/api/user/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  /** `mailed` says that a link is on its way to the new address, which has to be opened. */
  changeEmail: (email: string, password: string) =>
    authFetcher<{ mailed: boolean }>('/api/user/email', { method: 'POST', body: JSON.stringify({ email, password }) }),

  changePassword: (currentPassword: string, newPassword: string) =>
    authFetcher<{ message: string }>('/api/user/password', {
      method: 'POST',
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    }),

  /** Takes the account and everything in it off the site. People without a password type their username instead. */
  deleteAccount: (proof: { password: string } | { username: string }) =>
    authFetcher<{ message: string }>('/api/user/delete', { method: 'POST', body: JSON.stringify(proof) }),

  // ── User Profile ────────────────
  getUserProfile: (username: string, adult?: boolean) =>
    fetcher<{ user: UserProfile; novels: Novel[]; hidden_adult: number; lists: ReadingList[]; awards: Award[]; reviews: ReviewByReader[] }>(
      `/api/users/${encodeURIComponent(username)}${query(withAdult({ adult }))}`),

  // ── Reading Progress ────────────────
  updateProgress: (slug: string, chapterNumber: number, scrollPosition: number) =>
    authFetcher<{ message: string }>(`/api/novels/${slug}/progress`, {
      method: 'PUT',
      body: JSON.stringify({ chapter_number: chapterNumber, scroll_position: scrollPosition }),
      keepalive: true, // also arrives when it is sent while the reader leaves the page
    }),

  getProgress: (slug: string) =>
    authFetcher<{ progress: ReadingProgress | null }>(`/api/novels/${slug}/progress`),

  getAllProgress: () =>
    authFetcher<{ data: ReadingProgress[] }>('/api/user/progress'),

  /** Takes a story off the reading list. */
  forgetProgress: (slug: string) =>
    authFetcher<{ message: string }>(`/api/novels/${slug}/progress`, { method: 'DELETE' }),

  /** Adds what was read on this device before signing in. */
  importProgress: (items: { slug: string; chapter_number: number; scroll_position: number; updated_at: string }[]) =>
    authFetcher<{ message: string }>('/api/user/progress/import', { method: 'POST', body: JSON.stringify(items) }),

  getStreak: () => authFetcher<ReadingStreak>('/api/user/streak'),

  createReport: (data: { target_type: string; target_id: string; reason: string; details?: string }) =>
    authFetcher<Report>('/api/reports', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getAdminReports: (status = 'pending', limit = 50) =>
    authFetcher<{ data: Report[] }>(`/api/admin/reports?status=${encodeURIComponent(status)}&limit=${limit}`),

  updateAdminReport: (id: string, data: { status?: string; action?: string; reason?: string }) =>
    authFetcher<{ message: string }>(`/api/admin/reports/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  getAdminNovels: (q = '') =>
    authFetcher<{ data: Novel[] }>(`/api/admin/novels?q=${encodeURIComponent(q)}`),

  setNovelHidden: (id: string, hidden: boolean, reason = '') =>
    authFetcher<{ message: string }>(`/api/admin/novels/${id}/hidden`, {
      method: 'PUT', body: JSON.stringify({ hidden, reason }),
    }),

  setNovelFeatured: (id: string, featured: boolean) =>
    authFetcher<{ message: string }>(`/api/admin/novels/${id}/featured`, {
      method: 'PUT', body: JSON.stringify({ featured }),
    }),

  getAdminUsers: (q = '') =>
    authFetcher<{ data: User[] }>(`/api/admin/users?q=${encodeURIComponent(q)}`),

  createChallenge: (data: { title: string; description: string; language: string; min_words: number; starts_at: string; ends_at: string }) =>
    authFetcher<Challenge>('/api/admin/challenges', { method: 'POST', body: JSON.stringify(data) }),

  deleteChallenge: (id: string) =>
    authFetcher<{ message: string }>(`/api/admin/challenges/${id}`, { method: 'DELETE' }),

  setChallengeWinners: (id: string, novelIds: string[]) =>
    authFetcher<{ message: string }>(`/api/admin/challenges/${id}/winners`, { method: 'PUT', body: JSON.stringify({ novel_ids: novelIds }) }),

  getUsage: () =>
    authFetcher<{ data: Usage[] }>('/api/admin/usage'),

  getHistory: (accounts: boolean, q: string, page: number) =>
    authFetcher<PaginatedResponse<AuditEntry>>(`/api/admin/audit-logs?${accounts ? 'accounts=1&' : ''}q=${encodeURIComponent(q)}&page=${page}`),

  getAdminUser: (id: string) =>
    authFetcher<User>(`/api/admin/users/${id}`),

  suspendUser: (id: string, reason: string) =>
    authFetcher<{ message: string }>(`/api/admin/users/${id}/suspend`, {
      method: 'PUT',
      body: JSON.stringify({ reason }),
    }),

  unsuspendUser: (id: string) =>
    authFetcher<{ message: string }>(`/api/admin/users/${id}/suspend`, {
      method: 'DELETE',
    }),

  getHealth: () =>
    clientFetcher<HealthStatus>('/api/health'),
};
