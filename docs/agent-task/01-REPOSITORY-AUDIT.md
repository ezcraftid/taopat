# Fase 1 — Repository Audit dan Bug Triage

## Prompt untuk Antigravity

Bertindak sebagai senior full-stack engineer, application security reviewer, dan QA engineer. Audit repository TaoPat yang sedang terbuka. Gunakan Repomix sebagai referensi awal, lalu verifikasi setiap temuan pada file asli.

**Fase ini hanya audit. Jangan mengubah file.**

### 1. Petakan arsitektur aktual

Trace alur berikut dari awal sampai akhir:

1. Browser load → `public/index.html` → urutan script.
2. Tap input → `public/js/fx.js` → `public/js/game.js` → `public/js/app.js`.
3. Buffer tap → Socket.IO `tapBatch` → admission/event guard → token bucket.
4. Tap granted → profile → region/global counter → stamp evaluation.
5. `initialState`, `userStats`, `leaderboard`, dan `stampsAccepted` → UI.
6. Profile dirty state → SQLite save tick → shutdown final save.
7. `BASE_PATH` → Express middleware → static route → Socket.IO client dan handshake.

Gunakan Serena untuk menelusuri definisi dan seluruh referensi fungsi penting. Gunakan ast-grep untuk mencari pola yang sama di seluruh project.

### 2. Audit bug berdasarkan dampak

Periksa sekurang-kurangnya:

- Combo timer client vs server (`COMBO_GAP_MS`).
- Perhitungan rate dalam rolling window.
- Buffer tap ketika offline, reconnect, dan tab ganda.
- Apakah counter optimistis browser dapat berbeda permanen dari server.
- Profile cache, definisi session, `visitTaps`, active days, dan profile eviction.
- Stamp yang diberikan ketika koneksi awal dan ketika tap baru.
- Konsistensi achievement ID lama dan schema SQLite.
- Save tick, WAL, checkpoint, backup, migration, shutdown, dan timer cleanup.
- IP resolution dan trust proxy mode.
- `ALLOWED_ORIGINS`, origin kosong, dan deployment di belakang Cloudflare.
- Region lookup timeout, cache, budget, fallback, dan privasi IP.
- Base path root, proxy strip prefix, proxy keep prefix, trailing slash, dan Socket.IO upgrade.
- Referensi asset, audio yang tidak ada, fallback image, dan font.
- Event listener/timer yang tidak dibersihkan.
- Accessibility: keyboard, focus, aria, modal focus trap, reduced motion.
- Responsive layout, safe-area, viewport pendek, zoom, dan landscape.

### 3. Audit khusus temuan awal yang perlu dibuktikan

**A. Combo mismatch**
- Client `game.js` memiliki `COMBO_GAP_MS = 900`.
- Server `lib/guard.js` memiliki `COMBO_GAP_MS = 1200`.
- Uji apakah indikator combo reset lebih awal daripada meter server.
- Tentukan satu aturan yang konsisten. Jangan mengurangi proteksi server hanya agar UI terlihat cocok.
- Pertimbangkan event acknowledgement atau state update server jika dibutuhkan.

**B. Base path test gap**
- Dokumentasi `docs/BASEPATH_AUDIT.md` mendeskripsikan case A (proxy strip prefix) dan case B (prefix tetap diteruskan).
- Verifikasi implementasi aktual `server.js`, `lib/basepath.js`, `TaoCore.appUrl()`, `<base>`, script Socket.IO, dan redirect `/TaoPat` → `/TaoPat/`.
- Cari integration test server untuk `/TaoPat/`, `/TaoPat/healthz`, `/TaoPat/api/status`, static assets, Socket.IO script, dan handshake.
- Jangan menganggap unit test helper cukup untuk membuktikan routing nyata.

**C. Session semantics**
- `acquireProfile()` menaikkan `sessions` saat profile dimuat ke memory.
- Profile disimpan dalam cache dan dapat di-evict setelah idle.
- Verifikasi apakah sesi berarti tab visit, browser visit, atau profile reload setelah idle.
- Bandingkan dengan perilaku `visitTaps` yang direset ketika socket terakhir disconnect.
- Tentukan definisi produk yang konsisten; jangan mengubah angka historis tanpa migrasi yang aman.

**D. Asset mismatch**
- Manifest menunjukkan `music-01.mp3`, sedangkan `music.js` mendefinisikan `music-01.mp3`, `music-02.mp3`, `music-03.mp3`.
- Verifikasi file aktual. Jika dua track memang tidak ada, laporkan sebagai asset mismatch, bukan fatal crash.
- Periksa seluruh filename dalam `fx.js`, `music.js`, CSS, dan HTML terhadap filesystem.

### 4. Security review

Gunakan Semgrep untuk:
- unsafe `innerHTML` dengan data dinamis;
- injection pada SQL, shell, URL, dan HTML attribute;
- penggunaan `eval`/dynamic code;
- trust terhadap payload client;
- unbounded map/array/timer;
- file/path exposure;
- secret atau credential yang tertanam;
- CORS/origin/proxy trust yang keliru.

Gunakan ast-grep untuk inventarisasi:
- `innerHTML`, `insertAdjacentHTML`, `eval`, `new Function`;
- `setInterval`, `setTimeout`, `addEventListener`;
- `socket.on`, `socket.emit`, `io.use`;
- `process.env` di luar `config.js`;
- query SQL dan `db.prepare`.

### 5. Output audit

Buat `docs/audit/TAOPAT_AUDIT_REPORT.md` dengan tabel:

| ID | Severity | Evidence | File:line | Reproduction | Impact | Fix | Regression test |
|---|---|---|---|---|---|---|---|

Gunakan severity:
- **Critical**: kehilangan/korupsi data, bypass anti-cheat yang berdampak besar, remote compromise, atau game tidak dapat digunakan.
- **High**: fitur inti gagal dalam deployment normal, persistensi tidak andal, atau keamanan utama dapat dilewati.
- **Medium**: perilaku tidak konsisten, fitur rusak dalam kondisi tertentu, atau UX mengganggu.
- **Low**: polish, maintainability, atau hardening kecil.

Pisahkan `confirmed`, `likely`, dan `not reproduced`. Sertakan bukti kode dan langkah reproduksi. Jangan menaikkan severity hanya karena nama fungsi terdengar berbahaya.

Akhiri dengan urutan perbaikan berdasarkan risiko dan estimasi kompleksitas.
