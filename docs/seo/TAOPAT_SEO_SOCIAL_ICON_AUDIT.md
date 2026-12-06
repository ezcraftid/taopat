# TaoPat — SEO Indexing, Social Link Preview, Favicon & Brand Icon Audit Report

**Tanggal:** 2026-12-07  
**Domain Produksi Terverifikasi:** `https://taopat.deni26.games` *(diambil dari `.env.production.example`, `DEPLOY_FACTS.md`, dan `.env` produksi aktif di `arisa-ec2`; dapat dioverride melalui `PUBLIC_ORIGIN` + `BASE_PATH`)*  
**Status Akhir:** **CONDITIONAL** *(seluruh implementasi source, 98/98 tes otomatis, raw HTML/header check, serta verifikasi Chrome & Firefox pada root dan `/TaoPat/` **PASS**; eksternal social preview debugger WhatsApp/Discord/Telegram/Facebook/X belum dijalankan terhadap domain publik karena menunggu deploy ke produksi)*

---

## 1. Phase A — Tabel Audit Kondisi Aktual (Sebelum Perubahan)

| Item | Kondisi Sebelum | Masalah | File Terkait | Tindakan Diterapkan |
|---|---|---|---|---|
| `<title>` & `<meta name="description">` | Hanya `<title>TaoPat</title>`, tanpa `<meta name="description">` | Judul generik, tidak ada ringkasan untuk search snippet & social share | `public/index.html` | Menambahkan `<title>` spesifik & `<meta name="description">` faktual |
| Canonical & `robots` | Tidak ada `<link rel="canonical">` atau `<meta name="robots">` | Potensi duplikasi URL (root/query) tanpa sinyal canonical jelas | `public/index.html`, `lib/basepath.js` | Menambahkan `<link rel="canonical">` absolut HTTPS & `index,follow` pada HTML awal (base-aware via server) |
| Open Graph & Twitter Card | Tidak ada tag `og:*` maupun `twitter:*` | Link yang dibagikan di WhatsApp/Discord/Telegram/Facebook/X tidak menampilkan kartu gambar & deskripsi | `public/index.html`, `server.js` | Menambahkan OG lengkap + Twitter `summary_large_image` di initial HTML response server (tanpa JS) |
| OG Preview Image (`og-image.png`) | Tidak ada di `public/` maupun di folder paket `docs/TaoPat_SEO_Icons_Pack/assets/` | `og:image` tidak dapat disajikan (404 jika direferensikan) | `public/assets/og-image.png`, `public/assets/og-image.svg` | Merender kartu `1200×630` PNG + master SVG sesuai identitas visual aktual TaoPat |
| Favicon & Apple Touch Icon | Hanya 1 inline data-URI SVG `<link rel="icon">`; tanpa `/favicon.ico`, `/favicon.svg`, `apple-touch-icon.png`, `favicon-96x96.png` | iOS home screen, Safari/legacy browser, dan crawler `/favicon.ico` tidak mendapat icon PNG/ICO penuh | `public/favicon.ico`, `public/favicon.svg`, `public/apple-touch-icon.png`, `public/assets/favicon-96x96.png` | Memasang aset icon chibi Hu Tao milik pemilik dari paket aset dan mereferensikannya secara document-relative |
| Web Manifest (`site.webmanifest`) | Tidak ada di `public/`; file di paket aset masih berisi placeholder `MyWebSite`, `#ffffff`, dan path root-relative `/web-app-manifest-*.png` tanpa `start_url`/`scope` | Nama & warna salah, path icon rusak di deployment subpath `/TaoPat/`, serta `purpose: "maskable"` berisiko memotong siluet karakter | `public/assets/site.webmanifest` | Memperbaiki nama (`TaoPat`), warna (`#17110f`), `start_url: "../"`, `scope: "../"`, path icon relatif `./...`, dan `purpose: "any"` |
| `robots.txt` & `sitemap.xml` | Tidak ada; endpoint `/api/status` & `/healthz` tanpa `X-Robots-Tag` | Crawler tidak memiliki panduan sitemap/disallow untuk `/api/` & `/socket.io/` | `server.js`, `lib/basepath.js` | Menyajikan `/robots.txt` & `/sitemap.xml` base-aware dan menambah `X-Robots-Tag: noindex, nofollow` pada `/api/status` & `/healthz` |
| Static Cache & MIME | `.webmanifest` & icon/OG belum memiliki aturan MIME/cache khusus | Manifest berpotensi tidak mendapat `application/manifest+json`; OG/icon ter-cache terlalu lama (7 hari) | `server.js` | Set `application/manifest+json; charset=utf-8` (`no-cache`) untuk `.webmanifest`, `public, max-age=86400` untuk icon/OG, tetap menjaga `max-age=604800` untuk BGM/SFX/fonts |

---

## 2. Temuan Koreksi Mandiri (P0 – P3)

| Prioritas | Temuan & Bukti | Dampak | Solusi Low-Risk | Test Pembuktian |
|---|---|---|---|---|
| **P0 — Blocker** | `docs/TaoPat_SEO_Icons_Pack/assets/og-image.png` tidak tersedia di paket aktual (`ls assets/` hanya berisi 6 icon + `site.webmanifest`) | Social share preview akan kehilangan gambar (`og:image` 404) | Membuat `public/assets/og-image.svg` dan merender `public/assets/og-image.png` (`1200×630` RGB PNG) sesuai identitas visual aktual TaoPat | `tests/seo.test.js` memverifikasi magic bytes PNG, dimensi `1200×630`, HTTP `200`, dan `Content-Type: image/png` pada root & `/TaoPat/` |
| **P1 — High** | `docs/TaoPat_SEO_Icons_Pack/assets/site.webmanifest` berisi placeholder `MyWebSite`, `theme_color: "#ffffff"`, dan path root-relative `/web-app-manifest-*.png` tanpa `start_url`/`scope` | Nama situs & splash screen salah; icon manifest 404 pada subpath `/TaoPat/` | Menulis `public/assets/site.webmanifest` dengan `TaoPat`, `#17110f`, `start_url: "../"`, `scope: "../"`, dan `./web-app-manifest-*.png` | `tests/seo.test.js` memvalidasi JSON, field, keberadaan file, serta resolusi `new URL()` untuk root & `/TaoPat/` |
| **P1 — High** | HTML awal tidak memiliki canonical, Open Graph, dan Twitter Card; domain canonical harus dinamis untuk root & subpath | Crawler sosial tidak menjalankan JS sehingga preview kosong/salah | Menambahkan `PUBLIC_ORIGIN` di `config.js` (fallback ke `ALLOWED_ORIGINS` HTTPS pertama / `https://taopat.deni26.games`) dan injeksi server-side di `lib/basepath.js:renderIndexHtml()` | `tests/seo.test.js` menguji raw HTML response `GET /` dan `GET /TaoPat/` |
| **P2 — Medium** | Icon transparan chibi Hu Tao diberi `purpose: "maskable"` di manifest bawaan generator | Launcher Android dapat memotong topi/tepi karakter pada crop lingkaran maskable | Mengubah `purpose` menjadi `"any"` dan mempertahankan padding aman pada `og-image.png` | Review visual PNG + validasi `site.webmanifest` di `tests/seo.test.js` |
| **P3 — Polish** | Belum ada `WebApplication` JSON-LD dan `X-Robots-Tag` pada `/api/status` & `/healthz` | Metadata terstruktur tidak tersedia dan endpoint API bisa terindeks | Menambahkan JSON-LD `WebApplication` faktual (tanpa rating/review palsu) dan header `X-Robots-Tag: noindex, nofollow` pada API/health | `tests/seo.test.js` memvalidasi JSON-LD dan header `X-Robots-Tag` |

---

## 3. Metadata Final & Visual Fit-Check

- **Canonical / `og:url` (produksi root):** `https://taopat.deni26.games/` *(atau `<PUBLIC_ORIGIN><BASE_PATH>/` bila subpath)*
- **Title:** `TaoPat — Realtime Interactive Pat Game`
- **Description:** `Click or tap to pat chibi Hu Tao in real time. Build combos, climb the live regional leaderboard, and collect stamps in your Stamp Book.`
- **OG Image:** `https://taopat.deni26.games/assets/og-image.png` (`1200×630`, `image/png`, `585 KB`, latar dark ink `#17110f`, vermilion seal `#b7281c`, Shippori Mincho B1 wordmark `TaoPat`, chibi Hu Tao `tao-base.png`, margin aman untuk crop mobile/desktop)
- **Visual Review Icon Pemilik:** `apple-touch-icon.png` (`180×180`), `favicon-96x96.png` (`96×96`), `web-app-manifest-192x192.png` (`192×192`), `web-app-manifest-512x512.png` (`512×512`), `favicon.svg`, dan `favicon.ico` (multi-size 16/32/48) seluruhnya memakai karakter chibi Hu Tao yang identik dengan UI produksi — kontras baik di tab gelap/terang dan bebas konflik brand.

---

## 4. Daftar File yang Diubah / Ditambahkan

- **Aset Publik Baru:**
  - `public/favicon.ico`, `public/favicon.svg`, `public/apple-touch-icon.png`
  - `public/assets/favicon-96x96.png`, `public/assets/web-app-manifest-192x192.png`, `public/assets/web-app-manifest-512x512.png`
  - `public/assets/site.webmanifest`
  - `public/assets/og-image.png`, `public/assets/og-image.svg`
- **Kode & Konfigurasi:**
  - [public/index.html](file:///home/deni/Documents/Project/nodejs/taotap/public/index.html)
  - [lib/basepath.js](file:///home/deni/Documents/Project/nodejs/taotap/lib/basepath.js)
  - [config.js](file:///home/deni/Documents/Project/nodejs/taotap/config.js)
  - [server.js](file:///home/deni/Documents/Project/nodejs/taotap/server.js)
  - [.env.example](file:///home/deni/Documents/Project/nodejs/taotap/.env.example), [.env.production.example](file:///home/deni/Documents/Project/nodejs/taotap/.env.production.example)
  - [scripts/_check_urls.js](file:///home/deni/Documents/Project/nodejs/taotap/scripts/_check_urls.js)
- **Tes & Laporan:**
  - [tests/seo.test.js](file:///home/deni/Documents/Project/nodejs/taotap/tests/seo.test.js)
  - [docs/seo/TAOPAT_SEO_SOCIAL_ICON_AUDIT.md](file:///home/deni/Documents/Project/nodejs/taotap/docs/seo/TAOPAT_SEO_SOCIAL_ICON_AUDIT.md)

---

## 5. Hasil Verifikasi & Keterbatasan

| Pemeriksaan | Hasil Aktual |
|---|---|
| `npm test` | **98 / 98 PASS** (`0 fail`, termasuk 5 suite baru di `tests/seo.test.js`) |
| `node scripts/_check_ids.js` | **PASS** |
| `scripts/_check_urls.js` (Root `3460`) | **33 passed, 0 failed** |
| `scripts/_check_urls.js` (Subpath `/TaoPat` `3461`) | **33 passed, 0 failed** |
| Raw HTTP Headers (`curl -I`) | `/assets/og-image.png` (`200`, `image/png`, `max-age=86400`), `/assets/site.webmanifest` (`200`, `application/manifest+json; charset=utf-8`, `no-cache`), `/favicon.ico` (`200`, `image/vnd.microsoft.icon`), `/favicon.svg` (`200`, `image/svg+xml`), `/robots.txt` (`200`, `text/plain`), `/sitemap.xml` (`200`, `application/xml`), `/api/status` (`X-Robots-Tag: noindex, nofollow`) |
| Chrome DevTools (root & `/TaoPat/`) | Rendered head akurat (`canonical`, `og:url`, `og:image`, `<base href="/TaoPat/">`, manifest & 4 link icon ter-resolve benar), **0 console error** |
| Firefox DevTools (root) | `title`, `canonical`, `site.webmanifest` (`200`, `application/manifest+json`), `favicon.svg` (`200`, `image/svg+xml`), **0 console error** |
| Semgrep (`basepath.js`, `config.js`, `server.js`) | **0 temuan baru** (0 pada `basepath.js` & `config.js`) |

### Keterbatasan & Tindak Lanjut Pasca-Deploy
1. **Validator eksternal belum dijalankan:** Facebook Sharing Debugger, LinkedIn Post Inspector, X Card preview, Telegram, dan WhatsApp belum diuji langsung terhadap `https://taopat.deni26.games/` karena perubahan ini belum di-deploy ke `arisa-ec2`. Setelah deploy, lakukan **Purge Cache** di Cloudflare lalu uji/refresh link preview di platform terkait.
2. **Indexing mesin pencari:** Kehadiran metadata, `robots.txt`, dan `sitemap.xml` tidak menjamin indeksasi instan oleh Google; proses crawl dan indeksasi tetap bergantung pada mesin pencari.
