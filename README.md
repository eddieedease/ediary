# ediary

A private diary for recording your thoughts and feelings, day by day, with **loggable items** (day score, energy, sleep, emotion, stress, plus any you add yourself) and a **timeline** that shows trends and connections over time.

Built to run on plain **shared hosting** (PHP 8.1+ & MySQL, no Composer, no Node on the server).

- **Frontend:** Angular 22 (zoneless, signals, standalone components, new control flow), Tailwind CSS 4
- **Backend:** PHP 8.1+ (dependency-free), MySQL 5.7+/8 or MariaDB 10.3+
- **Languages:** Dutch (default) and English, switchable at runtime
- **Dev:** Docker for PHP + MySQL, Angular dev server with hot reload

---

## Features

**Writing**
- One entry per day in a calm, lined-paper editor with autosave (serialised saves, retry when offline, `Ctrl/⌘+S`)
- Week strip with colored dots by day score, prev/next day (`Alt+←/→`), jump to any date, focus mode
- Attach images: drag & drop, paste from the clipboard or browse. Upload progress, captions, lightbox

**Items**
- Five defaults: *Dagscore, Energie, Slaap, Emotie (laag ↔ hoog), Stress*
- Admins can add system-wide items of four kinds: **scale** (1–10), **polarity** (−5…+5), **yes/no**, **number + unit**
- Per item: NL/EN labels and question, low/high labels, icon, color, "higher is worse" (e.g. stress), live preview
- Drag to reorder. Items with data are archived instead of deleted, so history is kept

**Timeline**
- Ranges: 7 days / 30 days / 3 months / year, step back through periods; auto-buckets per day/week/month
- Multi-series chart (toggle items, hover tooltip, click to open the day)
- Per-item cards: average, change vs. previous period (good/bad aware of inverted items), trend, sparkline
- Calendar heatmap colored by any item
- **Insights:** correlations between items ("sleep and energy move together")
- Streaks, word and photo counts, plus a vertical timeline of entries

**Accounts**
- Self-registration with email confirmation: single-use links (stored hashed, valid 48h), no account enumeration, honeypot and per-IP rate limits against bots. Unconfirmed accounts are removed after 7 days
- Admins can also create accounts directly, see who hasn't confirmed yet, and confirm someone by hand

**Other**
- Journal with full-text search, grouped by month
- Settings: profile, language, light/dark/system theme, password, **JSON export** of all your data
- Admin user management. **Admins cannot read other users' entries or images**
- Images are re-encoded on upload (strips EXIF/GPS, fixes phone rotation, makes thumbnails) and only served via the authenticated API
- Fonts bundled locally: no calls to Google or other third parties

---

## Development

Requirements: Docker, Node 22.22+ or 24.15+ (Angular 22 refuses older versions; `nvm use` picks it up from `.nvmrc`).

```bash
# 1. Backend: PHP 8.3 + Apache + MySQL 8.4 (+ Adminer)
docker compose up -d

# 2. Frontend with hot reload (proxies /api → localhost:8080)
cd web
npm install
npm start
```

Open **http://localhost:4200**.

On start, the PHP container creates the schema, the default items and two dev accounts:

| user    | password   | role                                  |
|---------|------------|---------------------------------------|
| `admin` | `admin123` | admin                                 |
| `user`  | `user123`  | user, with ~2 months of demo entries  |

| URL                                | What                                         |
|------------------------------------|----------------------------------------------|
| http://localhost:4200              | Angular app                                  |
| http://localhost:8080/api/health   | API health                                   |
| http://localhost:8081              | Adminer (server `db`, user/pass `ediary`)    |
| http://localhost:8025              | Mailpit: every email the app sends lands here |

Reset the demo data: `docker compose exec php php api/bin/dev-setup.php --reset-demo`

**Without Docker:** export `APP_ENV=dev DB_HOST=127.0.0.1 DB_USER=… DB_PASS=… DB_NAME=…`, run `php api/bin/dev-setup.php`, then `php -S localhost:8080 scripts/php-dev-router.php`.

---

## Deploying to shared hosting

```bash
./scripts/build-release.sh            # app at the domain root
./scripts/build-release.sh /ediary/   # or in a subfolder
```

This creates `release/` (and `ediary-release.zip`):

```
release/
├── index.html, *.js, *.css, media/   Angular app
├── .htaccess                         SPA routing, caching, security headers
└── api/                              PHP API + web installer
```

1. Create a MySQL database and user in your hosting panel.
2. Upload the **contents** of `release/` to your web root (or subfolder).
3. Open `https://your-domain/api/install/` and follow the wizard (NL/EN). It checks requirements, tests the database, creates the tables and your admin account, asks for the site address and (optionally) SMTP settings, and writes `api/config.php`.
4. Optionally delete the `api/install/` folder afterwards (it locks itself anyway).

Requirements: PHP 8.1+ with `pdo_mysql`, `gd`, `fileinfo`, `mbstring`; Apache with `mod_rewrite` (standard on most hosts). The API also accepts `index.php?r=/path` on hosts without rewrite, and sends the token in `X-Auth-Token` too, for hosts that strip the `Authorization` header.

**Email & registration.** Confirmation emails are sent over SMTP when `smtp_host` is set in `api/config.php` (use a real mailbox on your domain, e.g. `noreply@yourdomain`, for good deliverability), otherwise with PHP `mail()`. Registration needs `app_url` to build the links, and can be switched off with `'registration' => false`. See `api/config.sample.php`.

**Updating.** Upload the new files over the old ones (never overwrite `api/config.php` or `api/storage/uploads/`). Database changes are applied automatically on the first request after the upload.

To keep uploads outside the web root, set `'storage_path' => '/home/account/ediary-storage'` in `api/config.php`.

---

## Project structure

```
api/
├── index.php              front controller + all routes
├── install/index.php      web installer
├── bin/dev-setup.php      dev schema + accounts + demo data
├── database/schema.sql
├── src/                   Router, Request/Response, Auth, Database, Images, Schema, Mailer, Emails, RateLimit
│   └── Controllers/       Auth, Registration, Entry, ItemType, Image, Timeline, User, Export
└── storage/uploads/       private image storage (denied by .htaccess)
web/src/app/
├── core/                  auth (token + interceptor + guards), i18n, item types store, models, dates, theme/toasts
├── shared/                icon set, item input, line chart, heatmap, auth image, logo
├── layout/shell.ts        sidebar / mobile bottom nav
└── features/              login, register (+ verify), day, timeline, journal, settings, admin (items, users)
docker/                    PHP 8.3 + Apache image
scripts/                   release build, root .htaccess, PHP built-in server router
```

### API overview

| Method | Path | |
|---|---|---|
| `POST` | `/auth/login` · `/auth/logout` | token auth (opaque bearer tokens, sliding 30-day expiry, login rate limit) |
| `POST` | `/auth/register` · `/auth/verify` · `/auth/resend-verification` | self-registration with email confirmation |
| `GET/PUT` | `/auth/me` | profile, language, password |
| `GET` | `/item-types` | `?all=1` includes archived |
| `POST/PUT/DELETE` | `/item-types[/{id}]`, `PUT /item-types/order` | admin |
| `GET` | `/entries?from&to&q&limit&offset` | list / search |
| `GET/PUT/DELETE` | `/entries/{date}` | one day (`PUT {body, values: {typeId: value \| null}}`) |
| `POST` | `/entries/{date}/images` | multipart `files[]` |
| `GET/PUT/DELETE` | `/images/{id}` | `?size=thumb`, caption |
| `GET` | `/timeline?from&to&bucket` | series, stats, insights, streaks |
| `GET` | `/export` | JSON download |
| `GET/POST/PUT/DELETE` | `/users[/{id}]` | admin |

Errors return `{ "error": "auth.invalid_credentials" }`-style codes that the frontend translates.

### Translations

All UI strings live in `web/src/app/core/i18n.ts` (`nl` is the source of truth, and `en` is type-checked against it, so a missing key is a compile error). Item labels are stored per language in the database.
