# COTS backend — Phase 1 foundation

Backend memakai Laravel 12, PHP 8.2 CLI XAMPP, dan Sanctum 4. Frontend Next.js tetap berada di `../frontend` dan belum terintegrasi ke API.

## Menjalankan lokal

1. Dari `backend/`, jalankan `composer install` dengan Composer existing yang memakai PHP XAMPP.
2. Salin `.env.example` ke `.env`, jalankan `C:\xampp\php\php.exe artisan key:generate`, lalu isi `DB_PASSWORD` lokal dari akun COTS yang dibuat administrator. Jangan commit `.env`.
3. Jalankan `C:\xampp\php\php.exe artisan serve --host=localhost --port=8000`.
4. Cek `GET http://localhost:8000/api/v1/health`. Respons: `{"data":{"status":"ok"}}`.
5. Jalankan `composer check-platform-reqs` dan `C:\xampp\php\php.exe artisan test`.

Database development: MariaDB XAMPP pada `127.0.0.1:3306`, schema `cots_development`, akun `cots_app`. Schema testing terpisah `cots_testing` dan akun `cots_test` disiapkan melalui `.env.testing` lokal; contohnya ada di `.env.testing.example`. **Kedua koneksi saat ini gagal 1044** karena GRANT diblokir kerusakan index `mysql.db`. Status dan gate ada di `../dokumentasi/backend/PHASE1_IMPLEMENTATION_REPORT.md`. Jangan menjalankan migration sampai desain Phase 2 disetujui. Tes backend saat ini memakai SQLite memory, bukan schema MariaDB testing.

## Struktur dan batas fase

- `bootstrap/app.php`: routing API `api/v1`, Sanctum stateful middleware, format error API.
- `routes/api.php`: health check saja. Tidak ada endpoint bisnis atau autentikasi.
- `app/Support/ApiResponse.php`: format respons JSON fondasi.
- `config/cors.php`: origin frontend dari `FRONTEND_URL`, cookie/CSRF Sanctum.
- `tests/Feature/FoundationApiTest.php`: health, error sanitization, CORS, endpoint CSRF.
- `database/migrations/`: kosong. Desain tabel domain dan migration menunggu Phase 2.

API dan keputusan deployment didokumentasikan di `../dokumentasi/backend/BACKEND_ARCHITECTURE.md`.
