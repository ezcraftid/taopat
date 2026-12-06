# TaoPat — Stamp System, Collection & Retention Specification (Phase 4)

**Prinsip Utama:** Memberikan tujuan jangka pendek, menengah, dan panjang yang memuaskan tanpa membuat tapping terasa seperti pekerjaan dan tanpa dark pattern. Server tetap menjadi satu-satunya otoritas untuk seluruh total, combo/rate, session, active days, dan pemberian stamp.

---

## 1. Katalog Stamp Existing (26 Stamp — Seluruh ID & Threshold Lama Dipertahankan)

Seluruh ID historis pada SQLite (`users.stamps`) dipertahankan tanpa perubahan threshold. Penambahan metadata `rarity` di `public/js/tao-core.js` bersifat non-breaking untuk tampilan visual koleksi.

| ID | Title | Category | Rarity | Threshold | Motif Visual |
|---|---|---|---|---|---|
| `pats-1` | First Pat | `milestone` | Common | `total >= 1` | Vermilion seal (`#i-cat-milestone`) |
| `pats-100` | 100 Pats | `milestone` | Common | `total >= 100` | Vermilion seal |
| `pats-500` | 500 Pats | `milestone` | Uncommon | `total >= 500` | Vermilion seal |
| `pats-1000` | 1,000 Pats | `milestone` | Uncommon | `total >= 1000` | Vermilion seal |
| `pats-2500` | 2,500 Pats | `milestone` | Rare | `total >= 2500` | Vermilion seal |
| `pats-5000` | 5,000 Pats | `milestone` | Rare | `total >= 5000` | Vermilion seal |
| `pats-10000` | 10,000 Pats | `milestone` | Epic | `total >= 10000` | Vermilion seal |
| `pats-25000` | 25,000 Pats | `milestone` | Epic | `total >= 25000` | Vermilion seal |
| `pats-50000` | 50,000 Pats | `milestone` | Legendary | `total >= 50000` | Vermilion seal |
| `pats-100000` | 100,000 Pats | `milestone` | Legendary | `total >= 100000` | Vermilion seal |
| `combo-10` | Combo ×10 | `combo` | Common | `combo >= 10` | Motion waves (`#i-cat-combo`) |
| `combo-25` | Combo ×25 | `combo` | Uncommon | `combo >= 25` | Motion waves |
| `combo-50` | Combo ×50 | `combo` | Rare | `combo >= 50` | Motion waves |
| `combo-100` | Combo ×100 | `combo` | Epic | `combo >= 100` | Motion waves |
| `combo-200` | Combo ×200 | `combo` | Legendary | `combo >= 200` | Motion waves |
| `rate-8` | 8 Pats/s | `speed` | Common | `rate >= 8` | Lightning (`#i-cat-speed`) |
| `rate-12` | 12 Pats/s | `speed` | Uncommon | `rate >= 12` | Lightning |
| `rate-16` | 16 Pats/s | `speed` | Rare | `rate >= 16` | Lightning |
| `rate-20` | 20 Pats/s | `speed` | Epic | `rate >= 20` | Lightning |
| `session-100` | Warming Up | `session` | Common | `session >= 100` | Shrine bell (`#i-cat-session`) |
| `session-500` | Hot Streak | `session` | Rare | `session >= 500` | Shrine bell |
| `session-1000` | Marathon | `session` | Epic | `session >= 1000` | Shrine bell |
| `sessions-5` | Regular | `dedication` | Uncommon | `sessions >= 5` | Calendar/moon (`#i-cat-dedication`) |
| `sessions-25` | Devoted | `dedication` | Rare | `sessions >= 25` | Calendar/moon |
| `days-7` | Week of Patting | `dedication` | Rare | `days >= 7` | Calendar/moon |
| `days-30` | Month of Patting | `dedication` | Legendary | `days >= 30` | Calendar/moon |

---

## 2. Proposal Stamp Baru (Menunggu Review Sebelum Ditambahkan ke Katalog Produksi)

Sesuai panduan Fase 4, stamp baru di bawah ini disiapkan sebagai **proposal** terlebih dahulu dan belum diaktifkan sampai disetujui:

| Proposed ID | Title | Category | Rarity | Threshold | Alasan / Cek Duplikasi |
|---|---|---|---|---|---|
| `pats-250` | Little Ritual | `milestone` | Common | `total >= 250` | Mengisi jeda awal antara `pats-100` dan `pats-500`. (`pats-1`, `pats-2500`, `pats-25000` sudah ada — tidak diduplikasi). |
| `combo-5` | Warm Rhythm | `combo` | Common | `combo >= 5` | Pengenalan combo yang cepat sebelum `combo-10`. |
| `combo-30` | Steady Hands | `combo` | Uncommon | `combo >= 30` | Langkah menengah antara `combo-25` dan `combo-50` *(opsional — pertimbangkan apakah cukup rapat dengan `combo-25`)*. |
| `combo-75` | Unbroken Rhythm | `combo` | Rare | `combo >= 75` | Jembatan antara `combo-50` dan `combo-100`. |
| `combo-150` | Perfect Flow | `combo` | Epic | `combo >= 150` | Jembatan antara `combo-100` dan `combo-200`. |
| `session-50` | Quick Visit | `session` | Common | `session >= 50` | Target kunjungan singkat (~10–15 detik tapping santai). |
| `session-750` | Long Visit | `session` | Rare | `session >= 750` | Jembatan antara `session-500` dan `session-1000`. |
| `session-1500` | Extended Ritual | `session` | Epic | `session >= 1500` | Target lanjutan untuk sesi panjang. |
| `weekend-1` | Weekend Visitor | `dedication` | Uncommon | `weekendVisits >= 1` *(UTC Sat/Sun, butuh kolom additive server-side)* | Alasan menyenangkan kembali di akhir pekan tanpa penalti jika terlewat. |
| `return-gap-3d` | Returning Hand | `dedication` | Uncommon | Kembali setelah jeda ≥ 3 hari UTC *(dihitung dari `last_active_day` server)* | Merayakan pemain yang kembali setelah istirahat — anti-FOMO. |

**Catatan Speed:** Tidak ada proposal threshold speed di atas `20 pats/s` agar tidak mendorong ketukan berlebihan/tidak nyaman; seluruh rate tetap dibatasi server (`USER_TPS = 25`).

---

## 3. Status Implementasi Fitur Gameplay

### P0 — Sudah Diimplementasikan pada Fase Ini
1. **Stamp Collection Book** (`public/index.html`, `public/js/game.js`, `public/css/style.css`):
   - Header koleksi (`earned / total` + persentase + overall progress bar).
   - Tab segmen `All / Earned / Locked` dan filter kategori (`All`, `Milestone`, `Combo`, `Speed`, `Session`, `Dedication`).
   - Kartu stamp dengan motif SVG per kategori, lapisan warna & badge rarity, tampilan cap tinta untuk stamp earned (dengan tanggal), serta progress bar & sisa progres (`N to go` + highlight `.is-near` saat ≥50%) untuk stamp locked.
2. **Next Stamp Preview** (`TaoCore.closestAchievements`, `#nextGoalCue`, `#nextStampsSection`):
   - Menampilkan 1–3 achievement terdekat dengan sisa progres & bar di dalam Stamp Book, serta 1 cue non-intrusif di stage desktop yang membuka Stamp Book saat diklik.
3. **Combo Tier Progress** (`TaoCore.comboTierFor`, `TaoCore.nextComboTierInfo`, `#combo`):
   - Menampilkan jumlah tap tersisa menuju tier combo berikutnya (`N to ×10`, `×25`, `×50`, `×100`, atau `MAX TIER`) beserta progress bar tier.
4. **Milestone Celebration** (`TaoFX.celebrate`, `game.js:pumpStamps`):
   - Stamp dengan rarity `Rare`, `Epic`, atau `Legendary` memicu perayaan visual khusus (ring pulse, flecks, paper ghosts, ekspresi milestone) dengan cooldown `2500 ms` tanpa menumpuk popup (tetap satu-per-satu dalam antrean). Otomatis berhenti saat `prefers-reduced-motion` atau Quiet Mode aktif.
5. **Offline Queue Feedback** (`#pendingQueue` di `public/js/app.js`):
   - Menampilkan jumlah tap lokal yang sedang antre saat offline atau syncing, termasuk peringatan jujur saat batas 300 tap tercapai.

### P1 / P2 — Direncanakan Setelah Review
- **P1:** Daily Seal (target harian ringan reset 00:00 UTC server-side), Personal Best Card khusus, Stamp Showcase (pilih hingga 3 stamp favorit), Session Summary non-intrusif.
- **P2:** Rotating Seasonal Shrine Theme, Secret Stamp adil, Shareable Record Card (canvas client-side tanpa `clientId`/data pribadi).

---

## 4. Aturan Server-Side & Anti-Dark-Pattern

- **Otoritas Server:** Semua stamp dievaluasi hanya oleh `guardLib.evaluateStamps()` di server berdasarkan tap yang disetujui token bucket (`profile.taps`, `profile.visitTaps`, `profile.sessions`, `profile.activeDays`, dan `meter.record()`). `localStorage` hanya cache tampilan; setiap `initialState` dan `userStats` menimpa cache dengan nilai server.
- **Definisi Hari Aktif:** `Math.floor(Date.now() / 86400000)` (UTC day boundary).
- **Anti-Dark-Pattern:**
  - Tidak ada loot box, gacha, atau monetisasi acak.
  - Tidak ada penalti streak hilang (`activeDays` dan `sessions` bersifat kumulatif, tidak pernah direset karena absen).
  - Tidak ada push notification tanpa izin atau countdown FOMO palsu.
  - Pemain dapat berhenti kapan saja atau mengaktifkan **Quiet Mode** tanpa kehilangan progres.

---

## 5. Test Cases Terverifikasi (`tests/achievements.test.js` & `tests/guard.test.js`)

- Keunikan ID, validitas kategori & rarity, serta tepat satu threshold key positif per achievement.
- Pelestarian seluruh legacy stamp ID (tidak ada stamp yang hilang saat upgrade).
- Boundary check (`isUnlocked`, `newlyUnlocked`, single-tap boundary hanya membuka `pats-1`).
- `progressFor` capping pada target.
- `closestAchievements` ranking (termasuk prioritas starter `First Pat` pada 0 pat).
- `comboTierFor` & `nextComboTierInfo` pada seluruh ambang batas (`0, 9, 10, 15, 25, 50, 100, 150`).
- Server-side `evaluateStamps`: unlock sekali (timestamp tidak pernah ditimpa), semua katalog dapat dicapai, dan persistensi melewati restart SQLite (`tests/database.test.js`).
