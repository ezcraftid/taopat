# PROMPT LANJUTAN — TAOPAT SEO INDEXING, SOCIAL LINK PREVIEW, FAVICON & BRAND ICON

## Peran
Bertindak sebagai Senior Technical SEO Engineer, Web Platform Engineer, Brand/UI Inspector, dan QA Engineer. Implementasikan metadata indexing, preview saat link dibagikan ke media sosial/chat, favicon, Apple Touch Icon, serta PWA manifest untuk TaoPat.

**Tujuan utama:** ketika URL TaoPat dibagikan di WhatsApp, Discord, Telegram, Facebook, X, dan platform lain, tampil judul, deskripsi, dan gambar preview yang benar; browser juga menampilkan icon TaoPat pada tab/bookmark/home screen.

Jangan mengasumsikan struktur repository masih sama dengan dokumentasi lama. Inspeksi source code aktual terlebih dahulu.

---

## 1. Aturan utama sebelum mengubah kode

1. Baca `README-ASSETS.md` dan periksa semua aset dalam folder `assets/` pada paket ini.
2. Inspeksi `repomix-output*.xml` terbaru jika tersedia, tetapi verifikasi setiap temuan terhadap filesystem aktual.
3. Temukan konfigurasi domain production, BASE_PATH, Express static middleware, routing, cache headers, dan deployment.
4. Jangan menebak domain canonical. Jika domain publik tidak dapat dipastikan dari repository/deployment config, jangan mengarang URL. Buat placeholder yang jelas dalam laporan dan minta pemilik mengisi sebelum release.
5. Jangan mengarang deskripsi fitur, statistik, rating, jumlah pemain, atau klaim produk.
6. Jangan mengubah gameplay, database, Socket.IO, sistem anti-cheat, BGM, atau SFX kecuali diperlukan untuk menyajikan metadata/aset.
7. Pertahankan vanilla JavaScript dan arsitektur yang sudah ada. Hindari dependency SEO/PWA baru jika tidak diperlukan.
8. Jangan mengganti logo/warna yang sudah mapan tanpa membandingkannya dengan UI aktual. Asset pack ini adalah starter mark; lakukan visual fit-check dan laporkan jika perlu revisi.

---

## 2. MCP yang harus dipakai

Gunakan MCP sesuai kebutuhan, bukan semuanya secara membabi buta:

| MCP | Penggunaan |
|---|---|
| `sequential-thinking` | Rencanakan audit SEO, metadata, indexing, dan deployment constraints. |
| `serena` | Telusuri HTML head, Express routing/static, BASE_PATH, asset helper, dan konfigurasi. |
| `ast-grep` | Cari semua `<title>`, description, canonical, robots, Open Graph, Twitter metadata, manifest, favicon references, dan route handler. |
| `semgrep` | Periksa risiko security akibat perubahan routing/static/cache bila ada. |
| `eslint` | Jalankan jika ada perubahan JS. |
| `chrome-devtools` | Inspect rendered head, network asset, mobile viewport, console, dan preview URL metadata. |
| `firefox-devtools` | Verifikasi favicon, manifest-related behavior yang relevan, layout, dan network. |

Jika salah satu MCP tidak tersedia, gunakan alat repository/terminal yang tersedia dan catat keterbatasannya. Jangan mengklaim MCP telah digunakan jika tidak benar-benar dipanggil.

---

## 3. Phase A — Audit kondisi aktual

Periksa minimal:
- `public/index.html` atau entry HTML aktual;
- server entry point (`server.js`, `app.js`, atau sejenisnya);
- static middleware dan cache headers;
- konfigurasi deployment/domain/BASE_PATH;
- `robots.txt` jika ada;
- `sitemap.xml` jika ada;
- file manifest jika ada;
- semua favicon/icon lama;
- routing untuk root dan subpath;
- halaman yang benar-benar public vs halaman private/admin/API.

Buat tabel audit:
- item;
- kondisi sekarang;
- masalah;
- file terkait;
- tindakan yang disarankan.

Identifikasi apakah HTML dikirim sebagai dokumen statis atau dirender server-side. Metadata yang dibutuhkan social crawler harus tersedia di HTML response awal. Jangan mengandalkan JavaScript client-side untuk menyisipkan Open Graph tags setelah page load.

---

## 4. Phase B — SEO metadata dan indexing

### 4.1 HTML head

Implementasikan metadata yang akurat:
- `<title>` yang spesifik dan tidak berlebihan;
- `<meta name="description">`;
- `<meta name="robots">` sesuai status halaman;
- canonical URL absolut untuk halaman public;
- `theme-color`;
- Open Graph;
- Twitter/X card.

Contoh kerangka — sesuaikan dengan fakta repository dan domain production:

```html
<title>TaoPat — [deskripsi faktual singkat]</title>
<meta name="description" content="[deskripsi akurat, unik, tidak clickbait]">
<meta name="robots" content="index,follow">
<link rel="canonical" href="https://REAL-PRODUCTION-DOMAIN/">

<meta property="og:type" content="website">
<meta property="og:site_name" content="TaoPat">
<meta property="og:title" content="TaoPat — [judul share]">
<meta property="og:description" content="[deskripsi share yang akurat]">
<meta property="og:url" content="https://REAL-PRODUCTION-DOMAIN/">
<meta property="og:image" content="https://REAL-PRODUCTION-DOMAIN/assets/og-image.png">
<meta property="og:image:secure_url" content="https://REAL-PRODUCTION-DOMAIN/assets/og-image.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="TaoPat">

<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="TaoPat — [judul share]">
<meta name="twitter:description" content="[deskripsi share yang akurat]">
<meta name="twitter:image" content="https://REAL-PRODUCTION-DOMAIN/assets/og-image.png">
```

Ketentuan:
- Jangan meninggalkan `REAL-PRODUCTION-DOMAIN` atau placeholder lain di production.
- Canonical dan `og:url` harus konsisten.
- Gunakan URL absolut HTTPS untuk social image.
- Jangan membuat banyak canonical yang saling bertentangan.
- Jangan memasang `noindex` pada halaman utama public.
- Jangan memasang `index,follow` pada admin, API, internal tools, atau halaman privat.
- Jika hanya ada satu halaman public, satu canonical untuk root cukup.
- Jangan menambahkan meta keywords; tidak diperlukan.
- Jangan menambahkan structured data rating/review palsu.

### 4.2 Social crawler requirements

Pastikan:
- OG image dapat diakses tanpa login/cookie;
- URL image menghasilkan HTTP 200;
- `Content-Type` benar (`image/png`);
- tidak diblokir `robots.txt`, WAF, hotlink protection, atau middleware auth;
- tidak ada redirect loop;
- ukuran/aspect ratio sesuai;
- metadata tersedia dalam HTML awal;
- server mengirim HTML untuk crawler tanpa membutuhkan JS.

Uji dengan `curl -I` dan fetch HTML response. Jangan hanya melihat Elements panel setelah JavaScript berjalan.

Catat bahwa platform dapat menyimpan cache preview. Setelah deploy, gunakan mekanisme refresh/debugger masing-masing platform jika preview lama tetap muncul.

---

## 5. Phase C — Favicon, app icon, dan manifest

Paket aset yang disertakan:
- `taopat-icon.svg`
- `favicon.ico`
- `favicon-16.png`
- `favicon-32.png`
- `favicon-48.png`
- `apple-touch-icon.png`
- `icon-192.png`
- `icon-512.png`
- `site.webmanifest`
- `og-image.png` dan `og-image.svg`

Letakkan aset pada lokasi public yang konsisten. Contoh struktur yang disarankan:

```text
public/
  favicon.ico
  favicon.svg
  apple-touch-icon.png
  assets/
    favicon-16.png
    favicon-32.png
    favicon-48.png
    icon-192.png
    icon-512.png
    og-image.png
    site.webmanifest
```

Sesuaikan dengan konvensi aktual project; jangan menggandakan aset tanpa alasan.

Tambahkan referensi head yang sesuai:

```html
<link rel="icon" href="[BASE_PATH]/favicon.ico" sizes="any">
<link rel="icon" type="image/svg+xml" href="[BASE_PATH]/favicon.svg">
<link rel="icon" type="image/png" sizes="32x32" href="[BASE_PATH]/assets/favicon-32.png">
<link rel="apple-touch-icon" sizes="180x180" href="[BASE_PATH]/apple-touch-icon.png">
<link rel="manifest" href="[BASE_PATH]/assets/site.webmanifest">
<meta name="theme-color" content="#17152f">
```

Perhatian:
- Sesuaikan nama dan lokasi aktual; jangan referensikan file yang tidak ada.
- Gunakan helper BASE_PATH jika project berjalan di root maupun `/TaoPat/`.
- Jangan hardcode `/assets/...` jika deployment subpath akan mematahkan URL.
- Pastikan `start_url` dan `scope` di manifest benar untuk deployment root/subpath.
- Manifest tidak otomatis membuat aplikasi layak dipasang. Verifikasi service worker/offline requirements hanya jika project memang membutuhkan PWA installability.
- Jangan menambahkan service worker hanya demi favicon atau manifest.

---

## 6. Phase D — Inspect dan koreksi aset visual

Lakukan visual review pada:
- favicon 16×16 dan 32×32;
- icon 180×180 pada background terang/gelap;
- icon 192×192 dan 512×512;
- OG image 1200×630 pada mobile crop/preview.

Periksa:
- mark masih terbaca pada ukuran kecil;
- padding aman dan tidak terpotong;
- kontras memadai;
- tidak ada teks terlalu kecil;
- wordmark TaoPat konsisten dengan title;
- warna cocok dengan UI aktual;
- tidak terlihat seperti icon generik yang bertabrakan dengan brand.

Jika desain starter tidak sesuai visual identity aktual:
1. jangan dipaksakan;
2. gunakan komponen/icon source yang sesuai dengan desain repository;
3. pertahankan format dan ukuran yang diperlukan;
4. laporkan alasan perubahan;
5. jangan menghapus source SVG master.

Jangan menggunakan logo merek pihak ketiga tanpa izin.

---

## 7. Phase E — Technical SEO tambahan

Periksa dan implementasikan hanya yang relevan:

### `robots.txt`
- Izinkan crawler mengakses halaman public dan asset penting.
- Jangan memblokir `/assets/` atau gambar OG.
- Jangan mempublikasikan path sensitif yang tidak perlu.
- Tambahkan sitemap URL hanya jika sitemap benar-benar dibuat dan valid.

### `sitemap.xml`
- Buat hanya untuk URL public yang canonical.
- Gunakan absolute HTTPS production URL.
- Jangan memasukkan API, admin, query URL, route duplikat, atau halaman noindex.
- Jangan mengarang `lastmod`; isi hanya jika timestamp perubahan dapat dipercaya.
- Untuk satu halaman public, sitemap satu URL dapat digunakan tetapi tidak wajib.

### Structured data
Jika cocok, gunakan schema `WebSite` atau `WebApplication` dengan informasi faktual saja.
- Jangan menambahkan rating, review, offer, pricing, atau user count tanpa data nyata.
- Validasi JSON-LD.
- Hindari schema yang mengklaim aplikasi mobile/native jika produk sebenarnya hanya web app.

### HTTP dan cache
- Pastikan favicon dan OG image mendapat MIME type benar.
- Nama file versioned/hash atau cache policy yang tepat bila aset akan berubah.
- Jangan cache HTML metadata terlalu lama sehingga preview lama sulit diperbarui.
- Jangan merusak cache policy aset BGM atau aset lain.

---

## 8. Phase F — Testing dan verifikasi

### Automated checks
- HTML head tidak memiliki title/description/canonical duplikat.
- Canonical adalah absolute HTTPS dan bukan placeholder.
- `og:url` sama dengan canonical.
- OG image URL mengembalikan 200 dan `image/png`.
- Semua icon URL mengembalikan 200.
- Manifest JSON valid.
- `start_url` dan `scope` valid untuk BASE_PATH.
- `robots.txt` tidak memblokir halaman utama/OG image.
- Sitemap hanya berisi URL canonical public.
- Tidak ada asset path yang rusak di root maupun `/TaoPat/`.

### Browser
Gunakan Chrome DevTools dan Firefox DevTools:
- inspect raw response dan rendered head;
- network request untuk favicon, manifest, OG image;
- cek console;
- test root dan subpath;
- responsive preview;
- visual icon pada tab/bookmark jika browser memungkinkan.

### External preview validation
Jika tersedia, gunakan validator resmi:
- Facebook Sharing Debugger;
- LinkedIn Post Inspector;
- X Cards preview/validator yang tersedia;
- Telegram/WhatsApp dengan share URL uji setelah deployment.

Jangan mengklaim validator sudah dites bila tidak benar-benar digunakan. Beberapa platform tidak menyediakan validator publik atau dapat cache preview.

---

## 9. Aturan koreksi mandiri — wajib sebagai UI/SEO inspector

Jangan hanya melaksanakan daftar instruksi secara literal. Lakukan pemeriksaan kritis dan koreksi jika menemukan kekurangan.

Urutkan temuan:
- **P0 — Blocker:** canonical salah/placeholder, OG image tidak dapat diakses, noindex pada halaman utama, crawler menerima halaman kosong/redirect error, icon path 404.
- **P1 — High:** metadata tidak ada/duplikat, OG title/description tidak akurat, subpath broken, manifest invalid, image ratio/MIME salah.
- **P2 — Medium:** favicon tidak konsisten, contrast/readability buruk, title terlalu generik, alt text kurang tepat, sitemap/robots tidak sinkron.
- **P3 — Polish:** visual refinement, metadata copy refinement, caching improvements, optional structured data.

Untuk setiap temuan berikan:
1. bukti file/baris atau hasil request;
2. dampak ke indexing/share preview/user experience;
3. tingkat prioritas;
4. solusi yang paling kecil risikonya;
5. test untuk membuktikan perbaikan.

Jika menemukan masalah lain di luar cakupan:
- perbaiki hanya jika jelas terkait SEO/icon/metadata dan low-risk;
- selain itu buat rekomendasi terpisah;
- jangan melakukan refactor besar atau mengubah fitur gameplay.

---

## 10. Deliverables

Wajib hasilkan:
1. Implementasi metadata dan icon pada source project.
2. Asset final pada public path yang benar.
3. `robots.txt` dan `sitemap.xml` jika memang diperlukan.
4. `docs/seo/TAOPAT_SEO_SOCIAL_ICON_AUDIT.md` berisi audit awal, perubahan, domain canonical yang dipakai, metadata final, asset path, hasil test, dan keterbatasan.
5. Daftar semua file yang berubah.
6. Status akhir: `PASS`, `CONDITIONAL`, atau `BLOCKED`.

Jangan mengarang domain, test result, indexing status Google, atau hasil social crawler. Implementasi metadata tidak berarti Google langsung mengindeks halaman; indexing bergantung pada crawl, kualitas halaman, aksesibilitas, dan keputusan mesin pencari.

---

## 11. Urutan eksekusi

1. Baca prompt dan README aset.
2. Inspect repository/Repomix aktual.
3. Audit HTML head, routing, domain, BASE_PATH, static serving.
4. Laporkan P0–P3 sebelum perubahan.
5. Implementasikan metadata dan icon.
6. Uji asset path root dan subpath.
7. Uji raw HTML response dan HTTP headers.
8. Jalankan tests yang relevan.
9. Lakukan visual review di Chrome/Firefox.
10. Buat laporan final.

**Syarat penting:** jangan menyatakan pekerjaan selesai hanya karena favicon terlihat di browser. Pastikan social preview crawler membaca OG metadata dari response HTML awal dan OG image dapat diakses secara publik.


### Manifest path rule
The supplied `site.webmanifest` is located in the package's `assets/` directory. Its icon paths are intentionally relative to that directory (`./icon-192.png`, `./icon-512.png`), while `start_url` and `scope` use `../` so the app root resolves correctly when the manifest is served from `/assets/` or `/TaoPat/assets/`. If the repository moves the manifest, recalculate and test these paths rather than copying them unchanged.
