# Fase 5 — QA, Browser Verification, dan Release Gate

## Prompt untuk Antigravity

Bertindak sebagai QA lead. Verifikasi seluruh perubahan TaoPat setelah fase backend dan UI/UX selesai. Jangan menyatakan selesai hanya berdasarkan `npm test`.

## 1. Automated checks

Jalankan:
- `npm test`
- ESLint jika tersedia/terkonfigurasi
- Semgrep scan
- asset existence check
- ID/URL check
- integration test server
- base-path test
- Socket.IO handshake test

Jangan menambahkan script test palsu yang hanya selalu mengembalikan sukses.

## 2. Backend scenarios

Uji:
- server start dari working directory berbeda;
- root deployment;
- subpath `/TaoPat/`;
- proxy strip prefix;
- proxy keep prefix;
- invalid `BASE_PATH`;
- HTTP health;
- status endpoint;
- Socket.IO polling dan WebSocket;
- reconnect;
- duplicate tabs;
- rate limiting;
- malformed payload;
- unknown event;
- temporary ban;
- IP sharing/NAT;
- DB restart persistence;
- migration dari schema lama;
- shutdown SIGINT/SIGTERM;
- backup dan restore.

## 3. Gameplay scenarios

Uji:
- single tap;
- rapid tap;
- multi-touch;
- keyboard Space/Enter;
- right-click/context menu;
- offline tap queue;
- reconnect drain;
- server rejects tap batch;
- combo threshold;
- combo timeout;
- speed threshold;
- first stamp;
- multiple stamps in one event;
- stamp queue overflow;
- session stamp;
- active day stamp;
- reload dan multi-tab.

Periksa bahwa counter UI tidak mengklaim server-confirmed value untuk tap yang belum diterima.

## 4. UI/browser scenarios

Gunakan Chrome DevTools MCP:
- viewport 360×740;
- 390×844;
- 768×1024;
- 1366×768;
- 1440×900;
- landscape mobile;
- zoom 200%;
- reduced motion;
- offline mode;
- slow network.

Periksa:
- tidak ada horizontal overflow;
- karakter tidak tertutup panel;
- menu dan modal dapat digunakan;
- focus terlihat;
- modal focus trap;
- Escape close;
- focus restore;
- aria state berubah;
- tombol memiliki label;
- touch target cukup;
- audio mute benar;
- musik tidak terus mencoba file rusak;
- tidak ada console error;
- tidak ada request 404 untuk asset;
- tidak ada memory leak akibat timer/animation/listener.

Gunakan Firefox DevTools untuk smoke test:
- render font;
- layout;
- keyboard focus;
- touch/pointer fallback;
- Web Audio;
- Socket.IO connection.

## 5. Performance budget

Gunakan target sebagai guardrail awal, bukan klaim benchmark:
- tidak ada animasi loop berat saat idle;
- tidak ada long task berulang saat tapping normal;
- tidak ada layout shift besar saat stamp muncul;
- jumlah audio voice dibatasi;
- particle/FX dibatasi;
- tidak ada polling atau reconnect loop agresif;
- penggunaan CPU tetap masuk akal pada laptop dan ponsel kelas menengah.

Catat hasil Performance panel jika melakukan profiling. Jangan mengarang angka.

## 6. Release safety

Sebelum deploy:
1. Backup database.
2. Catat versi schema.
3. Catat commit/hash.
4. Pastikan `.env` production tidak tertimpa.
5. Pastikan static assets dan audio ikut terdeploy.
6. Pastikan konfigurasi `BASE_PATH`, `HOST`, `TRUST_PROXY`, dan `ALLOWED_ORIGINS` sesuai deployment.
7. Deploy dengan rollback plan.
8. Verifikasi health, halaman, Socket.IO, tap, stamp, leaderboard, dan persistence setelah deploy.

## 7. Laporan akhir

Buat `docs/release/TAOPAT_RELEASE_REPORT.md` dengan:
- ringkasan perubahan;
- bug yang benar-benar diperbaiki;
- file yang diubah;
- test command dan output;
- hasil browser matrix;
- screenshot sebelum/sesudah;
- isu tersisa;
- risiko;
- backup/rollback procedure;
- status release: PASS / CONDITIONAL / BLOCKED.

Jangan menyebut PASS jika ada core flow yang belum dites.
