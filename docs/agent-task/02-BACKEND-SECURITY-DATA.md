# Fase 2 — Backend, Anti-Cheat, Base Path, dan Data Integrity

## Prompt untuk Antigravity

Implementasikan perbaikan backend TaoPat berdasarkan laporan audit fase 1. Jangan mengerjakan redesign visual pada fase ini.

### Prinsip arsitektur

- Pertahankan Node.js, Express 5, Socket.IO, dan SQLite.
- Browser adalah input yang tidak tepercaya.
- Server menghitung tap yang diizinkan; client hanya mengirim batch tap.
- Jangan menerima `total`, `combo`, `rate`, `sessions`, `activeDays`, atau stamp sebagai kebenaran dari client.
- Pertahankan achievement ID dan data historis.
- `config.js` tetap menjadi satu-satunya pembaca environment variable.
- Gunakan migrasi additive dan backup sebelum perubahan schema.

### Pekerjaan A — Konsistensi combo dan rate

1. Trace client `game.js` dan server `lib/guard.js`.
2. Selaraskan aturan combo tanpa melemahkan server-side limiter.
3. Jelaskan pengaruh batching 250 ms terhadap pengukuran combo.
4. Jangan sekadar mengganti angka jika perilaku timer/animation masih berbeda.
5. Tambahkan deterministic tests untuk:
   - tap di bawah batas gap;
   - tap tepat pada batas;
   - tap di atas batas;
   - batch dengan beberapa tap;
   - delay jaringan dan tab background.
6. Jika server-authoritative combo memerlukan feedback event, desain event minimal dengan payload tervalidasi dan jangan membuat event spam.

### Pekerjaan B — Session semantics

1. Tetapkan definisi session secara eksplisit: satu kunjungan aktif yang dimulai ketika profile belum memiliki sesi aktif.
2. Evaluasi multi-tab: membuka tab kedua tidak boleh menggandakan session.
3. Evaluasi reload/reconnect: reload cepat tidak boleh menggandakan session jika masih satu kunjungan.
4. Evaluasi idle timeout: session baru harus terjadi berdasarkan kebijakan yang terdokumentasi.
5. `visitTaps` harus konsisten dengan definisi tersebut.
6. Jangan mengubah nilai session historis yang sudah tersimpan.
7. Jika perlu schema baru, buat migrasi additive, backup, dan rollback plan.

### Pekerjaan C — SQLite reliability

Audit dan perbaiki:
- atomicity operasi yang mengubah global, region, dan user counters;
- prepared statement reuse;
- transaksi pada flush;
- WAL checkpoint;
- migration version;
- corrupt JSON stamps;
- backup retention;
- database close saat shutdown;
- timer yang masih hidup setelah close.

Buat tes untuk:
- migration dari schema lama;
- restart setelah data tersimpan;
- save gagal;
- shutdown dipanggil lebih dari sekali;
- timer tidak menulis setelah DB ditutup;
- stamp tidak hilang setelah restart.

Jangan menganggap file copy database WAL aman tanpa memeriksa checkpoint/backup API yang dipakai. Gunakan backup API SQLite atau prosedur konsisten yang terbukti.

### Pekerjaan D — Proxy dan BASE_PATH

Verifikasi dua mode:
- Case A: proxy menghapus prefix sebelum request tiba di Node.
- Case B: prefix `/TaoPat` tetap ada saat request tiba di Node.

Pastikan:
- halaman `/TaoPat` diarahkan ke `/TaoPat/`;
- `/TaoPat/` mengirim HTML dengan base path yang benar;
- CSS, JS, image, audio, dan font dimuat dari prefix yang benar;
- Socket.IO client script dan handshake memakai path yang cocok dengan proxy;
- Engine.IO polling dan WebSocket upgrade bekerja;
- `/TaoPat/healthz` dan `/TaoPat/api/status` benar;
- root `/healthz` tetap tersedia bila memang dibutuhkan monitoring;
- root deployment tidak berubah.

Jangan mengasumsikan `X-Forwarded-Prefix` aman. Hanya gunakan header jika proxy trust aktif dan nilai tervalidasi terhadap allowlist. Hindari menghasilkan URL dari header mentah.

Buat integration test dengan HTTP server nyata dan Socket.IO client test jika memungkinkan. Test unit `basepath.js` saja tidak cukup.

### Pekerjaan E — Security hardening

- Pertahankan allowlist event Socket.IO.
- Pastikan invalid batch, unknown event, dan flood tidak dapat menghabiskan memory tanpa batas.
- Audit map keyed by IP/clientId agar attacker tidak dapat mereset limiter secara mudah dengan membuat banyak key.
- Verifikasi batas koneksi per IP dan clientId pada multi-tab dan NAT kampus.
- Validasi bentuk dan panjang semua payload.
- Pastikan `ALLOWED_ORIGINS` production tidak kosong kecuali memang sengaja.
- Dokumentasikan bahwa pemeriksaan Origin bukan autentikasi dan non-browser client dapat memalsukan/meniadakannya.
- Dalam `TRUST_PROXY=cloudflare`, pastikan origin tidak dapat diakses langsung dari internet jika mengandalkan `CF-Connecting-IP` / `CF-IPCountry`.
- Audit penggunaan layanan geolokasi eksternal. Pertimbangkan Cloudflare country header saat proxy dipercaya, fallback unknown, dan dokumentasi bahwa IP dapat dikirim ke provider pihak ketiga.
- Jangan log client ID lengkap atau data yang tidak dibutuhkan.

### Pekerjaan F — Operational safety

- Pastikan `.env` tidak masuk Git.
- Periksa `.gitignore` dan contoh konfigurasi.
- Tambahkan health checks yang tidak membocorkan data internal.
- Pastikan backup directory dan database tidak dapat diakses oleh static server.
- Buat instruksi backup sebelum deploy dan restore.
- Jangan menjalankan migration production sebelum backup diverifikasi.

### MCP

- Serena: trace fungsi, schema, dan pemanggil.
- ast-grep: audit pola event, SQL, timer, dan DOM.
- Semgrep: security scan sebelum/sesudah.
- sequential-thinking: rencana migrasi dan risiko.
- ESLint: lint file JavaScript yang diubah.

### Kriteria selesai

- Semua tes lama tetap lulus.
- Tes baru membuktikan bug yang diperbaiki.
- Tidak ada perubahan protokol yang tidak terdokumentasi.
- Data lama tetap dapat dibaca.
- Root dan subpath teruji.
- Laporan menyebutkan perintah tes dan output aktual.
