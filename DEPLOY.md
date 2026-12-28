# Putting Aetha online

One server runs everything: the site, the API, PostgreSQL, Redis, HTTPS and daily backups.

## What you need

- A Linux server with Docker, 2 GB of memory or more, and ports 80 and 443 open. Singapore or Mumbai is close to Sri Lankan readers.
- A domain whose DNS **A record** points at the server. Add no AAAA (IPv6) record, and leave Cloudflare's proxy off ("DNS only"). With either of them, many visitors reach the site from one shared address, and its limits against abuse would stop ordinary readers.
- An SMTP account from any email provider. The site runs without one, but nobody can reset a forgotten password.

## First start

```bash
git clone <your repository> aetha && cd aetha
cp .env.production.example .env
nano .env        # DOMAIN, CONTACT_EMAIL, DB_PASSWORD, JWT_SECRET, SMTP_*
chmod 600 .env
docker compose -f docker-compose.prod.yml up -d --build --wait
```

Make each secret with `openssl rand -hex 32`. Do not change `DB_PASSWORD` in `.env` after the first start: PostgreSQL keeps the one it was created with.

Open `https://your-domain`. The certificate takes a few seconds the first time. If the backend does not start, its log says which setting is unsafe or missing:

```bash
docker compose -f docker-compose.prod.yml logs backend
```

## Make yourself admin

Create an account on the site, then:

```bash
docker compose -f docker-compose.prod.yml exec backend ./server make-admin you@example.com
```

If you set up [sign-in with Google](#sign-in-with-google-optional), make this account with the Google button. It then has no password that somebody could guess, and the two-step sign-in of your Google account protects it.

Sign out and in again. The admin pages are at `/admin`: reports, stories (feature or take down), users, challenges, usage, the history of decisions and sign-ins, and system health.

## Before you invite people

1. Have a lawyer read `/terms`, `/privacy` and `/copyright`. They are plain-language starting points. Ask about stories for adults too, because Sri Lankan law restricts obscene publications. The site hides such stories until a reader switches them on, and you can take any story down. Ask about the Personal Data Protection Act as well: [parts of it apply from 1 January 2027](https://www.ft.lk/front-page/Data-protection-compliance-regime-takes-effect-on-1-Jan-2027/44-795776).
2. Have a native reader check the Sinhala menus. All of the text is in `frontend/src/lib/i18n.ts`, in the order English, Sinhala, Tamil. The Tamil menus come last and can be checked later, but before you invite Tamil readers.
3. Publish 10 to 20 finished short stories and poems yourself or with invited writers. An empty library sends readers away.
4. Feature a few of them in `/admin/novels`. They take turns at the top of the home page.
5. Open a writing challenge in `/admin/challenges` with a deadline about a month away.
6. Send yourself a password reset email to prove that SMTP works. If nothing arrives, look at the backend log. Some hosting companies block mail ports 465 and 587 until you ask them; many mail providers also accept port 2525.
7. Follow a story on your own phone, switch on its notices and publish a chapter. The notice should arrive within a minute.

After about three months with real readers, open `/admin/usage` and take out what nobody uses. [docs/FEATURES.md](docs/FEATURES.md) says what each feature is for and how to judge it.

## Updating

```bash
git pull
docker compose -f docker-compose.prod.yml exec backup sh /backup.sh once
docker compose -f docker-compose.prod.yml up -d --build --wait
```

Database changes run when the backend starts.

## Backups

The `backup` service writes a database dump and an archive of the uploaded covers to `./backups` every day and keeps 14 days (`BACKUP_KEEP_DAYS`). **Copy that folder to another machine**, for example with a nightly `rsync` or `rclone`: a backup on the same disk is lost with the disk.

To restore, which replaces what is in the database now:

```bash
alias dc='docker compose -f docker-compose.prod.yml'
dc stop backend frontend
dc exec backup sh -c 'pg_restore --clean --if-exists --no-owner -d aetha_db /backups/db_2027-01-31_0200.dump'
dc run --rm --no-deps --user root -v ./backups:/backups --entrypoint sh backend \
  -c 'tar -xzf /backups/uploads_2027-01-31_0200.tar.gz -C /data/uploads && chown -R aetha /data/uploads'
dc exec redis redis-cli FLUSHALL
dc up -d
```

`FLUSHALL` clears cached pages from before the restore.

## A migration failed

The backend stops instead of running on a half-changed database. Its log names the version, for example `Dirty database version 5`.

1. Read the error above that line and fix its cause.
2. If you took a backup before updating, restoring it is the safest way back.
3. Otherwise undo by hand whatever part of `backend/migrations/005_*.up.sql` was applied, then record the last good version and start again:

```bash
dc exec postgres psql -U aetha aetha_db -c "UPDATE schema_migrations SET version = 4, dirty = false"
dc up -d backend
```

## Sign in with Google (optional)

It is worth setting up: people need no password and no email to confirm their address, and an Android phone usually has a Google account on it already.

In the Google Cloud console create an OAuth client of type *Web application* with the redirect address `https://your-domain/api/auth/google/callback`. Put its ID and secret in `.env` and run `up -d` again. The button appears by itself.

Whoever joined with Google can get a password on top of it with “Forgot password?”. So nobody loses their account if you take the button away again.

## Good to know

- Without `SMTP_HOST`, password reset links are written to the backend log instead of being sent, and email addresses are not checked.
- With SMTP set up, people must confirm their email address before they can publish, comment, rate or send a correction. Nothing stops them before that: they can read, follow stories and write drafts. A mistyped address can be put right in the settings.
- A new address counts only after its mailbox has answered, and the old mailbox is told. If somebody writes that their account was stolen this way, **Admin → History** shows the former address for 90 days. Suspend the account until you know whose it is.
- When you take a story down, its writer is told the reason you choose. When you suspend an account, its stories, comments and ratings disappear with it, and come back when you restore the account.
- People can delete their account themselves, at the bottom of the settings. If somebody who cannot sign in asks you by mail, write to the address of the account and wait for a yes, because a sender can be forged. Then run `docker compose -f docker-compose.prod.yml exec backend ./server delete-account them@example.com`. Their stories go with it. Backups still hold them until they are replaced.
- The server deletes sign-in records after 90 days, as the privacy page promises, and uploaded covers that no story uses after two days.
- Point an uptime monitor at `https://your-domain/api/health`.
- Notices on phones need no account and no settings. The server makes its keys at the first start and keeps them in the database, so a backup holds them too. An iPhone shows notices only after the site was added to its home screen.
- "Listen" uses the voices of the reader's own device. A phone without a Sinhala or Tamil voice is told how to get one.
- One server carries a good start: in a test on an ordinary PC, a single copy of the site made about 60 home pages or 140 chapter pages a second.
- Chapter translation runs in the reader's browser through a free Google address with no service guarantee. If Google closes it, the site says that translation failed and everything else keeps working.
- To host the parts separately, give the backend and frontend images the variables listed in `docker-compose.prod.yml`. Send `/api` and `/uploads` to the backend on the **same domain** as the site, because sign-in cookies depend on it, and make sure that your proxy sets `X-Forwarded-For`.
