# TaoPat — Release Gate & QA Verification Report (Phase 5)

**Tanggal:** 2026-12-04  
**Base Commit:** `4c77dbf`  
**Schema SQLite:** `v4` (migrasi additive dari v1/v2/v3: menambah `last_seen_at INTEGER NOT NULL DEFAULT 0` dengan backup `VACUUM INTO` otomatis)  
**Status Release:** **PASS**

---

## 1. Ringkasan Perubahan (Fase 1–5)

- **Fase 1 (Audit):** Menyusun peta arsitektur end-to-end, triage 11 temuan terbukti, inventarisasi AST (`ast-grep`), dan security scan (`semgrep`) dalam [TAOPAT_AUDIT_REPORT.md](file:///home/deni/Documents/Project/nodejs/taotap/docs/audit/TAOPAT_AUDIT_REPORT.md).
- **Fase 2 (Backend, Anti-Cheat, Base Path, SQLite):**
  - Menyelaraskan jendela combo client & server melalui `TaoCore.COMBO_GAP_MS = 1200` + leading-edge 250 ms pacing + optional Socket.IO `tapBatch` acknowledgement & `meter.peek(now)` (tanpa melonggarkan limiter server).
  - Menetapkan semantik session eksplisit (`SESSION_IDLE_MS = 10 min`) yang selaras dengan `visitTaps` (multi-tab dan quick reload mempertahankan `sessions` & `visitTaps`; idle timeout baru mereset `visitTaps` dan memulai sesi baru; data historis tidak diubah).
  - Memperkuat reliabilitas SQLite: backup konsisten via `VACUUM INTO ?` + retention pruning (`config.BACKUP_KEEP`), sanitasi `safeParseStamps`, periodic `wal_checkpoint(PASSIVE)`, allowlist tabel schema, dan factory `createAppServer()` untuk integration testing terisolasi.
  - Menambahkan redirect `301` kanonik untuk bare `BASE_PATH` (`/TaoPat` → `/TaoPat/`, mempertahankan query string) dan integration test penuh untuk root, case A (strip prefix), case B (keep prefix), Engine.IO polling, dan WebSocket upgrade.
  - Memperkuat keamanan `lib/guard.js` & `server.js`: melindungi active bans dari key-flood eviction (`MAX_TRACKED_KEYS`), menerapkan event rate limiter sebelum mengabaikan legacy events (`stamps`, `stats`), dan peringatan startup saat `TRUST_PROXY=cloudflare` dengan `ALLOWED_ORIGINS` kosong.
- **Fase 3 (UI/UX & Accessibility):**
  - Redesign bertema *premium playful shrine / collectible arcade* dengan design tokens CSS, `100dvh`/`svh`, `env(safe-area-inset-*)`, perbaikan overlap karakter pada landscape mobile (`844×390`) & layar pendek, bentuk status koneksi non-color-only, tombol akses cepat Stamp Book, dan Quiet Mode.
  - Memisahkan `confirmedTaps` dari antrean lokal (`#pendingQueue`) agar counter jujur saat offline/syncing dan tidak pernah drift permanen.
  - Perbaikan aksesibilitas: disclosure popover standar (menghapus invalid `role="menu"`/`aria-pressed`), focus trap modal `#record` (`Tab`/`Shift+Tab`), tutup dengan `Escape`, dan pemulihan fokus ke trigger visible.
  - Menghilangkan seluruh 404 aset: menambahkan inline SVG favicon, menyelaraskan daftar track `music.js` dengan aset aktual (`music-01.mp3`), memperbaiki timer toast musik, dan lazy-load audio di `fx.js` (request awal turun dari 51 → 29).
- **Fase 4 (Stamps & Retention P0):**
  - Menambahkan metadata `rarity` pada 26 stamp existing tanpa mengubah ID atau threshold lama.
  - Mengimplementasikan seluruh fitur P0: **Stamp Collection Book** (progress keseluruhan, tab `All/Earned/Locked`, filter kategori, motif SVG per kategori, perlakuan visual rarity & cap tinta), **Next Stamp Preview** (1–3 terdekat + cue stage desktop), **Combo Tier Progress**, **Milestone Celebration** dengan cooldown `2500 ms`, dan **Offline Queue Feedback**.
  - Menulis spesifikasi katalog & proposal stamp baru dalam [STAMP_AND_RETENTION_SPEC.md](file:///home/deni/Documents/Project/nodejs/taotap/docs/game-design/STAMP_AND_RETENTION_SPEC.md).

---

## 2. Daftar File yang Diubah / Ditambahkan

- **Backend & Konfigurasi:** `server.js`, `config.js`, `lib/guard.js`, `lib/basepath.js`, `scripts/backup-db.js`, `scripts/_check_urls.js`, `.env.example`, `README.md`
- **Shared Core & Frontend:** `public/js/tao-core.js`, `public/index.html`, `public/css/style.css`, `public/js/app.js`, `public/js/game.js`, `public/js/fx.js`, `public/js/music.js`, `public/js/menu.js`
- **Tests:** `tests/achievements.test.js`, `tests/asset-paths.test.js`, `tests/basepath.test.js`, `tests/guard.test.js`, `tests/database.test.js` *(baru)*, `tests/server-integration.test.js` *(baru)*
- **Dokumentasi & Bukti:** `docs/audit/TAOPAT_AUDIT_REPORT.md`, `docs/ui-ux/UI_UX_AUDIT.md`, `docs/ui-ux/screenshots/*.png`, `docs/game-design/STAMP_AND_RETENTION_SPEC.md`, `docs/release/TAOPAT_RELEASE_REPORT.md`

---

## 3. Hasil Pengujian Otomatis & Security Scan

| Pemeriksaan | Perintah / Tool | Hasil Aktual |
|---|---|---|
| Unit + Integration Tests | `npm test` | **81 / 81 PASS** (`0 fail`, durasi ~0.9s) |
| DOM ID Integrity | `node scripts/_check_ids.js` | **PASS** (`All required IDs present exactly once and .status found`) |
| Live HTTP Endpoint & Asset Smoke | `PORT=3456 BASE_PATH= node scripts/_check_urls.js` | **22 passed, 0 failed** |
| Different Working Directory (`/tmp`) | `cd /tmp && node -e '...createAppServer()...'` | **PASS** (`200 ok` pada `/healthz`) |
| Semgrep Security Scan | `semgrep_scan` (12 file JS inti) | **0 temuan pada seluruh file frontend, config, guard, basepath, shutdown, backup-db**; 7 notice `LOW` confidence pada `server.js` (internal config `path.join`, Express GET-only tanpa CSRF, HTTP di belakang TLS proxy — seluruhnya terverifikasi false-positive / expected) |
| ESLint | `eslint` MCP (`lint-files`) | MCP aktif & sehat; repositori belum memiliki file konfigurasi ESLint (`Could not find config file`), sesuai aturan global tidak menambahkan aturan lint baru secara agresif. |
| Secrets / Git Hygiene | `git ls-files .env data/` | **PASS** (`.env` dan `/data` tidak terlacak Git dan tercantum di `.gitignore`) |

---

## 4. Hasil Browser Verification Matrix (Chrome & Firefox)

### Chrome DevTools MCP (`http://127.0.0.1:3456/`)

| Skenario / Viewport | Horizontal Overflow | Character Clear of Board | Console Errors | 404 Requests | Catatan |
|---|---|---|---|---|---|
| Desktop `1440×900` | `false` | `true` | `0` | `0` | 29 request awal (turun dari 51), `LIVE`, `Next Stamp: First Pat` |
| Laptop `1366×768` | `false` | `true` | `0` | `0` | Layout & proporsi seimbang |
| Tablet `768×1024` | `false` | `true` | `0` | `0` | Bersih tanpa tabrakan |
| Mobile `390×844` | `false` | `true` | `0` | `0` | Target sentuh ≥44px, focus-visible jelas |
| Mobile kecil `360×740` (emulated touch) | `false` | `true` | `0` | `0` | Bar collapsed rapi tanpa overflow |
| Landscape mobile `844×390` | `false` | `true` | `0` | `0` | Karakter tidak lagi terpotong bar bawah |
| Zoom 200% (`720×450`) | `false` | `true` | `0` | `0` | Tetap terbaca dan dapat ditap |
| `prefers-reduced-motion: reduce` | `false` | `true` | `0` | `0` | `TaoFX.isReducedMotion() === true`, `animationName: "none"` |
| Keyboard (`Space` / `Enter`) + Modal Focus Trap (`Shift+Tab`, `Escape`) | — | — | `0` | `0` | Tap keyboard tercatat (`2`), fokus terkunci di modal, `Escape` mengembalikan fokus ke `collectionBtn` |
| Offline Queue → Reconnect Drain | — | — | Expected `ERR_INTERNET_DISCONNECTED` saat offline | `0` | Saat offline: `displayed: 5, confirmed: 2, +3 queued · offline`; setelah online: `confirmed: 5`, badge hilang otomatis |

### Firefox DevTools MCP (`Firefox 161.0`, `http://127.0.0.1:3456/`)

| Skenario / Viewport | Fonts Loaded | Socket.IO | Web Audio | Horizontal Overflow | Character Clear | Console Messages |
|---|---|---|---|---|---|---|
| Desktop `1440×900` | `Shippori Mincho B1`, `IBM Plex Mono` | `live` | `true` | `false` | `true` | `0` |
| Mobile `390×844` | `Shippori Mincho B1`, `IBM Plex Mono` | `live` | `true` | `false` | `true` | `0` |

### Screenshot Sebelum vs Sesudah
- **Sebelum:** `before-desktop-1440x900.png`, `before-mobile-390x844.png`, `before-landscape-844x390.png`
- **Sesudah:** `after-desktop-1440x900.png`, `after-combo-desktop.png`, `after-stampbook-desktop.png`, `after-mobile-390x844.png`, `after-landscape-844x390.png`

---

## 5. Isu Tersisa & Risiko

- **Multi-track musik (`music-02.mp3`, `music-03.mp3`):** File belum tersedia di `public/assets/audio/`, sehingga `music.js` saat ini hanya mendaftarkan `music-01.mp3` agar tidak memicu 404. Saat file tambahan ditambahkan ke disk, tinggal daftarkan kembali ke `TRACKS` di `public/js/music.js` (logika anti-repeat `TaoCore.pickIndexAvoidingRepeat` sudah terpasang dan teruji).
- **Verifikasi iOS Safari fisik & Cloudflare Tunnel produksi:** Tidak dapat diuji secara lokal tanpa perangkat iOS / tunnel produksi; kode tetap mempertahankan iOS `navigator.audioSession`, silent WAV unlock, dan dukungan penuh `BASE_PATH` case A & case B.
- **Proposal stamp baru & fitur P1/P2:** Sengaja ditahan di `STAMP_AND_RETENTION_SPEC.md` sampai ada review produk sebelum menambah ID achievement baru ke katalog produksi.

---

## 6. Prosedur Backup, Deploy & Rollback

1. **Backup sebelum deploy:**
   ```bash
   node scripts/backup-db.js
   ```
   Verifikasi snapshot baru di `data/backups/tapgame-*.db` (juga diambil otomatis via `VACUUM INTO` saat migrasi schema v3 → v4).
2. **Cek konfigurasi produksi (`.env` tidak boleh tertimpa):**
   - Pastikan `HOST=127.0.0.1`, `TRUST_PROXY=cloudflare`, `ALLOWED_ORIGINS=https://<public-origin>`, dan `BASE_PATH` sesuai pola proxy.
3. **Verifikasi pasca-deploy:**
   - Cek `/healthz` (dan `<BASE_PATH>/healthz`), `/api/status`, halaman utama, Socket.IO `Live`, tap, stamp, leaderboard, dan restart persistence.
4. **Rollback:**
   ```bash
   # Hentikan service (SIGTERM / systemctl stop taopat)
   git checkout 4c77dbf
   cp data/backups/tapgame-<pre-deploy-timestamp>.db data/tapgame.db
   rm -f data/tapgame.db-wal data/tapgame.db-shm
   # Jalankan kembali service
   ```

---

## Keputusan Akhir

**Status Release: PASS** — Seluruh core flow backend, anti-cheat, SQLite migration/backup/persistence, root & subpath `BASE_PATH`, UI/UX responsive, aksesibilitas, Stamp Collection Book (P0), dan lintas browser Chrome & Firefox telah diverifikasi tanpa regresi.
