# Backend implementation progress

## Bulk Import Excel — perbaikan import dan modal (2026-12-30)

Import Valid Rows kini mengonversi nomor Excel row dari string multipart menjadi integer setelah validasi Laravel, sebelum pemeriksaan ketat duplikasi dan idempotency di service. Reproduksi HTTP file asli sebelumnya: preview 3 valid lalu import 422; setelah perbaikan: 3 Draft dibuat pada `cots_testing`, retry 0 tambahan. Modal memakai lebar dan padding shell Edit standar, checkbox 16px, ringkasan ringkas, kolom Converting Method, status badge, footer tetap, serta Refresh Preview setelah preview. Tiga Draft uji tetap di `cots_testing`; tidak ada import ke development, migration, atau perubahan Draft Activation. Rincian: `dokumentasi/testing/BULK_IMPORT_END_TO_END_FIX_REPORT.md`.

## Perbaikan preview Bulk Import dan modal (2026-12-30)

HTTP 500 preview file uji pengguna berasal dari PHP Laragon pada server lama yang belum memuat ZIP (`ZipArchive` tidak tersedia), bukan dari isi workbook. ZIP diaktifkan pada `php.ini` Laragon dan server COTS di-restart; launcher lokal memeriksa ekstensi tersebut sebelum menerima request. Parser kini mengembalikan 503 bersih bila ekstensi hilang. Preview HTTP pada `cots_testing` untuk file asli tiga project berhasil (3 valid, 0 project tertulis); template asli kosong berhasil; XLSX rusak mendapat 422. Modal import dibuat lebih sempit dengan body dan tabel preview yang dapat di-scroll serta footer tetap terjangkau. Tidak ada migration, perubahan workflow, atau import ke development. Hasil gate: `dokumentasi/testing/BULK_IMPORT_PREVIEW_FIX_REPORT.md`.

## Bulk Import Excel dan Draft Activation — selesai untuk pengujian manual (2026-12-30)

Incoming Design kini menyediakan template XLSX, preview read-only, import baris valid dengan konfirmasi, dan Draft backend yang dapat diedit lewat Detail & History. MC No tidak dianggap unique key; deduplikasi pengiriman ulang memakai fingerprint workbook, nomor baris, actor, dan unique idempotency key pada `audit_events`. Sample Number tetap memakai allocator existing. Save Draft mempertahankan Draft; Save & Continue memvalidasi Preparation Type dan Converting Method, lalu mengaktifkan jalur existing tanpa membuat preparation saat import. Parser backend menolak header/file tidak valid, formula/link eksternal, input berbahaya, kode numerik yang berisiko kehilangan leading zero, pilihan/tanggal salah, dan kelebihan batas. Migration `2026_12_30_000001` hanya membuat `project_workflows.preparation_type` nullable; diterapkan pada `cots_testing` lalu `cots_development` dengan migrator setelah persetujuan dan gate testing lulus. Lima workflow existing development tetap terjaga. Tidak ada project nyata yang diimport saat implementasi. API dan pemetaan: `BULK_IMPORT_EXCEL.md`; hasil tes: `dokumentasi/testing/BULK_IMPORT_EXCEL_GATE_REPORT.md`.

## Converting Production gate dan FA Report Files (2026-12-30)

Converting by Production kini selalu menyediakan Order Tooling, Order Rubber, dan Request Material setelah Incoming Design. API menahan transisi ke Sample Progress sampai ketiganya selesai dan Drawing aktif tersedia di private storage. Project aktif dengan pilihan lama yang parsial dapat melengkapi cabang yang hilang tanpa menghapus atau menduplikasi riwayat; project yang sudah melewati tahap itu tidak dipindahkan balik. UI Incoming menampilkan ketiga persiapan sebagai wajib. Converting by Design dan Offset tetap mengikuti gate masing-masing.

Detail FA Report dan History & Archive hanya menampilkan file versi aktif serta jumlah aktif. Proses upload, add, replace, replace all, dan remove menulis aktivitas Process History dengan identitas file, checksum, versi, waktu, dan aktor. Versi dan file lama tetap privat dan dapat diakses melalui API sesuai izin; upload ulang konten identik memakai asset yang sudah terhubung agar tidak membuat salinan fisik. Tidak ada migration atau perubahan data legacy. Hasil pengujian: `dokumentasi/testing/CONVERTING_FA_ATTACHMENT_GATE_REPORT.md`.

## Drawing gate dan preparation (2026-12-29)

Incoming Design menerima project tanpa Drawing; status tabel menambah peringatan `No Drawing`. Backend memeriksa attachment Drawing aktif pada private storage sebelum Converting berpindah ke Sample Progress atau Offset ke Press / Printing. Hasil preparation tetap tersimpan bila Drawing belum ada. Upload Drawing lewat Incoming Design mengevaluasi ulang gate dalam transaksi yang sama, mengubah stage sekali saja, dan menulis history serta audit. Alert `Drawing Required` dapat dibuka kembali dari peringatan status; Upload Now membuka detail project berdasarkan ID dan menyorot tombol Edit. Next Preparation Offset ditampilkan hanya di Prepress. Tidak ada migration atau perubahan data browser legacy. Rincian pengujian: `dokumentasi/testing/DRAWING_PREPARATION_GATE_REPORT.md`.

## Pengelolaan password internal (2026-12-29)

Add User dan akun baru dari tooling import legacy memberi hash password awal `password123` dan menandai wajib ganti; login pertama dibatasi di backend sampai password diganti. Semua role dapat mengganti password sendiri lewat profil. Superadmin dapat reset password user dari User Management; reset mencabut remember token dan sesi lama melalui `session_version`. Audit tidak mencatat nilai password. Migration non-destruktif `2026_12_29_000001` dijalankan pada `cots_testing` lebih dulu, lalu `cots_development` dengan migrator terpisah. Pada development, 1 dari 2 akun tanpa hash valid diinisialisasi; akun lain tetap. Tidak ada perubahan project/attachment atau import browser nyata. Phase 11 belum dimulai.

## Phase 10 — tooling siap, import nyata menunggu persetujuan (2026-12-28)

Export manual read-only per browser/origin tersedia di `frontend/scripts/export-legacy-browser.js`; backup berisi localStorage bisnis, FA IndexedDB, dan snapshot Issue Log sesi bila tersedia. CLI `legacy:reconcile` melakukan dry run, validasi ID/kode/relasi/tanggal/status/binary/checksum, deteksi konflik backend, import transaksi per project, staging file privat, rekonsiliasi, dan retry idempotent. Akun demo tidak membawa password; user baru berstatus tanpa hash login. Drawing `blob:` dilaporkan hilang dan tidak menjadi file backend. Pengujian fixture hanya pada `cots_testing`; **tidak ada import browser nyata ke `cots_development`**. Tidak ada tabel/migration baru. Panduan: `PHASE10_MIGRATION_GUIDE.md`; hasil gate: `dokumentasi/testing/PHASE10_GATE_REPORT.md`. Phase 11–12 belum dimulai.

## Phase 8–9 — gate otomatis lulus (2026-12-28)

Phase 8 QC Check, FA Report, Ready to Submit, Sample Decision, revision, closing, cancellation, dan reactivation selesai. Project backend yang sudah di QC kini dapat melanjutkan lewat API; gate paralel FA/submission, optimistic lock, audit, dan history berada di backend. Phase 9 menambah lampiran FA dan sample privat, versi FA append-only, unduhan terotorisasi, checksum, validasi ukuran/tipe, staging, serta ekspor existing dari data API yang mengikuti filter dan seluruh baris tanpa batas halaman. Browser legacy tetap terpisah; tidak ada migrasi/penghapusan data. Migration `000016` dan `000017` telah `Ran` pada `cots_testing` lalu `cots_development` memakai migrator terpisah; runtime development DML-only. Total desain 29 tabel domain kini terbuat. Rincian: `API_PHASE8.md`, `API_PHASE9.md`, `dokumentasi/testing/PHASE8_9_FINAL_GATE_REPORT.md`.

## Phase 5–7 — selesai, gate otomatis lulus (2026-12-28)

Phase 5 Project/Incoming Design, Issue Log, drawing privat; Phase 6 Converting/MI/Sample Progress; dan Phase 7 Offset/SPK/Prepress/cabang Material-Tooling-Varnish/Press telah diaktifkan lewat API. Backend memakai transaksi, otorisasi action, optimistic lock, audit/history, dan satu display/workflow source pada `project_workflows`. Backend QC baca saja sampai Phase 8; project legacy browser tetap terpisah dan datanya tidak dimigrasi/dihapus. Migration hingga `000015` berstatus `Ran` di `cots_testing` dan `cots_development` melalui akun migrator terpisah. Dokumentasi endpoint: `API_PHASE5.md`, `API_PHASE6.md`, `API_PHASE7.md`; hasil gate: `dokumentasi/testing/PHASE5_7_FINAL_GATE_REPORT.md`. Browser QA menunggu pengguna; Phase 8 belum dimulai.

## Phase 6 — gate otomatis lulus (2026-12-28)

Converting by Design/Production, Tooling/Rubber, MI, dan Sample Progress telah terintegrasi via API dengan gate paralel, optimistic lock, audit/history, dan handoff QC baca saja. Tabel baru: `material_requests`, `sample_progress`; migration lulus di `cots_testing` sebelum `cots_development`. Tes dan endpoint: `dokumentasi/testing/PHASE6_GATE_REPORT.md`, `API_PHASE6.md`. Phase 7 Offset berjalan pada schema testing; belum diaktifkan pada development.

## Phase 5 — gate otomatis lulus (2026-12-28)

Project/Incoming Design, history, Issue Log, serta drawing privat telah terintegrasi lewat API dan provider frontend. Project backend memakai `lock_version`, transaksi, audit, validasi backend, dan display state dari `project_workflows`; data legacy browser tetap terpisah. Project backend yang mencapai QC hanya baca sampai Phase 8. Migration Phase 5 dijalankan pada `cots_testing` lalu `cots_development` dengan migrator terpisah. Tabel baru: `projects`, `project_main_data`, `project_workflows`, `project_preparation_selections`, `process_history`, `issues`, `issue_history`, `requirements`, `file_assets`.

Tes otomatis: backend 30/225, MySQL testing 6/72, frontend 168/168, TypeScript, ESLint, build lulus; pengujian browser manual menunggu pengguna. Endpoint diringkas pada `API_PHASE5.md`. Phase 6 berikutnya; Phase 7 setelah gate Phase 6. Laporan gate parsial lama disimpan sebagai riwayat.

## Status final terbaru — Phase 3 dan Phase 4 selesai (2026-12-27)

Phase 2 telah disetujui. Phase 3 selesai dengan Sanctum SPA session, CSRF, login/logout/current user, remember me, hashing, bootstrap Superadmin interaktif, aktivasi/reset password CLI, serta enforcement empat role di backend. Phase 4 selesai untuk User Management dan Board Type Management: migration/model/API/validasi/otorisasi/audit dan frontend terintegrasi. Akun runtime tetap DML-only; migrator terpisah. Migration audit yang sebelumnya gagal diperbaiki dan berhasil pada testing lalu development. Tabel domain yang dibuat bertahap: `users`, `board_types`, `audit_events`; tabel infrastruktur: `migrations`. Lima board type default source code disediakan lewat seeder; tidak ada data browser nyata yang diimpor/dihapus. Pengujian final ada pada `dokumentasi/testing/PHASE3_4_FINAL_TEST_REPORT.md`. Phase 5 belum dimulai.

## Status terbaru — Phase 4 dihentikan pada migration gate

Phase 2 disetujui. Phase 3 memiliki 9 tes backend (54 assertion), tes MySQL runtime (9 assertion), dan regresi frontend sebelumnya lulus; enforcement izin backend ditambahkan melalui Gate untuk empat role. Phase 4 dimulai, tetapi migration `audit_events` gagal di development dan testing karena `actor_user_id` memakai kolasi `utf8mb4_unicode_ci` sementara `users.id` memakai `utf8mb4_bin` (MySQL 3780). Tabel `audit_events` parsial dipastikan kosong lalu dibersihkan pada kedua schema. File migration diperbaiki untuk percobaan berikutnya, tetapi **tidak dijalankan ulang**. Tabel `board_types` sudah terbuat pada kedua schema. Endpoint Phase 4 yang masih bergantung pada audit tidak didaftarkan; frontend master data belum diintegrasikan. Sesuai instruksi pengguna, Phase 4 dihentikan dan Phase 5 tidak dimulai.

## Keputusan terbaru — Phase 2

Phase 2 selesai dan disetujui pengguna pada 2026-12-27, termasuk desain final 29 tabel domain dan seluruh keputusan desain terdokumentasi. Implementasi Phase 3 diizinkan; Phase 4 diizinkan setelah seluruh verification gate Phase 3 berhasil. Phase 5 tetap memerlukan persetujuan baru.

## Implementasi berjalan — Phase 3 parsial

Migration `users` dijalankan pada dua schema COTS Laragon melalui akun migrator terpisah. Akun runtime development/testing DML-only dan penolakan DDL diverifikasi. Model user, endpoint autentikasi, bootstrap Superadmin interaktif, peta role awal, serta frontend login session berbasis API ditambahkan. Tes backend dan regresi frontend lulus sesuai `dokumentasi/testing/PHASE3_PARTIAL_TEST_REPORT.md`. Gate Phase 3 belum lulus karena enforcement permission per API bisnis dan pengujian integrasi session/CSRF MySQL belum lengkap. Phase 4 belum dimulai.

## Status terbaru — Phase 2 penyempurnaan review, tetap dokumentasi

Pengguna menyetujui **prinsip 29 tabel domain** dan menetapkan MySQL 8.4 LTS sebagai target development serta target sementara production; Laragon 8.4.3 tetap dipakai lokal. Timezone bisnis `Asia/Jakarta`, timestamp UTC, date-only tanpa konversi, empat role existing, deactivation akun, retensi actor/ID/kode/history/file, perilaku browser notification read/MANF Join 1, dan strategi drawing lama telah dibekukan sebagai keputusan desain. Parity Ubuntu adalah gate sebelum deployment, bukan blocker implementasi lokal.

PRD dan empat dokumen `dokumentasi/database/` disempurnakan tanpa menambah tabel domain: `project_workflows` menjadi satu-satunya row stage/current/display; model auth string ID dan `password_hash` serta `remember_token` direncanakan untuk Phase 3; tabel `migrations` dipisah sebagai **1 tabel infrastruktur saat migration pertama**, sedangkan tabel session/cache/job/token tidak diperlukan dengan konfigurasi saat ini. File memakai staging, verifikasi checksum, promosi immutable sebelum commit metadata, dan cleanup orphan konservatif. Audit memisahkan correlation ID nonunique dari idempotency key unik hanya pada satu anchor event. Rencana migration/testing mensyaratkan akun migrator development/testing terpisah dan akun runtime DML-only. **Belum ada migration, model, perubahan GRANT, SQL schema, controller, service, atau integrasi frontend yang dibuat/dijalankan.** Menunggu persetujuan eksplisit sebelum implementasi berikutnya atau Phase 3.

## Riwayat — rancangan awal Phase 2 sebelum keputusan review

Pengguna telah menyetujui Phase 1 dan penggunaan Laragon. Pekerjaan pemulihan XAMPP dihentikan; dua tabel `dbpraktikum8` tidak perlu dipulihkan lebih lanjut menurut keputusan pengguna, dan seluruh cold backup/dump tetap disimpan. Phase 2 menghasilkan rancangan awal 29 tabel, data dictionary, ERD, dan rencana migration di `dokumentasi/database/`. Saat catatan ini dibuat, engine/versi Ubuntu belum diputuskan; keputusan terbaru MySQL 8.4 LTS dan status review ada pada bagian paling atas. Tidak ada domain migration, model, controller, service, API bisnis, perubahan frontend, atau SQL schema yang dibuat/dijalankan.

## Riwayat — Phase 1 selesai untuk review pada Laragon

Tahap penyelamatan database lama menghasilkan 19 dump SQL lengkap (392 tabel, 13.941 record terverifikasi jumlahnya) dari salinan cold backup. Dua tabel `dbpraktikum8` gagal dibaca dan tetap memerlukan pemulihan terpisah; lihat `LEGACY_DATABASE_RECOVERY.md`. Instance uji telah shutdown normal; database XAMPP aktif dan backup asli tidak diubah.

Development COTS kini memakai Laragon PHP 8.3.38 dan MySQL 8.4.3. Dua schema serta akun COTS dengan grant terbatas telah dibuat di datadir Laragon, tanpa import database lama. `.env` development/testing dan file contoh memakai driver MySQL. Koneksi Laravel kedua akun, Composer platform requirements, enam tes backend, route API v1, health, dan CORS lulus. Lihat `ENVIRONMENT_READINESS.md` dan `PHASE1_IMPLEMENTATION_REPORT.md`. Phase 2 belum dimulai; menunggu persetujuan.

Bagian berikut adalah riwayat sebelum migrasi environment COTS ke Laragon.

## Status terbaru — Phase 1

Fondasi Laravel 12.78.0, Sanctum 4.5.0, route `api/v1`, health check, CORS, respons/error API, dan tes backend telah diimplementasikan. Setelah backup dan repair `mysql.global_priv` yang disetujui, schema kosong `cots_development`/`cots_testing` dan akun `cots_app`/`cots_test` dibuat. **Phase 1 masih terblokir:** GRANT gagal karena index `mysql.db` corrupt; koneksi Laravel development/testing gagal 1044. Tes backend 6/6 dan Composer platform requirements lulus. Tidak ada migration COTS. Lihat `PHASE1_IMPLEMENTATION_REPORT.md`. Phase 2 belum dimulai.

Tanggal 2026-12-27, branch `feature/backend-laravel`, HEAD `3475fb8bceb2155ec9a41e6a7e1d3f9af6eccf4c`.

| Phase PRD | Status | Bukti |
|---|---|---|
| 0 — Audit and Planning | Selesai untuk review | `EXISTING_SYSTEM_AUDIT.md`, `BUSINESS_RULE_MAPPING.md`, `ROLE_PERMISSION_MATRIX.md`, `WORKFLOW_TRANSITION_MATRIX.md`, `STORAGE_MAPPING.md`, `FRONTEND_BACKEND_MAPPING.md`, `ENTITY_INVENTORY.md`, `RISK_ASSESSMENT.md`, `IMPLEMENTATION_PLAN.md`, `dokumentasi/testing/BASELINE_TEST_REPORT.md` |
| 1 — Laravel Foundation | Berjalan, terblokir pada GRANT dan koneksi database | Fondasi Laravel/API/Sanctum/testing selesai; dua schema/akun COTS ada; index `mysql.db` corrupt. |
| 2–12 | Belum dimulai | Menunggu selesainya gate Phase 1 dan persetujuan setiap fase. |

Tidak ada commit, push, migration, database, API, atau dependency backend dari pekerjaan Phase 0.

## Pembaruan environment 2026-12-27

- Stack development diputuskan: PHP 8.2.12, Composer 2.9.5, dan MariaDB 10.4.32 existing dari XAMPP; Laravel 12; Next.js existing. Target deployment Ubuntu. PRD technology stack diperbarui.
- Persyaratan versi PHP/extensions, Composer, Laravel 12, Sanctum, dan MariaDB cocok secara spesifikasi. Saat audit awal server MariaDB belum berjalan; hasil verifikasi setelah pengguna menyalakannya dicatat di bawah. Pada saat audit ini Phase 1 belum dimulai.
- Pemeriksaan port awal tidak menampilkan listener 3000/8000; pemeriksaan akhir menggunakan `netstat` dicatat di bawah. Kesiapan dan risiko EOL dicatat dalam `ENVIRONMENT_READINESS.md` dan `UPGRADE_PLAN.md`.
- Server database kemudian diverifikasi secara read-only. Persetujuan eksplisit pengguna untuk Phase 1 diberikan setelah pemeriksaan ini; tidak ada perubahan konfigurasi XAMPP.

## Verifikasi koneksi MariaDB setelah XAMPP dinyalakan

- Proses server XAMPP `mysqld.exe` berjalan; `netstat` menunjukkan port 3306 aktif dan TCP `127.0.0.1:3306` dapat dihubungi. Query read-only `SELECT VERSION(), @@port, @@version_comment` melalui `mysql.exe --no-defaults` mengembalikan MariaDB 10.4.32 pada port 3306.
- Pemeriksaan akhir `netstat` menemukan port 3000 ditempati Node PID 17600; port 8000 kosong. Kesesuaian versi Laravel 12/MariaDB 10.4 tetap berdasarkan dokumentasi resmi; dependency Laravel belum dipasang.
- Gate koneksi server development selesai pada audit awal, tetapi koneksi **akun aplikasi** belum dapat dibuat akibat kerusakan index privilege internal yang ditemukan saat Phase 1. Risiko root lokal tanpa argumen password, listener `0.0.0.0`, serta EOL dicatat di `ENVIRONMENT_READINESS.md`.
