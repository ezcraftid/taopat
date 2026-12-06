# Fase 3 — UI/UX Inspection dan Visual Redesign

## Prompt untuk Antigravity

Bertindak sebagai senior product designer, UI/UX inspector, dan frontend engineer. Tingkatkan tampilan TaoPat menjadi pengalaman mini-game yang terasa polished, responsif, dan punya identitas visual kuat.

Jangan mengganti karakter, aset, atau identitas TaoPat secara sembarangan. Gunakan aset yang ada terlebih dahulu. Jangan mengubah backend protocol atau sistem anti-cheat.

## Arah desain

Konsep: **premium playful shrine / collectible arcade**.

Pertahankan DNA visual yang sudah ada:
- vermilion seal merah;
- paper/ivory;
- dark ink background;
- Shippori Mincho B1 untuk display;
- IBM Plex Mono untuk angka dan metadata.

Tingkatkan hierarki visual, depth, spacing, states, microinteraction, dan konsistensi. Hindari tampilan dashboard admin generik, glassmorphism berlebihan, gradient acak, dan ornamen yang mengalahkan karakter utama.

## Audit sebelum desain

Gunakan Chrome DevTools MCP untuk mengambil baseline pada:
- desktop 1440×900;
- laptop 1366×768;
- mobile 390×844;
- mobile kecil 360×740;
- landscape mobile;
- reduced-motion;
- koneksi offline.

Catat:
- elemen bertabrakan;
- elemen terlalu kecil;
- safe-area;
- overflow;
- kontras;
- focus state;
- layout saat leaderboard/modal terbuka;
- area tap karakter;
- performa animasi dan repaint.

Gunakan Firefox DevTools untuk memeriksa perbedaan layout, font, audio, focus, dan event.

## Struktur pengalaman yang disarankan

1. **Header**: wordmark TaoPat, status koneksi ringkas, menu yang mudah dijangkau.
2. **Hero interaction**: karakter tetap menjadi fokus visual dan target tap terbesar.
3. **Personal stats**: total pats paling menonjol; rate dan combo sebagai informasi sekunder.
4. **Combo feedback**: meter visual yang jelas, tidak menutupi wajah/area tap.
5. **Stamp notification**: muncul singkat, punya motion yang memuaskan, tidak menumpuk.
6. **Leaderboard**: panel yang mudah dibuka, jelas menunjukkan region pengguna dan posisi/top region.
7. **Collection/record**: ubah daftar stamp menjadi koleksi yang dapat difilter dan menunjukkan progres.
8. **Settings**: audio game, musik, motion preference jika dibutuhkan, dan aksesibilitas.

## Rekomendasi visual

- Gunakan token CSS untuk warna, spacing, radius, elevation, typography, dan timing.
- Tambahkan border/ornamen terinspirasi kertas, segel, dan cap tinta secara subtil.
- Buat angka counter menggunakan tabular numerals dan transisi yang tidak mengganggu.
- Tambahkan hover, pressed, focus-visible, disabled, loading, offline, dan earned states.
- Pastikan status Live/Offline tidak hanya dibedakan dengan warna.
- Gunakan `env(safe-area-inset-*)`.
- Jangan mengunci scroll seluruh halaman jika panel koleksi/leaderboard membutuhkan scroll; batasi scroll pada panel.
- Periksa `100dvh`/`svh` untuk mobile browser chrome.
- Pastikan ukuran target sentuh memadai.
- Jangan membuat efek partikel terus berjalan ketika idle.
- Animasi dekoratif harus berhenti saat `prefers-reduced-motion: reduce`.
- Bersihkan timer dan Web Animations yang sudah tidak digunakan.
- Jangan menambahkan autoplay audio yang melanggar kebijakan browser.

## UX yang harus diperbaiki

### Karakter / tap
- Tap feedback instan.
- Tampilkan respons visual saat pointer down dan release.
- Pastikan multi-touch tidak menyebabkan counter atau animasi rusak.
- Keyboard Space/Enter tetap berfungsi.
- Jangan biarkan klik kontrol menu dihitung sebagai tap karakter.

### Counter
- Bedakan total lokal optimistis dengan total server-confirmed jika keduanya memang berbeda.
- Jangan membuat angka meloncat mundur tanpa penjelasan.
- Saat offline, beri status yang jujur bahwa tap sedang antre dan belum dikonfirmasi server.

### Modal record / collection
- Tambahkan focus trap yang benar.
- Escape menutup modal.
- Setelah tutup, focus kembali ke trigger.
- Modal dapat discroll pada layar pendek.
- Jangan mengandalkan `aria-modal` saja sebagai pengganti pengelolaan focus.

### Menu
- Audit role menu dan keyboard behavior. Jika tidak menerapkan pola ARIA menu lengkap, lebih baik gunakan disclosure/popover biasa daripada role menu yang setengah jadi.
- Toggle audio harus menjelaskan state lewat `aria-pressed` dan label.
- Klik di luar dan Escape menutup panel.

## Fitur UI yang direkomendasikan

Implementasikan hanya jika tidak mengganggu core gameplay:

1. **Stamp Collection Book** — koleksi stamp dengan kategori, rarity, earned/locked, progress bar.
2. **Daily Seal** — satu target harian ringan; tidak memerlukan login.
3. **Combo Streak Meter** — progress ke tier combo berikutnya.
4. **Milestone Celebration** — momen khusus pada milestone tertentu, dengan cooldown.
5. **Personal Best Card** — best combo dan best speed.
6. **Shareable Record Card** — render ringkasan pencapaian yang bisa dibagikan; jangan menyertakan client ID atau informasi sensitif.
7. **Quiet Mode** — mengurangi efek visual dan audio.
8. **Offline Queue Indicator** — jumlah tap lokal yang belum dikonfirmasi.

Jangan implementasikan semua sekaligus. Prioritaskan Collection Book, combo meter, dan offline queue indicator.

## MCP

- Chrome DevTools: screenshot, viewport, console, network, performance, interaction.
- Firefox DevTools: cross-browser.
- Serena: cari selector dan event yang sudah ada.
- ast-grep: temukan direct DOM manipulation dan duplicate style patterns.
- ESLint: lint hasil refactor.

## Output wajib

Buat `docs/ui-ux/UI_UX_AUDIT.md` berisi:
- masalah berdasarkan severity;
- screenshot/bukti sebelum;
- rekomendasi;
- design tokens;
- komponen yang berubah;
- responsive behavior;
- accessibility notes.

Implementasikan perubahan bertahap pada HTML/CSS/JS yang sudah ada. Jangan menambahkan framework UI.
