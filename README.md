# Joseph Raimi: Portfolio + Admin

A portfolio website with a built-in back office. Every word, image, link, project and
article on the site is edited from the admin panel, with no code changes needed.

- **Website:** http://localhost:8095
- **Admin:** http://localhost:8095/admin

## Where data lives

| Data | Storage |
|---|---|
| Content, version history, admin accounts, sessions, messages, rate limits | PostgreSQL ([Supabase](https://supabase.com) in production), schema `portfolio` |
| Uploaded images and PDFs | [Vercel Blob](https://vercel.com/docs/vercel-blob) when `BLOB_READ_WRITE_TOKEN` is set, otherwise the `/data` volume (Docker only) |

The app never writes permanent data to its own filesystem on Vercel.

## Run it with Docker

```powershell
copy .env.example .env   # then fill it in (POSTGRES_PASSWORD, ADMIN_EMAIL, ADMIN_PASSWORD)
docker compose up -d --build
```

This starts the app and its own Postgres. To use Supabase instead, set `DATABASE_URL` in `.env`.
Database migrations run automatically when the container starts. Content is kept in the
`portfolio-db` volume (and uploads in `portfolio-data`), so it survives rebuilds and restarts.
**Don't run `docker compose down -v`**: `-v` deletes the volumes, and every edit, upload and message with them.

## Deploy to Vercel

See [Deploying to Vercel](#deploying-to-vercel) below.

## First sign-in

The first admin account is created from `.env` the first time the app starts:

1. Open `.env` and use `ADMIN_EMAIL` / `ADMIN_PASSWORD` to sign in at `/admin`.
2. Go to **Account** and change both the email and the password.
3. After that, the values in `.env` are no longer used (they only seed the very first account).

Keep `.env` private. It's excluded from the Docker image and from git.

## What the admin can do

| Area | What you can edit |
|---|---|
| **Dashboard** | Unread messages, counts, recent edits, quick links |
| **Inbox** | Messages from the contact form: read, reply by email, mark unread, delete |
| **Media library** | Upload (drag and drop) PNG/JPG/WEBP/GIF/PDF, copy links, delete (warns if a file is in use) |
| **Site settings** | Logo, contact details, social links, main menu, banner, contact form text, footer |
| **Pages** | Home, Work, About, Design Methodology, Blog, Contact & Work with me: every section and its search/share text |
| **Projects** | Add, reorder, publish/unpublish, show on home page; full case-study pages with steps and figures |
| **Blog posts** | Write articles in Markdown, save drafts, preview, publish |
| **History** | Every save keeps the previous version (last 50 per section); load one back with one click |
| **Account** | Change sign-in email and password; download a backup of all content |

Text formatting in the editor: `*word*` → italic (gold in headings), `**word**` → bold/gold highlight,
and long text fields use Markdown (blank line = new paragraph, `- ` for bullet lists).

## Project layout

```
app/
  app.js             The web app: pages, contact form API, admin API (exported, never listens)
  server.js          Docker/Node entry: runs migrations, then listens on PORT
  api/index.js       Vercel entry: exports app.js as a Node.js Function
  vercel.json        Vercel routing (static files from public/, everything else to the function)
  lib/schema.js      Defines every editable field (the admin builds its forms from this)
  lib/db.js          PostgreSQL storage (content, version history, messages)
  lib/auth.js        Passwords (scrypt), users, sessions, rate limiting (all in Postgres)
  lib/storage.js     Uploads: Vercel Blob, or a local folder on Docker
  lib/content.js     Seeding, Markdown and formatting helpers
  db/migrations/     SQL schema (applied by `npm run db:migrate` or on Docker start)
  scripts/           migrate.js (schema), migrate-from-sqlite.js (old data → Postgres + Blob)
  test/              Unit and integration tests (`npm test`)
  views/             Page templates (EJS)
  admin/             The admin panel (HTML/CSS/JS, no build step; vendor/ = bundled Blob upload client)
  public/            Site CSS, JS and built-in images
  seed/content.json  The original content, loaded on first start
Dockerfile, docker-compose.yml, .env.example
```

To make something new editable: add a field to `lib/schema.js`, then use it in the matching
template in `views/`.

## Security notes

- Passwords are hashed with scrypt. Sessions are random tokens stored in the database (HttpOnly,
  SameSite=Strict cookies) and expire after 7 days. Changing the password signs out other devices.
- Sign-in is rate-limited (10 attempts / 15 min); the contact form is limited to 5 messages / 10 min per visitor
  and has a spam trap. Limits are stored in Postgres, so they hold across all serverless instances.
- Admin changes require a custom request header (CSRF protection). Uploads are checked by
  extension and file signature; SVG and HTML are rejected. On Vercel, the admin's browser uploads each
  file straight to Blob with a 10-minute token bound to one file name, type and 15 MB limit; the server
  then checks the file signature and deletes anything that doesn't match.
- Database tables live in a `portfolio` schema that Supabase's public API doesn't expose, with Row Level
  Security enabled and no policies, so they can't be read with the Supabase anon key.
- Pages send a strict Content-Security-Policy. Admin-written Markdown can't inject HTML or scripts.

## Going public (Docker hosts)

Run the container on any Docker host (VPS, Render, Railway, Fly.io…) with HTTPS in front of it,
a Postgres database (`DATABASE_URL`) and either Vercel Blob (`BLOB_READ_WRITE_TOKEN`) or a persistent
volume at `/data` for uploads. Then set in `.env`:

```
COOKIE_SECURE=true
TRUST_PROXY=1
```

Back up the database (Supabase does daily backups on paid plans) and, without Blob, the `/data` volume.
The admin's **Account → Download content backup** saves the text content only.

Contact-form messages are stored in the admin inbox. There is no email notification yet, which
would need an SMTP or email-service account.

## Deploying to Vercel

### 1. Supabase (database)

1. Create a project at supabase.com. Save the database password.
2. **Project → Connect → Transaction pooler**: copy the connection string (port **6543**), put your
   password in it (URL-encode special characters) and add `?sslmode=require`. This is `DATABASE_URL`.
3. Optional, recommended: **Project Settings → Database → SSL Configuration → Download certificate**;
   its contents go in `DATABASE_CA_CERT` so the certificate is verified.
4. Create the tables from your computer (with `DATABASE_URL` in the repo's `.env`):

   ```powershell
   cd app
   npm ci
   npm run db:migrate
   ```

   Or paste `app/db/migrations/001_init.sql` into Supabase's **SQL Editor** and run it
   (a later `npm run db:migrate` then re-runs it harmlessly and records it as applied).

### 2. Vercel project

1. **Settings → General → Root Directory**: `app`. Framework preset: **Other** (vercel.json sets this).
   Leave Build Command and Output Directory empty; vercel.json defines them.
2. **Storage → Create → Blob**, access **Public**, and connect it to the project
   (this adds `BLOB_READ_WRITE_TOKEN` to all environments).
3. **Settings → Environment Variables** (Production, and Preview if you use previews):

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | Supabase pooler string from step 1.2 |
   | `BLOB_READ_WRITE_TOKEN` | Added by step 2.2 (check it's there) |
   | `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Only used if the database has no admin yet |
   | `DATABASE_CA_CERT` | Optional (step 1.3) |

   `COOKIE_SECURE` and `TRUST_PROXY` are not needed: on Vercel cookies are HTTPS-only and the proxy
   is trusted by default. Preview deployments share the production database and Blob store unless you
   give the Preview environment different values.
4. Redeploy. Then check `/`, `/admin` (sign in), an upload, a contact message and the inbox.

### 3. Moving existing data from the Docker version

Do this once, before or right after the first Vercel deploy. It never modifies the old data.

1. Stop the old container so nothing changes during the copy, and copy its `/data` folder out
   (it contains `portfolio.db`, `portfolio.db-wal`, `portfolio.db-shm` and `uploads/`):

   ```powershell
   docker compose stop portfolio
   docker cp joseph-raimi-portfolio:/data ./old-data
   ```

2. With `DATABASE_URL` and `BLOB_READ_WRITE_TOKEN` (copy it from Vercel → Storage → your store)
   in `.env`, preview and then run the migration from `app/`:

   ```powershell
   npm run migrate:sqlite -- --sqlite ../old-data/portfolio.db --dry-run
   npm run migrate:sqlite -- --sqlite ../old-data/portfolio.db
   ```

   It uploads every file to Blob (as `uploads/<same name>`), rewrites `/uploads/...` references in content
   and history to the Blob URLs, copies content, history, admin accounts (same passwords), unexpired
   sessions and messages, then verifies counts and that every file is reachable. It is safe to run again:
   nothing is duplicated, and content already edited on the new site is kept unless you pass
   `--force-content`. If the new site already created an admin from `ADMIN_EMAIL` with the same email,
   pass `--replace-user-passwords` to keep your old password.
3. Check the site and admin, then keep `old-data` as a backup.

Old `/uploads/<name>` links that weren't rewritten (e.g. shared elsewhere) redirect to the Blob file.

## Tests

```powershell
cd app
npm test                                  # unit tests only
$env:TEST_DATABASE_URL="postgres://postgres:pw@localhost:5432/postgres?sslmode=disable"; npm test   # + integration
```

The integration tests **reset the `portfolio` schema** of `TEST_DATABASE_URL` (local databases only), run two
separate function processes against it, and use a local stand-in for the Blob API.
