# Phase 4 migration gate — berhenti

> Status terbaru: blocker telah diselesaikan. Migration `audit_events` berhasil pada testing kemudian development setelah kolom FK dan PK disamakan sebagai `VARCHAR(128)`, charset `utf8mb4`, collation `utf8mb4_bin`. Rincian di bawah adalah riwayat kegagalan sebelum perbaikan.

Laragon MySQL 8.4.3 menolak FK `audit_events.actor_user_id` → `users.id` dengan error 3780 karena kolasi berbeda (`utf8mb4_unicode_ci` vs `utf8mb4_bin`). Kegagalan terjadi pada `cots_development` dan `cots_testing`. Karena DDL MySQL tidak atomik, tabel `audit_events` parsial sempat ada; keduanya diverifikasi kosong, migration belum tercatat, kemudian dihapus memakai akun migrator masing-masing. Migration source diperbaiki agar kolasi sama, tetapi tidak dijalankan ulang setelah gate gagal.

Keadaan schema pada akhir sesi: `users`, `board_types` (domain) dan `migrations` (infrastruktur) pada development/testing. `audit_events` tidak ada. Route Phase 4 tidak aktif. Tidak ada data browser yang diimpor atau dihapus.

Pengujian setelah cleanup: backend SQLite 9 tes/54 assertion lulus; MySQL integration 1 tes/9 assertion lulus. Sebelumnya frontend 168 tes, TypeScript, ESLint, dan build lulus; tidak ada perubahan frontend tambahan setelah pengujian tersebut. Tidak ada browser automation.
