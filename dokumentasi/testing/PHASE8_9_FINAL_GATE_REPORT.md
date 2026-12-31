# Gate otomatis Phase 8–9 (2026-12-28)

- Laragon MySQL 8.4.3: schema `cots_testing` dan `cots_development`, datadir Laragon, migrator masing-masing DDL, runtime `cots_test`/`cots_app` tanpa DDL diverifikasi. Migration `000016` lalu `000017` dijalankan di testing sebelum development; keduanya `Ran` pada kedua schema. Tidak ada `migrate:fresh` development.
- Backend SQLite: 48 tes, 367 assertion lulus. MySQL integration testing: 11 tes, 150 assertion lulus setelah penambahan alur end-to-end Incoming Design → Converting → QC → FA → Closing; seluruh test runtime memakai `cots_testing` dan transaksi rollback.
- Frontend regression: 169 tes lulus; TypeScript, ESLint, dan build lulus. Tidak ada browser automation.
- Gate memeriksa paralel FA/submission, Pending/Returned/Not return, reactivation update-only, QC/sample revision, cancellation, authorization, optimistic lock, riwayat, versi dan file FA lama setelah replace all, batas ukuran/tipe, private download, sample file arsip, FK pointer, serta ekspor berfilter tanpa batas halaman.
- QA browser manual oleh pengguna masih diperlukan, khususnya project yang sudah berada di QC dan penyimpanan file setelah refresh. Phase 10 belum dimulai.
