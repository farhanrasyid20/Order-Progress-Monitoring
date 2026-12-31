# Drawing dan preparation gate — 2026-12-29

- Audit source: Drawing optional pada Add Project, tersedia lewat Edit Incoming; pemilihan Offset berada di Prepress. Kekurangan yang diperbaiki: backend menerima link/status Drawing sebagai indikasi cukup untuk jalur menuju Sample/Press, beberapa jalur transisi tidak memeriksa file privat, dan tidak ada evaluasi ulang setelah upload.
- Perbaikan: attachment aktif diperiksa terhadap metadata, disk privat, keberadaan file, dan ukuran; gate Converting/Offset berada di service backend. Upload melalui API menulis attachment, workflow transition, history, audit, dan lock version dalam transaksi. Frontend menampilkan `No Drawing`, alert saat preparation terakhir lengkap, dan navigasi ke detail Incoming Design dengan pulse Edit satu kali. Legacy browser tetap terpisah.
- Backend SQLite: 59 tes, 481 assertion lulus. MySQL integration: 20 tes, 308 assertion lulus pada `cots_testing`, akun `cots_test@127.0.0.1` tanpa DDL, datadir Laragon. Fixture menggunakan file privat dan rollback transaksi.
- Frontend: 178 tes lulus; TypeScript `tsc --noEmit`, ESLint, dan production build lulus. Browser automation tidak dijalankan.
- Tidak ada migration, reset database, atau import/penghapusan data legacy.
