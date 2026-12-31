# Phase 3–4 final test report — 2026-12-27

- Migration audit: testing lebih dahulu, lalu development; keduanya lulus. `users.id`, `audit_events.actor_user_id`, dan `audit_events.project_id` cocok pada `varchar(128) / utf8mb4 / utf8mb4_bin`. FK actor terpasang. Standar untuk seluruh ID/FK berikutnya dicatat di database migration plan; FK `project_id` audit menunggu tabel `projects` pada phase yang disetujui kelak.
- Laragon MySQL 8.4.3: dua schema masing-masing berisi `users`, `board_types`, `audit_events`, `migrations`; data akhir masing-masing 0 user, 5 board type default, 0 audit event. Akun probe dibersihkan. Runtime development/testing hanya DML; DDL ditolak. Tidak ada data browser yang diimpor atau dihapus.
- HTTP nyata pada server testing, tanpa browser automation: POST login tanpa CSRF 419; dengan CSRF 200; current user 200; remember token terisi; logout dengan CSRF baru 200; current user setelah logout 401; Designer login 200 dan GET Users 403.
- Backend SQLite: 12 tes, 81 assertion lulus. MySQL integration: 2 tes, 15 assertion lulus. Frontend regression: 168 tes lulus. TypeScript, ESLint, dan production build lulus.
- Pengujian browser manual oleh pemilik masih diperlukan untuk interaksi UI, cookie pada origin nyata, filter/status, dan modal. Phase 5 belum dimulai.
