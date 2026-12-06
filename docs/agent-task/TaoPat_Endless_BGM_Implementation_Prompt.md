# PROMPT IMPLEMENTASI LANJUTAN — ENDLESS GAPLESS BGM TAOPAT

Gunakan prompt ini di Antigravity setelah membuka repository TaoPat yang asli. Dokumen ini merupakan prompt implementasi lanjutan dari `endless_bgm_implementation_guide.md`, bukan pengganti source code repository.

---

## ROLE

Bertindak sebagai Senior JavaScript Audio Engineer, Web Audio API Specialist, Frontend Engineer, dan QA Engineer. Implementasikan sistem **single-track endless BGM** untuk TaoPat menggunakan Web Audio API dengan perilaku:

1. Intro lagu diputar satu kali dari awal.
2. Bagian utama lagu berulang tanpa jeda terjadwal menggunakan `AudioBufferSourceNode.loopStart` dan `loopEnd`.
3. Musik disuspend saat tab tidak terlihat dan dilanjutkan saat pengguna kembali.
4. Tombol `#musicBtn`, toast `#musicToast`, preferensi mute, dan `TaoCore.assetUrl()` tetap kompatibel.
5. Sistem SFX/voice di `fx.js` tetap independen dari BGM.

Jangan langsung menimpa `public/js/music.js` dengan kode dari dokumen panduan. Audit kode aktual, identifikasi risiko, lalu implementasikan versi yang lebih aman.

---

## 1. KONTEKS DAN KONTRAK YANG HARUS DIPERTAHANKAN

Repository TaoPat menggunakan Node.js, Express, vanilla JavaScript, `public/js/music.js` untuk BGM, `public/js/fx.js` untuk SFX/voice, `public/js/menu.js` untuk menu, dan `public/js/tao-core.js` untuk `TaoCore.assetUrl()`.

Konfigurasi awal dari panduan:
- Asset: `assets/audio/unwelcome-school.mp3`
- Judul: `Unwelcome School — Mitsukiyo`
- `loopStart`: `10.67` detik
- `loopEnd`: `117.33` detik
- Volume: `0.14`
- Fade: `0.18` detik
- Toast: `2600` ms
- Storage key: `tao-music-muted`

Angka loop merupakan **nilai awal yang perlu diverifikasi**, bukan nilai final yang sudah terbukti seamless pada file audio aktual.

Pertahankan API global jika memang masih dipakai:
- `TaoMusic.isMuted()`
- `TaoMusic.setMuted(value)`
- `TaoMusic.tracks`
- `TaoMusic.testLoop(start, end)`

Pertahankan elemen:
- `#musicBtn`
- `#musicToast`
- `#musicToastTitle`

Pertahankan:
- class toast `is-shown`;
- localStorage key `tao-music-muted`;
- URL melalui `TaoCore.assetUrl()`;
- mute BGM yang tidak mengubah mute SFX di `fx.js`.

Tidak boleh ada perubahan pada protokol Socket.IO, sistem tap, achievement, database, atau anti-cheat.

---

## 2. PHASE 0 — INSPEKSI SEBELUM EDIT

**Jangan mengubah file sebelum menyelesaikan inspeksi ini.**

Gunakan MCP yang tersedia:

| MCP | Tugas |
|---|---|
| `sequential-thinking` | Susun tahapan implementasi, risiko race condition, dan rencana verifikasi. |
| `serena` | Trace `TaoMusic`, music button, toast, asset helper, dan seluruh pemanggil API musik. |
| `ast-grep` | Cari listener, timer, `AudioContext`, `AudioBufferSourceNode`, dan pemanggilan musik. |
| `eslint` | Periksa kesalahan JavaScript sesuai konfigurasi repository. |
| `chrome-devtools` | Verifikasi Chromium: AudioContext state, console, network, dan perilaku tombol. |
| `firefox-devtools` | Smoke test kompatibilitas Firefox setelah implementasi. |

Periksa file aktual:
1. `public/js/music.js`
2. `public/js/fx.js`
3. `public/js/menu.js`
4. `public/js/tao-core.js`
5. `public/index.html`
6. `public/assets/audio/`
7. `scripts/_check_urls.js`
8. `tests/music.test.js`
9. `package.json`

Konfirmasi:
- Apakah `music.js` masih menggunakan `new Audio()`?
- Apakah `music-01.mp3`, `music-02.mp3`, dan `music-03.mp3` benar-benar tersedia?
- Apakah `unwelcome-school.mp3` sudah tersedia?
- Apakah MIME type asset audio benar?
- Apakah `TaoCore.assetUrl()` menghasilkan URL benar pada root dan `/TaoPat/`?
- Apakah `menu.js` atau file lain memanggil `TaoMusic.setMuted()`?
- Apakah `fx.js` menggunakan AudioContext terpisah? Jangan menganggap kedua sistem audio memakai context yang sama.
- Apakah toast CSS mendukung `hidden` dan class `is-shown`?

Buat catatan inspeksi singkat sebelum mengedit. Jangan menyatakan file tersedia sebelum memeriksa filesystem.

---

## 3. PHASE 1 — IMPLEMENTASI WEB AUDIO API

Implementasikan ulang `public/js/music.js` untuk satu file audio.

### 3.1 Konfigurasi

Gunakan konfigurasi terpusat:

```js
const TRACK = {
    file: "assets/audio/unwelcome-school.mp3",
    title: "Unwelcome School — Mitsukiyo",
    loopStart: 10.67,
    loopEnd: 117.33
};
```

Pisahkan konstanta volume, fade, toast, storage key, dan waktu suspend setelah mute. Jangan menyimpan daftar track acak lagi. Jangan meminta browser memuat file musik yang tidak tersedia.

### 3.2 Lifecycle AudioContext

Buat fungsi dengan tanggung jawab jelas:
- `ensureContext()`
- `loadTrack()`
- `decode()`
- `startOrResume()`
- `playFrom()`
- `rampVolume()`
- `applyMute()`
- `showToast()`
- `handleVisibilityChange()`
- `destroySource()` atau helper setara.

Ketentuan:
1. Buat `AudioContext` secara lazy pada interaksi pengguna pertama atau ketika pengguna menekan unmute.
2. Tangani browser tanpa `AudioContext` maupun `webkitAudioContext`.
3. Bungkus pembuatan context dan node dengan error handling.
4. Atur `navigator.audioSession.type = "playback"` hanya secara best-effort di dalam `try/catch`.
5. Jangan menganggap AudioContext selalu `running`.
6. Tangani state `suspended`, `running`, dan kemungkinan `interrupted` pada browser yang mengeksposnya.
7. Pasang `statechange` listener untuk observasi dan pemulihan yang aman.
8. Jangan memanggil `resume()` dalam polling/loop.
9. Jangan membuat AudioContext baru setiap tombol mute/unmute.

### 3.3 Audio loading dan decoding

`loadTrack()` harus:
- memakai `fetch(asset(TRACK.file))`;
- memeriksa `response.ok`;
- membaca `arrayBuffer()` satu kali;
- decode menjadi satu `AudioBuffer`;
- menyimpan buffer selama halaman aktif;
- mendeduplikasi request yang sedang berjalan melalui satu `loading` promise;
- mengembalikan hasil yang jelas ketika gagal;
- mengizinkan retry setelah kegagalan tanpa request paralel;
- tidak mencetak error berulang setiap gesture.

Tangani kegagalan jaringan, file hilang, decode error, dan browser yang tidak mendukung format audio. Jangan fetch/decode ulang setiap kali tab kembali visible.

### 3.4 Validasi loop boundary

Sebelum membuat source, pastikan:
- buffer berhasil dimuat;
- `loopStart` finite dan `>= 0`;
- `loopEnd` finite;
- `loopStart < loopEnd`;
- `loopEnd <= buffer.duration`;
- rentang loop valid dan tidak terlalu pendek.

Jangan diam-diam mengubah `loopEnd` menjadi `buffer.duration` jika konfigurasi invalid. Itu dapat memasukkan outro yang sengaja ingin dihindari. Berikan warning informatif dan hentikan playback dengan aman, atau gunakan fallback eksplisit yang disetujui pemilik proyek.

Tampilkan informasi debug bila dibutuhkan:
- durasi buffer;
- loopStart;
- loopEnd;
- durasi segmen loop;
- status validasi.

### 3.5 Intro satu kali lalu loop

Mode normal harus:
- membuat satu `AudioBufferSourceNode`;
- memasang buffer;
- mengatur `loop = true`;
- memasang `loopStart` dan `loopEnd` yang tervalidasi;
- menghubungkan source ke gain node;
- memulai playback dari offset `0`.

Pastikan audio mulai dari detik `0`, memainkan intro, mencapai `loopEnd`, lalu kembali ke `loopStart`. Jangan memulai playback normal pada `loopStart`, karena intro akan terlewati.

Satu halaman tidak boleh memiliki dua BGM source aktif bersamaan.

### 3.6 Race condition dan ownership source

Wajib mengatasi:
- klik mute/unmute cepat;
- gesture berulang saat fetch/decode berjalan;
- `setMuted()` saat `loadTrack()` belum selesai;
- pemanggilan `startOrResume()` berulang;
- context suspend/resume;
- source lama dihentikan saat source baru dibuat.

Gunakan:
- satu shared loading promise;
- satu referensi source aktif;
- guard/idempotency untuk start;
- generation token atau mekanisme setara untuk mengabaikan hasil async yang stale;
- cleanup source yang idempotent.

Jangan hanya mengandalkan `if (source)` tanpa memikirkan urutan asynchronous.

Pada callback `onended`, pastikan source lama tidak menghapus referensi source baru. Bandingkan identitas node sebelum mengubah state.

Tangani kegagalan `node.start()` dan `ctx.resume()` agar tidak ada unhandled promise rejection.

### 3.7 Volume dan mute

- Gunakan `GainNode` khusus BGM.
- Volume default `0.14`.
- Fade in/out sekitar `0.18` detik.
- Saat mute, turunkan gain dahulu, lalu suspend context setelah fade selesai.
- Saat unmute, resume context, pastikan track siap, lalu naikkan volume.
- Simpan mute state menggunakan key `tao-music-muted`.
- Jika localStorage tidak tersedia, musik tetap bisa dipakai dalam sesi tersebut.
- `aria-pressed` dan `aria-label` harus mencerminkan state aktual.
- Jangan mematikan audio SFX di `fx.js`.

Sebelum menjadwalkan ramp baru, batalkan jadwal lama dan set nilai awal berdasarkan nilai parameter pada waktu saat ini. Gunakan `cancelAndHoldAtTime()` bila didukung, dengan fallback yang benar.

Pastikan mute benar-benar tidak terdengar meski menggunakan gain floor kecil.

### 3.8 User activation dan Safari iOS

- Jangan autoplay sebelum user gesture.
- Pada gesture, panggil `ctx.resume()` sedini mungkin dan secara sinkron dalam call stack gesture sebelum menunggu `fetch()` atau `decodeAudioData()`.
- Tangani Promise resume yang reject.
- Jangan menghapus seluruh mekanisme pemulihan hanya karena playback pertama berhasil.
- Setelah panggilan telepon, pindah aplikasi, audio interruption, atau kembali dari background, coba pulihkan dengan aman.
- Jika browser tetap membutuhkan gesture baru, pulihkan pada gesture berikutnya dan jangan mengklaim pemulihan otomatis selalu berhasil.
- Jangan membuat silent looping audio element permanen tanpa kebutuhan dan bukti kompatibilitas.

Jangan menganggap `visibilitychange` saja cukup untuk mengatasi semua kondisi Safari.

### 3.9 Visibility

Ketika `document.visibilityState === "hidden"`:
- suspend context bila sedang berjalan;
- jangan membuat source baru;
- jangan mengubah posisi playback secara manual.

Ketika kembali visible:
- jika tidak mute dan playback sebelumnya sudah dimulai, coba resume;
- jika resume gagal karena policy/interruption, tunggu gesture berikutnya;
- jangan memulai ulang intro dari awal jika source/context masih dapat dilanjutkan.

Pastikan handler tidak membuat duplicate resume chain.

### 3.10 Toast

- Toast hanya muncul sekali ketika BGM benar-benar mulai terdengar.
- Jangan tampilkan toast hanya karena pengguna menekan tombol sementara fetch gagal.
- Jangan tampilkan toast berulang pada setiap visibility resume.
- Bersihkan timeout sebelumnya sebelum menjadwalkan toast baru.
- Pastikan hidden state dan class `is-shown` konsisten.

---

## 4. PHASE 2 — API DEBUG LOOP TUNING

Pertahankan `TaoMusic.testLoop(start, end)` atau API setara.

Kebutuhan:
1. Memastikan buffer sudah dimuat.
2. Memvalidasi nilai `start` dan `end`.
3. Menampilkan durasi buffer dan rentang loop.
4. Memulai playback beberapa detik sebelum loopEnd agar sambungan bisa segera didengar.
5. Tidak menciptakan source ganda.
6. Memberi warning jika console-triggered playback ditolak browser.
7. Menyediakan cara mengembalikan konfigurasi default.
8. Menjaga perubahan tuning hanya selama sesi browser, kecuali pemilik proyek menyimpan angka final ke source.

### Prosedur tuning

- Periksa durasi audio hasil decode di browser.
- Dengarkan sambungan berulang kali.
- Pilih batas berdasarkan struktur musik/phrase/bar, bukan hanya geser angka acak.
- Gunakan waveform editor seperti Audacity jika perlu melihat transien dan titik crossing.
- Tempo 180 BPM berarti 1 beat sekitar `0.3333` detik, 1 bar 4/4 sekitar `1.3333` detik, dan 4 bar sekitar `5.3333` detik. Ini hanya panduan ritmis, bukan bukti bagian lagu berada pada grid tersebut.
- Jangan gunakan aturan “terdengar terlalu cepat berarti loopEnd ditambah” sebagai kebenaran teknis. Menggeser loop boundary dapat mengubah panjang phrase yang diulang, bukan tempo musik.
- Jangan menambahkan crossfade otomatis sebelum mendengar dan membuktikan ada discontinuity.
- Jika ada pop/click, periksa amplitudo dan waveform pada kedua ujung segmen. Zero-crossing saja tidak menjamin slope/phase kedua sisi cocok.
- Jika crossfade memang diperlukan, jelaskan efek terhadap beat dan uji dahulu. Jangan mengorbankan ketepatan ritme demi menghilangkan click yang belum terbukti.

**Penting:** Web Audio API dapat menjadwalkan loop buffer tanpa jeda antar-node, tetapi hasil yang terdengar seamless tetap bergantung pada pemilihan boundary audio. Jangan mengklaim “gapless sempurna” hanya karena `loop = true`.

---

## 5. PHASE 3 — INTEGRASI FILE LAIN

### `public/index.html`
Tidak perlu mengubah markup jika elemen yang diperlukan masih ada. Verifikasi `musicBtn`, `musicToast`, dan `musicToastTitle`. Jangan membuat tombol musik ganda.

### `public/js/menu.js`
Pastikan tombol musik tetap bekerja dalam menu yang sama. Jangan memindahkan handler jika sudah ditangani `music.js`.

### `public/js/fx.js`
Jangan gabungkan audio BGM dan SFX menjadi satu sistem global. Pertahankan independensi volume dan mute. Auto-ducking voice line hanya proposal opsional, bukan implementasi wajib.

### `public/js/tao-core.js`
Gunakan `TaoCore.assetUrl()` untuk URL audio. Jangan hardcode origin atau root URL. Verifikasi root dan `/TaoPat/`.

### `scripts/_check_urls.js`
Tambahkan asset baru ke daftar smoke test:

```js
"/assets/audio/unwelcome-school.mp3"
```

Sesuaikan dengan mekanisme test repository. Pastikan path root benar dan uji prefix jika script mendukung BASE_PATH.

### `README.md` dan hak penggunaan audio
Tambahkan catatan kredit hanya jika lisensi dan atribusi sudah diverifikasi. Jangan menyatakan “fan-project non-commercial use” sebagai izin hukum untuk mengunduh, menggunakan, atau mendistribusikan musik. Pastikan proyek memiliki hak/izin yang diperlukan untuk asset audio dan deployment publik. Jangan memasukkan musik berhak cipta ke distribusi publik tanpa dasar izin yang jelas.

---

## 6. PHASE 4 — TESTING

Jalankan:
- `npm test`;
- ESLint sesuai konfigurasi;
- asset URL smoke test;
- pemeriksaan syntax;
- test helper/music yang tersedia.

Tambahkan pengujian yang relevan. Jangan menambah dependency browser automation baru bila MCP DevTools sudah cukup.

Jika membuat unit test tanpa browser, gunakan mock minimal untuk:
- AudioContext;
- GainNode;
- AudioBufferSourceNode;
- fetch;
- localStorage;
- document visibility;
- event listener dan timer.

Test harus memverifikasi urutan start/stop, state, dan jumlah source aktif; jangan hanya membuktikan fungsi dipanggil.

### Kasus wajib

| Kasus | Hasil yang diharapkan |
|---|---|
| Halaman pertama kali dibuka | Tidak ada autoplay. |
| Gesture pertama saat unmuted | Audio dimuat dan mulai setelah user activation. |
| Gesture berulang saat fetch belum selesai | Satu fetch/decode dan satu source aktif. |
| Mute saat loading | Setelah load selesai, audio tidak boleh menyala. |
| Unmute setelah mute | Playback resume tanpa source ganda. |
| Klik mute/unmute cepat | Tidak ada BGM bertumpuk. |
| Fetch 404 | Tidak crash, warning terkendali, tombol tetap dapat dipakai. |
| Decode gagal | Tidak ada unhandled rejection. |
| Loop range invalid | Playback ditolak dengan pesan debug jelas. |
| Intro selesai | Playback kembali ke loopStart. |
| Tab hidden | Context suspend. |
| Tab visible | Playback dilanjutkan tanpa restart intro jika memungkinkan. |
| AudioContext interrupted | Tidak crash; pemulihan mencoba resume dan menunggu gesture jika perlu. |
| localStorage diblokir | Musik tetap dapat dipakai pada sesi tersebut. |
| Root deployment | Asset audio dimuat dari path benar. |
| Subpath deployment | Asset audio dimuat di bawah `/TaoPat/`. |
| SFX bersamaan | BGM dan SFX independen. |

### Browser verification

Gunakan Chrome DevTools untuk:
- Console;
- Network asset MP3;
- memastikan request hanya satu kali;
- `AudioContext.state`;
- rapid click;
- mute/unmute saat loading;
- visibility change;
- loop continuity;
- desktop dan mobile emulation.

Gunakan Firefox DevTools untuk:
- load audio;
- gesture policy;
- suspend/resume;
- mute/unmute;
- loop continuity;
- console/network errors.

Untuk Safari iOS, bila tidak tersedia perangkat/browser nyata, laporkan **belum diverifikasi**. Jangan mengklaim Chrome iOS emulation membuktikan perilaku Safari iOS sesungguhnya.

---

## 7. PERFORMANCE DAN CLEANUP

Pastikan:
- hanya satu decoded buffer untuk track tunggal;
- hanya satu source node aktif;
- tidak ada fetch berulang saat tab visible;
- tidak ada timer toast menumpuk;
- tidak ada listener duplikat;
- context disuspend saat mute/hidden sesuai kebijakan;
- tidak ada autoplay ketika seharusnya disuspend;
- SFX tidak terganggu;
- tidak ada logging berulang setiap frame/gesture.

Jangan membuat interval polling untuk memeriksa AudioContext state. Gunakan event lifecycle yang sesuai.

---

## 8. ACCEPTANCE CRITERIA

Implementasi selesai hanya jika:
- `music.js` memakai Web Audio API untuk single track;
- intro diputar satu kali lalu segmen utama looping;
- loopStart/loopEnd divalidasi terhadap durasi buffer;
- rapid interaction tidak membuat source ganda;
- mute state tersimpan dan UI benar;
- mute SFX tetap terpisah;
- visibility suspend/resume berfungsi di browser yang diuji;
- `TaoCore.assetUrl()` tetap digunakan;
- asset check diperbarui;
- `npm test` lulus atau kegagalan lama dijelaskan dengan bukti;
- tidak ada error console/network terkait BGM;
- root dan subpath diverifikasi;
- klaim Safari iOS sesuai verifikasi nyata;
- hak penggunaan asset musik diperiksa sebelum deployment publik.

---

## 9. LAPORAN IMPLEMENTASI WAJIB

Buat `docs/audio/ENDLESS_BGM_IMPLEMENTATION_REPORT.md` yang berisi:
1. Ringkasan perubahan.
2. File yang diubah.
3. Desain lifecycle AudioContext.
4. Cara mencegah duplicate source/race condition.
5. Cara mute/unmute dan visibility suspend/resume bekerja.
6. Durasi buffer hasil decode dan loop boundary.
7. Hasil tes otomatis.
8. Hasil browser testing Chrome dan Firefox.
9. Status Safari iOS: verified / not verified.
10. Error yang ditemukan dan cara penanganannya.
11. Batasan yang tersisa.
12. Status akhir: `PASS`, `CONDITIONAL`, atau `BLOCKED`.

Jangan mengarang output test, durasi audio, hasil browser, atau status lisensi.

---

## 10. URUTAN EKSEKUSI AGENT

1. Inspeksi repository dan asset audio.
2. Laporkan konflik antara guide dan implementasi aktual.
3. Buat rencana perubahan singkat.
4. Implementasikan `music.js`.
5. Tambahkan asset check dan tes relevan.
6. Jalankan ESLint dan `npm test`.
7. Uji melalui Chrome DevTools.
8. Smoke test Firefox DevTools.
9. Review perubahan menggunakan Serena serta Semgrep/ast-grep bila relevan.
10. Buat laporan implementasi.

**Jangan berhenti setelah mengganti `music.js`.** Pastikan integrasi, browser lifecycle, asset path, dan regresi sudah diuji.

Jika ada kondisi yang tidak dapat diverifikasi, dokumentasikan secara eksplisit. Jangan menutup gap verifikasi dengan asumsi.
