# Bulk Import Excel gate — 2026-12-30

- Migration `2026_12_30_000001` disetujui dan dijalankan pada `cots_testing` kemudian `cots_development`. Kedua schema Laragon dan akun migrator terpisah diverifikasi; runtime tanpa DDL. Development memiliki 5 workflow sebelum/sesudah migration, seluruhnya tetap non-NULL. Kolom tetap `VARCHAR(16)`/`utf8mb4_unicode_ci`, nullability berubah menjadi YES.
- Backend SQLite: 72 tes/628 assertion lulus. MySQL integration: 23 tes/344 assertion lulus pada `cots_testing`, termasuk import/aktivasi dan rollback; fixture memakai transaksi, tanpa import project nyata.
- Frontend: 181 tes lulus. TypeScript, ESLint, dan production build lulus. Tes template memuat ulang XLSX dengan ExcelJS dan memeriksa header, teks kode, dropdown, Instructions, dan tidak adanya contoh data.
- Kasus teruji: satu/banyak project, customer berbeda, MC No sama pada project sah, leading zero, field opsional kosong, preview read-only, invalid/duplikat, header/file/formula salah, tanggal/pilihan/panjang salah, role, retry idempotent, nomor unik, status Draft, Drawing privat tanpa aktivasi, Save Draft, aktivasi Design/Production/Offset, dan rollback kegagalan baris lanjutan. Uji interoperabilitas read-only juga membuktikan XLSX aktual dari helper ExcelJS terbaca parser Laravel sebagai baris valid dengan MC No `00071`; file sementara dihapus.
- Browser automation tidak dijalankan. Pengujian visual/manual dan workbook nyata oleh pengguna masih diperlukan.

## Checklist manual

1. Masuk sebagai Designer/Superadmin; buka Incoming Design, pastikan Add Project dan Import Excel berdampingan. Unduh template; periksa `Projects` kosong dan `Instructions` ada.
2. Isi dua baris dengan customer berbeda, MC No berawalan `0`, salah satu tanpa Preparation Type/deadline. Preview: jumlah dan status benar; project belum muncul sebelum konfirmasi.
3. Tambahkan satu baris invalid dan satu baris sama persis; pastikan error terlihat. Konfirmasi dan import baris valid saja. Ulangi upload file yang sama; project tidak bertambah.
4. Buka Draft lewat Detail & History; Save Draft tanpa tipe, lengkapi deadline dan Drawing, refresh, lalu pastikan data tetap ada.
5. Save & Continue tanpa tipe harus ditolak. Pilih Converting by Design, Converting by Production, dan Offset pada Draft berbeda; pastikan masing-masing masuk alur existing dan tiga gate preparation/Drawing tetap berlaku.
6. Login sebagai QC/Intern dan coba endpoint import; harus ditolak. Pastikan Add Project manual, project lama, Password Management, FA attachment, dan nested modal tetap berfungsi.
