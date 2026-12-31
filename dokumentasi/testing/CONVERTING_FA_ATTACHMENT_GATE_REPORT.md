# Converting Production dan FA attachment gate — 2026-12-30

## Task A

- API langsung dengan `preparationOrders=[]` dan `materialRequested=false` menghasilkan tiga cabang wajib. Material, Tooling, dan Rubber yang kosong/parsial tidak melepas gate; Remark kosong diterima. Urutan completion berbeda dan Drawing yang belum tersedia diuji. Upload Drawing mengevaluasi ulang gate tanpa menghilangkan preparation.
- Project aktif dengan pilihan lama parsial dapat melengkapi cabang yang hilang tanpa duplikasi; Design dan Offset tetap pada gate masing-masing. History Incoming mencatat ketiga cabang efektif.

## Task B

- Detail FA dan History & Archive memakai hanya file versi aktif dan menghitung jumlah aktif. Versi historis, metadata, checksum, file privat, endpoint unduhan dan audit tetap disimpan.
- Tes attachment meliputi upload awal, add, replace dengan nama sama namun checksum berbeda, metadata-only, remove, Replace All, upload ulang konten identik tanpa asset baru, serta akses file versi lama. Aktivitas file hanya tercatat saat attachment berubah.

## Verifikasi

- Backend SQLite: 62 tes, 533 assertion lulus. MySQL integration: 21 tes, 325 assertion lulus pada `cots_testing`; akun `cots_test@127.0.0.1` tanpa DDL, datadir Laragon. Tes memakai fixture dan rollback.
- Frontend: 179 tes lulus. TypeScript `tsc --noEmit`, ESLint, production build lulus. Browser automation tidak dijalankan.
- Tidak ada migration, penghapusan data, commit, atau import browser legacy.
