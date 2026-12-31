> Status terbaru (2026-12-27): Phase 2 selesai dan disetujui pengguna, termasuk 29 tabel domain. Implementasi Phase 3 disetujui dan Phase 4 bersyarat gate Phase 3. Pernyataan menunggu persetujuan di bawah adalah catatan historis.

Standar DDL identifier untuk seluruh migration berikutnya: `ID` dan setiap FK yang merujuknya memakai `VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin` pada MySQL, termasuk kolom nullable dan self-FK. Semua FK numerik memakai jenis dan unsigned yang sama dengan PK target (`BIGINT UNSIGNED` untuk `$table->id()`). Periksa `information_schema.columns` untuk tipe, panjang, charset, dan kolasi sebelum FK ditambahkan. `audit_events.project_id` akan memperoleh FK ke `projects.id` pada migration project kelak; tabel projects belum dibuat pada Phase 4.

# Phase 2 — rencana migration database (belum dijalankan)

Rencana ini menerjemahkan [DATABASE_DESIGN.md](DATABASE_DESIGN.md) dan [DATA_DICTIONARY.md](DATA_DICTIONARY.md) ke urutan implementasi setelah review pengguna. Desain 29 tabel domain disetujui secara prinsip dan disempurnakan di Phase 2; **tidak ada file migration domain yang dibuat atau dijalankan sekarang**. Laravel 12/Sanctum tetap fondasi; database COTS Laragon yang ada masih tanpa tabel domain. MySQL 8.4 LTS adalah target; Laragon 8.4.3 tetap development, MySQL 8.4 LTS target sementara Ubuntu. Parity Ubuntu adalah gate deployment, bukan blocker migration lokal setelah desain disetujui.

## Gate sebelum satu migration pun dibuat/dijalankan

1. Pengguna memberi **persetujuan eksplisit implementasi** setelah review penyempurnaan ini. Persetujuan prinsip 29 tabel belum mengizinkan membuat/menjalankan migration dalam turn ini.
2. Pastikan connection dan schema target Laragon (`@@datadir=C:\laragon\data\mysql-8.4\`, `cots_development` atau `cots_testing`), backup schema COTS sesuai kebutuhan, akun migrator khusus, dan pengujian DDL tertolak untuk akun runtime. Jangan gunakan XAMPP.
3. Gunakan timezone bisnis `Asia/Jakarta`, koneksi DB/timestamp UTC, dan `DATE` tanpa konversi. Uji batas tanggal inklusif serta perubahan hari lokal terhadap UTC. Profil panjang/kasus project code dan email sebelum import browser nyata; duplikasi ID/kode masuk karantina, bukan diubah diam-diam.
4. Empat role tetap Superadmin, Designer, QC, Intern. Deactivation, bukan hard delete; actor snapshot/ID/kode/histori dipertahankan. Metode bootstrap Superadmin, aktivasi/reset akun impor dan matriks action API ditentukan pada Phase 3, tidak menghambat DDL lokal yang hanya mendefinisikan struktur.
5. Sebelum Phase 10, inventaris semua browser/origin Local Storage dan IndexedDB. Ekspor mentah tanpa penghapusan; uji tanggal, `fileBatchId`, nama/hash, ID string, manual tooling, snapshot QC, serta ketersediaan file drawing asli. Notification read dan opsi MANF Join 1 tetap browser-local.

## Akun dan hak migration

`cots_app@127.0.0.1` adalah akun **runtime** development: hanya SELECT, INSERT, UPDATE, DELETE pada `cots_development.*`; tidak boleh memperoleh CREATE/ALTER/DROP/INDEX/REFERENCES/GRANT. Phase 1 sudah memverifikasi grant ini. Runtime aplikasi Ubuntu mengikuti prinsip yang sama pada host/schema production.

Setelah izin implementasi, administrator Laragon membuat **`cots_migrator`** dengan credential acak terpisah. Grant hanya pada `cots_development.*`: SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES; tanpa hak global, CREATE USER, GRANT OPTION, FILE, SUPER, atau akses schema project lain. Gunakan konfigurasi rahasia khusus migration yang di-ignore Git, proses CLI terisolasi, dan `artisan migrate --env=migration`; verifikasi **config Laravel** database/username, `CURRENT_USER()`, `DATABASE()`, dan `@@datadir` sebelum perintah DDL. Setelah selesai, proses web/worker tetap memakai `.env` runtime dan tidak mewarisi konfigurasi migrator. Jangan pernah menjalankan migration sebagai `cots_app`.

Pada Phase 1, `cots_test` diberi DDL terbatas pada `cots_testing`. **Sebelum domain migration atau MySQL integration test dijalankan**, buat `cots_test_migrator` khusus schema testing dan cabut CREATE/ALTER/DROP/INDEX/REFERENCES dari `cots_test`; pada Phase 2 ini tidak ada perubahan GRANT. PHPUnit existing tetap memakai SQLite memory; suite integrasi MySQL yang terpisah menginisialisasi schema testing memakai migrator, lalu request aplikasi memakai `cots_test` hanya DML. Jangan menjalankan `migrate:fresh` dengan `.env.testing` runtime setelah DDL dicabut. MySQL Ubuntu memerlukan akun migrator deployment terpisah dan secret host, bukan repository. Provisioning akun/GRANT hanya oleh administrator, tidak melalui migration aplikasi.

**Infrastruktur Laravel:** `migrations` dibuat oleh migration runner saat migration pertama dan dihitung **1 tabel infrastruktur**, bukan bagian dari 29 tabel domain. Dengan session file, cache file, queue sync, dan Sanctum SPA cookie, tidak ada `sessions`, `cache`, `jobs`, atau `personal_access_tokens` yang dibutuhkan sekarang. `password_reset_tokens` hanya bila flow reset berbasis broker disetujui pada Phase 3. Semua tabel opsional memerlukan keputusan dan migration terpisah.

## Urutan file migration yang diusulkan

| Urutan | Tabel / tindakan | Dependensi dan alasan |
|---|---|---|
| 01 | `users`, `board_types` | Identitas dan master. Tidak ada seed password demo; role/status constraint setelah keputusan Phase 3. |
| 02 | `projects` | Buat tanpa dua FK active pointer; self-FK `source_project_id` nullable boleh ditambahkan setelah data lineage valid. Unique `project_no` diberlakukan sebelum import baru, sedangkan import legacy melalui staging/karantina. Tidak ada kolom display di projects. |
| 03 | `project_main_data`, `project_workflows`, `project_preparation_selections`, `process_history` | Satu agregat project dan event. `project_workflows` memuat stage granular, current state dan display pada satu row; `users` sudah ada untuk actor FK. |
| 04 | `requirements`, `material_requests`, `sample_progress` | Sequence dan cabang Converting; unique compound sesuai source. |
| 05 | `offset_spks`, `offset_prepress`, `offset_preparation_plans`, `offset_tooling_records` | Tooling manual dapat `project_id=NULL`; row project lama baru dihubungkan saat import. |
| 06 | `offset_preparation_branches`, `offset_branch_submissions`, `offset_preparation_progress`, `offset_varnish`, `offset_printing` | Plan/tooling ada sebelum branch FK. `submitted`, `completed`, dan fingerprint tetap terpisah. |
| 07 | `qc_revisions`, `fa_reports`, `fa_report_versions`, `sample_submissions` | Snapshot QC dan versi FA tidak boleh cascade. Group revisi multi-target. |
| 08 | `file_assets`, `fa_report_files`, `sample_files` | File metadata/relasi setelah parent; binary di private disk. FK `process_history_id` opsional. |
| 09 | `issues`, `issue_history`, `audit_events` | Project issue opsional; audit append-only. |
| 10 | `ALTER projects` tambah FK `active_offset_tooling_id` dan `active_sample_file_id`; tambah self-FK source bila belum | Pecahkan siklus parent-child. Setelah import, validasi pointer menunjuk child milik project yang sama. |

Nomor adalah dependency order, **bukan** izin menulis file migration sekarang. Setiap file harus memiliki `down()` yang dipakai hanya pada DB disposable; rollback data production harus berdasarkan backup/restore teruji, bukan mengandalkan drop table berisi history. Tidak ada migration COTS yang boleh mengakses datadir XAMPP atau database project lama.

## Strategi import legacy pada Phase 10

Tooling Phase 10 telah dibuat: export browser manual ke JSON dengan SHA-256, `artisan legacy:reconcile` untuk preflight read-only dan apply berhash pada runtime testing/development yang diverifikasi, transaksi per project, audit anchor untuk retry, file privat staged + checksum, serta laporan rekonsiliasi. Tidak ada import nyata development sebelum persetujuan pemilik berdasarkan backup/dry run. Urutan operasional dan batasan Issue Log sesi/drawing `blob:` ada di `../backend/PHASE10_MIGRATION_GUIDE.md`.

1. Ambil export read-only per browser/per origin: `cots-workflow-orders-v1`, `cots-offset-manual-tooling-v1`, `cots-users-v1`, `cots-board-types-v1`, dan IndexedDB `cots-fa-report-files` termasuk batch historis. Issue Log saat ini hanya state sesi; gunakan ekspor sesi yang tersedia bila pemilik memilikinya. Simpan hash, jumlah, origin, dan waktu pengambilan.
2. Parse ke staging terisolasi; pertahankan raw JSON/source ID, laporkan duplicate `project_no`, orphan source project, actor name tanpa user, invalid date, broken batch, dan object URL drawing. Jangan memaksakan FK dengan drop record. Rekonsiliasi bersama pemilik data.
3. Import dalam urutan parent→child, satu project/agregat per transaksi. Mapping ID harus idempotent; file hash dan metadata diverifikasi sebelum link dibuat. Drawing lama mengimpor metadata `drawing_link`/network path/nama; binary hanya diimpor jika file asli tersedia dan lolos verifikasi. Object URL browser tidak dianggap file. `qc_revisions.previous_data_json` hanya snapshot target; `fa_report_versions` menyimpan report snapshot dan semua file batch yang masih direferensikan. `process_history` dan issue history append-only.
4. Bandingkan per browser dan gabungan: jumlah project, kode, stage/status, selection, requirement/MI/sample/SPK, Offset branch/fingerprint, QC revision group, FA return, submission, issue, asset checksum/ukuran dan referensi. Uji 168 frontend tests/28 URL serta contract tests baru ketika fase implementasi mengizinkan. Tidak ada cutover sampai jumlah dan kasus konflik disetujui.

## Protokol filesystem dan database untuk file

1. Validasi izin, project eligibility, ukuran, MIME berdasarkan isi, nama, jumlah, dan aturan add/replace existing **sebelum** menulis file. Upload ke key staging acak pada disk privat yang sama dengan final key; jangan memakai nama pengguna sebagai path. Hitung SHA-256/ukuran streaming dan verifikasi hasil read-back. Tidak ada row `file_assets` untuk staging.
2. Promosikan staging ke final key immutable/unik dengan rename atomik bila disk mendukung; jika tidak, copy lalu verifikasi checksum/ukuran final sebelum melanjutkan. Jangan overwrite key final atau file lama. Kegagalan upload/promosi membatalkan aksi DB dan membersihkan staging yang belum direferensikan.
3. Mulai transaksi MySQL, lock project/current FA version, cek `lock_version` dan idempotency anchor, buat asset metadata serta link FA/sample, versi/snapshot/history/audit, ubah pointer current, hitung ulang gate, increment versi, lalu commit. Karena file final sudah ada, row committed tidak menunjuk staging yang belum dipromosikan. Jika transaksi gagal, file final baru menjadi **orphan**; jangan hapus file lama. Retry dengan idempotency key/fingerprint sama harus mengembalikan hasil yang sama tanpa upload/versi duplikat.
4. Cleanup orphan berjalan tertunda dengan masa tenggang dan dua inventarisasi DB/filesystem terpisah, di bawah lock proses; hanya key yang tidak pernah direferensikan `file_assets`, `fa_report_files`, `sample_files`, pointer current, maupun riwayat yang boleh dihapus. Asset terdaftar tidak dihapus selama current/history masih merujuknya. Keadaan ambigu dikarantina untuk review, bukan dihapus. Uji crash pada tiap batas langkah dan backup/restore file+DB sebagai pasangan.

## Verification gate saat fase implementasi kelak

- Pada schema **testing kosong**: buat/drop schema hanya oleh administrator; `artisan migrate:fresh` dengan **`cots_test_migrator`** pada schema disposable yang diverifikasi nama/datadir-nya, lalu jalankan request tests dengan **`cots_test`** DML-only. Schema introspection memastikan 29 tabel domain + satu tabel `migrations`, PK/FK/unique/index/null/default sesuai dictionary. Rollback/drop hanya pada schema testing disposable. Tidak ada tabel domain tambahan tanpa revisi desain.
- Uji uniqueness project_no, sequence per project/kind, optional issue/manual tooling, 0–2 Converting selections, Offset branch urutan berbeda, completion fingerprint invalidation, multi-target QC atomik, dua gate finishing, FA reactivation, dan file historis tidak hilang. Uji pasangan stage/current/display dari source untuk create, revision, cancel, completion, reactivation; patch display-only harus ditolak. Uji konflik `lock_version`, satu request menghasilkan banyak audit event dengan correlation ID sama, dan retry idempotency key sama hanya satu anchor/mutasi.
- Uji model auth setelah Phase 3: ID string tanpa cast integer, `password_hash` custom, `remember_token` nullable, login session/cookie + CSRF, akun Active tanpa hash tetap ditolak sebelum aktivasi, akun Inactive ditolak, actor snapshot tetap setelah deactivation. Tidak ada token API table untuk SPA.
- Uji file: upload sukses, duplicate idempotent, nama sama konten berbeda perlu replace eksplisit, checksum mismatch, kegagalan staging/promosi/DB commit, crash dan cleanup orphan, serta file lama tetap ada bila current/history merujuk. Verifikasi checksum saat download terotorisasi.
- Uji hak akun: `cots_app` dan `cots_test` dapat DML yang diperlukan dan **ditolak DDL**; migrator hanya dapat DDL pada schema COTS yang dituju; akun testing/runtime tidak dapat menyentuh schema development; tidak ada akses ke schema project lama. Jangan menggunakan root sebagai akun aplikasi.
- Sebelum deployment Ubuntu: verifikasi versi patch MySQL 8.4 LTS, collation, SQL mode, index length, timezone UTC/date-only Asia/Jakarta, JSON, FK/CHECK, dan dump/restore percobaan. Perbedaan konfigurasi yang memengaruhi hasil harus diselesaikan sebelum production release, bukan sebelum migration lokal.

## Risiko dan keputusan untuk review pengguna

| Prioritas | Keputusan / risiko | Dampak bila belum diputuskan |
|---|---|---|
| Gate implementasi | Persetujuan eksplisit untuk membuat/menjalankan migration setelah review dokumen ini; provisioning migrator dan pencabutan DDL `cots_test` | Phase 2 belum mengubah schema/GRANT. Akun runtime harus terbukti DML-only sebelum migration/integration test. |
| Gate Phase 3 | Bootstrap Superadmin, mekanisme aktivasi/reset credential dan matriks izin API per aksi | Empat role dan deactivation sudah diputuskan; detail autentikasi/otorisasi tindakan belum diimplementasikan. |
| Gate Phase 10 | Browser sumber, kode/ID duplikat, actor name tak terhubung, kualitas tanggal/angka, dan ketersediaan file drawing asli | Import nyata dapat menolak/mengubah record; raw data harus dikarantina dan direkonsiliasi. |
| Gate deployment | Patch/config MySQL 8.4 LTS Ubuntu, collation, SQL mode, timezone, parity DDL/query serta backup/restore | Tidak menghambat implementasi lokal; wajib sebelum production release. |

Setelah review, perubahan desain dibuat sebagai revisi dokumen terlebih dahulu. Phase 3 atau domain migration tidak dimulai tanpa persetujuan eksplisit pengguna.
