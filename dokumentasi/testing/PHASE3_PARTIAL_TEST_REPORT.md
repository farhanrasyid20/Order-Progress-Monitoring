# Hasil pengujian Phase 3 parsial — 2026-12-27

- Laragon MySQL 8.4.3, datadir `C:\laragon\data\mysql-8.4\`, schema `cots_development` dan `cots_testing` diverifikasi melalui bootstrap Laravel untuk migrator dan runtime.
- Runtime `cots_app` dan `cots_test` terbukti ditolak saat mencoba DDL (MySQL 1142). Migrator terpisah memiliki grant DDL hanya pada schema masing-masing.
- Migration `users` berhasil pada development dan testing. Tabel infrastruktur `migrations` juga dibuat.
- Backend SQLite: 8 tes, 26 assertion lulus. Tes baru mencakup login session, current user, logout guard web, akun inactive dan akun tanpa hash.
- Frontend: 168 tes lulus; TypeScript, ESLint, dan build lulus. Tidak ada browser automation.

Gate Phase 3 **belum lulus**: authorization per API bisnis, verifikasi CSRF/cookie pada MySQL integration test dan regresi autentikasi end to end belum selesai. Phase 4 tidak dimulai sesuai syarat pengguna.
