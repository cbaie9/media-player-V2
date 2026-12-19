# media-player-v2 — Agent Quick Reference

## Core Architecture

- **Stack**: Node.js ≥20, Express 4.x, file-based (no database)
- **Entry points**: `src/server.js` (bootstrap), `src/app.js` (Express builder)
- **Primary modules**:
  - `src/store.js` — data model, series/comics storage, role-aware filtering
  - `src/scanner.js` — disk scanning for media files
  - `src/scrapper/` — Python integration via child_process.spawn (SSE)
  - `src/suggest.js` — recommendation algorithm
  - `src/security.js` — path traversal protection (`safeResolveInfo`)

## Required Command Order

```bash
git clone ... && cd media-player-v2
npm install
npm run init              # Generates .env + config/config.json
node scripts/hash-password # Hash bcrypt for users.json
npm start                 # Forces rescan at startup
```

## Configuration Files (gitignored)

| File | Role |
|---|---|
| `config/config.json` | `ROOT_DIR`, `PORT`, `SESSION_MAX_AGE_HOURS`, `LOGIN_RATE_LIMIT`, `python_module` (scrapper) |
| `config/users.json` | bcrypt hashes for `reader` / `admin` |

## Folder Structure Per Series

Four recognized folders per series:

| Folder | Base | Reader Visible? |
|---|---|---|
| `comics/` | comics | Yes |
| `comics_admin/` | comics | Admin only |
| `img/` | img | Yes |
| `img_admin/` | img | Admin only |

**Rules**:
- `comics` + `comics_admin` = one logical set (cross-visible for admin)
- `img` + `img_admin` = one logical set
- Series is *admin-only* if ALL content is in `_admin` folders
- Reader accessing admin folder → 404 (no leak)

## Rescan Behavior

- **Forced on startup**: `npm start` runs `scripts/rescan.js` before listening
- **Manual**: `npm run rescan`
- **Cache**: `cache/scan.json` (versioned), regenerated if mismatch
- **Event**: `server_start` / `server_stop` logged to `logs/app.jsonl`

## Testing

```bash
npm test                  # Order: unit → integration → E2E
npm run test:unit         # node --test "tests/unit/**/*.test.js"
npm run test:integration  # supertest (API + media)
npm run test:e2e          # Playwright (server-fixture.js, isolated .tmp-root/)
```

**E2E fixture**: `tests/e2e/server-fixture.js`
- Uses `ROOT_DIR` under `.tmp-root/` (isolated from production)
- Creates fake video, covers, admin folders for testing
- Scrapper config includes `ROOT_DIR` (V1.5.3 fix, avoids cwd pollution)

## Scrapper (V1.5)

- **Trigger**: `/scrapper` page (admin) → SSE connection
- **Runtime**: Python script spawned via `child_process.spawn()`
- **Args**: `[script_path, input, dest]` (`dest` = `{ROOT_DIR}/{serie}/{folder}`)
- **Concurrent limits**: 1 per session, 3 global
- **Timeout**: Configurable (default 600s)
- **Shutdown**: `scrapper.shutdown()` on SIGINT/SIGTERM (kills before `server.close()`)
- **Events**: `scrapper_run_start`, `scrapper_run_end`, `scrapper_kill`, etc.

## Special Features

### All Comics (Virtual Series, V1.5.5)
- Appears as first series if ≥2 accessible series AND ≥1 media
- Aggregates ALL comics/img from accessible series
- Badge "Tous" on cards
- `?from=all-comics` → cross-series suggestions (via `suggestGlobal`)

### Random Sort (V1.5.5)
- Fisher-Yates shuffle, stable per session
- Independent per tab (comics vs img)
- URL-persisted: `?sort=random`

### Cover Detection (V1.5.3)
- Per-series `cover.<ext>` at series root
- Priority: `avif < gif < jpeg < jpg < jxl < png < webp`
- Exposed in series data as `{ file, realFile, ext }`

### Path Traversal Protection
- `safeResolveInfo()` uses `fs.realpathSync` (resolves symlinks)
- Checks `startsWith(ROOT_DIR + sep)` on EVERY media request
- Distinguishes `not_found` vs `traversal` vs `invalid`

### Admin-Only 4-Layer Filtering
1. Scan: `_admin` folders stored separately
2. API: `store.listSeries()`, `store.getSerie()`, `store.getComics()` filter by role
3. Media: `/media/...` returns 404 for admin folders (reader)
4. Suggestions: `suggestForComics()` pool filtered by role

## Resolved Names (realName/realFile)

- Disk filenames may have case differences (Linux)
- `store` provides `{ realName, realFile }` from scan cache
- Used by `resolveRealPath()` in `routes/media.js`
- Fallback: lowercase URL params if `store` missing

## Reserved Slugs (V1.5.5)

- `all-comics` — ignored at scan, warning `slug_reserve`
- Normalized lowercase: `ALL-COMICS` → `all-comics`

## Extension Priority (A3)

Single source of truth: `src/utils/extensions.js`

```javascript
// Order defines dedup priority, regex alternation, MIME groups
[
  { ext: 'avif', type: 'image', mime: 'image/avif' },
  { ext: 'gif',  type: 'image', mime: 'image/gif' },
  { ext: 'jpeg', type: 'image', mime: 'image/jpeg' },
  { ext: 'jpg',  type: 'image', mime: 'image/jpeg' },
  { ext: 'jxl',  type: 'image', mime: 'image/jxl' },
  { ext: 'png',  type: 'image', mime: 'image/png' },
  { ext: 'webp', type: 'image', mime: 'image/webp' },
  { ext: 'mp4',  type: 'video', mime: 'video/mp4' },
  { ext: 'webm', type: 'video', mime: 'video/webm' },
]
```

## Common Pitfalls

| Symptom | Cause | Fix |
|---|---|---|
| `ROOT_DIR` not found on Linux | Case mismatch | Use lowercase series folders |
| Symlink escape | Path not resolved | `safeResolveInfo()` uses `realpathSync` |
| E2E pollutes cwd | Scrapper `dest` missing | E2E config includes `ROOT_DIR` |
| Cover not shown | No `cover.<ext>` at series root | Place `cover.png` (or higher priority) |
| Series invisible to reader | All content in `_admin` | Move some to non-admin folder |
| Scrapper orphaned | Not killed before `server.close()` | `scrapper.shutdown()` in SIG handler |

## Log Files

- `logs/app.jsonl` — app events (`server_start`, `login_success`, `scrapper_...`)
- `logs/scan-warnings.log` — scanner issues (bad names, extensions, covers, reserved slugs)

## Rate Limiting

- `/login`: 5 attempts / 15 min / IP
- Reset on successful login

## Scrapper Config (config/config.json)

```json
{
  "python_module": {
    "script_path": "./scripts/scrapper.py",
    "python_executable": "python3",
    "allowed_roles": ["admin"],
    "timeout_seconds": 600,
    "rate_limit": { "windowMinutes": 5, "maxAttempts": 50 },
    "max_concurrent_per_session": 1,
    "max_concurrent_global": 3
  }
}
```
