# Implementation plan — keluaran Phase 0

## Pembaruan keputusan environment

Phase 1 telah diselesaikan untuk review pada Laragon PHP 8.3.38 dan MySQL 8.4.3, bukan XAMPP. Koneksi COTS development/testing telah terverifikasi pada datadir Laragon; akun dan grant dibatasi per schema. Database project lama diekspor dari salinan cold backup XAMPP dan tidak diimpor ke Laragon. Dua tabel `dbpraktikum8` belum dapat dibaca dan dicatat di `LEGACY_DATABASE_RECOVERY.md`. Rencana Phase 2–12 tetap menunggu gate dan persetujuan masing-masing, termasuk penetapan engine Ubuntu sebelum desain database final.

Isi berikut adalah rencana historis Phase 0 dan tetap dipertahankan sebagai jejak keputusan.

Rencana ini mengikuti urutan Phase 1–12 PRD §36. Ini bukan otorisasi untuk memulai Phase 1. Source of truth aturan existing adalah source frontend yang dipetakan dalam dokumen Phase 0; gap PRD/source berada di `RISK_ASSESSMENT.md`. Desain schema, endpoint, dan kebijakan final masih menunggu review fase masing-masing.

## Gate sebelum setiap perubahan

- Simpan baseline `dokumentasi/testing/BASELINE_TEST_REPORT.md`: TypeScript, ESLint, 168 test, build, dan 28 URL. Jalankan lagi setelah integrasi domain; catat deviasi terhadap baseline, bukan diam-diam mengubah frontend test untuk meloloskan hasil.
- Pertahankan URL, layout, provider lifecycle hingga kontrak API menggantikannya secara terkendali. Gunakan feature integration per domain; validasi read model dan action terhadap fixture source/tes existing.
- Untuk mutasi multi-user, tentukan policy action, validasi server, transaksi, expected version, audit actor, dan idempotency. Jangan memindahkan seluruh `Order` JSON sebagai satu tabel utama hanya untuk meniru Local Storage.
- Setiap fase berhenti pada gate review yang ditentukan PRD; khusus Phase 2 desain database harus disetujui sebelum migration domain.

| Fase | Pekerjaan terencana dari audit | Bukti/gate penyelesaian |
|---|---|---|
| 1 Foundation | Inisialisasi Laravel 12 pada `backend/` setelah persetujuan; gunakan PHP/Composer XAMPP existing, MariaDB existing tanpa mengubah konfigurasi XAMPP; route API, error/response shape, struktur sesuai kebutuhan aktual. | Aplikasi backend dapat dijalankan; koneksi MariaDB COTS teruji pada server existing; tidak ada logic domain prematur atau perubahan database project lain. |
| 2 Database design | Rinci atribut `ENTITY_INVENTORY.md`, cardinality nullable, lineage, history/snapshot, attachment, ID existing, indeks/unique/FK, timezone. Buat ERD, data dictionary, migration plan tanpa menjalankan migration domain. | Review dan persetujuan desain database eksplisit sesuai PRD. |
| 3 Auth/authorization | Ganti login demo dengan Sanctum, lifecycle user, role dan policy per action, audit. Integrasi auth frontend setelah kebijakan akun disetujui. | Tes login/logout/session, route/action matrix dan direct API denial; tidak ada akun demo auto-promote. |
| 4 Master data | Board type dan user management; jaga ID/status dan aturan nonaktif/hapus. | API + integrasi UI, tes role dan data referensi. |
| 5 Project/incoming | Project code/lineage/version, incoming design, drawing metadata, requirement awal, Issue Log sesuai keputusan persistensi, history. | Contract test create/edit/version-up/issue, compare project fixture. |
| 6 Converting | Route By Design/Production, tooling/rubber repeat, MI, sample progress, gate paralel. | Matrix kombinasi dan completion sesuai `parallel-preparation.test.cjs`, concurrency. |
| 7 Offset | Plan, branch submission, prepress, material/tooling/varnish, SPK, press, fingerprint/revision/lock. | Kasus urutan dan gate pada `offset-preparation.test.cjs` cocok. |
| 8 Finish/Closing | QC revision, FA, submission, sample decision, reactivation update-only, archive/history, queue. | Tes dua gate paralel, revision/history, status Return dan projection parity. |
| 9 Attachment/export | Upload/replace/download FA/sample/drawing sesuai sumber file yang tersedia; export/filter/date range. | Integritas checksum dan hak akses; hasil baris/filter/file dibanding frontend. |
| 10 Existing data migration | Backup browser terotorisasi, dry-run import idempotent, mapping ID, attachment batch, rekonsiliasi, cutover bertahap. | Jumlah/ID/reference/checksum cocok; rollback/read-only tervalidasi; persetujuan cutover. |
| 11 Final verification | Backend test, frontend 168+ baseline, TypeScript, ESLint, build, API/DB/security/manual checks. | Report regresi dengan setiap selisih dijelaskan. |
| 12 Deployment | Konfigurasi produksi, backup/recovery, migration procedure, log/monitoring, CI/CD bila diperlukan. | Runbook dan deployment review. |

## Urutan keputusan dan dependensi

1. **Sebelum Phase 1:** persetujuan melanjutkan Phase 1; nyalakan dan verifikasi koneksi MariaDB existing. Topologi origin development `localhost:3000`/`localhost:8000` direncanakan; konfigurasi Sanctum diverifikasi saat integrasi. Ikuti `ENVIRONMENT_READINESS.md` dan `UPGRADE_PLAN.md`.
2. **Sebelum database design Phase 2 difinalisasi:** konfirmasi engine dan versi database deployment Ubuntu, lalu review entity nullable, legacy ID, actor history, attachment references, timezone, konkurensi, dan perbedaan engine; jangan menebak data browser nyata.
3. **Sebelum Phase 3/5:** kebijakan akun/role dan daftar browser sumber; proses cutover dirancang walau import dilakukan Phase 10.
4. **Sebelum Phase 8/9:** keputusan gap Issue Log/Ready to Submit/export dan kebijakan attachment; fitur baru dipisahkan dari klaim parity existing.

## Pekerjaan Phase 0 yang selesai

Audit environment dan source, baseline, entity/relationship inventory, role/permission matrix, workflow transition, business rule, storage, frontend/backend mapping, serta risk assessment. Semua berbasis HEAD frontend yang sama; tidak ada Laravel, database, API, atau integrasi frontend yang dibuat.
