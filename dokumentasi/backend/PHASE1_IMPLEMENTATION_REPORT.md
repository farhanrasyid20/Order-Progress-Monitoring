# Phase 1 — Laravel Foundation: implementation report

## Finalisasi pada Laragon — 2026-12-27

**Status review:** pengguna menyetujui hasil Phase 1 dan Laragon sebagai environment development COTS. Phase 1 ditutup; Phase 2 hanya menghasilkan desain dan dokumentasi, belum migration. Dua tabel `dbpraktikum8` dinyatakan tidak perlu dipulihkan lebih lanjut oleh pengguna, sementara seluruh backup dan dump dipertahankan.

Phase 1 selesai untuk review menggunakan PHP Laragon 8.3.38, MySQL Laragon 8.4.3, Composer 2.9.5, Laravel 12.78.0, dan Sanctum 4.5.0. Fondasi source yang sudah ada dipertahankan. MySQL Laragon pada port 3306 memiliki datadir `C:\laragon\data\mysql-8.4\`, bukan XAMPP. Schema `cots_development` dan `cots_testing` kosong; akun `cots_app` dan `cots_test` hanya memiliki hak pada schema masing-masing. Password berbeda dan tidak dicatat dalam repository. Koneksi bootstrap Laravel development dan testing mengembalikan masing-masing schema, akun, versi MySQL 8.4.3, dan datadir Laragon yang tepat.

`composer validate --strict --no-check-publish` dan `composer check-platform-reqs` lulus dengan PHP Laragon; `artisan test --compact` lulus 6 tes/18 assertion (SQLite memory sesuai testing foundation), `route:list` menunjukkan `api/v1/health` dan `sanctum/csrf-cookie`, HTTP health 200, serta CORS preflight dari `localhost:3000` 204. Server verifikasi port 8000 telah dihentikan. Tidak ada migration domain, fitur bisnis, atau import database lama. Phase 2 belum dimulai.

Penyelamatan database project lama dilakukan terpisah dari COTS dan belum sepenuhnya tuntas: 19 dump lengkap dengan 392 tabel/13.941 record; dua tabel `dbpraktikum8` gagal dibaca. Lihat `LEGACY_DATABASE_RECOVERY.md`. Catatan XAMPP dan blocker 1044 di bawah merupakan riwayat sebelum keputusan Laragon, bukan status COTS saat ini.

Tanggal: 2026-12-27. Branch `feature/backend-laravel`, HEAD awal dan saat ini `3475fb8bceb2155ec9a41e6a7e1d3f9af6eccf4c`. Status: **belum memenuhi gate koneksi database**. Phase 2 belum dimulai.

## Fondasi yang tersedia

Laravel Framework 12.78.0, Sanctum 4.5.0, PHP XAMPP 8.2.12, MariaDB XAMPP 10.4.32 pada port 3306. Backend berada di folder `backend/` existing dan PRD tidak ditimpa. Fondasi menyediakan `/api/v1/health`, respons/error JSON, CORS `localhost:3000`, middleware Sanctum stateful, CSRF cookie route, konfigurasi contoh, serta tes backend. Struktur dijelaskan dalam `BACKEND_ARCHITECTURE.md`.

Tidak ada endpoint bisnis, perubahan frontend, migration domain, tabel domain, data bisnis, atau integrasi login yang dibuat. Tiga migration bawaan skeleton Laravel dihapus sebelum dijalankan. Script Composer auto-migrate juga dihapus.

## Provisioning setelah repair `mysql.global_priv` yang disetujui

Backup dingin seluruh datadir dan `my.ini` telah terverifikasi oleh 1.033 hash file dan tersimpan di `C:\Users\User\Documents\COTS-MariaDB-Backups\mariadb-10.4.32-pre-repair-20261227094257`. Satu `REPAIR TABLE mysql.global_priv QUICK` sebelumnya berhasil dan `CHECK TABLE` mengembalikan OK. Pengguna menyetujui kelanjutan Phase 1 tanpa repair MariaDB tambahan.

Pemeriksaan awal menemukan `cots_development`, `cots_testing`, `cots_app`, dan `cots_test` belum ada. Proses ini membuat dua schema kosong serta dua akun yang hanya terikat pada `127.0.0.1`. Password masing-masing dihasilkan dari 32 byte acak kriptografis, berbeda satu sama lain, lalu disimpan hanya pada `backend/.env` dan `backend/.env.testing` yang diabaikan Git. File contoh `.env.testing.example` tidak berisi password.

**Blocker baru:** GRANT pertama gagal saat tabel sistem Aria `mysql.db` melaporkan `SQLSTATE[HY000] 1034: Index for table 'db' is corrupt`. Proses berhenti pada tahap grant. Tidak ada GRANT kedua, repair tambahan, restore, atau upaya bypass. Percobaan koneksi Laravel menunjukkan konfigurasi development `cots_development/cots_app` dan testing `cots_testing/cots_test` terbaca benar, namun keduanya ditolak server dengan kode **1044**. Kedua schema masih berisi **0 tabel**. Privilege schema belum dapat dinyatakan terpasang.

Akun runtime yang direncanakan hanya memerlukan `SELECT, INSERT, UPDATE, DELETE` pada `cots_development.*`. Akun testing direncanakan menerima DML dan DDL terbatas pada `cots_testing.*` untuk pengujian migration fase mendatang. Grant tersebut belum berhasil; tidak ada hak global diberikan. Akses root dipakai hanya untuk administrasi provisioning, tidak untuk konfigurasi aplikasi.

## Verifikasi

| Pemeriksaan | Hasil |
|---|---|
| `composer validate --strict --no-check-publish` | Lulus |
| `composer check-platform-reqs` | Lulus pada PHP 8.2.12 dan dependency terpasang |
| `php artisan test --compact` | 6 lulus, 18 assertion; PHPUnit tetap menggunakan SQLite memory dan tidak menyentuh MariaDB |
| `artisan route:list` | Hanya health API v1 dan CSRF cookie Sanctum untuk scope API awal |
| HTTP live setelah konfigurasi `.env` | Health 200; CORS preflight 204 dari `localhost:3000`; server verifikasi port 8000 dihentikan kembali |
| Laravel development DB | Gagal 1044, grant belum ada |
| Laravel testing DB | Gagal 1044, grant belum ada |
| Frontend baseline Phase 1 sebelumnya | TypeScript, ESLint, 168/168 tes, production build dan 28 route lulus; source frontend tetap tidak berubah |
| Git ignore | `.env`, `.env.testing`, `vendor`, dan log tidak masuk Git |

Bukti pembandingan frontend/backend ada di `../testing/PHASE1_VERIFICATION.md`. Tidak ada browser automation atau manual UI acceptance test; authentication, domain schema, attachment, dan business workflow termasuk fase berikutnya menurut PRD.

## Gate berikutnya dan risiko

Jangan memulai Phase 2 atau mencoba grant global. Perbaikan `mysql.db` memerlukan diagnosis, backup baru terhadap kondisi instance saat ini, dan persetujuan eksplisit terpisah karena instruksi saat ini melarang repair tambahan. Kerusakan tabel privilege sistem dapat memengaruhi project XAMPP lain; tidak ada database project lain yang diubah oleh provisioning COTS. PHP 8.2.12 dan MariaDB 10.4.32 tetap memiliki risiko usia dukungan; engine/versi database Ubuntu harus diputuskan sebelum desain database Phase 2 difinalisasi.

Tidak ada commit, push, merge, reset, perubahan stash, atau perubahan PRD.
