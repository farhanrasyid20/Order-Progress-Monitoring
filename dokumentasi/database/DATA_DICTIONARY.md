# Data dictionary — usulan Phase 2

Dokumen ini mendefinisikan **29 tabel domain usulan**, belum DDL yang dijalankan; tabel infrastruktur Laravel dihitung terpisah di [DATABASE_DESIGN.md](DATABASE_DESIGN.md). Nama kolom `snake_case` dipetakan ke field TypeScript `camelCase`; `project_no` = `Order.no`. Notasi: `!` = NOT NULL, `?` = NULL; `=x` = default DB; tanpa `=`, nilai wajib diberikan aplikasi. `ID` = `VARCHAR(128)` dengan kolasi case-sensitive; `TS` = `DATETIME(3)` UTC; `D` = `DATE` tanpa konversi timezone; `J` = JSON tervalidasi. Timezone bisnis/display adalah `Asia/Jakarta`. Semua tabel domain InnoDB pada MySQL 8.4 LTS (Laragon 8.4.3 lokal; target sementara Ubuntu MySQL 8.4 LTS). `created_at TS ! = CURRENT_TIMESTAMP(3)` dan `updated_at TS ! = CURRENT_TIMESTAMP(3)` **hanya** ada bila disebut; koneksi DB harus UTC saat menghasilkan default. FK tidak memakai cascade delete. Nilai string kosong dari source boleh dipertahankan di kolom teks; tanggal kosong dinormalisasi menjadi NULL setelah validasi. CHECK status/angka boleh diuji lokal; parity Ubuntu adalah gate sebelum deployment.

## Identitas dan master

### 1. `users`

`id ID !` PK; `name VARCHAR(160) !`; `email VARCHAR(254) !`; `role VARCHAR(20) !` (`Superadmin|Designer|QC|Intern`); `status VARCHAR(12) ! ='Active'`; `password_hash VARCHAR(255) ?`; `remember_token VARCHAR(100) ?`; `last_active_at TS ?`; `created_at TS !`; `updated_at TS !`.

Unique: `email` dengan normalisasi case-insensitive yang diuji pada Ubuntu. Index: `(role,status)`. `password_hash` NULL untuk akun impor yang belum diaktivasi; status source tetap dipertahankan tetapi login ditolak sampai hash disetel melalui aktivasi aman. Tidak ada password demo atau role placeholder `admin/manager`. `remember_token` mendukung pilihan remember-me existing pada session web; null saat impor. Model Laravel Phase 3 wajib memakai PK string nonincrementing, `$keyType='string'`, `getAuthPasswordName()` = `password_hash`, hidden/cast hash yang sesuai, dan guard `web` session; default `User.php` Phase 1 **belum** kompatibel dengan kolom ini. Akun dinonaktifkan, bukan hard delete; referensi actor historis tetap.

### 2. `board_types`

`id ID !` PK; `name VARCHAR(160) !`; `category VARCHAR(40) !`; `flute_type VARCHAR(80) ! =''`; `status VARCHAR(12) ! ='Active'`; `created_at TS !`; `updated_at TS !`.

Unique: `name` setelah deduplikasi browser. Index: `(status,category)`. Project tetap menyimpan snapshot material teks; FK board type ke project **tidak dibuat** karena source tidak menyimpan ID referensi.

## Project dan Converting

### 3. `projects`

`id ID !` PK; `project_no VARCHAR(128) !` unique; `entry_type VARCHAR(12) ! ='new'`; `root_project_no VARCHAR(128) !`; `source_project_no VARCHAR(128) ?`; `source_project_id ID ?` FK self; `version_number INT UNSIGNED ! =0`; `requirement_branch VARCHAR(12) ?`; `material_request_source VARCHAR(12) ?`; `customer VARCHAR(255) ! =''`; `product VARCHAR(255) ! =''`; `description TEXT ?`; `material VARCHAR(255) ! =''`; `priority VARCHAR(12) ! ='Medium'`; `pic VARCHAR(160) ! =''`; `project_date D ?`; `deadline D ?`; `active_offset_tooling_id ID ?` FK setelah tabel 17; `active_sample_file_id BIGINT UNSIGNED ?` FK setelah tabel 26; `lock_version BIGINT UNSIGNED ! =0`; `created_at TS !`; `updated_at TS !`.

FK `source_project_id` → `projects.id` nullable, delete RESTRICT; active pointers juga RESTRICT dan hanya diisi setelah child ada. Index `(project_date,id)`, `(root_project_no,version_number)`, `(source_project_id)`, `(customer)`. Constraint: `version_up` harus punya `source_project_no` dan version >0; `new` version 0. Cross-row kesesuaian active pointer dengan `project_id` diperiksa transaksi server. Tidak ada stage/status/display di tabel ini; seluruh state/proyeksi workflow ada di tabel 5.

### 4. `project_main_data`

`project_id ID !` PK/FK → `projects.id`. Seluruh field berikut `VARCHAR(255) ! =''`, mengikuti `ProjectMainData` string source:

- Umum: `mc_no`, `component`, `cust_name`, `part_no`, `part_no2`, `set_value` (`set`), `sub`, `sing_doub`, `width`, `length`, `die_cut_sht`, `board_qua`, `cor_flut`, `crease_l`, `crease_w`, `slotting`, `i_size_l`, `i_size_w`, `i_size_h`, `printing`, `colours`, `disp_flag`, `unit`, `manf_join1`, `manf_join2`, `weight`, `assembly`, `colour2`, `colour3`, `colour4`, `colour5`, `finishing`, `fg_weight`.
- Board layer opsional pada source: `liner1`, `fluting1`, `liner2`, `middle_liner`, `fluting2`, `liner3`, `paperboard_type`, `paperboard_gsm`. Di DB semuanya `VARCHAR(255) ?`; NULL berarti key lama tidak ada, `''` berarti ada tetapi kosong.
- Offset opsional pada source: `fg_quantity`, `imposition`, `grammage`, `printing_side`, `printing_machine`, `varnish`, `lamination`, `coating_side`, `special_effect`, `pantone_count`, `special_colour_count`, `emboss`, `deboss`, `hotprint`, `spot_uv`. Semuanya `VARCHAR(255) ?` dengan perbedaan NULL/empty sama seperti di atas.

`remark TEXT ?` terpisah dari grup umum untuk teks panjang. Tidak ada numeric coercion sebelum profil data browser. Index pencarian yang dibutuhkan: `(mc_no)`, `(part_no)`, `(cust_name)`; hindari index pada setiap atribut desain.

### 5. `project_workflows`

`project_id ID !` PK/FK; `preparation_type VARCHAR(16) !`; `converting_route VARCHAR(20) ?`; `production_order VARCHAR(24) ?` (legacy/display termasuk `tooling_and_rubber`); `material_requested BOOLEAN ! =0`; `drawing_status VARCHAR(32) ?`; `tooling_ready BOOLEAN ?`; `rubber_ready BOOLEAN ?`; `tooling_forwarded BOOLEAN ?`; `rubber_forwarded BOOLEAN ?`; `material_ready BOOLEAN ?`; `material_forwarded_tooling BOOLEAN ?`; `material_forwarded_rubber BOOLEAN ?`; `offset_handoff_remark TEXT ?`; `stage VARCHAR(40) ! ='order'` (`Order.stage` granular); `current_stage VARCHAR(20) ! ='order'` (macro workflow); `current_process VARCHAR(160) ! =''`; `current_status VARCHAR(20) ! ='new'`; `progress TINYINT UNSIGNED ! =0`; `display_process VARCHAR(160) ! =''`; `display_status VARCHAR(160) ! =''`; `display_tone VARCHAR(12) ! ='neutral'`; `display_progress TINYINT UNSIGNED ! =0`; `qc_revision_target VARCHAR(40) ?`; `qc_revision_targets J ?` (current multi-target); `drawing_link TEXT ?`; `drawing_network_path TEXT ?`; `drawing_file_name VARCHAR(255) ?`; `design_decision VARCHAR(12) ?`; `fa_completed BOOLEAN ! =0`; `sample_submitted BOOLEAN ! =0`; `fa_update_only BOOLEAN ! =0`; `updated_at TS !`.

Booleans nullable mempertahankan beda `undefined` dan false pada legacy record. Index `(current_status,current_stage)`, `(stage,updated_at)`; constraint progress dan display_progress 0–100 serta route sesuai preparation type. `stage` dan `current_stage` **bukan** nilai yang sama; response mapper membaca keduanya dari satu row dan mengikuti source. Field display tidak punya jalur update tersendiri: action workflow menghitung/menetapkan pasangan current+display secara atomik bersama history dan increment `projects.lock_version`. `drawing_link` object URL lama disimpan hanya sebagai metadata legacy, bukan bukti file tersimpan.

### 6. `project_preparation_selections`

`project_id ID !` FK; `kind VARCHAR(12) !` (`tooling|rubber`); `selected_at TS ?`. PK `(project_id,kind)`; hanya dua kind yang sah. Source `preparationOrders[]` dan legacy `productionOrder` dipetakan tanpa duplikasi. Tidak ada row = tidak dipilih.

### 7. `process_history`

`id BIGINT UNSIGNED !` PK auto increment; `project_id ID !` FK; `source VARCHAR(12) ?`; `stage VARCHAR(40) ?`; `pic VARCHAR(160) ?`; `deadline D ?`; `process VARCHAR(160) !`; `status VARCHAR(160) !`; `occurred_at TS !`; `actor_user_id ID ?` FK → users; `actor_name VARCHAR(160) !`; `change_summary TEXT ?`; `remark TEXT ?`.

Index `(project_id,occurred_at,id)`, `(process,occurred_at)`, `(actor_user_id)`. Append-only; actor_name mempertahankan string source meski user dinonaktifkan. Sample decision `approve|revision|cancel` tetap berupa event di sini, tidak dibuat tabel keputusan palsu.

### 8. `requirements`

`id BIGINT UNSIGNED !` PK auto increment; `project_id ID !` FK; `kind VARCHAR(12) !` (`tooling|rubber`); `sequence INT UNSIGNED !`; `continued BOOLEAN ! =0`; `requirement_type VARCHAR(160) ! =''`; `status VARCHAR(24) ! ='needed'`; `requested_by VARCHAR(160) ! =''`; `supplier VARCHAR(160) ! =''`; `order_date D ?`; `expected_date D ?`; `arrival_date D ?`; `invoice_number VARCHAR(128) ! =''`; `price_text VARCHAR(80) ! =''`; `remark TEXT ?`; `created_at TS !`; `updated_at TS !`.

Unique `(project_id,kind,sequence)`; index `(kind,status,updated_at)`, `(project_id,kind,status)`. Revision menambah sequence baru, tidak menghapus yang lama. Harga source masih string.

### 9. `material_requests`

`id BIGINT UNSIGNED !` PK auto increment; `project_id ID !` FK; `sequence INT UNSIGNED !`; `source VARCHAR(12) ?` (`tooling|rubber`, standalone); `offset_next_step VARCHAR(20) ?`; `mi_number VARCHAR(128) ! =''`; `status VARCHAR(20) ! ='draft'`; `requested_by VARCHAR(160) ! =''`; `request_date D ?`; `material VARCHAR(255) ! =''`; `quantity_text VARCHAR(80) ! =''`; `unit VARCHAR(40) ! =''`; `remark TEXT ?`; `created_at TS !`; `updated_at TS !`.

Unique `(project_id,sequence)` karena source menyimpan satu `materialRequests[]` per project; index `(status,request_date)`, `(project_id,source)`, `(mi_number)` nonunique sampai data nyata membuktikan nomor global unik. `offset_next_step` hanya untuk Offset.

### 10. `sample_progress`

`id BIGINT UNSIGNED !` PK auto increment; `project_id ID !` FK; `sequence INT UNSIGNED !`; `pic VARCHAR(160) ! =''`; `deadline D ?`; `sample_number VARCHAR(128) ! =''`; `notes TEXT ?`; `recorded_at TS !`.

Unique `(project_id,sequence)`; index `(sample_number)`, `(project_id,recorded_at)`. Riwayat berulang, bukan 1:1 current.

## Offset

### 11. `offset_spks`

`id ID !` PK; `project_id ID !` FK; `customer VARCHAR(255) ! =''`; `product_name VARCHAR(255) ! =''`; `fg_quantity VARCHAR(80) ! =''`; `paper_type VARCHAR(160) ! =''`; `grammage VARCHAR(80) ! =''`; `plano_size VARCHAR(80) ! =''`; `up_value VARCHAR(80) ! =''`; `waste VARCHAR(80) ! =''`; `plano_sheets VARCHAR(80) ! =''`; `colors VARCHAR(160) ! =''`; `machine VARCHAR(160) ! =''`; `finishing VARCHAR(160) ! =''`; `deadline D ?`; `remark TEXT ?`; `status VARCHAR(24) !`; `created_at TS !`.

Index `(project_id,created_at)`, `(status,deadline)`. Project 1:N SPK; tidak mengasumsikan satu SPK aktif.

### 12. `offset_prepress`

`project_id ID !` PK/FK; `no_jo_pn_code VARCHAR(128) ! =''` (snapshot legacy); `id_plate VARCHAR(128) ! =''`; `plate_type VARCHAR(20) ! =''`; `fg_quantity VARCHAR(80) ! =''`; `proof_color VARCHAR(12) ! =''`; `plot VARCHAR(12) ! =''`; `plate VARCHAR(12) ! =''`; `ink VARCHAR(12) ! =''`; `remark TEXT ?`; `recorded_at TS !`; `updated_by_user_id ID ?` FK; `updated_by_name VARCHAR(160) !`.

0:1 per project; empat status harus Ready untuk gate, tetapi boleh kosong/Waiting saat draft. Jangan mengisi legacy yang tidak punya row dengan Ready.

### 13. `offset_preparation_plans`

`project_id ID !` PK/FK; `remark TEXT ?`; `updated_at TS !`; `updated_by_user_id ID ?` FK; `updated_by_name VARCHAR(160) !`.

Plan 0:1 hanya untuk project Offset. Cabang current ada pada tabel 14, bukan kolom boolean dalam plan.

### 14. `offset_preparation_branches`

`project_id ID !` FK → plan/project; `kind VARCHAR(12) !` (`material|tooling|varnish`); `state VARCHAR(12) ! ='draft'`; `draft_tooling_id ID ?` FK → `offset_tooling_records.id`; `updated_at TS !`.

PK `(project_id,kind)`; index `(kind,state)`. Material wajib ada untuk plan baru; tooling/varnish opsional. `draft_tooling_id` hanya sah untuk kind tooling. Plan submission tidak menandakan completion.

### 15. `offset_branch_submissions`

`id ID !` PK (source `OffsetPreparationBranchRecord.id`); `project_id ID !` FK; `kind VARCHAR(12) !`; `state VARCHAR(12) ! ='submitted'`; `created_at TS !`; `updated_at TS !`; `updated_by_user_id ID ?` FK; `updated_by_name VARCHAR(160) !`.

Index `(project_id,kind,created_at)`; tidak unique per kind agar snapshot submission pada revisi dapat bertahan. Append-only, bukan status readiness.

### 16. `offset_preparation_progress`

`project_id ID !` FK; `step VARCHAR(12) !` (`prepress|material|tooling`); `revision INT UNSIGNED ! =0`; `completed_at TS ?`; `completed_by_user_id ID ?` FK; `completed_by_name VARCHAR(160) ?`; `fingerprint CHAR(64) ?`.

PK `(project_id,step)`; index `(step,completed_at)`. Tiga kolom completion (`completed_at`, `completed_by_name`, `fingerprint`) harus all-null atau all-present. Revisi menaikkan `revision` dan mengosongkan completion pada step itu saja. Fingerprint source dibandingkan dengan input untuk mencegah completion lama dianggap sah.

### 17. `offset_tooling_records`

`id ID !` PK; `project_id ID ?` FK (NULL untuk manual tooling); `mc_no VARCHAR(128) ! =''`; `status VARCHAR(24) !`; `grammage VARCHAR(80) ! =''`; `priority VARCHAR(12) ! =''`; `machine VARCHAR(80) ! =''`; `order_date D ?`; `expected_date D ?`; `received_date D ?`; `supplier VARCHAR(160) ! =''`; `invoice_number VARCHAR(128) ! =''`; `price_text VARCHAR(80) ! =''`; `remark TEXT ?`; `open_width VARCHAR(80) ?`; `open_length VARCHAR(80) ?`; `customer VARCHAR(255) ?`; `description TEXT ?`; `material VARCHAR(255) ?`; `imposition VARCHAR(80) ?`; `pic VARCHAR(160) ?`; `recorded_at TS !`; `updated_by_user_id ID ?` FK; `updated_by_name VARCHAR(160) !`.

Index `(project_id,recorded_at)`, `(mc_no)`, `(status)`. Nullable manual fields hanya diisi untuk source `cots-offset-manual-tooling-v1`; projectless record tetap dapat ditautkan nanti tanpa kehilangan ID. `projects.active_offset_tooling_id` menunjuk record current, tetapi row historis tidak dihapus. Legacy `order.offsetTooling` dinormalisasi menjadi row dengan provenance audit pada import.

### 18. `offset_varnish`

`project_id ID !` PK/FK; `status VARCHAR(24) ! =''`; `remark TEXT ?`; `revision INT UNSIGNED ! =0`; `completed_at TS ?`; `completed_by_user_id ID ?` FK; `completed_by_name VARCHAR(160) ?`; `fingerprint CHAR(64) ?`; `updated_at TS !`; `updated_by_user_id ID ?` FK; `updated_by_name VARCHAR(160) !`.

0:1 current. Completion three-field invariant seperti tabel 16; revision hanya menghapus completion cabang Varnish. `not_ordered` dan legacy display status tetap nilai yang dapat dibaca.

### 19. `offset_printing`

`project_id ID !` PK/FK; `printing_status VARCHAR(12) ! ='Waiting'`; `glue_status VARCHAR(12) ! ='Waiting'`; `finishing_status VARCHAR(12) ! ='Waiting'`; `diecut_status VARCHAR(12) ! ='Waiting'`; `notes TEXT ?`; `recorded_at TS !`; `updated_by_user_id ID ?` FK; `updated_by_name VARCHAR(160) !`.

Empat status harus `Done` sebelum handoff QC, tetapi draft boleh Waiting. Revisi Offset Press mengembalikan ke Waiting dalam satu transaksi dan mencatat snapshot QC.

## QC, finishing, dan file

### 20. `qc_revisions`

`id BIGINT UNSIGNED !` PK auto increment; `project_id ID !` FK; `revision_group_id ID !`; `target_stage VARCHAR(40) !`; `label VARCHAR(160) !`; `occurred_at TS !`; `actor_user_id ID ?` FK; `actor_name VARCHAR(160) !`; `notes TEXT ?`; `previous_data_json J ?`; `source VARCHAR(20) !` (`qc|sample-decision`).

Unique `(revision_group_id,target_stage)`; index `(project_id,occurred_at,id)`. Satu action multi-target membuat beberapa row dengan satu group ID; snapshot hanya data step target, bukan seluruh Order. Tidak ada cascade delete.

### 21. `fa_reports`

`project_id ID !` PK/FK; `iib_part_code VARCHAR(128) ! =''`; `number_fa VARCHAR(128) ! =''`; `submission_date D ?`; `submission_status VARCHAR(16) ! ='Submitted'`; `pic VARCHAR(160) ! =''`; `return_status VARCHAR(16) ! ='Pending'`; `return_date D ?`; `pic_customer VARCHAR(160) ! =''`; `notes TEXT ?`; `current_revision INT UNSIGNED ! =0`; `recorded_at TS !`; `updated_at TS !`; `updated_by_user_id ID ?` FK; `updated_by_name VARCHAR(160) !`.

0:1 current report/project; index `(return_status,submission_date)`, `(number_fa)` nonunique sampai data nyata membuktikan nomor global unik. `return_date` hanya valid untuk Returned. Pending tidak menyelesaikan gate; Not return dapat memicu reactivation sesuai rule.

### 22. `fa_report_versions`

`id BIGINT UNSIGNED !` PK auto increment; `project_id ID !` FK → `fa_reports.project_id`; `revision_no INT UNSIGNED !`; `snapshot_json J !` (hanya field FA tanpa binary); `legacy_file_batch_id ID ?`; `saved_at TS !`; `saved_by_user_id ID ?` FK; `saved_by_name VARCHAR(160) !`.

Unique `(project_id,revision_no)`; index `(legacy_file_batch_id)`. Append-only pada setiap Save/update-only; menyediakan rujukan lampiran historis tanpa menggantungkan file pada report current. `snapshot_json` memakai schema versi terdefinisi, bukan storage bebas.

### 23. `sample_submissions`

`id BIGINT UNSIGNED !` PK auto increment; `project_id ID !` FK; `submitted_date D !`; `recorded_at TS !`; `actor_user_id ID ?` FK; `actor_name VARCHAR(160) ?`.

Index `(project_id,recorded_at)`, `(submitted_date)`. Banyak submission per project; hanya tanggal disimpan, tanpa draft/file karena source Ready to Submit tidak memilikinya.

### 24. `file_assets`

`id ID !` PK; `storage_disk VARCHAR(64) ! ='private'`; `storage_key VARCHAR(512) !`; `original_name VARCHAR(255) !`; `size_bytes BIGINT UNSIGNED !`; `mime_type VARCHAR(160) !`; `sha256 CHAR(64) !`; `uploaded_at TS !`; `uploaded_by_user_id ID ?` FK; `uploaded_by_name VARCHAR(160) !`; `source_kind VARCHAR(20) !` (`fa|sample|legacy-fa`).

Unique `(storage_disk,storage_key)`; index `(sha256,size_bytes)`. Binary berada di storage privat; path relatif tidak boleh berisi `..` atau URL publik. Per-file FA 10 MB, sample 1 MB menurut source; nama+hash duplikat dievaluasi pada scope report/version, penggantian nama sama konten berbeda memerlukan action eksplisit. Asset immutable dan tidak dihapus selama ada referensi current atau historis. Row baru hanya committed setelah file final ada dan checksum/ukuran diverifikasi; staging yang belum committed tidak masuk tabel. Cleanup orphan filesystem memakai inventaris DB, masa tenggang, dan pemeriksaan dua kali.

**Tambahan implementasi Phase 5 yang disetujui:** `file_assets.source_kind` juga menerima `drawing`. `project_workflows.drawing_asset_id ID ?` FK menunjuk file aktif; `process_history.drawing_asset_id ID ?` FK menahan referensi tiap upload/replacement. Keduanya `VARCHAR(128)` dengan `utf8mb4_bin` di MySQL. File privat lama tetap immutable dan dapat diunduh hanya melalui project/history terotorisasi. Jumlah tabel domain tetap 29.

### 25. `fa_report_files`

`fa_report_version_id BIGINT UNSIGNED !` FK → versions; `file_asset_id ID !` FK → assets; `legacy_attachment_id ID ?`; `position SMALLINT UNSIGNED ! =0`.

PK `(fa_report_version_id,file_asset_id)`; unique `(fa_report_version_id,position)`; index `(file_asset_id)`, `(legacy_attachment_id)`. Nama aktif berasal dari asset dan versi current; `legacy_file_batch_id` di tabel versi untuk rekonsiliasi IndexedDB termasuk batch lama yang masih dirujuk QC/history.

### 26. `sample_files`

`id BIGINT UNSIGNED !` PK auto increment; `project_id ID !` FK; `file_asset_id ID !` FK; `uploaded_at TS !`; `uploaded_by_user_id ID ?` FK; `uploaded_by_name VARCHAR(160) !`; `process_history_id BIGINT UNSIGNED ?` FK → process_history.

Unique `(project_id,file_asset_id)`; index `(project_id,uploaded_at)`, `(process_history_id)`. `projects.active_sample_file_id` menunjuk satu current file; row lama tetap ada untuk decision/archive. Attachment sample opsional, tidak mensyaratkan upload pada submission tanggal.

## Issue Log dan audit

### 27. `issues`

`id BIGINT UNSIGNED !` PK (numeric source); `project_id ID ?` FK; `project_code VARCHAR(128) ! =''`; `source VARCHAR(160) ! =''`; `part_code VARCHAR(128) ! =''`; `product_description VARCHAR(255) ! =''`; `date_found D !`; `error_description TEXT !`; `category VARCHAR(100) ! =''`; `prepared_by VARCHAR(160) !`; `found_by VARCHAR(160) !`; `action_text TEXT !`; `target_date D ?`; `status VARCHAR(12) ! ='Open'`; `date_closed D ?`; `remark TEXT ?`; `created_at TS !`; `updated_at TS !`.

Index `(project_id,status)`, `(status,date_found)`, `(part_code)`, `(project_code)`. FK project nullable; `project_code`/deskripsi snapshot tetap ada bila issue tanpa project atau project berubah. Relasi baru hanya ke project aktif; relasi existing boleh dipertahankan sesuai source. Closed boleh punya `date_closed`; kosong dari source jadi NULL.

### 28. `issue_history`

`id BIGINT UNSIGNED !` PK auto increment; `issue_id BIGINT UNSIGNED !` FK; `occurred_at TS !`; `actor_user_id ID ?` FK; `actor_name VARCHAR(160) !`; `summary TEXT !`.

Index `(issue_id,occurred_at,id)`. Append-only; sumber Phase 0 adalah state sesi, persistensi disetujui PRD §44.4.

### 29. `audit_events`

`id BIGINT UNSIGNED !` PK auto increment; `project_id ID ?` FK; `entity_type VARCHAR(64) !`; `entity_id ID !`; `action VARCHAR(80) !`; `actor_user_id ID ?` FK; `actor_name VARCHAR(160) !`; `occurred_at TS !`; `request_correlation_id ID ?`; `idempotency_key ID ?`; `request_fingerprint CHAR(64) ?`; `idempotency_result_json J ?`; `expected_lock_version BIGINT UNSIGNED ?`; `result_lock_version BIGINT UNSIGNED ?`; `change_summary TEXT ?`; `detail_json J ?`.

Unique `(idempotency_key)` untuk non-NULL anchor; index `(request_correlation_id)`, `(entity_type,entity_id,occurred_at)`, `(project_id,occurred_at)`, `(actor_user_id,occurred_at)`. **Correlation ID tidak unique**: seluruh event satu request boleh memakai nilai sama. Tepat satu event mutasi yang memakai key adalah anchor dengan `idempotency_key`, `request_fingerprint` dan hasil aman untuk replay; event lain memakai key NULL. Retry key sama + fingerprint sama mengembalikan hasil anchor tanpa mutasi baru; fingerprint berbeda ditolak. Anchor dan event lain committed dalam transaksi yang sama. `entity_id` generic tidak bisa FK ke semua tabel; service memvalidasi dan append dalam transaksi yang sama. JSON tidak menyimpan password, token, Base64, binary, atau data pribadi yang tidak dibutuhkan audit.

## Aturan lintas tabel sebelum DDL

Semua FK project/parent RESTRICT; user dinonaktifkan, bukan dihapus. FK actor nullable tetap memungkinkan rekonsiliasi legacy, sementara actor_name snapshot wajib. Untuk `offset_preparation_branches.project_id`, `fa_report_versions.project_id`, dan pointer active, parent/child dengan ID project sama diverifikasi lewat composite FK bila implementasi jelas, atau constraint transaksi dan tes integritas periodik. `lock_version` dan `updated_at` naik pada setiap mutasi agregat. `CHECK` untuk domain status, progress 0–100, completion all-or-none, dan lineage dapat diuji pada MySQL 8.4 lokal; parity Ubuntu menjadi gate deployment. Validasi server tetap wajib.
