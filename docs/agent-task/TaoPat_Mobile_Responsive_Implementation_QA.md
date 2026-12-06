# PROMPT LANJUTAN — TAOPAT MOBILE RESPONSIVE FIX & FULL VIEWPORT QA

**Target:** memperbaiki tampilan TaoPat pada iPhone 14 Safari dan memastikan layout aman pada berbagai ukuran layar, orientasi, browser chrome, serta desktop/tablet.

**Gunakan bersama screenshot referensi `references/iphone14-safari-baseline.jpeg` dan repository TaoPat terbaru.**

---

## ROLE

Bertindak sebagai:
- Senior Responsive UI Engineer;
- Mobile Safari / iOS Web Compatibility Specialist;
- UI/UX Inspector;
- Accessibility Engineer;
- Frontend QA Engineer.

Tugasmu bukan sekadar mengecilkan tampilan desktop. Audit layout aktual, perbaiki komposisi mobile, pertahankan identitas visual TaoPat, lalu buktikan melalui pengujian viewport yang terukur.

## 1. KONTEKS SOURCE TERBARU

Snapshot repository terakhir yang diberikan menunjukkan:

- Frontend memakai HTML, CSS, dan vanilla JavaScript.
- Entry UI: `public/index.html`.
- Stylesheet utama: `public/css/style.css`.
- Interaksi: `public/js/app.js`, `public/js/game.js`, `public/js/menu.js`, `public/js/fx.js`, `public/js/music.js`.
- Design system: dark ink `#17110f`, warm ivory `#eee2c8`, vermilion seal `#b7281c` / `#e0452f`, Shippori Mincho B1, dan IBM Plex Mono.
- `index.html` sudah memakai viewport meta dengan `width=device-width`, `initial-scale=1`, dan `viewport-fit=cover`.
- CSS mempunyai breakpoint `max-width: 600px`, `max-width: 380px`, dan `max-height: 520px`.
- Stage menggunakan layout fixed/overflow hidden; leaderboard berada di bagian bawah.
- Elemen penting: `.masthead`, `.wordmark`, `.hint`, `.topbar`, `.status`, `#collectionBtn`, `#menuBtn`, `.tally`, `.combo`, `#character`, `.board`, `#boardToggle`, `#record`.

Verifikasi lagi semua hal di atas terhadap file aktual sebelum edit. Repomix hanya snapshot; jangan mengedit file XML.

## 2. MASALAH YANG TERLIHAT PADA SCREENSHOT IPHONE 14

Gunakan screenshot referensi sebagai baseline visual, bukan sebagai satu-satunya ukuran layout.

### P0 — Header overlap / hierarchy collision

Pada screenshot, tagline:

`CLICK, TAP, OR PRESS SPACE TO PAT`

memanjang ke arah kanan dan masuk ke area visual tombol LIVE, Stamp Book (`20/26`), dan hamburger. Ini adalah masalah yang terlihat, bukan sekadar dugaan CSS.

Source snapshot memperlihatkan `.masthead` dan `.topbar` diposisikan terpisah:
- `.masthead` di kiri atas;
- `.topbar` fixed di kanan atas;
- `.hint` belum memiliki pembatas lebar/aturan wrapping yang memadai;
- mobile media query mengecilkan beberapa elemen tetapi belum menjamin keduanya memiliki ruang layout yang tidak saling bertabrakan.

Perbaiki komposisi header sebagai satu sistem responsif. Jangan menutupinya hanya dengan `overflow: hidden`, mengecilkan font secara ekstrem, atau menyembunyikan semua kontrol.

### P1 — Ruang vertikal mobile harus dihitung ulang

Setelah header diperbaiki, evaluasi posisi:
- tally total pats;
- rate;
- pending queue;
- combo dan tier progress;
- karakter dan seal;
- stamp toast;
- bottom leaderboard.

Hindari memindahkan header tanpa menghitung ulang area tally dan hero. Pada layar pendek, elemen yang dipindahkan bisa bertabrakan dengan karakter.

### P1 — Safari viewport dan browser chrome

Screenshot diambil dari Safari iOS, yang memiliki UI browser sendiri dan tinggi area konten yang dapat berubah ketika toolbar/address bar tampil atau menyusut.

Uji kondisi:
- Safari toolbar expanded;
- Safari toolbar collapsed;
- halaman baru dibuka;
- scroll/interaction yang mengubah toolbar;
- portrait ke landscape dan kembali;
- tab background lalu kembali;
- iPhone dengan notch/safe-area.

Jangan menyamakan hasil viewport emulation Chromium dengan bukti kompatibilitas Safari iOS fisik. Preset responsive browser hanya pendekatan; browser bar, keyboard, dan perilaku device dapat menghasilkan perbedaan. Dokumentasi Apple menjelaskan keterbatasan tersebut: https://developer.apple.com/documentation/safari-developer-tools/responsive-design-mode

---

## 3. ATURAN DESAIN YANG WAJIB

Pertahankan brand TaoPat:
- warm paper/ivory typography;
- dark ink background;
- vermilion seal;
- karakter tetap menjadi focal point;
- Stamp Book dan hamburger tetap mudah ditemukan;
- tampilan tidak berubah menjadi dashboard generik.

Jangan:
- menghapus LIVE status atau Stamp Book hanya untuk menghindari overlap;
- menyembunyikan tagline di semua ukuran tanpa alternatif;
- membuat semua kontrol menjadi ikon tanpa accessible label;
- menurunkan ukuran tap target hanya demi muat;
- menonaktifkan zoom browser (`user-scalable=no`, `maximum-scale=1`);
- memakai `overflow-x: hidden` untuk menyembunyikan bug layout;
- mengubah sistem tap, Socket.IO, leaderboard protocol, achievement/server logic, audio, atau anti-cheat tanpa kebutuhan yang terbukti;
- menambahkan framework CSS/JS baru;
- memaksakan satu susunan untuk portrait, landscape, tablet, dan desktop.

## 4. ARAH IMPLEMENTASI HEADER

Buat layout header berdasarkan ruang aktual, bukan berdasarkan perkiraan satu model iPhone.

### Mobile portrait

Gunakan pendekatan yang menghindari dua blok absolute saling berebut ruang. Pertimbangkan komposisi bertingkat:
1. Brand row: wordmark TaoPat dan tagline yang dibatasi lebar serta dapat wrap secara rapi.
2. Control row: status koneksi, Stamp Book count, dan hamburger dengan gap konsisten.
3. Stats row: total pats/rate/pending state, terpisah secara visual dari kontrol header.

Susunan akhir boleh berbeda jika hasil pengujian menunjukkan pendekatan lain lebih baik. Yang wajib adalah:
- tidak ada collision;
- tidak ada teks yang berada di bawah tombol;
- kontrol tetap visible;
- tagline terbaca dan tidak terpotong;
- spacing atas/bawah konsisten;
- karakter masih menjadi fokus.

### Lebar sangat kecil (320–360 CSS px)

- Gunakan wrapping atau layout bertingkat.
- Jangan memaksa seluruh kontrol berada dalam satu baris jika total intrinsic width tidak muat.
- Status bisa menggunakan dot + teks ringkas, tetapi state tetap dapat dipahami dan tersedia melalui accessible text.
- Stamp Book count jangan sampai terpotong.
- Menu trigger harus tetap berukuran nyaman untuk disentuh.
- Gunakan `min-width: 0`, `flex-wrap`, `minmax(0, 1fr)`, `clamp()`, dan container query hanya jika sesuai.

### Tablet dan desktop

- Jangan merusak komposisi desktop yang sudah baik.
- Gunakan breakpoint berdasarkan perubahan kebutuhan layout, bukan angka device marketing.
- Hindari rule mobile yang secara tidak sengaja ikut memengaruhi tablet landscape.

---

## 5. VIEWPORT, SAFE AREA, DAN DYNAMIC HEIGHT

Inspect dan pertahankan viewport meta yang sudah ada kecuali ditemukan alasan teknis yang jelas.

Evaluasi:
- `100dvh` untuk dynamic viewport;
- `100svh` sebagai fallback/rujukan ukuran viewport kecil;
- `100vh` fallback sesuai urutan dukungan;
- `env(safe-area-inset-top/right/bottom/left)`;
- `viewport-fit=cover`;
- `window.visualViewport` hanya bila benar-benar diperlukan untuk kasus browser chrome/keyboard yang tidak dapat ditangani CSS;
- perubahan orientation dan resize.

Jangan mengikat semua posisi pada satu nilai `top: 56%` jika ukuran layar berubah drastis. Gunakan layout constraints dan ruang aman yang konsisten.

Pastikan:
- leaderboard bar tidak menutupi karakter;
- karakter tidak tertutup tally/combo;
- `.shrine-frame` menghormati safe area;
- toast tidak muncul di bawah status bar atau Safari toolbar;
- menu popover tidak keluar layar;
- Stamp Book modal dapat digunakan pada layar pendek;
- panel yang panjang dapat discroll sendiri;
- tidak ada scroll-lock yang menghalangi isi modal;
- halaman utama tidak menghasilkan scroll horizontal.

Untuk layar dengan keyboard virtual (bila ada input), jangan biarkan keyboard menutupi kontrol penting.

---

## 6. KOMPONEN YANG WAJIB DIPERIKSA

### A. Masthead dan topbar
- `.masthead`, `.wordmark`, `.hint`, `.topbar`, `.status`, `.pill-btn`, `.icon-btn`.
- Hitung total width dan gap pada viewport sempit.
- Periksa text wrapping dan clipping.
- Semua kontrol memiliki accessible name.
- Tombol tidak tumpang tindih dengan brand.

### B. Tally dan combo
- `.tally`, `.tally-count`, `.tally-rate`, `.tally-queue`.
- `#combo`, `.combo-count`, combo timer, tier progress.
- Counter panjang 6, 7, 8, dan 9 digit.
- Offline/pending state tidak boleh membuat box keluar viewport.
- Jangan menempatkan goal cue pada area tap karakter jika mengganggu.

### C. Character stage
- `#character`, `.character`, `.character-stage`, `.seal`, `.pat-hand`, `.fx-ring`.
- Pastikan gambar tidak terpotong.
- Area sentuh karakter tetap besar dan mudah ditekan.
- Efek pat tidak boleh meluas ke luar viewport secara mengganggu.
- Jangan mengubah hit target sehingga elemen lain ikut terhitung sebagai tap.

### D. Bottom leaderboard
- `.board`, `.board-bar`, `.bar-top`, `.bar-mine`, `.board-panel`.
- Uji country/region dengan angka sangat besar.
- Gunakan angka compact hanya pada collapsed bar bila diperlukan; detail panel tetap menampilkan angka penuh.
- Pastikan `You`, flag, value, rank, dan chevron tidak berdesakan.
- Ketika panel terbuka, konten harus bisa discroll dan tidak tertutup browser UI.

### E. Stamp Book / modal
- `#record`, `.record`, `.record-head`, `.record-stats`, `.record-stamps`, filter chips.
- Modal maksimum mengikuti visual viewport yang tersedia.
- Pada iPhone portrait, modal bisa discroll dan tombol close tetap mudah dijangkau.
- Pada landscape pendek, modal tidak boleh kehilangan header atau tombol close.
- Focus trap, Escape, dan focus restore tetap berfungsi.
- Filter chips boleh wrap dan tidak menyebabkan horizontal overflow.

### F. Menu popover
- `#menuPanel` tetap berada di dalam layar.
- Buka/tutup dengan touch, click, dan keyboard.
- Klik di luar dan Escape menutup.
- Status Game Sounds, Music, dan Quiet Mode tetap terbaca.
- Popover tidak menutupi seluruh karakter kecuali memang perlu pada layar kecil.

### G. Toast dan status
- Stamp toast dan music toast tidak saling bertumpuk.
- Toast tidak menutupi kontrol utama.
- Koneksi offline/syncing tetap jelas secara teks dan ikon, bukan warna saja.

---

## 7. VIEWPORT TEST MATRIX — WAJIB

Jalankan tes utama menggunakan Chrome DevTools MCP pada semua ukuran berikut. Ukuran adalah CSS viewport width × height, bukan resolusi fisik panel.

### 7.1 Mobile portrait

| Target | Viewport |
|---|---:|
| Minimum narrow phone | 320×568 |
| Small Android | 360×640 |
| iPhone SE class | 375×667 |
| iPhone 14 baseline | 390×844 |
| iPhone 14/15 common class | 393×852 |
| Large iPhone | 402×874 |
| Large Android | 412×915 |
| iPhone Pro Max class | 430×932 |
| Very tall phone | 440×956 |

**Wajib ambil screenshot iPhone 14 390×844** untuk perbandingan langsung dengan `references/iphone14-safari-baseline.jpeg`.

### 7.2 Mobile landscape

| Target | Viewport |
|---|---:|
| Compact landscape | 568×320 |
| Small landscape | 667×375 |
| Medium landscape | 740×360 |
| iPhone 14 landscape class | 844×390 |
| iPhone 14 Pro class | 852×393 |
| Large landscape | 896×414 |
| Extra-wide phone | 932×430 |

### 7.3 Tablet

| Target | Viewport |
|---|---:|
| Small tablet portrait | 600×960 |
| iPad class portrait | 768×1024 |
| Large tablet portrait | 820×1180 |
| Tablet landscape | 1024×768 |
| Large tablet landscape | 1180×820 |

### 7.4 Desktop / laptop

| Target | Viewport |
|---|---:|
| Small laptop | 1024×768 |
| HD laptop | 1280×720 |
| Common laptop | 1366×768 |
| Desktop | 1440×900 |
| Full HD | 1920×1080 |
| Wide desktop | 2560×1440 |

### 7.5 Split-screen / short viewport edge cases

| Target | Viewport |
|---|---:|
| Narrow split view | 320×720 |
| Compact split view | 480×800 |
| Tablet split view | 600×700 |
| Short tablet | 768×600 |
| Small desktop window | 900×500 |
| Very short window | 1024×480 |

Jangan hanya mengambil screenshot pada viewport yang nyaman. Short-height cases adalah regression target karena TaoPat menggunakan stage dan body overflow hidden.

---

## 8. VIEWPORT SWEEP — UJI RENTANG, BUKAN HANYA PRESET

Selain matrix di atas, lakukan resize sweep pada Chromium melalui kemampuan viewport emulation yang tersedia.

Target sweep:
1. Width 320–600 CSS px dengan step 20 px pada heights 568, 667, 740, dan 844.
2. Width 600–1440 CSS px dengan step 40 px pada heights 600, 768, dan 900.
3. Height 320–900 CSS px dengan step 20 px pada widths 320, 360, 390, 430, dan 600.
4. Uji khusus di sekitar setiap breakpoint CSS: satu viewport tepat di bawah breakpoint, tepat pada breakpoint, dan satu tepat di atasnya.

Jika MCP tidak mampu mengotomatisasi seluruh sweep:
- gunakan script/test harness lokal yang sudah tersedia;
- jangan menambahkan dependency berat hanya untuk sweep;
- minimal jalankan matrix penuh di atas;
- laporkan jumlah kombinasi yang benar-benar diuji, bukan jumlah yang direncanakan.

Jangan mengklaim "semua viewport" jika hanya menguji 3 ukuran.

---

## 9. OTOMATISASI GEOMETRY / OVERFLOW CHECK

Untuk setiap viewport, kumpulkan setidaknya:
- `window.innerWidth`, `window.innerHeight`;
- `document.documentElement.clientWidth`, `scrollWidth`;
- `document.documentElement.clientHeight`, `scrollHeight`;
- `window.visualViewport?.width/height/offsetTop/offsetLeft/scale`;
- bounding rect dari `.masthead`, `.topbar`, `.tally`, `.combo`, `#character`, `.board`, `#boardToggle`, `#record`, `#menuPanel`.

Gunakan `getBoundingClientRect()` untuk mendeteksi:
- elemen penting di luar viewport;
- teks/controls overlap;
- control clipping;
- area karakter tertutup overlay yang tidak disengaja;
- board menutupi karakter;
- header bertabrakan;
- scroll width lebih besar dari client width.

Jangan hanya memeriksa `scrollWidth`: beberapa elemen absolute dapat keluar viewport tanpa menciptakan scroll. Periksa bounding rect individual.

Buat test/helper yang dapat digunakan ulang bila bermanfaat, misalnya:
- `scripts/responsive-audit.js` atau
- dokumentasi langkah evaluasi di `docs/ui-ux/RESPONSIVE_VIEWPORT_REPORT.md`.

Jangan menambahkan dependency test baru tanpa alasan kuat.

### Overlap assertion

Tidak semua overlap salah. Contoh: seal memang berada di belakang karakter. Definisikan pasangan elemen yang memang boleh overlap dan pasangan yang tidak boleh overlap. Fokuskan assertion pada:
- masthead ↔ topbar;
- hint ↔ controls;
- tally ↔ combo;
- tally/combo ↔ karakter visible area;
- karakter ↔ bottom board;
- menu/modal ↔ viewport boundary.

Jika overlap disengaja, dokumentasikan alasannya dan tunjukkan screenshot.

---

## 10. SKENARIO INTERAKSI DI SETIAP KELAS VIEWPORT

Pada minimal satu ukuran dari setiap kelas (narrow portrait, standard portrait, landscape pendek, tablet, desktop) jalankan:

1. Initial load.
2. LIVE status dan offline status.
3. Counter 5–9 digit.
4. Pending queue visible.
5. Combo tier 1–4.
6. Stamp unlocked toast.
7. Buka/tutup menu.
8. Buka Stamp Book.
9. Scroll modal sampai bagian paling bawah.
10. Gunakan category filter.
11. Leaderboard collapsed dan expanded.
12. Orientasi portrait ↔ landscape.
13. `prefers-reduced-motion`.
14. Keyboard navigation di desktop.
15. Touch interaction pada mobile.
16. Audio menu tidak menyebabkan layout shift.

Pada mobile:
- tap target minimal 44×44 CSS px untuk tombol utama jika ruang memungkinkan;
- jarak antar target mencegah salah tekan;
- tidak ada tombol di bawah Safari bottom toolbar;
- karakter dapat ditap di area visual yang diharapkan;
- gesture browser yang normal tidak diblokir tanpa alasan.

---

## 11. SAFARI iOS / IPHONE 14 — VALIDASI WAJIB

Gunakan screenshot referensi untuk membandingkan header dan proporsi umum.

Jika iPhone 14 fisik tersedia:
1. Buka TaoPat melalui Safari.
2. Uji portrait.
3. Uji landscape.
4. Uji toolbar expanded/collapsed.
5. Uji scroll/interaksi yang mengubah toolbar.
6. Uji menu dan Stamp Book.
7. Uji leaderboard expanded.
8. Uji saat status bar/safe area terlihat.
9. Uji setelah reload dan kembali dari background.
10. Periksa apakah konten tertutup browser controls.

Jika hanya tersedia Chrome/Firefox emulation:
- tandai iOS Safari physical test sebagai `NOT VERIFIED`;
- jangan menulis "Safari iOS passed";
- siapkan checklist agar pemilik dapat menguji iPhone 14 langsung.

Jangan menganggap screenshot viewport 390×844 di Chrome identik dengan Safari fisik. Apple menyatakan preset Responsive Design Mode merupakan approximation dan browser bars/device behavior dapat memengaruhi layout: https://developer.apple.com/documentation/safari-developer-tools/responsive-design-mode

---

## 12. IMPLEMENTASI DAN MCP WORKFLOW

Ikuti urutan:

### Phase A — Audit
- `sequential-thinking`: rencana dan risiko.
- `serena`: trace selector, CSS rules, DOM dan interaksi.
- `ast-grep`: cari hardcoded sizes, absolute positioning, overflow, dan event layout.
- Inspect screenshot before/after dari `docs/ui-ux/screenshots/`.

### Phase B — Implement
- Perbaiki header hierarchy dan layout mobile lebih dulu.
- Perbaiki tally/combo placement.
- Perbaiki character/board geometry di short viewport.
- Perbaiki modal/menu overflow.
- Perbaiki safe area dan dynamic viewport.
- Pertahankan design token dan style yang sudah ada.
- Hindari rewrite seluruh CSS jika patch responsif terarah sudah cukup.

### Phase C — Browser QA
- `chrome-devtools`: viewport matrix, sweep, geometry check, screenshots, console, network.
- `firefox-devtools`: smoke test di narrow portrait, iPhone-sized portrait approximation, landscape pendek, tablet, dan desktop.
- Jika tersedia, gunakan Safari Web Inspector / iOS Simulator / iPhone fisik untuk validasi final.
- `eslint` dan `npm test` setelah perubahan.

### Phase D — Regression review
- Pastikan tap target dan multi-touch tetap benar.
- Pastikan menu/collection/leaderboard tidak mengubah tap count.
- Pastikan server-side stats tetap berjalan.
- Pastikan base path root dan `/TaoPat/` tidak rusak.
- Pastikan icon/social metadata yang sudah terpasang tidak berubah.
- Pastikan BGM/SFX tetap independen dan tidak menghasilkan layout shift.

---

## 13. ACCEPTANCE CRITERIA

Pekerjaan baru boleh dinyatakan PASS jika:

### Visual
- Tidak ada overlap tak disengaja pada seluruh viewport matrix.
- Screenshot iPhone 14 tidak lagi memperlihatkan tagline di bawah/di belakang tombol topbar.
- Wordmark, tagline, LIVE, Stamp Book, dan hamburger memiliki hirarki dan jarak yang konsisten.
- Karakter tetap focal point.
- Tidak ada konten penting terpotong di portrait/landscape.
- Leaderboard dan modal tetap usable pada layar pendek.
- Desktop tidak mengalami regression.

### Geometry
- Tidak ada horizontal overflow.
- Tidak ada interactive element penting keluar viewport.
- Header/control boundaries tidak saling bertabrakan.
- Board tidak menutupi area interaksi karakter secara tidak sengaja.
- Safe-area top/bottom/left/right dihormati.

### Functionality & accessibility
- Touch dan keyboard tetap berfungsi.
- Semua tombol utama mudah disentuh.
- Focus-visible dan focus management tidak rusak.
- Zoom pengguna tidak diblokir.
- Reduced motion tetap dihormati.
- Modal dan popover dapat ditutup serta digunakan pada layar pendek.

### Evidence
- Matrix viewport penuh telah dijalankan atau setiap keterbatasan dinyatakan.
- Sweep count dan hasil aktual dilaporkan.
- Screenshot before/after tersedia.
- Console tidak memiliki error baru yang relevan.
- `npm test` dan lint yang tersedia telah dijalankan.
- Safari iOS fisik diberi status terpisah dari emulasi.

---

## 14. DELIVERABLES

Buat atau perbarui:

1. Source UI yang diperlukan, utamanya `public/css/style.css` dan `public/index.html`; ubah JS hanya jika ada kebutuhan interaksi yang terbukti.
2. `docs/ui-ux/RESPONSIVE_VIEWPORT_REPORT.md` yang mencakup:
   - masalah yang ditemukan dari screenshot iPhone 14;
   - perubahan yang dilakukan;
   - breakpoint final dan alasan;
   - hasil setiap viewport;
   - jumlah sweep cases;
   - overlap/overflow findings;
   - hasil Chrome dan Firefox;
   - status Safari iOS physical;
   - screenshot before/after;
   - isu tersisa.
3. Screenshot:
   - iPhone 14 portrait 390×844;
   - iPhone SE/small 375×667;
   - minimum 320×568;
   - iPhone 14 landscape class 844×390;
   - 768×1024 tablet;
   - 1366×768 laptop;
   - 1440×900 desktop;
   - Stamp Book open pada mobile;
   - leaderboard open pada short landscape.

Status akhir:
- `PASS`: matrix dan regresi utama lulus, Safari fisik diuji bila klaim iOS penuh dibuat.
- `CONDITIONAL`: matrix emulasi lulus tetapi Safari fisik belum diuji atau ada limitation terukur.
- `BLOCKED`: ada collision, overflow, atau core interaction regression yang belum diperbaiki.

**Jangan menulis PASS hanya karena satu screenshot terlihat bagus. Buktikan seluruh kelas ukuran layar dengan pengujian dan laporan.**
