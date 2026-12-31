# Rencana upgrade PHP, Laravel, dan database

## Keputusan environment terbaru — 2026-12-27

COTS development beralih ke Laragon PHP 8.3.38 dan MySQL 8.4.3 dengan Laravel 12.78.0 dan Sanctum 4.5.0. Rencana upgrade PHP 8.2 XAMPP di bawah kini bersifat historis untuk project lain, bukan runtime COTS. Sebelum masa dukungan keamanan Laravel 12 berakhir, uji upgrade ke versi Laravel yang masih didukung pada salinan environment, jalankan Composer platform check dan regression suite, lalu tetapkan versi PHP/database Ubuntu yang didukung. Jangan menjadikan database XAMPP lama sumber COTS; hasil penyelamatan dan dua tabel yang belum terbaca dicatat di `LEGACY_DATABASE_RECOVERY.md`.

Keputusan development awal: XAMPP PHP 8.2.12 + Laravel 12 + MariaDB 10.4.32. Rencana ini menjaga XAMPP existing tanpa modifikasi sekarang dan tidak mengubah scope bisnis. Target deployment adalah Ubuntu; versi database production masih perlu dipilih.

| Batas waktu resmi | Kondisi | Gate tindakan |
|---|---|---|
| **2026-12-31** | PHP 8.2 berakhir dukungan keamanan. Versi lokal 8.2.12 juga tertinggal dari patch keamanan seri 8.2. | Sebelum tanggal ini, putuskan dan siapkan runtime PHP yang masih didukung untuk pengembangan lanjutan dan Ubuntu. Karena XAMPP tidak boleh diubah dan PHP Windows standalone diblokir Smart App Control, solusi development setelah tanggal ini memerlukan keputusan environment baru. Jangan menunda keputusan sampai Laravel 12 EOL. |
| **Sudah lewat: 2024-06-18** | MariaDB 10.4 berakhir dukungan upstream. | Pakai hanya sebagai environment development sementara yang dibatasi; pilih dan verifikasi MariaDB/MySQL versi yang masih didukung untuk Ubuntu. Uji migration/query terhadap engine production sebelum penggunaan data nyata. Jangan mengubah database XAMPP project lain. |
| **2027-02-24** | Laravel 12 berakhir dukungan keamanan. | Upgrade ke Laravel 13 atau versi yang masih didukung **sebelum** tanggal ini, pada PHP yang memenuhi syarat Laravel 13 (>=8.3). Rencanakan target PHP 8.4 di Ubuntu bila tersedia dan didukung pada saat deployment. |

## Urutan pekerjaan upgrade yang memerlukan persetujuan tersendiri

1. Tetapkan platform Ubuntu yang nyata: versi OS, PHP, engine/versi database, web server, storage, backup, dan domain. Targetkan PHP yang masih didukung; jangan membawa PHP 8.2.12 atau MariaDB 10.4 ke production.
2. Setelah dependency Laravel 12 dibuat pada Phase 1 yang disetujui, kunci versi (`composer.lock`), jalankan `composer check-platform-reqs`, audit dependency dan tes backend/frontend. Catat penggunaan API Laravel yang perlu disesuaikan untuk Laravel 13.
3. Siapkan environment upgrade terisolasi, PHP >=8.3 dan Laravel 13; lakukan backup, dry-run Composer update dan migration, contract/regression tests untuk 168 test/28 URL, API, workflow, attachment, dan Sanctum. Tidak boleh mengubah XAMPP existing untuk menguji upgrade.
4. Setelah hasil diterima, lakukan cutover bertahap dan rollback plan pada environment yang disetujui. Catat tanggal, versi aktual, dan keputusan pemilik environment.

Dokumen ini adalah rencana, bukan otorisasi menginstal atau mengubah environment. Sumber tanggal: https://www.php.net/supported-versions.php , https://laravel.com/docs/12.x/releases , https://mariadb.org/about/ .
