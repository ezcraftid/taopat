# Fase 4 — Stamp System, Collection, dan Retention Design

## Prompt untuk Antigravity

Bertindak sebagai game UX designer dan gameplay systems engineer. Tingkatkan sistem stamp TaoPat agar pemain memiliki tujuan jangka pendek, menengah, dan panjang, tanpa membuat tapping terasa seperti pekerjaan atau memaksa pemain bermain berlebihan.

**Retention yang dimaksud adalah alasan yang menyenangkan untuk kembali, bukan dark pattern.**

## Kondisi awal

TaoPat sudah memiliki achievement categories:
- milestone;
- combo;
- speed;
- session;
- dedication.

Achievement thresholds berada di `public/js/tao-core.js` dan server mengevaluasinya melalui `lib/guard.js`. Server adalah otoritas stamp.

Pertahankan ID achievement yang telah ada. Jangan mengubah threshold lama secara diam-diam karena stamp tersimpan berdasarkan ID.

## Desain Stamp Collection Book

Ubah record yang saat ini menampilkan daftar panjang menjadi koleksi yang lebih menarik:

- Header koleksi: jumlah earned / total.
- Progress keseluruhan.
- Filter kategori.
- Tab/segmen: All, Earned, Locked.
- Kartu stamp dengan nama, deskripsi, kategori, rarity, progress, dan tanggal didapat.
- Stamp earned terlihat seperti cap tinta yang sudah dicetak.
- Stamp locked tetap terbaca tetapi visualnya lebih redup.
- Kartu yang hampir selesai menunjukkan sisa progres secara jelas.
- Search tidak wajib jika jumlah stamp masih sedikit.
- Mobile: satu kolom atau dua kolom yang tetap nyaman dibaca.
- Desktop: grid yang seimbang, tidak terlalu rapat.

Jangan membuat semua stamp terlihat sama. Gunakan kategori dan rarity untuk membangun identitas koleksi.

## Rekomendasi stamp tambahan

Buat proposal dahulu, jangan langsung menambahkan semuanya. Setiap achievement baru harus punya ID stabil, deskripsi jelas, threshold masuk akal, dan tes.

### Milestone / lifetime
- First Touch — 1 tap (sudah ada padanan; jangan duplikasi).
- Little Ritual — 250 lifetime pats.
- Devoted Hands — 2,500 lifetime pats (cek apakah sudah ada).
- Shrine Keeper — 25,000 lifetime pats (cek apakah sudah ada).

### Combo
- Warm Rhythm — combo 5 (cek apakah threshold lama sengaja dimulai dari 10).
- Steady Hands — combo 30.
- Unbroken Rhythm — combo 75.
- Perfect Flow — combo 150.

### Session
- Quick Visit — 50 pats in one visit.
- Long Visit — 750 pats in one visit.
- Extended Ritual — 1,500 pats in one visit.

### Daily / return
- Consecutive Days — hanya jika sistem streak dapat dihitung server-side dengan definisi timezone yang jelas.
- Weekend Visitor — bermain pada hari Sabtu/Minggu.
- Returning Hand — kembali setelah jeda minimal tertentu, tanpa menyimpan data pribadi berlebihan.

Jangan menambahkan achievement yang mengharuskan pemain mengetuk sangat cepat hingga berisiko tidak nyaman. Threshold speed harus realistis dan server-enforced.

## Fitur gameplay tambahan yang direkomendasikan

### P0 — prioritas tinggi
1. **Next Stamp Preview**: tampilkan 1–3 achievement terdekat dengan progress.
2. **Combo Tier Progress**: pemain tahu berapa tap lagi menuju tier berikutnya.
3. **Milestone Celebration**: animasi khusus untuk stamp langka, tanpa popup beruntun.
4. **Offline Queue Feedback**: jelaskan tap yang belum dikonfirmasi.

### P1 — setelah core stabil
5. **Daily Seal**: target harian ringan, reset berdasarkan tanggal server yang jelas.
6. **Personal Best**: rekor combo dan speed yang tersimpan server.
7. **Stamp Showcase**: pemain memilih maksimal beberapa stamp untuk ditampilkan pada record card. Tidak perlu akun publik.
8. **Session Summary**: ringkasan setelah pemain berhenti/meninggalkan halaman, jika dapat dilakukan tanpa mengganggu.

### P2 — eksperimen
9. **Rotating Theme**: perubahan dekorasi musiman yang tidak mengubah gameplay.
10. **Secret Stamp**: syarat tersembunyi yang tetap fair dan tidak memerlukan tracking invasif.
11. **Share Card**: gambar statistik yang dapat dibagikan secara sukarela.

## Stamp art direction

Buat sistem visual yang konsisten:
- Milestone: cap vermilion.
- Combo: cap dengan garis gerak/gelombang.
- Speed: motif kilat kecil.
- Session: motif lonceng atau ritual.
- Dedication: motif kalender/lingkaran.

Rarity boleh dipakai sebagai lapisan visual, bukan sebagai pengganti kategori:
- Common;
- Uncommon;
- Rare;
- Epic;
- Legendary.

Tentukan rarity berdasarkan usaha dan kelangkaan yang masuk akal, bukan semata angka besar.

Jika butuh aset gambar baru, buat daftar aset dan spesifikasi terlebih dahulu. Jangan membuat image placeholder yang tidak sesuai art direction.

## Aturan anti-dark-pattern

- Tidak ada loot box atau hadiah acak berbayar.
- Tidak ada streak loss yang menghukum pemain.
- Tidak ada notifikasi push tanpa persetujuan.
- Tidak ada timer FOMO palsu.
- Tidak ada target yang sengaja dibuat mustahil.
- Jangan membuat audio/animasi mengganggu atau memaksa.
- Jangan menyembunyikan syarat achievement secara menyesatkan.
- Pemain dapat berhenti kapan saja tanpa penalti.

## Backend dan data

- Stamp tetap dihitung server-side.
- Client hanya menampilkan state.
- Achievement ID baru harus unik.
- Threshold harus memiliki tepat satu key yang valid.
- Tambahkan test untuk boundary, unlock once, progress, migration, dan persistence.
- Jika daily challenge ditambahkan, tentukan timezone server dan perilaku perubahan tanggal.
- Jangan menggunakan localStorage sebagai sumber kebenaran untuk achievement.

## Output wajib

Buat `docs/game-design/STAMP_AND_RETENTION_SPEC.md` berisi:
- katalog stamp existing dan rekomendasi baru;
- kategori dan rarity;
- threshold;
- aturan server-side;
- UX flow;
- anti-dark-pattern;
- test cases.

Implementasikan hanya fitur P0 terlebih dahulu. Minta review sebelum P1/P2.
