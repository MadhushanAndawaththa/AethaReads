<h1 align="center">AethaReads</h1>

<p align="center">
    Short web novels, stories and poems in Sinhala, English and Tamil: a place for Sri Lankans to read and publish.
</p>

<p align="center">
    <img src="https://img.shields.io/badge/Go-1.27-00ADD8?style=flat-square&logo=go&logoColor=white" alt="Go 1.27" />
    <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
    <img src="https://img.shields.io/badge/Redis-7-DC382D?style=flat-square&logo=redis&logoColor=white" alt="Redis 7" />
    <img src="https://img.shields.io/badge/Playwright-E2E-2EAD33?style=flat-square&logo=playwright&logoColor=white" alt="Playwright" />
    <img src="https://img.shields.io/badge/Vitest-Unit_Tests-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest" />
    <img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT License" />
</p>

<p align="center">
    <a href="#quick-start">Quick Start</a> ·
    <a href="#features">Features</a> ·
    <a href="docs/FEATURES.md">Why each one</a> ·
    <a href="#architecture">Architecture</a> ·
    <a href="#api-reference">API</a> ·
    <a href="#testing">Testing</a> ·
    <a href="#project-structure">Structure</a>
</p>

---

## Quick Start

You need Docker.

```bash
git clone https://github.com/MadhushanAndawaththa/AethaReads.git
cd AethaReads
docker compose up --build
```

Open **http://localhost:3001**. The development setup fills an empty database with ten short demo stories and poems in Sinhala, English and Tamil, and two accounts:

| Account | Password |
|---------|----------|
| `writer@aetha.local` | `aetha-demo-password` |
| `admin@aetha.local` | `aetha-demo-password` |

The API is on port 8080, PostgreSQL on 5433 and Redis on 6390, all reachable from your own machine only. Change them with `DEV_WEB_PORT`, `DEV_API_PORT`, `DEV_DB_PORT` and `DEV_REDIS_PORT`.

**To put the site online, follow [DEPLOY.md](DEPLOY.md).** Production never creates demo content.

To work on the code with live reload, keep the database running and start the two halves yourself:

```bash
docker compose up -d postgres redis
cd backend && cp .env.example .env && go run ./cmd/server     # port 8080
cd frontend && cp .env.local.example .env.local && npm install && npm run dev   # port 3000
```

---

## Features

A feature is here only if somebody needs it. [docs/FEATURES.md](docs/FEATURES.md) names that person, the evidence, and the ideas that were left out on purpose.

**Reading**
- Choose your language once: from then on the site opens in it and lists show the stories written in it, on every device where you sign in. The stories can be in another language than the site
- Short stories first: reading time on every story, a "Finish in one sitting" shelf, new and rising stories, and filters for length, status and genre
- Poems open at the text and show their first lines in lists. A story in one piece opens at its text too
- A quiet reader with light, dark and ola-leaf themes, text size, spacing, font and keyboard shortcuts
- Listen to a chapter with the voice of the phone or computer
- Search finds Sinhala and Tamil titles typed in English letters
- No account needed to read. Your place is kept on the device, or in your library on every device once you sign in
- The site asks for an account only when a button needs one, and then does what was pressed. Joining takes an email address, a name in any script and a password
- Follow a story or a writer, with a notice on the phone if you want one. Save stories for later or in lists of your own
- The end of a story and the search lead to the page of its writer, where novels, short stories and poems stand apart
- Your own page shows your reviews and the lists you made public. What you read and whom you follow stays private
- Chapters can be saved for offline reading, and the site installs like an app
- Stories for adults stay hidden until a reader switches them on
- Machine translation of a chapter between the three languages

**Writing**
- Three kinds of work: a novel in chapters, a short story, a poem. A story or a poem is published from one page
- Every account can write. What has just come out opens as readers see it, with the link to send to them
- Type Sinhala with English letters (`mama gedhara yanavaa` becomes මම ගෙදර යනවා)
- Open a Word file, also one in an old Sinhala or Tamil font (FM Abhaya, Bamini), and download a whole story as Word
- Unsaved text is kept on the device, drafts save themselves, and chapters can be scheduled
- Statistics that show where readers stop, a note under a chapter, and a link for tips
- Writing challenges with a deadline, a minimum length, an entry list and winners. A text written for one is entered by itself, and its writer is told what is still missing

**Between readers and writers**
- Hearts, one-tap ratings, reviews, comments, and lines or whole poems shared as pictures
- Readers point out a mistake in private, and the writer accepts it with one tap

**Running the site**
- Menus in Sinhala, English and Tamil
- Reports, take-downs and suspensions (the person concerned is told the reason), featured stories, challenges, a history of who decided what, usage figures and a health page under `/admin`
- `/admin/usage` shows which features people really use
- Share cards, sitemap and structured data, so stories travel well on WhatsApp, Facebook and Google

---

## Architecture

```mermaid
flowchart LR
        Reader([Reader / Author Browser])
        FE[Next.js 16 App Router\nReact 19 + Tailwind CSS]
        API[Go Fiber API\nJWT Auth + Business Logic]
        PG[(PostgreSQL 16)]
        RD[(Redis 7)]

        Reader --> FE
        FE -->|REST requests| API
        API --> PG
        API --> RD
        FE -->|SSR / ISR pages| Reader
```

**Request flow:**

1. **Render** — Next.js serves landing, browse, novel, dashboard, and reader routes using App Router patterns.
2. **Fetch** — frontend server components and client modules call the Go Fiber API.
3. **Resolve** — the backend reads from PostgreSQL, checks Redis for hot-path catalog data, and applies auth/role rules.
4. **Respond** — Next.js renders SEO-friendly pages while client components manage reader settings, comments, follows, and dashboard actions.
5. **Persist** — reading progress, reviews, follows, profile changes, and author content updates are stored through repository-backed handlers.

### Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | Next.js 16 · React 19 · TypeScript · Tailwind CSS |
| **Backend** | Go 1.27 · Fiber v2 · sqlx |
| **Database** | PostgreSQL 16 |
| **Cache** | Redis 7 |
| **Auth** | JWT cookies · refresh tokens · Google OAuth |
| **Testing** | Vitest · Playwright · Go tests |
| **Dev Environment** | Docker Compose |

### Design Priorities

- **Fast reading experience** — reader UX stays lightweight even as community features expand.
- **The reader's own language first** — Sinhala, English and Tamil, [in that order of priority](docs/FEATURES.md#the-order-of-languages).
- **Creator workflows** — authors have a dedicated dashboard instead of being treated as an admin edge case.
- **SEO-friendly discovery** — novel and chapter routes expose metadata and structured data for crawlable public pages.
- **Production-minded foundations** — Redis caching, secure cookie auth, scoped rate limiting, and Dockerized services are already in place.

---

## API Reference

These are the main ones. `backend/internal/router/router.go` lists every route, with who may call it and how often.

### Public Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Health check |
| `GET` | `/api/novels` | Paginated novel catalog |
| `GET` | `/api/novels/:slug` | Novel detail with chapter list |
| `GET` | `/api/novels/:slug/chapters/:number` | Chapter content |
| `GET` | `/api/novels/:slug/similar` | What to read next |
| `GET` | `/api/search?q=` | Search stories and writers, also in English letters |
| `GET` | `/api/rankings?period=` | `rising`, `daily`, `weekly`, `monthly` or `all` |
| `GET` | `/api/lists/:id` | A reading list, if it is public or yours |
| `GET` | `/api/genres` | List all genres |
| `PUT` | `/api/language` | Remember the preferred language of the site and of the stories, also in the account of whoever is signed in |
| `GET` | `/api/users/:username` | What a profile shows: works, awards, public lists and reviews |

### Authenticated Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/auth/register` | Create an account from an email address, a name and a password |
| `POST` | `/api/auth/login` | Login and issue cookies |
| `POST` | `/api/auth/refresh` | Refresh access token |
| `POST` | `/api/auth/logout` | Revoke session |
| `GET` `POST` | `/api/auth/google/new` | Somebody new came through Google: the name to confirm, then the account |
| `GET` | `/api/auth/me` | Current authenticated user |
| `GET` | `/api/user/profile` | Current user profile |
| `PUT` | `/api/user/profile` | Update reader/author profile |
| `POST` | `/api/user/email` | Change the email address, with the password as proof |
| `POST` | `/api/user/delete` | Delete the own account, with the password as proof |
| `PUT` | `/api/novels/:slug/progress` | Remember the reader's place |
| `POST` | `/api/novels/:slug/follow` | Follow a story |
| `POST` | `/api/users/:username/follow` | Follow a writer |
| `PUT` | `/api/user/lists/:id/novels/:slug` | Save a story to a list (`later` is the built-in one) |
| `POST` | `/api/novels/:slug/reviews` | Rate a story, with or without words |
| `POST` | `/api/chapters/:id/corrections` | Point out a mistake to the writer |
| `GET` | `/api/author/novels` | List authored novels |
| `GET` | `/api/author/novels/:id` | Fetch one authored novel, and the running challenge it is entered in |
| `POST` | `/api/author/novels` | Create a novel, or a story or poem together with its text, also for a challenge |
| `PUT` | `/api/author/novels/:id` | Update novel metadata |
| `DELETE` | `/api/author/novels/:id` | Delete novel |
| `POST` | `/api/author/novels/:id/chapters` | Create chapter |
| `PUT` | `/api/author/chapters/:id` | Update chapter |
| `DELETE` | `/api/author/chapters/:id` | Delete chapter |
| `GET` | `/api/author/novels/:id/stats` | Reads per day and per chapter |
| `GET` | `/api/author/novels/:id/corrections` | Mistakes that readers pointed out |
| `GET` | `/api/author/novels/:id/export` | The whole story as a Word file |
| `GET` | `/api/author/challenges/:slug/works` | The writer's own works that are in a challenge or could be |
| `POST` | `/api/author/challenges/:slug/enter` | Enter one of them |

### Catalog Query Parameters

| Param | Default | Options |
|-------|---------|---------|
| `page` | `1` | Positive integer |
| `per_page` | `20` | `1-50` |
| `sort` | `updated` | `updated`, `popular`, `rating`, `title`, `newest` |
| `status` | `all` | `all`, `ongoing`, `completed` |
| `type` | — | `web_novel`, `short_story`, `poetry`, or `prose` for the first two |
| `genre` | — | Genre slug |
| `language` | `all` | `si`, `en`, `ta` (texts in mixed languages belong to each), or `all` with Tamil last |
| `length` | — | `short`, `medium`, `long` |
| `tag` | — | Tag text |
| `adult` | — | `1` includes stories for adults |

---

## Testing

### Backend

```bash
cd backend
go test ./...
```

Backend coverage includes router-level security behavior, repository-backed handlers, and the evolving Fiber API surface.

### Frontend

```bash
cd frontend
npm run test:unit
npm run lint
```

### End-to-End

```bash
cd frontend
npm run test:e2e
```

These run against the Docker setup on port 3001. One part opens every page, and measures them on the narrowest phones in Sinhala and Tamil. The other follows whole journeys: joining by way of a button, confirming an address, publishing a story or a poem, writing for a challenge, taking a story down, writing on two devices, choosing a language, reading, coming back on another device, listening, saving, correcting, Word files, stories for adults, phone notices, translation, offline reading, profiles, a new email address and deleting an account. Install the browser once with `npx playwright install chromium`.

One run signs up twenty-two test accounts, and the site accepts 30 sign-ups in five minutes from one address. Wait a few minutes before running everything again.

### API smoke test

```bash
python scripts/api_smoke_test.py
```

---

## Project Structure

```text
AethaReads/
├── backend/
│   ├── cmd/server/main.go
│   ├── internal/
│   │   ├── cache/          # Redis-backed cache helpers
│   │   ├── config/         # Environment configuration
│   │   ├── content/        # Markdown to safe HTML
│   │   ├── database/       # Postgres, Redis, migrations, seed logic
│   │   ├── email/          # Outgoing mail in three languages
│   │   ├── handlers/       # HTTP handlers
│   │   ├── manuscript/     # Stories as Word files
│   │   ├── middleware/     # JWT and request middleware
│   │   ├── models/         # Domain models and request payloads
│   │   ├── phonetic/       # Search across Sinhala, Tamil and English letters
│   │   ├── push/           # Notices on phones and computers
│   │   ├── repository/     # SQL access layer
│   │   └── router/         # Route setup and HTTP middleware
│   ├── migrations/
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── app/            # App Router pages and layouts
│   │   ├── components/     # Reader, browse, dashboard, and auth UI
│   │   └── lib/            # API client, security helpers, types, utilities
│   ├── tests/e2e/          # Playwright specs
│   └── package.json
├── deploy/                 # Caddy (HTTPS) and backup configuration
├── docs/FEATURES.md        # Why each feature is here
├── scripts/                # API smoke test
├── docker-compose.yml      # Development, with demo stories
├── docker-compose.prod.yml # Public server
├── DEPLOY.md
├── roadmap_v3.md
└── roadmap_v5.md
```

---

## Development Notes

- Interface text lives in `frontend/src/lib/i18n.ts`, the three languages side by side. A missing translation is a type error.
- Chapters are written in Markdown. The backend turns them into clean HTML once, when they are saved.
- Database changes are numbered files in `backend/migrations`, built into the server and run when it starts.

---

## License

MIT © 2026 Madhushan Andawaththa
