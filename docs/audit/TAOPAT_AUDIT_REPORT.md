# TaoPat — Repository Audit & Bug Triage Report (Phase 1)

**Tanggal Audit:** 2026-12-04  
**Cakupan:** Audit statis, penelusuran arsitektur end-to-end, security review (`semgrep`, `ast-grep`), verifikasi aset & DOM ID, dan eksekusi test suite baseline (`npm test`: 68/68 lulus).  
**Status Perubahan Kode:** Tidak ada kode aplikasi yang diubah pada fase ini.

---

## 1. Peta Arsitektur Aktual (End-to-End Trace)

1. **Browser load → `public/index.html` → urutan script**
   - `server.js:91-94,333-339` membaca `public/index.html` sekali saat startup, menyuntikkan `<meta name="app-base-path" content="<BASE_PATH>">` (dan `<base href="<BASE_PATH>/">` jika `BASE_PATH` non-kosong) melalui `lib/basepath.js:52-65`.
   - Urutan eksekusi script di `public/index.html:216-222`:
     1. `socket.io/socket.io.js` (document-relative)
     2. `js/tao-core.js` → exposes `window.TaoCore` (client ID, `assetUrl`, `appUrl`, `ACHIEVEMENTS`, `pickIndexAvoidingRepeat`)
     3. `js/fx.js` → exposes `window.TaoFX` (Web Audio, sprite hand, faces, particles, mute)
     4. `js/game.js` → exposes `window.TaoGame` (client combo UI, localStorage stats cache, stamp toast queue, record sheet)
     5. `js/app.js` → IIFE tertutup untuk Socket.IO client, tap listeners, batch sender, leaderboard, exposes `window.TaoBoard`
     6. `js/music.js` → exposes `window.TaoMusic` (BGM playback, mute, toast)
     7. `js/menu.js` → exposes `window.TaoMenu` (dropdown menu toggle)

2. **Tap input → `app.js` → `fx.js` → `game.js`**
   - `public/js/app.js:164-177`: `pointerdown` (mouse primary button / touch / pen, `event.isTrusted`) dan `keydown` (`Space` / `Enter`, `!event.repeat`, `event.isTrusted`) pada `#character` memanggil `tap()`.
   - `tap()` (`app.js:144-158`) menaikkan `userTaps++` secara optimistis, menambah `localTapBuffer++` (dibatasi `MAX_BUFFERED_TAPS = 300`), memperbarui `#userTaps`, lalu memanggil `TaoFX.onTap(userTaps)`.
   - `TaoFX.onTap()` (`fx.js:520-574`) memutar `playPat()`, memanggil `TaoGame.onTap(totalTaps)` (`game.js:203-228`) untuk menghitung combo/rate lokal dan mengembalikan `{ combo, tier, tierUp, rate, unlocked: [] }`, lalu menjalankan squash/hand/face/flecks/ghosts/voice.

3. **Buffer tap → Socket.IO `tapBatch` → admission & event guard → token bucket**
   - `app.js:189-198`: `setInterval` setiap `250 ms` mengambil `Math.min(localTapBuffer, 6)` (maks 24 tap/detik) dan mengirim `socket.emit("tapBatch", amount)` saat `socket.connected`.
   - Handshake: `server.js:69-78` (`allowRequest` cek `ALLOWED_ORIGINS`), lalu `io.use` (`server.js:829-868`) memvalidasi/sanitasi `clientId` via `TaoCore.sanitizeClientId()`, resolve IP via `guardLib.resolveClientIP()`, dan memanggil `guard.admit()`.
   - Per-packet: `socket.use` (`server.js:927-949`) hanya meneruskan `tapBatch` (dengan `guard.eventAllowed`), mengabaikan `IGNORED_LEGACY_EVENTS` (`stamps`, `stats`), dan menghukum unknown event.
   - Handler `tapBatch` (`server.js:956-1054`): memvalidasi `guard.isValidBatch(amount)` (integer 1..100), lalu `guard.takeTaps(profile.guard, ip, amount)` mengambil token dari user bucket (`USER_BURST=15`, `USER_TPS=25`) lalu IP bucket (`IP_BURST=80`, `IP_TPS=150`, refund user jika IP jenuh).

4. **Tap granted → profile → region/global counter → stamp evaluation**
   - `server.js:992-1052`: menambah `profile.taps`, `profile.visitTaps`, `profile.currentWindowTaps`, memperbarui `activeDays`/`lastActiveDay` (UTC day floor `Math.floor(wallNow / DAY_MS)`), mencatat `profile.guard.meter.record(granted, result.now)` untuk combo & rolling rate, memperbarui `bestCombo`/`bestRate`, mengevaluasi stamp via `guardLib.evaluateStamps(profile, measure, wallNow)`, dan emit `stampsAccepted` ke semua socket profile.
   - Region (`regionData` atau `socket.data.pendingRegionTaps` bila lookup IP belum selesai) dan `globalTaps` ditambah `granted`, menandai `dirty = true`.

5. **Server events → UI**
   - `initialState` (`server.js:1125-1185` → `app.js:236-259`): mengirim user stats/stamps, region, global; memanggil `TaoGame.onServerState(data.user)`.
   - `userStats` (`server.js:1364-1375`, tiap 1000 ms → `app.js:269-275`): mengirim `{ taps, tapsPerSecond }`.
   - `leaderboard` (`server.js:1448-1461`, tiap 500 ms → `app.js:288-335`): broadcast global taps + top 20 regions.
   - `stampsAccepted` (`server.js:1021` → `app.js:278-282` → `game.js:247-264`): memicu antrean toast stamp + `TaoFX.onGift()`.

6. **Profile dirty state → SQLite save tick → shutdown final save**
   - `saveTick()` (`server.js:1394-1403`, tiap 1000 ms) menjalankan `saveDatabase()` dalam satu `db.transaction()` untuk `global_stats`, `regions`, dan `users` yang `dirty && isPersistable`, lalu `evictIdleProfiles()`.
   - Shutdown (`server.js:1499-1594` + `lib/shutdown.js`): `SIGINT`/`SIGTERM` menjalankan `clearTimers()`, final `saveDatabase()`, `wal_checkpoint(TRUNCATE)`, `db.close()`, lalu `io.close()` + `server.close()` dengan timeout 3000 ms.

7. **`BASE_PATH` → request normalization → static & Socket.IO**
   - `config.js:59` membaca dan menormalisasi `BASE_PATH`.
   - `server.js:99-112` memasang `server.prependListener("request" | "upgrade", normalizeRequestPath)` yang menjalankan `basepath.stripBase(BASE_PATH, req.url)` sebelum Engine.IO dan Express.
   - Browser membaca `<meta name="app-base-path">` via `TaoCore.detectAppBase()` dan menyambung Socket.IO ke `TaoCore.appUrl("/socket.io/")` (`app.js:34`).

---

## 2. Tabel Temuan Audit

| ID | Severity | Status | Evidence | File:line | Reproduction | Impact | Fix | Regression test |
|---|---|---|---|---|---|---|---|---|
| AUD-01 | **High** | `confirmed` | Optimistic `userTaps++` saat tap + `Math.max(userTaps, data.taps)` saat sinkronisasi tidak pernah rekonsiliasi ke nilai server jika tap ditolak/dibatasi atau backlog >300 terpotong. | `public/js/app.js:144-152,252,270` | Putuskan koneksi, tap >300 kali (atau kirim batch yang ditolak limiter server), lalu reconnect. Setelah buffer kosong (`localTapBuffer === 0`), `#userTaps` tetap lebih tinggi permanen dari `profile.taps` server sampai reload. | Counter UI menipu pemain dengan menampilkan angka tidak terkonfirmasi seolah sudah tersimpan di server. | Pisahkan `confirmedUserTaps` (server truth) dan `pendingTaps` (queued/in-flight); rekonsiliasi dengan akurat saat ack/`userStats`/`initialState`, tampilkan indikator antrean offline/unconfirmed yang jujur. | Unit + integration test untuk offline queue, buffer cap, server rejection, dan rekonsiliasi counter. |
| AUD-02 | **High** | `confirmed` | Tidak ada integration test HTTP/Socket.IO nyata untuk `BASE_PATH`, dan `GET /TaoPat` (tanpa trailing slash) tidak melakukan redirect `301` ke `/TaoPat/` melainkan langsung mengembalikan `200` setelah `stripBase`. | `server.js:99-112,338-339`, `docs/BASEPATH_AUDIT.md:130,161-162`, `tests/` | Jalankan server dengan `BASE_PATH=/TaoPat`, akses `GET /TaoPat`. Server mengembalikan `200 OK` alih-alih `301 Location: /TaoPat/`. Selain itu `server.js` langsung `listen()` pada top-level sehingga tidak ada integration test otomatis. | Kontrak redirect subpath pada `BASEPATH_AUDIT.md` tidak terpenuhi; regresi routing/WebSocket upgrade subpath tidak terdeteksi oleh `npm test`. | Tambahkan redirect `301` untuk `GET <BASE_PATH>` (tanpa slash) → `<BASE_PATH>/` (preserve query string), ekstrak factory/bootstrap yang dapat diuji, dan tulis integration test penuh untuk root, case A (strip), case B (keep), `/healthz`, `/api/status`, static assets, dan Socket.IO polling/WebSocket. | `tests/server-integration.test.js` dan `tests/server-basepath.test.js` dengan HTTP server & Socket.IO client nyata. |
| AUD-03 | **Medium** | `confirmed` | Ketidakcocokan aturan combo client vs server: client `COMBO_GAP_MS = 900`, server `COMBO_GAP_MS = 1200`; plus client menyimpan `bestCombo`/`bestRate` lokal dan hanya mengambil `Math.max` terhadap server. | `public/js/game.js:9,206,219,239-240`, `lib/guard.js:43,176`, `public/js/app.js:47` | Tap dengan jeda ~1000 ms. UI mereset combo ke `×1` karena lewat 900 ms, sedangkan server masih menyambung combo (≤1200 ms) dan dapat memicu stamp `combo-10` saat UI menunjukkan `×2`. Sebaliknya, tap saat lag/offline menaikkan `bestCombo` lokal di Record meski server tidak menghitungnya. | Indikator combo dan personal best di UI tidak konsisten dengan otoritas server. | Definisikan konstanta/aturan combo bersama di `TaoCore` (mempertimbangkan batching 250 ms), sinkronkan `combo`/`bestCombo`/`bestRate`/`visitTaps` dari server via `userStats` (tanpa spam event baru), dan jaga server tetap authoritative tanpa melonggarkan limiter. | Deterministic unit tests untuk gap `<`, `=`, `>` batas, batch multi-tap, delay jaringan, dan tab background. |
| AUD-04 | **Medium** | `confirmed` | Semantik session bergantung pada cache eviction (`PROFILE_IDLE_ACTIVE_MS = 10 min`) sedangkan `visitTaps` langsung direset menjadi `0` begitu socket terakhir disconnect (bahkan pada reload/blip 1 detik). Client `game.js:100` juga menaikkan `state.sessions` di setiap reload. | `server.js:43-44,805-821,1072-1075,1317-1341`, `public/js/game.js:100,241` | Tap 90 kali, refresh halaman dalam 2 detik, tap 10 kali lagi. `sessions` tidak bertambah (masih satu kunjungan), tetapi `visitTaps` sudah direset ke `0` sehingga `session-100` gagal terbuka. | Definisi "satu kunjungan/session" saling bertentangan antara `sessions` dan `visitTaps`; blip jaringan menghanguskan progres stamp session. | Tetapkan kebijakan eksplisit: satu kunjungan aktif bertahan melintasi reconnect/reload/multi-tab sampai idle melewati `SESSION_IDLE_MS` (10 menit). Jangan reset `visitTaps` pada disconnect singkat; reset `visitTaps` dan mulai session baru hanya saat kunjungan sebelumnya telah expired (`now - lastActiveAt > SESSION_IDLE_MS`) atau profile baru dimulai, tanpa mengubah data `sessions` historis di SQLite. | Integration & unit test untuk multi-tab (tidak double session), reload cepat (tidak double session & `visitTaps` terjaga), dan idle timeout (session baru & `visitTaps` reset). |
| AUD-05 | **Medium** | `confirmed` | Asset mismatch pada musik: `music.js` mendaftarkan `music-01.mp3`, `music-02.mp3`, `music-03.mp3`, padahal di `public/assets/audio/` hanya ada `music-01.mp3`. | `public/js/music.js:13-17`, `public/assets/audio/` | Buka halaman, klik untuk memulai musik. Peluang 67% terjadi request 404 ke `music-02.mp3` atau `music-03.mp3` disertai `console.warn`. | Error 404 pada Network tab dan warning console pada penggunaan normal; melanggar release gate "tidak ada request 404 untuk asset". | Selaraskan daftar track pada `music.js` (atau sediakan manifest/cek sesuai aset aktual di `public/assets/audio/`) agar tidak meminta file yang tidak ada, tetap pertahankan handling error yang tangguh jika file hilang. | Test asset existence yang memeriksa seluruh filename di `fx.js`, `music.js`, `index.html`, dan `style.css` terhadap filesystem. |
| AUD-06 | **Medium** | `confirmed` | Eviction `trimOldest` pada `createKeyedBuckets` & `createViolationTracker` di `lib/guard.js` selalu menghapus entri tertua tanpa melindungi ban aktif; selain itu `IGNORED_LEGACY_EVENTS` (`stamps`, `stats`) pada `socket.use` tidak melewati `eventAllowed` rate limiter. | `lib/guard.js:64-68,105,137`, `server.js:927-948` | 1) Kirim 20.001 key baru untuk menggeser entri `bannedUntil` milik attacker dari `violations` Map sebelum `BAN_MS` habis. 2) Spam `socket.emit("stamps", ...)` ribuan kali per detik: tidak pernah kena `EVENT_FLOOD_POINTS`. | Attacker dapat membypass ban sementara dengan key flooding atau membanjiri event loop lewat event legacy tanpa penalti. | Terapkan `guard.eventAllowed(socketGuard)` sebelum cabang legacy event; perbaiki eviction `violations` agar membuang entri expired/non-banned lebih dahulu dan melindungi active bans; perbarui recency saat akses bucket agar key aktif tidak mudah tergeser. | Unit tests di `tests/guard.test.js` untuk ban-protection di bawah `MAX_TRACKED_KEYS` flood dan rate-limit pada legacy events. |
| AUD-07 | **Medium** | `confirmed` | Backup pra-migrasi di `server.js` memakai `fs.copyFileSync` tanpa retention pruning; `scripts/backup-db.js` membaca `process.env.BACKUP_KEEP` langsung di luar `config.js`; `safeParseStamps` tidak memvalidasi isi nilai timestamp/prototype key; tidak ada test SQLite migration/restart/backup-restore. | `server.js:203-216,588-612`, `scripts/backup-db.js:10` | Periksa `server.js:209` (`fs.copyFileSync`) vs `scripts/backup-db.js:26` (`db.backup`); korupsi JSON stamps seperti `{"__proto__":1,"pats-1":"bad"}` lolos `safeParseStamps`. | Backup saat migrasi kurang konsisten dibanding SQLite Backup API dan dapat menumpuk tanpa batas; data stamps korup dapat memicu perilaku tak terduga di UI. | Gunakan SQLite `VACUUM INTO` / backup konsisten + retention pruning, sanitasi objek stamps di `safeParseStamps` (`Object.create(null)` atau validasi angka finite + tolak `__proto__`/`constructor`/`prototype`), pindahkan `BACKUP_KEEP` ke `config.js`, dan tambahkan test SQLite lengkap. | `tests/database.test.js` mencakup migrasi schema v1→terbaru, restart persistence, corrupt JSON stamps, save failure, timer-after-close, dan backup/restore. |
| AUD-08 | **Medium** | `confirmed` | Masalah aksesibilitas: `#menuPanel` memakai `role="menu"` + `role="menuitem"` dengan `aria-pressed` (invalid ARIA) tanpa navigasi panah; modal `#record` tidak memiliki focus trap dan `closeRecord()` memfokuskan `#recordBtn` yang tersembunyi di dalam menu tertutup. | `public/index.html:125-152,201-213`, `public/js/menu.js:20-50`, `public/js/game.js:337-358` | Buka menu → buka Your record → tekan `Tab` berulang kali: fokus keluar ke elemen di belakang scrim. Tekan `Escape`: fokus hilang karena `#recordBtn` ada di dalam `#menuPanel` yang tertutup (`visibility: hidden`). | Pengguna keyboard dan screen reader kehilangan fokus dan tidak dapat mengoperasikan menu/modal sesuai standar WAI-ARIA. | Ubah `#menuPanel` menjadi disclosure popover standar (hapus `role="menu"`/`role="menuitem"`, pertahankan tombol/tautan semantik dengan `aria-pressed` valid); tambahkan focus trap pada `#record` dan kembalikan fokus ke elemen visible terakhir (e.g. `#menuBtn` jika trigger tersembunyi). | Verifikasi manual & automated DOM/keyboard check di Chrome & Firefox DevTools pada fase 3 & 5. |
| AUD-09 | **Medium** | `confirmed` | Layout collision & overflow potensial pada viewport pendek, landscape mobile, dan mobile 360px: `.tally`/`.combo` bertabrakan dengan karakter; `#regionTaps` pada `.board-bar` tidak memakai `formatCompact`; `100%`/`vh` dipakai alih-alih `100dvh`/`svh` dan safe-area horizontal belum diterapkan. | `public/css/style.css:40,49,115-171,472-495,682-754`, `public/js/app.js:328` | Buka di viewport 360×740 atau landscape 844×390 dengan angka region besar. `.tally`/`.combo` menumpuk pada karakter; angka panjang di `.board-bar` mendesak ruang. | Pengalaman mobile terganggu dan kontrol sulit dibaca/diakses. | Gunakan `100dvh`, `env(safe-area-inset-left/right/top/bottom)`, responsive rules khusus viewport pendek/landscape, dan `formatCompact` di bar collapsed sambil menjaga angka penuh di panel leaderboard terbuka. | Verifikasi screenshot & overflow check pada 360×740, 390×844, 768×1024, 1366×768, 1440×900, landscape, dan zoom 200%. |
| AUD-10 | **Low** | `confirmed` | Race condition timer toast di `music.js:60-64` (nested `setTimeout` 320 ms tidak dibersihkan), listener `ensureStarted` tidak membersihkan saudara lainnya, `fx.js:159` memuat semua 27 file audio secara eager meski dalam kondisi muted, `fx.js:543` dead code (`game.unlocked`), `reduceMotion` tidak reaktif terhadap perubahan media query, dan `app.js:115` mengabaikan `fallbackEmoji`. | `public/js/music.js:60-64,125-127`, `public/js/fx.js:72-73,159,543,615`, `public/js/app.js:115-138` | Panggil `showToast` dua kali berdekatan → timer hide pertama menyembunyikan toast kedua. Buka halaman dalam keadaan muted → 27 audio tetap di-fetch di Network tab. | Pemborosan bandwidth mobile/slow network dan glitch visual minor pada toast. | Simpan & bersihkan kedua timer toast di `music.js`, hapus sibling gesture listeners saat `started`, tunda/lazy-load audio saat unmuted/interaksi pertama (atau load `pat` dahulu), bersihkan dead code, dan dengarkan perubahan `prefers-reduced-motion`. | Verifikasi Network tab (muted vs unmuted) dan unit/browser check. |
| AUD-11 | **Low** | `confirmed` | Hardening & operational docs: tidak ada peringatan startup jika `ALLOWED_ORIGINS` kosong saat `TRUST_PROXY=cloudflare`; dokumentasi tidak menjelaskan keterbatasan Origin check (bukan autentikasi) serta pengiriman IP ke `ip-api.com`; komentar `tao-core.js:228` usang. | `server.js:71-77,455,1613-1619`, `.env.example`, `README.md`, `public/js/tao-core.js:228` | Jalankan dengan `TRUST_PROXY=cloudflare` dan `ALLOWED_ORIGINS=` kosong → tidak ada warning. | Operator bisa salah mengasumsikan Origin melindungi API atau tidak sadar IP dikirim ke pihak ketiga saat non-Cloudflare. | Tambah startup warning aman, lengkapi dokumentasi keamanan, backup/restore, dan privasi IP di `README.md` & `.env.example`, perbarui komentar usang. | Verifikasi startup log & review dokumen konfigurasi. |

---

## 3. Hasil Security Scan (`semgrep` & `ast-grep`)

### Semgrep (`semgrep_scan` pada 12 file JS inti)
- `game.js:78` (`insecure-object-assign`): **Low / Hygiene** — `Object.assign(defaultState(), saved)` memparsing data dari `localStorage` klien sendiri. Akan diperketat dengan menyalin field tervalidasi secara eksplisit (menghindari key asing / `__proto__`).
- `server.js:53` (`express-check-csurf-middleware-usage`): **Not Applicable / False Positive** — Express hanya melayani endpoint read-only (`GET`) tanpa cookie session; mutasi hanya lewat Socket.IO.
- `server.js:54` (`using-http-server`): **Expected / False Positive** — TLS diterminasi oleh reverse proxy / Cloudflare Tunnel di depan `HOST=127.0.0.1`.

### AST-Grep Inventory
- **`innerHTML` (4 lokasi):** `app.js:119`, `app.js:345`, `app.js:375`, `fx.js:472` — semuanya menggunakan konstanta markup statis, **tidak ada** data dinamis/user-controlled.
- **`insertAdjacentHTML` / `eval` / `new Function`:** **0 temuan**.
- **`process.env`:** 2 lokasi di `config.js`, 1 lokasi di `scripts/backup-db.js:10` (akan diselaraskan lewat `config.js`).
- **SQL / `db.prepare`:** Semua DML memakai parameterized statements (`?`); hanya `PRAGMA table_info(${table})` yang memakai template string dengan argumen hardcoded `"users"` (akan diberi allowlist tabel).
- **Git secrets check:** `git ls-files .env data/` kosong; `.env` dan `/data` tercantum di `.gitignore` dan tidak terlacak Git.
- **ESLint:** Tidak ada file konfigurasi ESLint di repository (`Could not find config file`); sesuai aturan global, tidak menambahkan aturan agresif baru.

---

## 4. Dugaan Belum Terbukti & Hal Belum Diverifikasi pada Fase 1

- **Runtime rendering, layout overlap aktual, performa FPS, dan kompatibilitas Web Audio di Chrome & Firefox:** Belum diverifikasi secara visual pada Fase 1; akan diaudit penuh menggunakan `chrome-devtools` dan `firefox-devtools` pada Fase 3 dan Fase 5.
- **Perilaku Cloudflare Worker/Tunnel upstream:** Di luar cakupan repository, namun kompatibilitas kedua pola proxy (case A strip prefix & case B keep prefix) akan diverifikasi lewat integration test lokal pada Fase 2.

---

## 5. Urutan Perbaikan Berdasarkan Risiko & Estimasi Kompleksitas

1. **Fase 2 — Backend, Anti-Cheat, Base Path, SQLite & Session** *(Kompleksitas: Tinggi, Risiko: Tinggi)*
   - Refactor `server.js` menjadi factory yang testable (`createAppServer`) sambil menjaga `node server.js` identik.
   - Perbaikan `BASE_PATH` (`301` redirect `/TaoPat` → `/TaoPat/`, integration test case A/B + Socket.IO polling/WS).
   - Penyelarasan combo/rate (`TaoCore` shared constants + server-authoritative sync via `userStats`).
   - Kebijakan session & `visitTaps` yang konsisten (multi-tab, reload grace, idle expiry).
   - Security hardening (`guard.js` ban-safe eviction, rate-limit legacy events, `safeParseStamps` sanitization, startup warnings).
   - SQLite reliability (consistent backup + retention, `BACKUP_KEEP` di `config.js`, test migration/restart/corrupt/shutdown).
2. **Fase 3 — Frontend UI/UX & Accessibility Redesign** *(Kompleksitas: Tinggi, Risiko: Sedang)*
   - Baseline inspection di Chrome & Firefox DevTools.
   - Pemisahan counter confirmed vs pending offline queue (`AUD-01`).
   - Redesign visual "premium playful shrine / collectible arcade" dengan design tokens, `100dvh`, safe-area, responsive landscape/mobile, ARIA disclosure menu, modal focus trap & focus restore, lazy audio loading, perbaikan `music.js` missing tracks & toast timer.
3. **Fase 4 — Stamp Collection Book & Gameplay Retention (P0)** *(Kompleksitas: Sedang, Risiko: Sedang)*
   - Spesifikasi `docs/game-design/STAMP_AND_RETENTION_SPEC.md`.
   - Implementasi P0: Stamp Collection Book (filter kategori, All/Earned/Locked, rarity visual, progress bar), Next Stamp Preview (1–3 terdekat), Combo Tier Progress, Milestone Celebration dengan cooldown, Offline Queue Feedback.
4. **Fase 5 — QA, Cross-Browser Verification & Release Gate** *(Kompleksitas: Sedang, Risiko: Rendah)*
   - Full test suite, Semgrep rescan, asset/ID check, Chrome & Firefox matrix, performance check, dan `docs/release/TAOPAT_RELEASE_REPORT.md`.

---

## Keputusan Fase 1

**Keputusan: LANJUT** ke Fase 2 (`02-BACKEND-SECURITY-DATA.md`).
