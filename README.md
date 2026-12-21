# Joseph Raimi: Portfolio + Admin

A portfolio website with a built-in back office. Every word, image, link, project and
article on the site is edited from the admin panel, with no code changes needed.

- **Website:** http://localhost:8095
- **Admin:** http://localhost:8095/admin

## Run it

```powershell
docker compose up -d --build
```

Stop it with `docker compose down`. Content is kept in the `portfolio-data` Docker volume, so
it survives rebuilds and restarts. **Don't run `docker compose down -v`**: `-v` deletes the volume,
and every edit, upload and message with it.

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
  server.js          Web server: pages, contact form API, admin API
  lib/schema.js      Defines every editable field (the admin builds its forms from this)
  lib/db.js          SQLite storage (content, version history, messages, users, sessions)
  lib/auth.js        Passwords (scrypt), sessions, rate limiting
  lib/content.js     Seeding, Markdown and formatting helpers
  views/             Page templates (EJS)
  admin/             The admin panel (HTML/CSS/JS, no build step)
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
  and has a spam trap.
- Admin changes require a custom request header (CSRF protection). Uploads are checked by
  extension and file signature; SVG and HTML are rejected.
- Pages send a strict Content-Security-Policy. Admin-written Markdown can't inject HTML or scripts.

## Going public

Run the container on any Docker host (VPS, Render, Railway, Fly.io…) with a persistent volume
mounted at `/data`, and put HTTPS in front of it. Then set in `.env`:

```
COOKIE_SECURE=true
TRUST_PROXY=1
```

Back up the `/data` volume regularly (it holds the database and uploads). The admin's
**Account → Download content backup** saves the text content only.

Contact-form messages are stored in the admin inbox. There is no email notification yet, which
would need an SMTP or email-service account.
