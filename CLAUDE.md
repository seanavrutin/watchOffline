# CLAUDE.md

## What & why
Personal "watch offline" tool: search movies/TV (TMDb), pick a torrent with
matching subtitles (OpenSubtitles + Ktuvit for Hebrew), send it to qBittorrent,
and drop the `.srt` next to the video in the shared media folder that Plex
serves. It also tracks TV seasons and auto-downloads new episodes daily.

- `server/` — **the live backend.** Plain CommonJS JavaScript, Express 5,
  Node 18 (`node:18-alpine`). `index.js` mounts the routes and, once listening,
  loads `jobs/episodeChecker.js` and `jobs/recommender.js` (cron). `routes/` → `services/` (`tmdb`,
  `apibay` torrent search, `openSubtitles`, `ktuvit`, `qbittorrent`,
  `downloader`, `mailer`, `recommender`); `utils/matchSubtitles.js` scores
  subtitle ↔ release matches. Firestore via `firebase-admin` (named database `watch-offline`).
- `client/` — CRA React PWA, Firebase Auth (Google sign-in). All HTTP in
  `src/services/api.js`, base URL from `REACT_APP_API_BASE_URL`; sends the
  Firebase ID token as `Authorization: Bearer`. Not deployed with the server.
  `src/utils/library.js` links qBittorrent torrents to saved shows / recommended
  movies by release name (and info hash), client-side; the Saved Shows,
  Recommended and qBittorrent pages use it to show what is already downloaded.

## API
| Route | Auth | What |
|---|---|---|
| `GET /api/search` | – | torrent search + subtitle matching |
| `GET /api/tmdb/search`, `/api/tmdb/tvInfo` | – | TMDb lookups |
| `POST /api/downloadSub/{openSubtitles,ktuvit}` | – | stream a subtitle to the browser |
| `POST /api/dropzone/subtitle/{openSubtitles,ktuvit}` | – | write `.srt` into the dropzone |
| `GET /api/dropzone/torrents`, `DELETE /api/dropzone/torrent/:hash`, `POST /api/dropzone/torrent`, `POST /api/dropzone/torrent/:hash/{pause,resume}`, `GET /api/dropzone/disk` | – | qBittorrent list / delete / add (+ subs) / pause-resume; free/total bytes of the media disk |
| `GET /api/shows`, `/api/shows/:tmdbId`, `/:tmdbId/status` | – | tracked shows |
| `POST/PUT/DELETE /api/shows…`, `POST /api/shows/check-all` | ✔ | manage tracked shows, trigger the checker |
| `GET /api/recommendations` | – | stored list of recommended movies (minus dismissed) |
| `POST /api/recommendations/refresh`, `/:tmdbId/dismiss` | ✔ | rebuild the list now (202, runs in background) / hide a movie |

`requireAuth` (`middleware/auth.js`) verifies the Firebase ID token and allows
only emails whose local part is in `PERMITTED_USERS`.

## Configuration
Env comes from `server/.env`: in Docker via the compose `env_file` (and
`server/.dockerignore` keeps it out of the image); locally via `dotenv`. Keys: `PORT` (3001), `DROPZONE_PATH` (in-container,
default `/dropzone`), `QBITTORRENT_URL/USER/PASS`, `TMDB_API_KEY`,
`OPENSUBTITLES_API_KEY`, `USER_AGENT`, `PERMITTED_USERS`, `MAIL_TO`,
`RESEND_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON` or `…_PATH`.

An `.env` change needs `docker compose up -d` (recreates the container with the
new env) — `docker compose restart` does **not** re-read `env_file`. Keep values
free of `$` (compose interpolates it) or escape it as `$$`.

The host media folder is `DROPZONE_HOST_PATH` in the compose file (see the
comment there); it defaults to the home server's path.

## Diagnostics
Container `watchoffline-server-1` (compose project at the repo root), port 3001,
`restart: always`. **No health route** — on purpose; any HTTP answer on `:3001`
(`/` gives 404) means the process is up.

```bash
docker logs --since 24h -t watchoffline-server-1 2>&1 | tail -200
docker logs --since 7d -t watchoffline-server-1 2>&1 | grep '\[episodeChecker\]'
```

- Logs are plain `console.*` lines with **no timestamps** — always use `-t`.
  Background code is tagged `[episodeChecker]`, `[downloader]`, `[mailer]`;
  route errors are untagged (`Failed to …`, or a bare stack from `console.error(e)`).
- Boot: `Server running on port 3001`, then
  `[episodeChecker] Scheduled daily check at 07:00`.
- The checker runs daily at 07:00 **container time = UTC** (no `TZ` set), so
  10:00/09:00 Israel time. A run is `Starting daily episode check...` → per show
  `Checking:` / `Missing: … — attempting download` → `Finished. Results: N`, then a
  `[mailer] Report sent` email. `qBittorrent unavailable` aborts the run.
- Recommendations (`[recommender]`, `services/recommender.js`): daily at 06:00
  UTC, and ~60s after boot if the stored list is missing, older than 20h, or
  built with different criteria (`CRITERIA` in the service — bump it when the
  selection rules change). TMDb discover (original release in the last 365
  days via `primary_release_date` — not `release_date`, which also matches old
  films' new disc/digital releases — already out on digital/disc, rating ≥ 7.0,
  ≥ 300 votes) → apibay torrents that are 1080p/4K WEB/BluRay, from a
  `vip`/`trusted` uploader, ≥ 10 seeders → subtitles via OpenSubtitles + Ktuvit
  (Hebrew is a ranking bonus, not required). Skips movies already in
  qBittorrent. Per movie: `Recommend …` or `Skip … : <reason>`; ends with
  `Finished. N of M candidates recommended`. Read-only: never downloads.
  Firestore: `recommendations/latest` (the list), `dismissedMovies/{tmdbId}`.
  Tunables are the constants at the top of the service.
- Most failures are upstream: TMDb, apibay, OpenSubtitles (API key/quota),
  Ktuvit (scraped, cookie-based — breaks when the site changes), qBittorrent
  login. Check which service logged before blaming the route.

Deliberate, not bugs to "discover" again:
- Only the `/api/shows` write routes are authenticated. Torrent add/delete and
  subtitle writes under `/api/dropzone` are open to anyone who can reach the API,
  and the search page offers them to anonymous visitors. The owner chose to keep
  it that way (2026-09-28) — don't add auth there unless asked.

## Rules
- No build step and no tests. Verify server changes with `node --check` on each
  changed file (syntax only). Most modules pull in `firebase.js`, which needs
  real credentials at load time, so behaviour is verified after deploy: exercise
  the changed route with `curl` and read the log lines it emits.
- Don't run the server locally against production credentials: it starts the
  episode-checker cron, which downloads torrents and sends emails.
- New env var → document it in the Configuration section above (there is no
  `.env.example`).
- NEVER commit or print `server/.env`, service-account JSON, or API keys.
