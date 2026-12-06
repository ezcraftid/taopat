# TaoPat — Endless Gapless BGM Implementation Report

**Tanggal:** 2026-12-07  
**Target Sistem:** Single-track endless gapless BGM berbasis Web Audio API ([music.js](file:///home/deni/Documents/Project/nodejs/taotap/public/js/music.js))  
**Status Akhir:** **CONDITIONAL** *(seluruh implementasi, 93/93 unit & integration test, serta verifikasi runtime Chrome & Firefox pada root dan `/TaoPat/` lulus tanpa error; menunggu verifikasi telinga manusia untuk titik loop final, pengujian perangkat Safari iOS fisik, dan konfirmasi lisensi aset audio sebelum distribusi publik)*

---

## 1. Ringkasan Perubahan & Konflik Fase 0

### Temuan Inspeksi Fase 0 (Sebelum Edit)
- `public/js/music.js` sebelumnya masih menggunakan `new Audio()` (HTMLAudioElement) dengan satu entri `assets/audio/music-01.mp3`.
- Di `public/assets/audio/`, file `unwelcome-school.mp3` belum ada; namun pengguna telah menempatkan file audio MP3 baru berukuran `1.9 MB` (`1,921,196` bytes, 48 kHz stereo 128 kbps, durasi `ffprobe` `120.000979s`) sebagai `music-01.mp3` dan memindahkan file lama ke `old.mp3`.
- `public/js/fx.js` memiliki `AudioContext` terpisah untuk SFX/voice dan memanggil `window.TaoMusic.setMuted(true)` ketika Quiet Mode diaktifkan.
- `public/js/menu.js` menjaga popover tetap terbuka saat `#musicBtn` diklik (`KEEP_OPEN_IDS`), tanpa menimpa handler klik `music.js`.
- `public/index.html` dan `public/css/style.css` sudah memiliki `#musicBtn`, `#musicToast`, `#musicToastTitle`, dan class `is-shown`.

### Perubahan Diterapkan
- Menyalin file trek baru `public/assets/audio/music-01.mp3` ke `public/assets/audio/unwelcome-school.mp3` (tanpa menghapus file lama agar tidak terjadi kehilangan data).
- Mengimplementasikan ulang `public/js/music.js` dengan Web Audio API (`AudioContext` + `GainNode` + `AudioBufferSourceNode` khusus BGM) dengan arsitektur factory `createMusicController()` agar dapat diuji penuh secara deterministik di Node maupun berjalan langsung di browser.
- Mempertahankan seluruh kontrak global (`TaoMusic.isMuted()`, `TaoMusic.setMuted()`, `TaoMusic.tracks`, `TaoMusic.testLoop(start, end)`, `TaoMusic.resetLoop()`, `TaoMusic.getDebugInfo()`), elemen DOM, `tao-music-muted`, dan `TaoCore.assetUrl()`.
- Menambahkan `/assets/audio/unwelcome-school.mp3` ke `scripts/_check_urls.js` dan menambahkan 12 test suite Web Audio komprehensif di `tests/music.test.js`.

---

## 2. File yang Diubah / Ditambahkan

- [public/js/music.js](file:///home/deni/Documents/Project/nodejs/taotap/public/js/music.js) — Implementasi penuh Web Audio endless BGM + API loop tuning.
- `public/assets/audio/unwelcome-school.mp3` — Aset audio MP3 (`1,921,196` bytes, `120.000979s`).
- [scripts/_check_urls.js](file:///home/deni/Documents/Project/nodejs/taotap/scripts/_check_urls.js) — Menambahkan smoke check `/assets/audio/unwelcome-school.mp3`.
- [tests/music.test.js](file:///home/deni/Documents/Project/nodejs/taotap/tests/music.test.js) — Menambahkan test matrix Web Audio (mock `AudioContext`, `GainNode`, `AudioBufferSourceNode`, `fetch`, `localStorage`, `visibilityState`, timer).
- [docs/audio/ENDLESS_BGM_IMPLEMENTATION_REPORT.md](file:///home/deni/Documents/Project/nodejs/taotap/docs/audio/ENDLESS_BGM_IMPLEMENTATION_REPORT.md) — Laporan implementasi ini.

Tidak ada perubahan pada protokol Socket.IO, sistem tap, achievement, database, anti-cheat, `public/index.html`, `public/js/fx.js`, maupun `public/js/menu.js`.

---

## 3. Desain Lifecycle `AudioContext`

- **Lazy init (`ensureContext`):** `AudioContext` (atau `webkitAudioContext`) baru dibuat saat gesture pengguna pertama (ketika unmuted) atau saat pengguna menekan unmute / memanggil `testLoop`. Browser tanpa Web Audio ditangani aman tanpa crash.
- **Independen dari SFX:** `music.js` memiliki `AudioContext` dan `GainNode` tersendiri (gain awal `0`), terpisah sepenuhnya dari `fx.js`.
- **iOS audioSession best-effort:** Mengatur `navigator.audioSession.type = "playback"` di dalam `try/catch`.
- **Sinkron di dalam gesture:** Pada user activation, `ctx.resume()` dipanggil secara sinkron dalam call stack gesture *sebelum* menunggu `fetch()` atau `decodeAudioData()`.
- **Event-driven (tanpa polling):** Listener `statechange` memantau transisi `running` / `suspended` / `interrupted`. Saat `interrupted`, sistem menandai `needsGestureRecovery = true`, mencoba resume aman bila visible & unmuted, dan siap pulih pada gesture berikutnya jika browser memblokir resume otomatis.
- **Single-buffer cache (`loadTrack`):** `fetch(TaoCore.assetUrl("assets/audio/unwelcome-school.mp3"))` → validasi `response.ok` → `arrayBuffer()` → `decodeAudioData()` (mendukung callback & Promise). Hasil `AudioBuffer` di-cache seumur hidup halaman; gagal fetch/decode membersihkan `loadingPromise` agar retry eksplisit tetap mungkin tanpa spam warning.

---

## 4. Pencegahan Duplicate Source & Race Condition

1. **Shared `loadingPromise`:** Gesture berulang saat fetch/decode berlangsung berbagi satu promise; hanya 1 request HTTP dan 1 proses decode yang berjalan.
2. **Generation token (`playGen`):** Setiap pemanggilan `startOrResume()`, `applyMute()` (saat mute), `testLoop()`, atau hidden-before-start menaikkan `playGen`. Seluruh kelanjutan `async` memeriksa `gen !== playGen || muted || isHidden()` sebelum membuat/memutar source — mencegah BGM menyala setelah pengguna menekan mute saat fetch masih berjalan.
3. **Single-owner source (`destroySource`):** Sebelum membuat `AudioBufferSourceNode` baru, `playFrom()` selalu menjalankan `destroySource()` secara idempotent (`old.onended = null`, `stop()`, `disconnect()`).
4. **Identitas node pada `onended`:** Handler `node.onended` hanya mengosongkan `source` jika `source === node`, sehingga callback terlambat dari source lama tidak pernah menimpa kepemilikan source baru.
5. **Validasi loop ketat (`validateLoopBounds`):** Menolak `loopStart`/`loopEnd` non-finite, `loopStart < 0`, `loopStart >= loopEnd`, `loopEnd > buffer.duration`, atau segmen `< 1.0s` — tidak pernah diam-diam melakukan clamp `loopEnd` ke `buffer.duration` (menghindari outro bocor).

---

## 5. Mekanisme Mute/Unmute & Visibility Suspend/Resume

- **Mute:** Menghentikan kelanjutan async (`++playGen`), menurunkan `GainNode` ke literal `0` selama `0.18s` (memakai `cancelAndHoldAtTime` dengan fallback `cancelScheduledValues` + `setValueAtTime`), lalu menjadwalkan `ctx.suspend()` setelah `220 ms` (`MUTE_SUSPEND_DELAY_MS`). Status disimpan pada `localStorage` key `tao-music-muted` (dengan fallback session-only jika storage diblokir) dan menyinkronkan `aria-pressed`, `aria-label`, serta badge `On`/`Off` pada `#musicBtn`. Tidak memengaruhi mute SFX di `fx.js`.
- **Unmute:** Membatalkan `suspendTimer`, memanggil `startOrResume({ fromGesture: true })` yang me-resume `AudioContext` yang sama dan menaikkan volume ke `0.14` selama `0.18s` tanpa membuat `AudioContext` baru atau mengulang intro jika source sudah aktif.
- **Tab Hidden (`visibilitychange`):** Membatalkan `suspendTimer` dan men-suspend `AudioContext` tanpa menghancurkan `source` yang sudah berjalan dan tanpa mengubah posisi playback.
- **Tab Visible (`visibilitychange`):** Dilindungi flag `visibilityResuming` (mencegah duplicate resume chain). Jika `!muted` dan playback sudah dimulai sebelumnya, memanggil `startOrResume({ fromGesture: false })` untuk melanjutkan posisi terakhir tanpa mengulang intro, tanpa fetch ulang, dan tanpa memunculkan `#musicToast` ulang.

---

## 6. Durasi Buffer & Loop Boundary Aktual

| Sumber Pengukuran | Durasi Buffer | `loopStart` | `loopEnd` | Panjang Segmen Loop | Status Validasi |
|---|---|---|---|---|---|
| `ffprobe` (`public/assets/audio/unwelcome-school.mp3`) | `120.000979 s` | `10.67 s` | `117.33 s` | `106.660 s` | Valid (`loopEnd <= duration`) |
| Chrome DevTools (`AudioBuffer.duration`) | `120.00097916666667 s` | `10.67 s` | `117.33 s` | `106.660 s` | `valid: true` (`ok`) |
| Firefox DevTools (`AudioBuffer.duration`) | `120.00097916666667 s` | `10.67 s` | `117.33 s` | `106.660 s` | `valid: true` (`ok`) |

**Catatan Penting:** `10.67 s` dan `117.33 s` valid secara batas durasi buffer dan Web Audio API menjadwalkan loop tanpa jeda antar-node, namun **kehalusan transisi secara musikal (persepsi telinga/fase/transien) harus diverifikasi langsung oleh pemilik proyek** menggunakan `TaoMusic.testLoop(start, end)` dan `TaoMusic.resetLoop()` di console browser.

---

## 7. Hasil Tes Otomatis

| Pemeriksaan | Perintah | Hasil Aktual |
|---|---|---|
| Syntax check | `node --check public/js/music.js` | **PASS** (exit code 0) |
| Full test suite | `npm test` | **93 / 93 PASS** (`0 fail`, durasi ~0.78 s — termasuk 12 test kasus wajib Web Audio di `tests/music.test.js` dan cek keberadaan aset di `tests/asset-paths.test.js`) |
| DOM ID integrity | `node scripts/_check_ids.js` | **PASS** (`All required IDs present exactly once and .status found`) |
| Smoke URL (root) | `PORT=3457 BASE_PATH= node scripts/_check_urls.js` | **23 passed, 0 failed** (`unwelcome-school.mp3` → `200 OK`, `Content-Type: audio/mpeg`) |
| Smoke URL (subpath) | `PORT=3458 BASE_PATH=/TaoPat node scripts/_check_urls.js` | **23 passed, 0 failed** (`/TaoPat/assets/audio/unwelcome-school.mp3` → `200 OK`) |
| Security scan | `semgrep_scan` (`public/js/music.js`, `scripts/_check_urls.js`) | **0 temuan pada `public/js/music.js`** (1 notice expected HTTP localhost pada script smoke test `_check_urls.js`) |
| ESLint | `eslint` MCP | MCP sehat; repositori belum memiliki konfigurasi ESLint (tidak menambah aturan baru secara agresif). |

---

## 8. Hasil Browser Testing (Chrome & Firefox)

### Chrome DevTools MCP
- **Root (`http://127.0.0.1:3457/`):**
  - Load awal: `contextState: "uninitialized"`, `hasBuffer: false`, `hasSource: false` (tidak ada autoplay).
  - Setelah klik `#character` (3 klik cepat): `unwelcome-school.mp3` di-fetch **tepat 1 kali** (`200 OK`), `bufferDuration: 120.00097916666667`, `contextState: "running"`, `hasSource: true`, `#musicToastTitle`: `"Unwelcome School — Mitsukiyo"`.
  - Mute → 300 ms: `bgmMuted: true`, `bgmState: "suspended"`, `#musicBtn aria-pressed="true"`, **`#muteBtn aria-pressed="false"`** (SFX independen).
  - Unmute: `contextState: "running"`, `hasSource: true`.
  - `TaoMusic.testLoop(10.67, 117.33)` → `ok: true`, `previewOffset: 113.33`, `contextState: "running"`; `TaoMusic.resetLoop()` mengembalikan `{ loopStart: 10.67, loopEnd: 117.33 }`.
  - Console errors: **0**.
- **Subpath (`http://127.0.0.1:3458/TaoPat/`):**
  - `TaoCore.assetUrl("assets/audio/unwelcome-school.mp3")` → `"http://127.0.0.1:3458/TaoPat/assets/audio/unwelcome-school.mp3"`.
  - Di-fetch tepat 1 kali (`200 OK`), `contextState: "running"`, `hasSource: true`, **0 console error**.
- **Mobile emulation (`390×844`, touch):** `overflowX: false`, tidak ada autoplay saat load awal.

### Firefox DevTools MCP (`Firefox 161.0`)
- **Root (`http://127.0.0.1:3457/`):**
  - Load awal: `contextState: "uninitialized"`, `hasSource: false` (tidak ada autoplay).
  - Setelah klik `#character`: `bufferDuration: 120.00097916666667`, `contextState: "running"`, `hasBuffer: true`, `hasSource: true`, `#musicToastTitle`: `"Unwelcome School — Mitsukiyo"`.
  - Mute → 320 ms: `contextState: "suspended"`.
  - Unmute: `contextState: "running"`.
  - `TaoMusic.testLoop(10.67, 117.33)` → `ok: true`, `previewOffset: 113.33`, `contextState: "running"`.
  - Console errors: **0** (hanya 1 log `INFO` normal dari `testLoop`).

---

## 9. Status Safari iOS

**NOT VERIFIED** — Tidak ada perangkat iPhone/iPad atau browser Safari iOS nyata pada lingkungan eksekusi ini. Emulasi mobile Chromium tidak dapat dianggap mewakili kebijakan audio/interruption Safari iOS. Kode telah menerapkan praktik terbaik (pemanggilan sinkron `ctx.resume()` dalam gesture, `navigator.audioSession.type = "playback"` best-effort, recovery state `interrupted`, tanpa silent looping `<audio>` permanen), tetapi wajib diuji pada Safari iOS nyata sebelum mengklaim verifikasi iOS.

---

## 10. Error yang Ditemukan & Penanganannya

- **Delayed fetch di microtask awal:** Pada draf awal `loadTrack()`, pembungkusan `Promise.resolve().then(() => fetchFn(url))` menunda pemanggilan `fetch` ke microtask berikutnya; diperbaiki agar `fetchFn(url)` dipanggil langsung (dibungkus `try/catch`) sehingga request dimulai sinkron pada gesture pertama.
- **Asset naming discrepancy:** File baru pengguna berada di `public/assets/audio/music-01.mp3` sementara spesifikasi menargetkan `public/assets/audio/unwelcome-school.mp3`. Disalin ke `unwelcome-school.mp3` agar kontrak path terpenuhi tanpa menghapus file lama.

---

## 11. Batasan yang Tersisa & Catatan Hak Penggunaan Audio

1. **Verifikasi pendengaran manusia (loop seam):** Angka `10.67` / `117.33` adalah titik awal yang telah tervalidasi terhadap durasi buffer; pemilik proyek perlu mendengarkan langsung melalui `TaoMusic.testLoop(start, end)` untuk memastikan tidak ada klik/geseran ritme yang terasa.
2. **Safari iOS fisik:** Belum diverifikasi di perangkat iOS nyata.
3. **Hak penggunaan / lisensi audio:** *Unwelcome School* oleh Mitsukiyo merupakan karya berhak cipta (Blue Archive OST). Proyek tidak boleh mengklaim "fan-project non-commercial" sebagai dasar izin hukum. Pastikan izin/lisensi distribusi yang sah tersedia sebelum deployment publik (tidak menambahkan klaim lisensi yang tidak terverifikasi di `README.md`).
4. **Pembersihan file audio lama (opsional):** `public/assets/audio/music-01.mp3` dan `public/assets/audio/old.mp3` masih dibiarkan di disk agar aman; dapat dihapus setelah pemilik proyek memastikan tidak ada klien/cache yang masih merujuknya.

---

## 12. Status Akhir

**CONDITIONAL** — Lulus seluruh tes otomatis (93/93), security scan, dan verifikasi Chrome + Firefox (root & `/TaoPat/`), dengan syarat tindak lanjut pemilik proyek untuk: (1) uji dengar loop seam final, (2) uji perangkat Safari iOS fisik, dan (3) konfirmasi hak penggunaan audio sebelum publikasi.
