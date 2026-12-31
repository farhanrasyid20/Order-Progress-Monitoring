# Existing system audit — Phase 0

## Scope dan sumber

Audit source pada HEAD `3475fb8`: `frontend/src/app`, `components`, `context`, `lib`, `types`, `data`, `tests`, dan `dokumentasi/architecture`. PRD backend adalah acuan requirement; temuan behavior di bawah merujuk source aktual. Tidak ada source, PRD, test, atau Git index yang diubah.

## Environment dan dependency

- Windows/PowerShell; Node `v24.13.1`, npm `11.8.0`, PHP CLI `8.2.12`, Composer `2.9.5` tersedia. PHP memuat `pdo_mysql`, `mysqli`, `fileinfo`, `openssl`, `mbstring`, `xml`, dan `zip` (`php -m`).
- `mysql` tidak ada pada PATH, tetapi `C:/xampp/mysql/bin/mysql.exe` dan `mysqld.exe` melaporkan **MariaDB 10.4.32**. Pada audit lanjutan 2026-12-27, server belum berjalan di port existing 3306 dan koneksi TCP ditolak; engine production Ubuntu belum dipilih. Keputusan stack terbaru menetapkan MariaDB XAMPP untuk development. Detail: `ENVIRONMENT_READINESS.md`.
- `backend/` hanya berisi `PRD-backend-laravel.md`; belum ada `composer.json`, Artisan, route, database, migration, atau API. Frontend `package.json` memakai Next `16.3.6`, React `19.2.8`, ExcelJS `^4.4.0`, TypeScript `^5`, Tailwind `^4`. Tidak ada dependency backend yang diinstal.
- Baseline lengkap: `dokumentasi/testing/BASELINE_TEST_REPORT.md`.

## Arsitektur frontend aktual

- Root layout: `UsersProvider → AuthProvider → BoardTypesProvider → AuthenticatedWorkflowProvider/WorkflowOrdersProvider → IssuesProvider → AppFrame` (`frontend/src/app/layout.tsx`). Route Groups `(auth)`, `(workspace)`, `(finish-closing)`, `(system)` tidak menambah layout. Ada 28 `page.tsx`; URL tetap sesuai `dokumentasi/architecture/ROUTE_MAPPING.md`.
- `context/workflow-provider.tsx` adalah pusat state `Order[]`, operasi project, stage, revision, cancellation, FA, submission, Local Storage, dan normalisasi legacy. `lib/workflow/` menyediakan eligibility/validation/queue. `context/issue-provider.tsx` menyimpan Issue Log dalam state sesi saja.
- `lib/auth/auth.ts` melakukan route gate berbasis role dan login demo; `components/layout/app-frame.tsx` menerapkan guard UI. Ini belum keamanan server.
- Entity aktual dan relasinya: `dokumentasi/backend/ENTITY_INVENTORY.md`; aturan: `BUSINESS_RULE_MAPPING.md`; transisi: `WORKFLOW_TRANSITION_MATRIX.md`; role: `ROLE_PERMISSION_MATRIX.md`; storage: `STORAGE_MAPPING.md`.

## Ketidaksesuaian PRD dan source

1. PRD §18.3 mengharapkan Issue Log bertahan lintas refresh/perangkat, tetapi `IssuesProvider` hanya `useState(initialIssues)` dan tidak memakai Local Storage. Ini target pengembangan, bukan behavior existing.
2. PRD §22.3 menyebut Save Draft dan submission attachment; `submitSample` hanya menerima tanggal submission, tanpa draft atau file. Jangan menciptakan keduanya tanpa keputusan scope.
3. `ProjectRole` memiliki `admin`/`manager` di type dan permission placeholder, tetapi akun UI dan `UserRole` hanya Superadmin, Designer, QC, Intern. Jangan membuat role server tambahan berdasarkan type saja.
4. Saat Phase 0 awal, PRD menetapkan MySQL dan client lokal MariaDB. Keputusan berikutnya telah menetapkan MariaDB XAMPP untuk development; engine deployment Ubuntu belum final.
5. Password demo (`password`) diperiksa di client; user data tidak memiliki password hash. Migrasi akun membutuhkan kebijakan aktivasi/reset, bukan mengimpor password demo sebagai credential nyata.
6. `Order` menyimpan snapshot utama dan display adapter datar sekaligus; pemetaan relasional harus menjaga ID, lineage, history, revision, dan status tanpa menganggap semua field sebagai tabel terpisah.

## Blocker dan batas audit

- Keputusan topologi frontend/backend, database target, strategi identitas pengguna, dan akses data browser lintas perangkat dibutuhkan sebelum fase yang menerapkannya. Lihat `RISK_ASSESSMENT.md` dan `IMPLEMENTATION_PLAN.md`.
- Audit ini tidak membaca Local Storage atau IndexedDB pengguna; tidak ada jaminan jumlah/validitas data aktual. Tidak ada backend, database, atau API untuk diuji pada Phase 0.

## Pembaruan keputusan environment 2026-12-27

Pengguna menyetujui PHP 8.2/Composer/MariaDB existing dari XAMPP untuk development, Laravel 12, Next.js existing, serta Ubuntu sebagai target deployment. PRD §44.1 dan dokumen environment diperbarui tanpa mengubah hasil audit source atau baseline Phase 0. Pada pemeriksaan pertama koneksi database menunggu server existing dinyalakan; PHP 8.2 dan MariaDB 10.4 memiliki risiko masa dukungan sebagaimana `UPGRADE_PLAN.md`.

Setelah pengguna menyalakan MariaDB XAMPP, query TCP read-only pada `127.0.0.1:3306` mengonfirmasi server MariaDB 10.4.32. `ENVIRONMENT_READINESS.md` mencatat bukti dan risiko koneksi. Engine/versi Ubuntu production tetap menunggu keputusan sebelum finalisasi database design Phase 2.
