# TaoPat

A realtime "pat the character" web game. Chibi Hu Tao sits on a vermilion seal; click or tap her to pat, hear a sound, and watch the counter climb. A Socket.IO leaderboard tracks pats per region in real time.

## Getting started

```bash
npm install
npm start
```

Open <http://localhost:3000> in your browser.

## Configuration

Copy `.env.example` to `.env` and edit the values you need. All variables are
optional and documented inside `.env.example`. They are all read in `config.js`.

## Deploying Under a Sub-Path / Behind a Proxy

TaoPat supports both root deployments (`BASE_PATH=`) and sub-path deployments
(`BASE_PATH=/TaoPat`), whether the reverse proxy strips the prefix before
forwarding (Case A) or keeps it (Case B):

- `GET /TaoPat` redirects (`301`) to `/TaoPat/`.
- `GET /TaoPat/` serves HTML with `<meta name="app-base-path" content="/TaoPat">` and `<base href="/TaoPat/">`.
- Both `/TaoPat/healthz` and root `/healthz` return `200 ok` (or `503 stopping` during shutdown).
- Socket.IO polling and WebSocket upgrades work under `/TaoPat/socket.io/`.

### Security & Privacy Notes

- **Origin check**: Set `ALLOWED_ORIGINS` to your public origin(s) in production. `Origin` prevents casual cross-site browser connections, **not** non-browser scripts (which can omit or forge headers); server-side token buckets and violation tracking are the primary anti-abuse boundary.
- **Cloudflare mode**: When `TRUST_PROXY=cloudflare`, bind `HOST=127.0.0.1` so direct internet traffic cannot bypass Cloudflare and spoof `CF-Connecting-IP` or `CF-IPCountry`.
- **Region lookup**: In `cloudflare` mode, country codes are read from `CF-IPCountry` with no third-party network calls. In other modes, public client IPs are sent to `ip-api.com` (rate-limited, 2.5 s timeout, cached 6 hours) with fallback to `UNKNOWN`.

## Backup, Migration & Restore

1. **Before deploying or running migrations**, create an online consistent backup:
   ```bash
   node scripts/backup-db.js
   ```
   Backups are written to `data/backups/` (outside `public/`, never served over HTTP) and pruned to `BACKUP_KEEP` (default `14`).
2. **Schema migrations** are additive and automatically take a consistent `VACUUM INTO` snapshot before altering tables.
3. **Restore procedure**:
   ```bash
   # Stop the server first (SIGINT/SIGTERM)
   cp data/backups/tapgame-<timestamp>.db data/tapgame.db
   rm -f data/tapgame.db-wal data/tapgame.db-shm
   npm start
   ```

## Credits

- **Pat hand sprite & pat sounds** (`patpat.png`, `pat.ogg`, `pat1.ogg`, `pat2.ogg`) come from [LopyMine/PatPat](https://github.com/LopyMine/PatPat). Check that repository for its license terms before redistribution.
- **Fonts**: [Shippori Mincho B1](https://fonts.google.com/specimen/Shippori+Mincho+B1) (OFL) and [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono) (OFL), self-hosted via [Fontsource](https://fontsource.org/).