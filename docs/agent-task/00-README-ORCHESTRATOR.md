# TaoPat — Antigravity Audit & Improvement Prompt Pack

## Tujuan

Gunakan seluruh dokumen ini sebagai rangkaian prompt kerja untuk mengaudit, memperbaiki, dan meningkatkan TaoPat berdasarkan repository aktual yang diberikan melalui Repomix. Jangan menganggap Repomix sebagai target edit; semua perubahan harus diterapkan pada file repository asli.

## Konteks proyek yang sudah teridentifikasi

- Runtime: Node.js (`engines >=20`)
- Backend: Express 5, Socket.IO 4
- Database: SQLite melalui `better-sqlite3`
- Frontend: HTML, CSS, vanilla JavaScript
- File penting: `server.js`, `config.js`, `lib/guard.js`, `lib/basepath.js`, `lib/shutdown.js`, `public/index.html`, `public/css/style.css`, `public/js/{app,fx,game,music,menu,tao-core}.js`
- Tes: Node built-in test runner (`npm test`)
- Fitur: tapping, combo, server-authoritative stamps, record, leaderboard region, SFX/BGM, deployment root/subpath.

## Urutan eksekusi yang diwajibkan

1. `01-REPOSITORY-AUDIT.md` — audit dahulu, tanpa mengubah kode.
2. `02-BACKEND-SECURITY-DATA.md` — perbaikan backend, anti-cheat, SQLite, session, base path.
3. `03-FRONTEND-UI-UX.md` — redesign visual dan interaksi tanpa merusak kontrak backend.
4. `04-STAMPS-RETENTION-GAMEPLAY.md` — desain stamp, progression, dan loop gameplay.
5. `05-QA-TEST-RELEASE.md` — tes, browser verification, regresi, dan laporan akhir.

Jangan menjalankan semua fase sekaligus. Selesaikan satu fase, tampilkan ringkasan perubahan dan hasil tes, lalu lanjutkan.

## Aturan kerja global untuk Antigravity

- Baca repository aktual terlebih dahulu. Repomix adalah snapshot untuk memahami kode, bukan file yang diedit.
- Jangan menebak struktur file. Verifikasi file, fungsi, selector, event Socket.IO, schema, dan test yang benar-benar ada.
- Jangan mengganti framework, database, protokol Socket.IO, atau dependency utama hanya demi preferensi pribadi.
- Jangan menghapus fitur yang berjalan tanpa alasan, rencana migrasi, dan tes pengganti.
- Pertahankan `TaoCore` sebagai shared source of truth untuk helper dan achievement thresholds.
- Server tetap menjadi otoritas untuk total tap, combo/rate yang dipakai achievement, session, active days, dan stamp yang diperoleh.
- Jangan pernah mempercayai total, rate, combo, stamp, atau statistik yang dikirim browser.
- Jangan mengubah ID achievement lama yang sudah tersimpan di SQLite.
- Jangan mengubah atau menghapus data production. Buat backup dan migrasi additive.
- Hindari dependency baru. Jika benar-benar diperlukan, jelaskan manfaat, biaya runtime, ukuran, dan alternatif tanpa dependency.
- Hormati `prefers-reduced-motion`, keyboard, touch, safe-area iOS, dan perangkat low-end.
- Hindari efek berat yang terus berjalan. Prioritaskan transform/opacity, animasi singkat, dan cleanup timer/listener.
- Jangan membuat tombol dekoratif yang tidak bekerja. Setiap kontrol harus memiliki state, feedback, dan perilaku yang jelas.
- Setelah perubahan: jalankan tes relevan, `npm test`, pemeriksaan lint jika tersedia, dan smoke test.
- Jika MCP/browser tidak tersedia, jangan mengklaim verifikasi visual telah dilakukan.

## MCP yang tersedia menurut daftar pengguna

Gunakan tool sesuai fungsi, bukan sekadar memanggil semuanya:

| MCP | Peran |
|---|---|
| `sequential-thinking` | Membuat urutan analisis, memecah risiko, dan menyusun rencana implementasi sebelum edit. |
| `serena` | Menelusuri simbol, referensi, alur fungsi, dan melakukan edit yang memahami konteks kode. |
| `ast-grep` | Pencarian pola AST, menemukan pemanggilan API/DOM/event yang konsisten, dan refactor terarah. |
| `semgrep` | Pemeriksaan pola security: input tidak tepercaya, injection, unsafe DOM, konfigurasi, dan dependency usage. |
| `eslint` | Static lint JavaScript; gunakan konfigurasi proyek yang ada, jangan membuat aturan baru secara agresif. |
| `chrome-devtools` | Verifikasi Chromium: console, network, performance, responsive viewport, interaction, dan Socket.IO. |
| `firefox-devtools` | Cross-browser verification di Firefox: layout, audio, event, network, dan console. |

### Cara memakai MCP secara efisien

1. `sequential-thinking`: buat rencana dan daftar risiko.
2. `serena`: trace fungsi dan referensi sebelum edit.
3. `ast-grep`: cari pola bermasalah secara luas.
4. `semgrep`: audit keamanan sebelum dan sesudah perbaikan.
5. `eslint` + `npm test`: verifikasi statis dan unit.
6. `chrome-devtools`: validasi visual dan runtime utama.
7. `firefox-devtools`: validasi kompatibilitas browser kedua.

Jangan menjalankan Chrome dan Firefox untuk setiap perubahan kecil. Gunakan keduanya pada fase QA dan perubahan UI/audio/event yang relevan.

## Format laporan wajib setiap fase

- Temuan yang terbukti
- Dugaan yang belum terbukti
- File dan simbol yang diubah
- Risiko regresi
- Tes yang dijalankan dan hasil aktual
- Hal yang belum dapat diverifikasi
- Keputusan: lanjut / tahan / rollback

## Definisi selesai

Pekerjaan belum selesai hanya karena halaman terlihat bagus. Selesai berarti:
- tidak ada regression pada tap, counter, socket, leaderboard, stamps, dan persistence;
- base path root dan subpath berfungsi;
- tidak ada error console/network yang relevan;
- layout dapat digunakan di mobile dan desktop;
- keyboard dan reduced-motion tetap didukung;
- seluruh tes lulus atau kegagalan lama didokumentasikan dengan bukti.
