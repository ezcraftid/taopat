# MCP Tool Playbook — TaoPat

Dokumen ini memetakan kebutuhan kerja ke MCP yang tersedia pada konfigurasi pengguna. Nama tool di bawah mengikuti label server pada daftar MCP; gunakan tool aktual yang tersedia di Antigravity.

## 1. sequential-thinking

Gunakan sebelum pekerjaan berisiko:
- merencanakan audit;
- mengurutkan bug berdasarkan dampak;
- menyusun migrasi schema;
- merancang perubahan Socket.IO;
- memecah redesign UI;
- memutuskan apakah fitur baru layak dibuat.

Prompt:
> Analisis tugas ini secara bertahap. Identifikasi dependensi antarfile, kontrak yang tidak boleh berubah, risiko regresi, urutan implementasi, dan bukti yang harus dikumpulkan. Jangan mengedit kode sebelum rencana selesai.

## 2. serena

Gunakan untuk:
- mencari definisi dan pemanggil fungsi;
- memahami alur lintas file;
- menemukan event contract;
- menelusuri state dan selector;
- edit simbol secara terarah.

Target simbol:
- `createGuard`, `takeTaps`, `createMeter`, `evaluateStamps`;
- `acquireProfile`, `loadOrCreateProfile`, `saveDatabase`;
- `normalizeBasePath`, `stripBase`, `renderIndexHtml`;
- `onTap`, `onServerState`, `onServerStamps`, `renderRecord`;
- `tap`, `socket.on`, `socket.emit`;
- `setBoardOpen`, `setOpen`.

Prompt:
> Trace simbol ini ke seluruh definisi dan pemanggilnya. Laporkan kontrak input/output, side effects, state yang disentuh, event yang dikirim, dan test yang terkait. Jangan mengedit sampai seluruh pemanggil penting diketahui.

## 3. ast-grep

Gunakan untuk pencarian pola struktural:
- `innerHTML` dan `insertAdjacentHTML`;
- event listener tanpa cleanup;
- timer yang tidak disimpan;
- `socket.emit` dan `socket.on`;
- direct `process.env`;
- query SQL;
- selector DOM yang berulang;
- penggunaan URL root-relative.

Prompt:
> Lakukan pencarian AST terhadap pola ini di seluruh repository. Kelompokkan hasil berdasarkan file dan konteks. Bedakan temuan yang benar-benar berisiko dari penggunaan yang aman. Jangan melakukan mass-rewrite otomatis.

## 4. semgrep

Gunakan untuk:
- XSS;
- unsafe DOM;
- SQL injection;
- command injection;
- path traversal;
- secret exposure;
- weak randomness untuk security boundary;
- unsafe proxy/header trust;
- denial-of-service pattern.

Prompt:
> Jalankan security scan yang sesuai dengan JavaScript/Node.js. Gunakan rule yang relevan, tampilkan evidence, confidence, severity, dan false-positive reasoning. Jangan menambahkan rule yang tidak relevan hanya untuk memperbanyak temuan.

## 5. eslint

Gunakan setelah edit:
- lint file yang berubah;
- perbaiki error nyata;
- jangan mengubah seluruh style codebase;
- jangan menambah plugin tanpa alasan.

Prompt:
> Jalankan ESLint menggunakan konfigurasi project. Fokus pada error dan warning yang diperkenalkan oleh perubahan saat ini. Jangan melakukan format massal pada file yang tidak terkait.

## 6. chrome-devtools

Gunakan untuk verifikasi runtime utama:
- console;
- network;
- responsive viewport;
- click/touch interaction;
- WebSocket;
- performance;
- accessibility snapshot bila tersedia.

Prompt:
> Buka TaoPat pada viewport yang ditentukan. Periksa console dan network terlebih dahulu, lalu jalankan skenario interaksi. Simpan screenshot untuk state normal, combo, stamp earned, leaderboard open, record open, dan mobile. Laporkan error beserta request atau action pemicunya.

## 7. firefox-devtools

Gunakan untuk cross-browser:
- CSS/layout;
- font rendering;
- keyboard focus;
- Web Audio;
- Socket.IO;
- responsive layout.

Prompt:
> Verifikasi flow inti di Firefox. Fokus pada perbedaan implementasi browser, bukan mengulang seluruh audit Chromium. Catat bug yang hanya muncul di Firefox dan langkah reproduksinya.

## 8. Urutan tool yang direkomendasikan

| Tahap | MCP |
|---|---|
| Planning | sequential-thinking |
| Codebase exploration | serena |
| Pattern inventory | ast-grep |
| Security | semgrep |
| Implementation | serena + ast-grep seperlunya |
| Static validation | eslint |
| Runtime validation | chrome-devtools |
| Cross-browser | firefox-devtools |

Jangan memanggil semua MCP pada setiap langkah. Pilih berdasarkan jenis perubahan dan biaya verifikasi.
