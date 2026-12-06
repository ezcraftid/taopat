# TaoPat — UI/UX Audit & Redesign Summary (Phase 3)

**Konsep Desain:** *Premium Playful Shrine / Collectible Arcade*  
**DNA Visual Dipertahankan:** Vermilion seal (`#b7281c` / `#e0452f`), warm ivory paper (`#eee2c8`), dark ink (`#17110f`), ember accent (`#e8832a`), Shippori Mincho B1 (display), IBM Plex Mono (tabular numbers & metadata).

---

## 1. Masalah Sebelum Redesign (Berdasarkan Severity & Bukti Baseline)

| Severity | Masalah | Bukti Baseline | Solusi Diterapkan |
|---|---|---|---|
| **High** | Karakter terpotong oleh bottom leaderboard bar pada landscape mobile (`844×390`) dan layar pendek | `docs/ui-ux/screenshots/before-landscape-844x390.png` — dagu dan lengan karakter tertutup bar bawah | Media query `@media (max-height: 520px)` menyesuaikan `--char-size`, `--char-top: 46%`, dan `--bar-h: 48px`; menggunakan `100dvh`/`svh`. |
| **High** | Counter optimistis di UI dapat berbeda permanen dari server saat offline / queue full / ditolak limiter | `public/js/app.js:145,252,270` (`Math.max` ratchet tanpa indikator queue) | Memisahkan `confirmedTaps`, `localTapBuffer`, dan `inFlightTaps`; menambahkan `#pendingQueue` untuk status antrean offline/syncing yang jujur dan rekonsiliasi lewat ack `tapBatch` + `userStats`. |
| **Medium** | `/favicon.ico` mengembalikan `404` pada setiap page load | Chrome DevTools Network baseline: `reqid=51 GET /favicon.ico [404]` + console error | Menambahkan inline SVG `<link rel="icon">` bertema segel vermilion di `public/index.html` (bebas 404 di root maupun subpath). |
| **Medium** | `music.js` meminta `music-02.mp3` & `music-03.mp3` yang tidak ada di disk; `fx.js` mengunduh 27 file audio sekaligus meski muted | Chrome DevTools Network baseline: 51 request awal (27 audio eager) | Menyelaraskan `music.js` dengan aset aktual (`music-01.mp3`), memperbaiki race timer toast, dan menerapkan lazy-load audio di `fx.js` (hanya `pat` + `stamp` saat unmuted; voice lines saat interaksi pertama). Request awal turun dari 51 → 29 (0 error 404). |
| **Medium** | Aksesibilitas menu & modal tidak lengkap: `role="menu"` tanpa arrow navigation + `aria-pressed` invalid pada `menuitem`; modal `#record` tanpa focus trap dan fokus hilang saat ditutup | Snapshot a11y + `public/index.html:125-152`, `public/js/game.js:337-358` | Mengganti `#menuPanel` menjadi disclosure popover standar (`role="region"`, `hidden`, valid `aria-pressed` + label On/Off); menambahkan focus trap `Tab`/`Shift+Tab` di `#record`, `Escape` close, dan pemulihan fokus ke trigger visible. |
| **Medium** | Status koneksi terlalu mengandalkan warna saja; safe-area horizontal belum diterapkan; angka region panjang pada `.board-bar` mobile berisiko meluap | `public/css/style.css:115,280,300-307`, `public/js/app.js:328` | Membedakan bentuk indikator status (`diamond` = Connecting, `circle` = Live, `hollow square` = Offline) dengan `role="status" aria-live="polite"`; menerapkan `env(safe-area-inset-left/right/top/bottom)`; compact format di collapsed bar. |
| **Low** | Tidak ada kontrol Quiet Mode; `prefers-reduced-motion` hanya dibaca sekali saat load | `public/js/fx.js:72`, `public/js/game.js:54` | Menambahkan toggle **Quiet mode** (`#quietBtn`, menonaktifkan animasi dekoratif & audio) serta listener reaktif `matchMedia("(prefers-reduced-motion: reduce)")`. |

---

## 2. Bukti Screenshot Sebelum & Sesudah

- **Sebelum:**
  - `docs/ui-ux/screenshots/before-desktop-1440x900.png`
  - `docs/ui-ux/screenshots/before-mobile-390x844.png`
  - `docs/ui-ux/screenshots/before-landscape-844x390.png`
- **Sesudah:**
  - `docs/ui-ux/screenshots/after-desktop-1440x900.png`
  - `docs/ui-ux/screenshots/after-combo-desktop.png`
  - `docs/ui-ux/screenshots/after-stampbook-desktop.png`
  - `docs/ui-ux/screenshots/after-mobile-390x844.png`
  - `docs/ui-ux/screenshots/after-landscape-844x390.png`

---

## 3. Design Tokens (`public/css/style.css`)

- **Warna permukaan & tinta:** `--ink: #17110f`, `--ink-2: #221916`, `--ink-soft: #2e221e`, `--paper: #eee2c8`, `--paper-2: #e2d2b0`, `--paper-3: #d2bf97`, `--paper-ink-muted: #5c4f3e`.
- **Aksen segel & status:** `--seal: #b7281c`, `--seal-hi: #e0452f`, `--ember: #e8832a`, `--ok: #7cae6a`, `--ash: #9c8f7e`.
- **Aksen rarity (di atas kertas ivory):** `--rarity-common`, `--rarity-uncommon`, `--rarity-rare`, `--rarity-epic`, `--rarity-legendary`.
- **Spacing & Radius:** `--space-1` (4px) hingga `--space-6` (24px), `--radius-xs` (2px), `--radius-sm` (4px), `--radius-md` (6px).
- **Elevation & Timing:** `--shadow-seal`, `--shadow-seal-lg`, `--dur-fast` (140ms), `--dur-med` (240ms), `--ease-out`.

---

## 4. Komponen yang Diubah

- **Topbar (`public/index.html`, `public/css/style.css`):** Badge status koneksi berikon bentuk + tombol akses cepat **Stamp Book** (`#collectionBtn`, menampilkan `earned/26`) + disclosure popover `#menuPanel` dengan status On/Off eksplisit (Game sounds, Music, Quiet mode).
- **Hero & Stage (`public/css/style.css`, `public/js/app.js`):** Bingkai kuil tipis `.shrine-frame`, radial glow vermilion lembut di belakang segel, state `.is-pressed` saat pointerdown/keydown, target tap tetap eksklusif pada `#character`.
- **Tally & Combo (`public/index.html`, `public/js/app.js`, `public/js/game.js`):** Angka tabular-nums, indikator `#pendingQueue` saat offline/syncing, `#nextGoalCue` ringkas di desktop, dan `#combo` lengkap dengan tier progress bar (`N to ×threshold`).
- **Stamp Book Modal (`public/index.html`, `public/js/game.js`, `public/css/style.css`):** Progress bar koleksi keseluruhan, 6 kartu statistik personal, bagian **Up Next** (1–3 stamp terdekat), tab segmen `All / Earned / Locked`, filter kategori, kartu stamp bermotif kategori & rarity.

---

## 5. Responsive Behavior & Accessibility Notes

- **Desktop (≥960px, tinggi ≥540px):** Tally di kiri tengah, karakter & segel di pusat, combo di kanan tengah; Stamp Book 2 kolom + 3 kolom statistik.
- **Mobile (≤600px):** Tally & combo di atas kanan/kiri tanpa menutup karakter; `.goal-cue` disembunyikan di stage agar area sentuh karakter tetap lega (tetap tersedia penuh di dalam Stamp Book); Stamp Book 1 kolom + 2 kolom statistik.
- **Landscape / Short Viewport (≤520px tinggi):** `--char-size` & `--char-top: 46%` mencegah karakter terpotong leaderboard bar bawah.
- **Keyboard & Screen Reader:** Karakter fokus via `Tab` + tap via `Space`/`Enter` (tanpa repeat spam); `#record` menerapkan focus trap penuh, tutup dengan `Escape`, dan mengembalikan fokus ke trigger visible; semua tombol memiliki label jelas dan target sentuh ≥44×44 px pada viewport normal.
- **Reduced Motion & Quiet Mode:** Menghentikan `idleBob`, `sealSpin`, partikel flecks/ghosts, squash-stretch, dan transisi panjang secara langsung.
