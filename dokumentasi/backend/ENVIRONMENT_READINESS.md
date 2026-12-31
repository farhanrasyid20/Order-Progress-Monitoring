# Environment readiness — revisi 2026-12-27

## Status terbaru — Laragon untuk COTS

Keputusan terbaru pengguna: development COTS memakai Laragon 8.11.0, PHP 8.3.38, MySQL 8.4.3 pada `127.0.0.1:3306`, Composer 2.9.5, Laravel 12.78.0, dan Sanctum 4.5.0. Query MySQL menunjukkan `@@datadir=C:\laragon\data\mysql-8.4\`, terpisah dari XAMPP. Ekspor database project lama dan dua tabel yang gagal diselamatkan dicatat di `LEGACY_DATABASE_RECOVERY.md`. Tidak ada dump lama yang diimpor ke Laragon.

Extension PHP Laravel dan `pdo_mysql` tersedia; `composer validate --strict --no-check-publish` serta `composer check-platform-reqs` lulus menggunakan `C:\laragon\bin\php\php-8.3.38-Win32-vs16-x64\php.exe` dan Composer PHAR existing. Dua schema COTS kosong dibuat. `cots_app@127.0.0.1` hanya mendapat SELECT/INSERT/UPDATE/DELETE pada `cots_development.*`; `cots_test@127.0.0.1` mendapat hak DML dan DDL terbatas pada `cots_testing.*`. Password acak 256-bit berbeda disimpan hanya di `.env` dan `.env.testing` yang diabaikan Git. Bootstrap Laravel mengonfirmasi kedua koneksi memakai MySQL 8.4.3 dan datadir Laragon. Enam tes backend (18 assertion), health API 200, dan CORS preflight 204 lulus. Port 3000 tetap ditempati frontend existing; port 8000 kosong setelah server verifikasi dihentikan. Phase 1 siap ditinjau; Phase 2 belum dimulai. Engine/versi database Ubuntu tetap perlu dipastikan sebelum finalisasi desain database.

Bagian di bawah adalah catatan historis saat COTS masih direncanakan memakai XAMPP dan tidak menggambarkan konfigurasi aktif.

## Pembaruan saat Phase 1

Laravel Framework 12.78.0 dan Sanctum 4.5.0 terpasang; `composer validate`, `composer check-platform-reqs`, dan 6 tes backend lulus dengan PHP XAMPP 8.2.12. Backend berjalan di port 8000 saat verifikasi terakhir dan health API mengembalikan HTTP 200. Setelah backup dan repair `mysql.global_priv` yang disetujui, dua schema kosong dan dua akun khusus COTS dibuat. **Koneksi aplikasi belum siap:** GRANT diblokir oleh `SQLSTATE 1034` pada index tabel sistem `mysql.db`; Laravel development dan testing sama-sama mendapat kode 1044. Tidak ada repair tambahan sesuai instruksi pengguna. Rincian ada di `PHASE1_IMPLEMENTATION_REPORT.md`.

## Catatan audit sebelum Phase 1

Keputusan pengguna: development menggunakan PHP 8.2, Composer, dan MariaDB existing dari XAMPP; Laravel 12 dan Next.js existing; target deployment Ubuntu. Tidak ada instalasi Laravel/database, perubahan XAMPP, atau koneksi ke database project lain pada pemeriksaan ini.

| Komponen | Hasil read-only | Status |
|---|---|---|
| PHP CLI | `C:/xampp/php/php.exe` versi 8.2.12; `php --ini` memuat `C:/xampp/php/php.ini`. Laravel 12 mensyaratkan PHP >=8.2. | Kompatibel secara versi, tetapi patch lama dan PHP 8.2 berakhir dukungan keamanan 2026-12-31. |
| PHP extensions | `ctype`, `curl`, `dom`, `fileinfo`, `filter`, `hash`, `mbstring`, `openssl`, `pcre`, `PDO`, `session`, `tokenizer`, `xml`, `pdo_mysql`, `zip` terdeteksi. `PDO Driver for MySQL => enabled`. | Persyaratan framework dan driver MariaDB tersedia. |
| Composer | `composer` existing 2.9.5 berjalan dengan PHP XAMPP 8.2.12. | Kompatibel pada level tool; `composer check-platform-reqs` baru dapat dijalankan setelah dependency backend ada. |
| Laravel 12 | Belum dipasang. Release notes mendukung PHP 8.2; security fixes sampai 2027-02-24. | Kompatibilitas spesifikasi terverifikasi; instalasi/runtime project belum terverifikasi. |
| Laravel Sanctum | Belum dipasang. Sanctum 4.x menyatakan PHP ^8.2 dan komponen Illuminate ^12.0. | Kompatibilitas metadata terverifikasi; SPA auth belum diuji. |
| MariaDB binary | `C:/xampp/mysql/bin/mysql.exe` dan `mysqld.exe` melaporkan 10.4.32. Laravel 12 mendukung MariaDB 10.3+. | Kompatibel secara versi, tetapi 10.4 melewati akhir dukungan pada 2024-06-18. |
| MariaDB server/koneksi | Setelah pengguna menyalakan XAMPP, `mysqld.exe` PID 27688 berjalan. `netstat` menunjukkan `0.0.0.0:3306 LISTENING`; `Test-NetConnection 127.0.0.1:3306` berhasil. Query TCP read-only dengan `mysql.exe --no-defaults --protocol=tcp -h 127.0.0.1 -P 3306 -u root` mengembalikan `10.4.32-MariaDB`, `@@port=3306`, dan `mariadb.org binary distribution`. Tidak ada schema atau data project yang dibaca. | **Server dan koneksi TCP terverifikasi.** Login root lokal berhasil tanpa argumen password; jangan gunakan root untuk koneksi aplikasi dan periksa pembatasan akses sebelum data COTS nyata. |
| Frontend/backend ports | `netstat -ano -p TCP` pada pemeriksaan akhir menunjukkan `0.0.0.0:3000 LISTENING` oleh proses Node PID 17600; `8000` tanpa listener. Identitas project pada proses Node belum diverifikasi. | Port backend 8000 tersedia. Port frontend 3000 sudah digunakan; pastikan proses itu frontend COTS atau selesaikan benturan sebelum menjalankan frontend COTS. Proses tidak dihentikan. |
| Frontend | Node 24.13.1, npm 11.8.0, Next 16.3.6, React 19.2.8. Baseline Phase 0: 168 test, TypeScript, ESLint, build, 28 URL lulus. | Existing frontend siap; belum ada integrasi API. |
| Ubuntu deployment | Target OS diputuskan; host, PHP, database, ekstensi, web server, filesystem, dan origin belum tersedia untuk pemeriksaan. | Belum terverifikasi. Jangan gunakan MariaDB 10.4 atau PHP 8.2.12 sebagai asumsi produksi. |

## Gate dan batas kesimpulan

- Stack **kompatibel secara spesifikasi** dan koneksi TCP MariaDB development **terverifikasi**. Foundation Phase 1 dapat dimulai setelah persetujuan eksplisit pengguna, dengan batas: dependency backend belum terinstal dan target Ubuntu belum dapat diuji.
- Keamanan runtime lokal perlu tindakan terpisah: PHP 8.2.12 tertinggal dari patch keamanan seri 8.2 dan cabang 8.2 berakhir dukungan pada 2026-12-31. MariaDB 10.4 sudah EOL. Pengguna melarang perubahan XAMPP, sehingga temuan ini tidak diselesaikan dengan mengubahnya diam-diam.
- Sebelum Phase 1: minta persetujuan eksplisit. Saat konfigurasi koneksi aplikasi nanti, jangan memakai root lokal tanpa password; rencanakan akun database COTS dengan hak terbatas tanpa mengubah database project lain. `netstat` menunjukkan MariaDB mendengarkan di semua alamat IPv4 (`0.0.0.0`), sehingga verifikasi firewall/akses jaringan diperlukan sebelum menyimpan data COTS nyata. Port frontend 3000 sudah ditempati proses Node yang belum diidentifikasi sebagai COTS; jangan menghentikannya tanpa mengetahui pemiliknya. Jangan membuat database COTS atau menjalankan migration sampai fase yang disetujui.
- Sebelum deployment Ubuntu: verifikasi versi runtime yang masih didukung, `composer check-platform-reqs`, `pdo_mysql`, permission storage/cache, path dan case sensitivity, zona waktu, origin/CORS/CSRF Sanctum, serta migration dan test terhadap engine production yang disetujui.

## Windows development → Ubuntu deployment

| Area | Evaluasi / tindakan verifikasi nanti |
|---|---|
| PHP dan Composer | Gunakan `composer.lock` yang sama dan jalankan `composer check-platform-reqs` pada Ubuntu dengan PHP yang masih didukung. Extension Windows yang terdeteksi tidak membuktikan extension Ubuntu tersedia. |
| Database | MariaDB 10.4 dev sudah EOL. Engine/versi production belum dipilih dan harus dikonfirmasi **sebelum finalisasi database design Phase 2**. Uji migration, FK, index, kolasi, case sensitivity, dan query terhadap server Ubuntu yang sesungguhnya sebelum menerima desain database. |
| Path dan nama file | Hindari asumsi drive letter `C:`, backslash, atau nama file dengan kapitalisasi tidak konsisten. Ubuntu filesystem umumnya case-sensitive; uji upload/download dan storage path secara nyata. |
| Permission dan proses | Pastikan proses web Ubuntu dapat menulis `storage/` serta `bootstrap/cache/`; tentukan service, scheduler, dan queue worker jika dipakai pada fase berikutnya. Dev `artisan serve` bukan konfigurasi production. |
| Waktu dan encoding | Tetapkan timezone penyimpanan/tampilan dan uji date-only, timestamp, serta export rentang tanggal. Jaga UTF-8 dan aturan kolasi yang disepakati. |
| Sanctum | Dev direncanakan `localhost:3000`/`localhost:8000`; production memerlukan HTTPS, domain/cookie, CORS credentials, dan CSRF yang cocok dengan origin sebenarnya. Belum ada domain production untuk diuji. |

Perbedaan OS tidak menghalangi fondasi Laravel 12 secara umum, tetapi parity runtime dan database production **belum terbukti** tanpa environment Ubuntu dan dependency yang terpasang.

## Referensi versi dan dukungan

- Laravel 12 release/support: https://laravel.com/docs/12.x/releases
- Laravel 12 PHP extensions: https://laravel.com/docs/12.x/deployment
- Laravel 12 database support: https://laravel.com/docs/12.x/database
- Sanctum: https://packagist.org/packages/laravel/sanctum
- PHP lifecycle: https://www.php.net/supported-versions.php
- MariaDB lifecycle: https://mariadb.org/about/
