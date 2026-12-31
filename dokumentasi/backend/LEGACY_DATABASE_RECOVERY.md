# Penyelamatan database lama — 2026-12-27

## Keputusan penutupan

Pengguna menerima hasil ekspor dan memutuskan **tidak melanjutkan pemulihan** dua tabel `dbpraktikum8` dari praktikum semester sebelumnya. Seluruh cold backup, salinan uji, dump SQL lengkap maupun parsial, manifest, dan log tetap disimpan. Tidak ada restore ke XAMPP aktif, dan pekerjaan pemulihan XAMPP dihentikan. Catatan kerusakan dua tabel di bawah tetap dipertahankan sebagai batas cakupan hasil ekspor.

## Sumber dan isolasi

Sumber adalah cold backup sebelum penggantian manual XAMPP:
`C:\Users\User\Documents\COTS-MariaDB-Backups\mariadb-10.4.32-pre-db-repair-20261227172439`.
Salinan uji penuh berada di
`C:\Users\User\Documents\COTS-MariaDB-Backups\mariadb-10.4.32-full-recovery-lab-20261227175721`.
Sebanyak 1.036 file, 27 direktori, dan 158.496.583 byte disalin; SHA-256 seluruh file serta `my.ini` cocok dengan sumber sebelum instance uji dijalankan. `ibdata1`, `ib_logfile0`, `ib_logfile1`, `aria_log_control`, dan `aria_log.00000001` berasal dari satu cold backup yang sama. Tidak ada file database aktif atau backup asli yang diperbaiki atau ditimpa.

Instance uji memakai MariaDB 10.4.32 bawaan XAMPP, `datadir` dan direktori redo log pada salinan, named pipe `COTS_RECOVERY_20261227`, TCP dinonaktifkan, dan `skip_grant_tables` hanya untuk instance uji karena tabel privilege pada salinan rusak. Startup normal InnoDB mencapai LSN 43080031 tanpa error future-LSN. Log uji tetap mencatat `mysql.db` rusak dan percobaan auto-repair gagal. Instance uji dihentikan normal menggunakan `mysqladmin shutdown`; log mencatat `Shutdown complete`.

## Hasil ekspor

Dump SQL terpisah disimpan di `logical-backups/row-verifiable/` dalam folder salinan uji di atas, di luar XAMPP dan Laragon. Opsi ekspor mencakup `--single-transaction --quick --skip-extended-insert --routines --events --triggers --hex-blob --databases`. Sebanyak **19 schema** diekspor dengan exit code 0 dan stderr kosong. Tiga schema tanpa tabel (`$clonename`, `dbpsteam`, dan `dbpsteam_shadow`) tetap memiliki dump definisi schema. Seluruh 392 tabel yang terbaca muncul sebagai `CREATE TABLE`; jumlah baris `INSERT` per schema cocok dengan hasil `SELECT COUNT(*)` dari salinan: **13.941 record**. SHA-256, jumlah tabel, dan jumlah record per dump ada di `logical-backups/verified-dump-manifest.tsv`; hasil `COUNT(*)` per tabel ada di `logical-backups/table-row-counts.tsv`. File dump awal dengan extended insert tetap tersedia di `logical-backups/`.

**Keterbatasan:** verifikasi ini membandingkan jumlah tabel dan record, bukan membuktikan setiap nilai kolom atau berhasilnya import ulang. Seluruh dump perlu diuji restore pada instance terisolasi sebelum dipakai sebagai sumber restore produksi/project lama. Tidak ada database lama diimpor ke Laragon.

## Data yang belum terselamatkan

Schema `dbpraktikum8` memiliki dua tabel terdaftar, `products` dan `users`, tetapi keduanya mengembalikan MariaDB error **1932, table doesn't exist in engine** saat dibaca. `mysqldump` schema tersebut keluar dengan kode 2 dan hanya menghasilkan file SQL parsial; file ini **bukan backup lengkap**. File `.frm` dan `.ibd` kedua tabel masih ada di cold backup asli. Jangan menimpa atau menghapusnya. Pemulihan kedua tabel membutuhkan investigasi InnoDB tersendiri pada salinan, termasuk pembandingan dengan backup project lain bila tersedia.

## Batas penerapan

Database XAMPP aktif tidak diubah. Pemulihan project lama ke XAMPP belum dilakukan dan memerlukan persetujuan terpisah setelah uji restore dump, penilaian dua tabel yang gagal, serta rencana backup kondisi aktif. Pekerjaan COTS memakai MySQL Laragon terpisah dan tidak mengimpor dump lama.
