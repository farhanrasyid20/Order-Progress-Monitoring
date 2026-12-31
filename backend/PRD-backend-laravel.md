# PRODUCT REQUIREMENTS DOCUMENT (PRD)

# Backend Development — Customer Order Tracking System (COTS)

## 1. Document Information

| Information | Description |
|---|---|
| Project Name | Customer Order Tracking System (COTS) |
| Repository | order-progress-monitoring |
| Document | PRD Backend Development |
| Version | 1.0 |
| Frontend | Next.js, React, TypeScript, Tailwind CSS |
| Backend | Laravel |
| Database | MySQL 8.4 LTS; development memakai Laragon MySQL 8.4.3, production Ubuntu sementara ditargetkan MySQL 8.4 LTS dan diverifikasi parity sebelum deployment |
| Architecture | REST API — Separate Frontend and Backend |
| Authentication | Laravel Sanctum |
| Development Status | Backend Development |
| Document Status | Initial Specification |

## 2. Background

Customer Order Tracking System (COTS) merupakan aplikasi yang digunakan untuk mengelola dan memonitor proses pengerjaan project customer, mulai dari penerimaan desain, preparation, production, quality control, hingga penyelesaian dan pengarsipan project.

Frontend COTS telah memiliki implementasi antarmuka, workflow, validasi, pengelolaan project, attachment, history, revision, filtering, dan export data.

Saat ini, sebagian besar pengelolaan data dan business logic masih berjalan pada sisi frontend menggunakan Local Storage dan IndexedDB.

Pendekatan tersebut memiliki keterbatasan dalam penggunaan aplikasi secara multi-user, keamanan data, konsistensi data, pengelolaan akses, penyimpanan attachment, dan sinkronisasi antarperangkat.

Oleh karena itu, diperlukan pengembangan backend menggunakan Laravel dan database relasional sebagai pusat pengelolaan data dan business logic aplikasi.

Pengembangan backend tidak bertujuan untuk merancang ulang workflow existing, melainkan memindahkan tanggung jawab pengelolaan data dan validasi bisnis dari client ke server secara terstruktur.

## 3. Existing System Condition

Kondisi aplikasi sebelum implementasi backend:

- Frontend menggunakan Next.js, React, TypeScript, dan Tailwind CSS.
- Struktur frontend telah direstrukturisasi berdasarkan domain Workspace, Finish / Closing, dan System.
- Seluruh business logic existing masih menjadi referensi utama implementasi.
- Data aplikasi sebagian besar disimpan menggunakan Local Storage.
- Attachment tertentu disimpan menggunakan IndexedDB.
- Authentication dan authorization masih bergantung pada implementasi frontend.
- Backend dan database terpusat belum diimplementasikan.
- Workflow provider mengelola state, workflow transition, validation, revision, history, dan persistence.
- Berdasarkan laporan restrukturisasi terakhir, 168 existing automated tests telah lulus.
- TypeScript checking, ESLint, dan production build telah lulus.
- Sebanyak 28 route halaman dipertahankan selama restrukturisasi.

Seluruh kondisi tersebut wajib diverifikasi kembali melalui audit source code sebelum implementasi backend dimulai.

## 4. Project Objectives

Tujuan pengembangan backend:

1. Membangun backend menggunakan Laravel.
2. Membangun database relasional menggunakan MySQL 8.4 LTS; development memakai Laragon 8.4.3 dan parity Ubuntu menjadi gate sebelum deployment production.
3. Menyediakan REST API untuk seluruh kebutuhan frontend.
4. Memindahkan persistence data dari browser ke database terpusat.
5. Mengimplementasikan authentication dan authorization pada server.
6. Memindahkan business validation dan workflow enforcement ke backend.
7. Mendukung penggunaan aplikasi secara multi-user.
8. Menjamin konsistensi dan integritas data project.
9. Menyediakan penyimpanan attachment secara terpusat.
10. Menyediakan audit trail dan project history yang konsisten.
11. Mempertahankan seluruh fungsi dan tampilan frontend existing.
12. Menyiapkan fondasi aplikasi untuk deployment dan pengembangan selanjutnya.

## 5. Scope of Development

### 5.1 In Scope

- Laravel project initialization.
- Backend architecture.
- Database design.
- Entity Relationship Diagram.
- Database migration.
- Eloquent models dan relationships.
- Authentication.
- Authorization.
- User management sesuai fitur existing.
- Master data.
- Board Type Management.
- Project management.
- Incoming Design.
- Issue Log.
- Converting workflow.
- Offset workflow.
- Quality Control.
- FA Report.
- Ready to Submit.
- Sample Decision.
- History & Archive.
- Attachment management.
- Search, filtering, sorting, dan pagination sesuai kebutuhan.
- Excel export integration.
- API validation.
- Error handling.
- Database transaction.
- Concurrency control.
- Data migration strategy.
- Frontend API integration.
- Backend testing.
- API documentation.
- Deployment preparation.

### 5.2 Out of Scope

- Redesign UI/UX frontend.
- Perubahan layout, warna, typography, dan navigation.
- Penambahan workflow bisnis baru.
- Penghapusan workflow existing.
- Perubahan role dan permission tanpa persetujuan.
- Penambahan fitur bisnis yang tidak tersedia pada frontend.
- Penggantian Next.js dengan Laravel Blade.
- Penggunaan microservices tanpa kebutuhan yang terverifikasi.
- Integrasi layanan eksternal yang tidak diperlukan.
- Deployment production tanpa persetujuan.
- Commit, push, dan merge otomatis tanpa persetujuan pengguna.

## 6. Core Development Principles

### 6.1 Functional Equivalence

Seluruh behavior aplikasi sebelum dan sesudah integrasi backend harus tetap setara secara fungsional.

Input yang sama harus menghasilkan output, validation, workflow transition, dan status bisnis yang sama, kecuali perubahan keamanan server yang memang diperlukan dan telah didokumentasikan.

### 6.2 Frontend Preservation

Frontend existing merupakan referensi utama untuk:

- Tampilan.
- Navigation.
- User interaction.
- Workflow.
- Form.
- Validation message.
- Status.
- Role dan permission.
- Revision.
- History.
- Export.
- Attachment behavior.

Jangan melakukan redesign atau rewrite frontend secara menyeluruh.

### 6.3 Backend as Source of Truth

Setelah suatu modul selesai diintegrasikan, backend menjadi sumber data utama untuk modul tersebut.

Frontend tidak boleh menjadi satu-satunya pihak yang menentukan:

- Authorization.
- Workflow transition.
- Completion gate.
- Completion lock.
- Project status.
- Revision eligibility.
- Reactivation eligibility.
- Data integrity.

Seluruh keputusan bisnis yang bersifat kritis wajib divalidasi kembali oleh backend.

### 6.4 Incremental Integration

Integrasi dilakukan secara bertahap berdasarkan domain.

Jangan mengganti seluruh Local Storage dan IndexedDB dalam satu tahap tanpa strategi migrasi dan verifikasi.

### 6.5 No Unrelated Changes

Jangan memperbaiki, mengoptimalkan, atau mengubah bagian aplikasi yang tidak berkaitan dengan scope pengembangan backend tanpa persetujuan.

## 7. Technology Stack

| Layer | Technology |
|---|---|
| Frontend Framework | Next.js |
| Frontend Library | React |
| Frontend Language | TypeScript |
| Styling | Tailwind CSS |
| Backend Framework | Laravel 12 untuk development awal |
| Backend Language | PHP 8.3.38 dari Laragon untuk development |
| Database | MySQL 8.4 LTS; Laragon 8.4.3 untuk development, MySQL 8.4 LTS sebagai target sementara production Ubuntu |
| ORM | Eloquent ORM |
| Authentication | Laravel Sanctum |
| Authorization | Laravel Policies, Gates, Middleware |
| API Architecture | REST API |
| Data Format | JSON |
| File Management | Laravel Filesystem |
| Database Migration | Laravel Migration |
| Database Seeding | Laravel Seeder |
| Backend Testing | PHPUnit atau Pest |
| Dependency Management | Composer existing dan npm |
| Version Control | Git |

Gunakan versi Laravel, PHP, database relasional, dan Composer yang saling kompatibel dengan environment development dan deployment. Masa dukungan keamanan harus dipantau sesuai rencana upgrade environment.

Jangan menentukan versi framework secara sembarangan sebelum melakukan environment audit.

## 8. System Architecture

Gunakan pendekatan modular monolith.

Frontend dan backend tetap berada dalam satu repository, tetapi memiliki dependency, konfigurasi, dan tanggung jawab yang terpisah.

Alur komunikasi:

```text
User
  |
  v
Next.js Frontend
  |
  v
REST API
  |
  v
Laravel Middleware
  |
  v
Controller
  |
  v
Form Request / Authorization
  |
  v
Service / Action
  |
  v
Eloquent Model
  |
  v
Database relasional (MySQL Laragon untuk development)
```

Attachment dikelola melalui Laravel Filesystem dengan metadata dan hubungan attachment disimpan pada database.

Controller bertanggung jawab mengatur request dan response.

Service atau Action bertanggung jawab terhadap business logic dan workflow operation.

Model bertanggung jawab terhadap representasi data dan relationship.

Policy bertanggung jawab terhadap authorization.

Form Request bertanggung jawab terhadap request validation.

Jangan menempatkan seluruh business logic dalam controller.

## 9. Repository Structure

Target struktur repository:

```text
order-progress-monitoring/
├── backend/
│   ├── app/
│   ├── bootstrap/
│   ├── config/
│   ├── database/
│   ├── public/
│   ├── routes/
│   ├── storage/
│   ├── tests/
│   ├── .env.example
│   ├── artisan
│   ├── composer.json
│   ├── PRD-backend-laravel.md
│   └── README.md
│
├── frontend/
│   ├── public/
│   ├── src/
│   ├── tests/
│   ├── package.json
│   ├── PRD-pemetaan-folder.md
│   └── README.md
│
├── dokumentasi/
│   ├── architecture/
│   ├── backend/
│   ├── database/
│   ├── api/
│   └── testing/
│
└── README.md
```

Pertahankan struktur frontend hasil restrukturisasi sebelumnya.

Jangan membuat folder kosong yang tidak memiliki tanggung jawab aktual.

## 10. Backend Folder Architecture

Gunakan struktur Laravel standar dengan pengelompokan berdasarkan domain aplikasi.

```text
backend/
├── app/
│   ├── Actions/
│   │   ├── Workspace/
│   │   ├── FinishClosing/
│   │   └── System/
│   │
│   ├── Enums/
│   │
│   ├── Exceptions/
│   │
│   ├── Http/
│   │   ├── Controllers/
│   │   │   └── Api/
│   │   │       └── V1/
│   │   │           ├── Auth/
│   │   │           ├── Workspace/
│   │   │           │   ├── Converting/
│   │   │           │   └── Offset/
│   │   │           ├── FinishClosing/
│   │   │           └── System/
│   │   ├── Middleware/
│   │   ├── Requests/
│   │   └── Resources/
│   │
│   ├── Models/
│   ├── Policies/
│   ├── Providers/
│   │
│   ├── Services/
│   │   ├── Auth/
│   │   ├── Workspace/
│   │   │   ├── Converting/
│   │   │   └── Offset/
│   │   ├── FinishClosing/
│   │   ├── System/
│   │   ├── Workflow/
│   │   ├── Storage/
│   │   └── Export/
│   │
│   └── Support/
│
├── database/
│   ├── factories/
│   ├── migrations/
│   └── seeders/
│
├── routes/
│   ├── api.php
│   ├── web.php
│   └── console.php
│
├── storage/
└── tests/
    ├── Feature/
    └── Unit/
```

Struktur tersebut merupakan target konseptual.

Sesuaikan dengan kebutuhan aktual berdasarkan hasil audit. Jangan membuat abstraction, repository pattern, service layer tambahan, atau folder yang tidak diperlukan.

Gunakan konvensi penamaan Laravel dan PSR-4.

## 11. Existing System Audit

Sebelum menulis implementasi backend, lakukan audit menyeluruh terhadap frontend.

### 11.1 Audit Sources

Periksa:

- Seluruh route pada `frontend/src/app`.
- Seluruh component berdasarkan domain.
- Workflow provider.
- Authentication provider.
- Users provider.
- Board Types provider.
- Issues provider.
- Workflow helpers.
- Storage helpers.
- TypeScript interfaces dan types.
- Validation.
- Export utilities.
- Existing automated tests.
- Dokumentasi architecture.
- Existing PRD yang masih tersedia.

### 11.2 Audit Requirements

Identifikasi:

- Seluruh entity dan atribut data.
- Seluruh relationship.
- Seluruh role.
- Seluruh permission.
- Seluruh workflow stage.
- Seluruh status dan status transition.
- Seluruh completion requirement.
- Seluruh parallel workflow.
- Seluruh revision behavior.
- Seluruh attachment type.
- Seluruh Local Storage key.
- Seluruh IndexedDB database, object store, dan schema.
- Seluruh filtering dan export behavior.
- Seluruh legacy-data handling.

### 11.3 Audit Deliverables

Buat dokumentasi:

```text
dokumentasi/backend/EXISTING_SYSTEM_AUDIT.md
dokumentasi/backend/BUSINESS_RULE_MAPPING.md
dokumentasi/backend/ROLE_PERMISSION_MATRIX.md
dokumentasi/backend/WORKFLOW_TRANSITION_MATRIX.md
dokumentasi/backend/STORAGE_MAPPING.md
dokumentasi/backend/FRONTEND_BACKEND_MAPPING.md
```

Jangan mengasumsikan aturan bisnis yang tidak ditemukan pada source code.

Apabila terdapat ketidaksesuaian antara UI, source code, test, dan dokumentasi, laporkan sebelum mengimplementasikan aturan tersebut.

## 12. Database Design

Database harus dirancang berdasarkan struktur data dan business logic aktual pada frontend.

Gunakan database relasional dengan foreign key, unique constraint, index, dan transaction yang sesuai.

### 12.1 Database Domains

Database harus mendukung domain berikut:

| Domain | Data yang Dikelola |
|---|---|
| Authentication | User, role, permission, session |
| Master Data | Data referensi existing |
| Board Type | Board type dan atribut terkait |
| Project | Identitas dan informasi project |
| Incoming Design | Data penerimaan project dan design |
| Converting | Preparation dan production |
| Offset | Preparation dan production |
| Quality Control | Pemeriksaan dan revision |
| FA Report | Report, return status, attachment |
| Ready to Submit | Persiapan submission |
| Sample Decision | Keputusan dan revision sample |
| Issue Log | Issue dan informasi penyelesaian |
| Attachment | Metadata dan lokasi file |
| History | Riwayat project dan perubahan |
| Archive | Project completed dan archived |
| Audit | Aktivitas pengguna dan perubahan penting |

### 12.2 Proposed Entity Candidates

Entity awal yang perlu dianalisis:

```text
users
roles
permissions
role_permissions
projects
board_types
workflow_stages
project_workflow_stages
project_requirements
quality_control_records
fa_reports
fa_report_attachments
sample_submissions
sample_decisions
issues
attachments
project_histories
project_revisions
activity_logs
```

Daftar tersebut bukan schema final.

Entity harus ditambah, digabung, atau disesuaikan berdasarkan hasil audit kebutuhan aktual.

Jangan membuat tabel hanya karena tercantum pada contoh PRD.

### 12.3 Database Requirements

- Gunakan primary key yang konsisten.
- Gunakan foreign key untuk relationship yang relevan.
- Pertahankan mapping identifier existing.
- Gunakan unique constraint sesuai aturan bisnis.
- Gunakan index pada kolom yang sering digunakan untuk pencarian, filter, dan relationship.
- Gunakan tipe data sesuai kebutuhan aktual.
- Gunakan decimal untuk data yang memerlukan presisi numerik.
- Gunakan timestamp yang konsisten.
- Tentukan timezone penyimpanan dan tampilan.
- Jangan menggunakan JSON sebagai pengganti seluruh struktur relasional.
- Gunakan JSON hanya untuk kebutuhan yang memang sesuai, seperti snapshot history atau metadata fleksibel.
- Hindari duplikasi data yang tidak diperlukan.
- Jangan menggunakan cascade delete yang berpotensi menghilangkan project history atau attachment penting.
- Gunakan database transaction untuk operasi yang melibatkan beberapa entity.
- Pertahankan informasi revision dan audit.

### 12.4 Database Documentation

Sebelum migration final dibuat, siapkan:

```text
dokumentasi/database/DATABASE_DESIGN.md
dokumentasi/database/DATA_DICTIONARY.md
dokumentasi/database/ENTITY_RELATIONSHIP_DIAGRAM.md
dokumentasi/database/DATABASE_MIGRATION_PLAN.md
```

Dokumentasi harus menjelaskan:

- Nama tabel.
- Fungsi tabel.
- Nama kolom.
- Tipe data.
- Nullable.
- Default value.
- Primary key.
- Foreign key.
- Unique constraint.
- Index.
- Relationship.
- Business constraint.

ERD dan database design harus mendapatkan review sebelum implementasi migration domain bisnis.

## 13. Authentication

Gunakan Laravel Sanctum untuk autentikasi frontend first-party.

Prioritaskan session-based SPA authentication menggunakan secure cookie apabila topologi deployment mendukungnya.

Authentication harus mendukung behavior existing:

- Login.
- Logout.
- Current authenticated user.
- Session validation.
- Session expiration.
- Unauthorized access handling.
- Password verification.
- Account status validation sesuai aturan existing.

Password wajib disimpan menggunakan Laravel Hash.

Jangan menyimpan password dalam plaintext.

Jangan menggunakan Local Storage sebagai sumber kebenaran authentication.

Konfigurasikan CSRF protection, CORS, session domain, stateful domain, dan cookie security sesuai environment.

Endpoint kandidat:

```text
POST /api/v1/auth/login
POST /api/v1/auth/logout
GET  /api/v1/auth/me
```

Untuk Sanctum SPA authentication, gunakan mekanisme CSRF cookie Laravel yang sesuai.

## 14. Authorization and Permission

Authorization wajib diterapkan pada backend.

Frontend permission hanya digunakan untuk mengatur tampilan dan ketersediaan interaksi pengguna.

Backend wajib memverifikasi permission setiap request yang membutuhkan akses.

Gunakan Laravel Policies, Gates, dan Middleware sesuai kebutuhan.

Authorization harus mencakup:

- Akses halaman dan data.
- Akses berdasarkan role.
- Create.
- Read.
- Update.
- Delete jika memang diizinkan.
- Workflow transition.
- Revision.
- Cancellation.
- Reactivation.
- Attachment upload dan download.
- Export.

Role dan permission wajib mengikuti implementasi frontend existing.

Jangan menciptakan role baru atau memperluas akses tanpa persetujuan.

User yang tidak memiliki permission tidak boleh dapat melakukan operasi hanya dengan memanggil endpoint secara langsung.

## 15. User Management

Implementasikan pengelolaan user berdasarkan fitur existing.

Data user harus memiliki identifier yang konsisten.

Backend bertanggung jawab terhadap:

- Validasi identitas user.
- Password hashing.
- Role assignment.
- Account status.
- Permission.
- Hubungan user dengan PIC atau aktivitas project.

Jangan menambahkan fitur registration publik apabila tidak tersedia pada sistem existing.

Jangan menghapus user yang masih memiliki hubungan dengan project history tanpa mekanisme yang menjaga integritas data.

## 16. Master Data and Board Type Management

Implementasikan seluruh master data berdasarkan hasil audit.

Backend harus mendukung operasi yang telah tersedia pada frontend.

Ketentuan:

- Validasi data duplikat.
- Pertahankan identifier.
- Pertahankan relationship dengan project.
- Pertahankan aturan penggunaan master data.
- Jangan menghapus master data yang masih digunakan tanpa aturan bisnis yang jelas.
- Pastikan perubahan master data tidak merusak project lama.
- Pertahankan behavior Board Type Management.

Jangan menambah kategori master data yang tidak dibutuhkan.

## 17. Project Management

Backend bertanggung jawab terhadap lifecycle project.

Implementasi mencakup:

- Project creation.
- Project information.
- Project identifier.
- Project classification.
- PIC assignment.
- Preparation type.
- Project status.
- Workflow initialization.
- Project detail.
- Project update.
- Project cancellation.
- Project completion.
- Project history.
- Project archive.

Seluruh field dan validation harus mengikuti frontend existing.

Project creation dan workflow initialization yang saling berkaitan harus dilakukan secara atomic menggunakan database transaction.

Project status tidak boleh diubah secara bebas tanpa validasi business rule.

## 18. Workspace Module

### 18.1 Dashboard

Backend menyediakan data yang diperlukan untuk dashboard existing.

Pertahankan perhitungan summary, jumlah project, status, dan informasi workload berdasarkan aturan yang sudah berlaku.

### 18.2 Incoming Design

Implementasikan:

- Penerimaan project.
- Informasi design.
- Project requirement.
- Attachment.
- PIC.
- Workflow initialization.
- Save Draft.
- Save & Continue.
- Validasi sebelum perpindahan stage.

### 18.3 Issue Log

Implementasikan persistence Issue Log pada database.

Pertahankan:

- Field existing.
- Status issue.
- Hubungan issue dengan project atau workflow sesuai source code.
- PIC dan informasi terkait.
- History atau informasi penyelesaian yang tersedia.

Issue Log tidak boleh hilang setelah browser refresh atau pergantian perangkat.

## 19. Converting Workflow

Implementasikan seluruh workflow Converting sesuai business logic existing.

### 19.1 Converting by Design

Pertahankan seluruh stage preparation dan design yang tersedia pada frontend.

### 19.2 Converting by Production

Implementasikan seluruh tahapan production existing, termasuk:

- Order Tooling.
- Order Rubber.
- Material Request.
- Sample Progress.

Nama stage, urutan, requirement, dan kondisi transition harus mengikuti source code.

### 19.3 Parallel Preparation

Backend wajib mendukung parallel preparation sesuai aturan existing.

Penyelesaian satu proses tidak boleh secara otomatis menyelesaikan proses lain apabila requirement belum terpenuhi.

Backend harus menghitung eligibility perpindahan stage berdasarkan seluruh kondisi yang diperlukan.

### 19.4 Requirement Validation

Pertahankan:

- Required fields.
- Required attachment.
- Requirement status.
- Completion gate.
- Completion lock.
- Save Draft.
- Save & Continue.
- Revision behavior.
- Legacy-data handling.

Jangan menyederhanakan parallel workflow menjadi sequential workflow apabila behavior existing berbeda.

## 20. Offset Workflow

Implementasikan seluruh workflow Offset berdasarkan source code existing.

Cakupan mencakup tahapan seperti:

- Prepress.
- Prepress Preparation.
- Tooling.
- Varnish.
- Press.
- Tahapan preparation dan production lain yang ditemukan melalui audit.

Backend wajib mempertahankan seluruh kombinasi urutan penyelesaian proses yang valid.

Verifikasi kembali seluruh skenario penyelesaian Offset yang sebelumnya telah diuji, termasuk 38 urutan penyelesaian apabila masih sesuai dengan implementasi aktual.

Jangan menentukan urutan workflow baru berdasarkan asumsi.

Pertahankan parallel preparation, requirement validation, completion gate, dan completion lock.

## 21. Workflow Engine

Business logic workflow harus dikelola secara terpusat pada backend melalui Service atau Action yang sesuai.

Workflow engine bertanggung jawab terhadap:

- Workflow initialization.
- Stage eligibility.
- Stage transition.
- Requirement validation.
- Parallel preparation.
- Parallel finishing.
- Completion gate.
- Completion lock.
- Revision.
- Reactivation.
- Cancellation.
- Project completion.
- History recording.

### 21.1 Transition Validation

Setiap transition wajib memverifikasi:

1. User memiliki permission.
2. Project berada pada kondisi yang valid.
3. Current stage sesuai dengan state database.
4. Requirement telah terpenuhi.
5. Transition diperbolehkan.
6. Project tidak berada pada kondisi locked yang melarang operasi.
7. Tidak terdapat perubahan data yang menyebabkan request menjadi stale.

### 21.2 Atomic Transition

Perubahan stage, status, requirement, dan history yang saling berkaitan harus dilakukan dalam satu database transaction.

Apabila salah satu operasi gagal, perubahan database terkait harus dibatalkan.

### 21.3 Completion Lock

Project atau stage yang telah completed tidak boleh dimodifikasi apabila aturan existing melarangnya.

Pengecualian seperti revision dan FA Report reactivation harus mengikuti business rule yang telah tersedia.

### 21.4 Global Cancel Project

Pertahankan mekanisme Global Cancel Project.

Backend harus memastikan cancellation diterapkan secara konsisten terhadap seluruh workflow terkait.

Project history dan attachment tidak boleh dihapus hanya karena project dibatalkan.

## 22. Finish / Closing Module

Implementasikan seluruh menu Finish / Closing:

- QC Check.
- FA Report.
- Ready to Submit.
- Sample Decision.
- History & Archive.

Seluruh project eligibility, status, queue, filtering, dan transition harus mengikuti frontend existing.

### 22.1 Quality Control

Implementasikan:

- QC checking.
- QC result.
- QC requirement.
- QC revision.
- QC revision history.
- Transition sesuai hasil pemeriksaan.

### 22.2 FA Report

Implementasikan:

- FA Report creation.
- FA Report detail.
- FA Report update.
- Multiple attachment.
- Add attachment.
- Replace attachment.
- Remove attachment.
- Replace all attachments.
- Duplicate attachment prevention.
- FA Report return status.
- FA Report history.
- Reactivation.

Return status wajib mempertahankan nilai bisnis existing:

```text
Pending
Returned
Not return
```

Ketentuan:

- Pending menahan project pada completion gate terkait.
- Returned dan Not return dapat memenuhi gate FA Report apabila requirement lain telah terpenuhi.
- Ready to Submit tetap menjadi bagian dari parallel finishing gate.
- Reactivation hanya diperbolehkan sesuai kondisi existing, yaitu pada FA Report completed dengan status Not return.
- Update FA Report tidak boleh membuat project baru.
- Update tidak boleh menghilangkan history sebelumnya.
- Maksimum ukuran attachment FA Report adalah 10 MB per file.
- Pencegahan duplikasi harus mengikuti definisi existing.
- Validasi attachment dan status wajib diterapkan pada backend.

Pertahankan default filter Pending dan aturan queue FA Report yang sudah berlaku pada frontend.

### 22.3 Ready to Submit

Implementasikan:

- Submission requirement.
- Submission detail.
- Submission attachment jika tersedia.
- Submission status.
- Save Draft.
- Completion validation.
- Hubungan dengan parallel finishing gate.

### 22.4 Sample Decision

Implementasikan:

- Sample decision.
- Decision validation.
- Revision.
- Revision history.
- Project completion sesuai hasil decision.

### 22.5 History & Archive

Implementasikan:

- Completed project.
- Archived project.
- Project detail.
- Project history.
- Revision history.
- Attachment history sesuai behavior existing.
- Search.
- Filter.
- Export.

History tidak boleh hilang akibat perubahan status atau perpindahan project.

## 23. Attachment and File Storage

Pindahkan tanggung jawab penyimpanan attachment ke Laravel Filesystem.

Database menyimpan metadata dan relationship file.

File fisik disimpan menggunakan storage disk yang sesuai.

Metadata kandidat:

- Attachment ID.
- Project ID.
- Related entity.
- Attachment type.
- Original filename.
- Stored filename.
- Storage path.
- MIME type.
- File size.
- Uploaded by.
- Uploaded at.
- Revision information jika diperlukan.

### 23.1 File Validation

Backend wajib memvalidasi:

- File size.
- Allowed file type.
- MIME type.
- File content sesuai kebutuhan keamanan.
- Duplicate file sesuai aturan existing.
- User permission.
- Related project eligibility.

### 23.2 File Security

- Jangan menggunakan nama file pengguna sebagai storage path tanpa sanitization.
- Gunakan private storage untuk attachment yang membutuhkan authorization.
- Download file harus melalui mekanisme akses yang terotorisasi.
- Jangan mengekspos file sensitif melalui public URL tanpa kontrol akses.
- Jangan mempercayai MIME type yang dikirim client saja.

### 23.3 File Replacement

Penggantian file harus menjaga konsistensi antara database dan filesystem.

File lama tidak boleh dihapus sebelum file pengganti berhasil disimpan dan perubahan database berhasil diselesaikan.

Sediakan mekanisme cleanup atau compensating action apabila operasi gagal.

Pertahankan file historis apabila diperlukan oleh aturan revision dan history existing.

### 23.4 File Migration

Attachment existing pada IndexedDB harus memiliki strategi migrasi yang dapat diverifikasi.

Jangan menghapus attachment dari browser sebelum file berhasil dipindahkan dan diverifikasi pada backend.

## 24. Search, Filter, Sorting, and Pagination

Backend harus mendukung seluruh search dan filtering yang tersedia pada frontend.

Filter harus mengikuti kebutuhan aktual setiap menu, termasuk:

- Search keyword.
- PIC.
- Preparation type.
- Project status.
- Return status.
- Date range.
- Filter lain yang ditemukan melalui audit.

Nilai All harus memiliki behavior yang sama dengan frontend existing.

Pagination dapat digunakan untuk efisiensi pengambilan data, tetapi tidak boleh mengubah tampilan atau behavior pagination existing tanpa persetujuan.

Filtering harus diterapkan sebelum pagination.

Summary, jumlah data, dan export harus konsisten dengan definisi filter yang digunakan.

## 25. Excel Export

Pertahankan seluruh fitur Excel Export existing.

Backend harus menyediakan data yang sesuai dengan:

- Menu aktif.
- Search.
- Filter.
- Date range.
- User permission.
- Sorting jika relevan.
- Scope data.

Apabila seluruh filter berada pada kondisi All, export harus mencakup seluruh data yang relevan dan diizinkan, bukan hanya data pada halaman pagination aktif.

Pertahankan format, nama kolom, urutan kolom, dan isi Excel existing.

Export generation dapat tetap berada pada frontend pada tahap awal apabila tidak mengurangi keamanan atau konsistensi data.

Pemindahan export generation ke backend harus dilakukan berdasarkan kebutuhan aktual, bukan sekadar untuk mengganti implementasi existing.

## 26. REST API Design

Gunakan API versioning:

```text
/api/v1/
```

Endpoint harus dikelompokkan berdasarkan resource dan domain.

### 26.1 Proposed Endpoint Groups

```text
/api/v1/auth
/api/v1/users
/api/v1/master-data
/api/v1/board-types
/api/v1/dashboard
/api/v1/projects
/api/v1/incoming-design
/api/v1/issues
/api/v1/converting
/api/v1/offset
/api/v1/quality-control
/api/v1/fa-reports
/api/v1/ready-to-submit
/api/v1/sample-decisions
/api/v1/history
/api/v1/attachments
/api/v1/exports
```

Daftar endpoint merupakan rancangan awal.

Endpoint final harus ditentukan berdasarkan kebutuhan frontend dan business operation aktual.

### 26.2 HTTP Methods

| Method | Purpose |
|---|---|
| GET | Retrieve data |
| POST | Create resource atau business action |
| PUT | Full resource update jika diperlukan |
| PATCH | Partial update |
| DELETE | Delete resource jika diizinkan |

Workflow transition, cancellation, revision, dan reactivation dapat menggunakan action endpoint yang eksplisit.

Jangan menggunakan generic update endpoint untuk melewati validasi workflow.

### 26.3 API Response

Gunakan response JSON yang konsisten.

Contoh success response:

```json
{
  "success": true,
  "message": "Operation completed successfully.",
  "data": {}
}
```

Contoh validation error:

```json
{
  "success": false,
  "message": "Validation failed.",
  "errors": {
    "field": [
      "Validation message."
    ]
  }
}
```

Response contract final harus konsisten dengan Laravel API Resources dan kebutuhan frontend.

### 26.4 HTTP Status Codes

| Status | Description |
|---|---|
| 200 | Successful request |
| 201 | Resource created |
| 204 | Successful operation without response body |
| 401 | Unauthenticated |
| 403 | Forbidden |
| 404 | Resource not found |
| 409 | Data or workflow conflict |
| 413 | Payload too large |
| 419 | CSRF or session-related failure |
| 422 | Validation failed |
| 429 | Too many requests |
| 500 | Internal server error |

## 27. Multi-user and Concurrency

Backend harus mendukung penggunaan aplikasi oleh beberapa user secara bersamaan.

Sistem harus mencegah:

- Lost update.
- Duplicate project creation akibat repeated request.
- Duplicate workflow transition.
- Double submission.
- Perubahan project yang sudah completed tanpa izin.
- Overwrite terhadap data yang telah diperbarui user lain.
- History yang tidak konsisten.

Gunakan database transaction, unique constraint, locking, atau optimistic concurrency sesuai kebutuhan aktual.

Request yang menggunakan state lama harus ditolak atau ditangani secara eksplisit.

Frontend harus menampilkan feedback yang sesuai dan mengambil ulang data terbaru ketika terjadi conflict.

Jangan menggunakan last-write-wins untuk operasi bisnis kritis tanpa evaluasi.

## 28. Frontend Integration

Pertahankan struktur frontend hasil restrukturisasi.

Tambahkan API integration layer yang terorganisasi.

Target konseptual:

```text
frontend/src/
├── app/
├── components/
├── context/
├── hooks/
├── lib/
│   ├── api/
│   │   ├── client.ts
│   │   ├── auth/
│   │   ├── workspace/
│   │   ├── finish-closing/
│   │   └── system/
│   ├── workflow/
│   ├── storage/
│   ├── validation/
│   └── utils/
└── types/
```

### 28.1 API Client

API client harus mendukung:

- Base URL.
- Authentication credentials.
- CSRF handling.
- JSON request.
- Multipart upload.
- Error handling.
- Session expiration.
- Request cancellation apabila diperlukan.
- Consistent response parsing.

### 28.2 Provider Integration

Provider existing harus diadaptasi secara bertahap untuk mengambil data dari backend.

Pertahankan provider hierarchy dan lifecycle selama tidak terdapat kebutuhan teknis yang mengharuskan perubahan.

Jangan menghapus workflow provider secara langsung.

Pisahkan secara bertahap:

- UI state.
- Form state.
- Server data.
- Business validation.
- Workflow operation.
- Persistence.

Frontend boleh mempertahankan validasi untuk user experience, tetapi backend tetap menjadi validator final.

### 28.3 UI Preservation

Jangan mengubah:

- Sidebar.
- Header.
- Dashboard layout.
- Table layout.
- Form layout.
- Modal layout.
- Button placement.
- Typography.
- Color.
- Responsive layout.
- Existing navigation.
- Existing URL.

Loading, error, session expiration, dan conflict feedback yang diperlukan akibat integrasi backend harus menggunakan pola UI existing.

### 28.4 No Silent Fallback

Modul yang sudah terintegrasi tidak boleh secara diam-diam kembali menggunakan Local Storage ketika API gagal.

Tampilkan error yang sesuai.

Jangan membuat dua sumber data authoritative untuk entity yang sama.

## 29. Existing Data Migration

Sediakan strategi migrasi data dari Local Storage dan IndexedDB.

### 29.1 Data Inventory

Identifikasi:

- Storage key.
- Data schema.
- Entity identifier.
- Relationship.
- Project state.
- Workflow state.
- Attachment.
- History.
- Revision.
- Legacy data.

### 29.2 Migration Strategy

Tahapan migrasi:

1. Export atau backup data existing.
2. Validasi format data.
3. Mapping data lama ke schema database.
4. Identifikasi duplicate dan invalid record.
5. Dry-run migration.
6. Import data ke database.
7. Verifikasi jumlah dan relationship data.
8. Verifikasi project status dan workflow.
9. Verifikasi attachment.
10. Verifikasi history.
11. Dokumentasikan hasil migrasi.
12. Aktifkan backend sebagai source of truth setelah disetujui.

### 29.3 Migration Safety

- Jangan menghapus Local Storage secara otomatis.
- Jangan menghapus IndexedDB secara otomatis.
- Jangan mengirim password plaintext dari storage lama.
- Jangan mengimpor credential yang tidak memenuhi standar keamanan.
- Jangan menimpa data database tanpa aturan conflict resolution.
- Jangan menjalankan migration data production tanpa persetujuan.
- Migration harus dapat dijalankan ulang tanpa menghasilkan duplikasi yang tidak diinginkan.

Apabila data browser berasal dari beberapa perangkat, identifikasi konflik dan duplikasi sebelum penggabungan.

## 30. Security Requirements

Backend wajib menerapkan:

- Authentication.
- Authorization.
- Request validation.
- CSRF protection sesuai metode authentication.
- CORS configuration.
- Password hashing.
- Rate limiting.
- Mass assignment protection.
- SQL injection prevention.
- Secure file upload.
- Secure file download.
- Sensitive data protection.
- Session security.
- Error response sanitization.

Jangan menyimpan credential pada source code.

Jangan commit file `.env`.

Jangan mengembalikan stack trace, database credential, atau informasi internal kepada client pada production.

Gunakan HTTPS pada deployment production.

Jangan mempercayai role, PIC, project status, completion flag, atau permission yang dikirim frontend tanpa validasi server.

## 31. Error Handling

Implementasikan error handling yang konsisten.

Kategori error:

- Authentication error.
- Authorization error.
- Validation error.
- Resource not found.
- Workflow conflict.
- Concurrent update conflict.
- File upload error.
- Database error.
- Internal server error.

Error response harus dapat diproses oleh frontend.

Informasi teknis yang sensitif hanya boleh dicatat pada server log yang terlindungi.

Jangan menyembunyikan kegagalan operasi dengan success response.

## 32. Audit Trail and History

Backend harus mencatat aktivitas bisnis yang relevan.

Audit trail kandidat:

- Project creation.
- Project update.
- Workflow transition.
- Requirement completion.
- Revision.
- Cancellation.
- Reactivation.
- FA Report status update.
- Attachment replacement.
- Project completion.

Informasi history dapat mencakup:

- Actor.
- Action.
- Related entity.
- Previous state.
- New state.
- Timestamp.
- Notes jika diperlukan.

History harus mempertahankan behavior existing dan tidak dapat diubah secara bebas oleh user biasa.

Jangan mencatat password, session token, atau credential dalam audit log.

## 33. Environment Configuration

Sediakan konfigurasi development dan production yang terpisah.

Backend `.env.example` minimal mendokumentasikan kebutuhan:

```text
APP_NAME
APP_ENV
APP_KEY
APP_DEBUG
APP_URL

DB_CONNECTION
DB_HOST
DB_PORT
DB_DATABASE
DB_USERNAME
DB_PASSWORD

SESSION_DRIVER
SESSION_DOMAIN
SANCTUM_STATEFUL_DOMAINS

FILESYSTEM_DISK
FRONTEND_URL
```

Frontend `.env.example` mendokumentasikan API base URL yang diperlukan.

Contoh environment development:

```text
Frontend : http://localhost:3000
Backend  : http://localhost:8000
Database : MySQL 8.4.3 dari Laragon (port 3306 untuk development)
```

Port dan konfigurasi aktual harus mengikuti environment yang tersedia.

Jangan menggunakan credential production untuk development.

## 34. Performance Requirements

Backend harus mendukung pengambilan data secara efisien.

Ketentuan:

- Hindari N+1 query.
- Gunakan eager loading sesuai kebutuhan.
- Gunakan database index.
- Gunakan pagination apabila diperlukan.
- Hindari mengambil attachment binary pada list endpoint.
- Hindari response yang berisi data tidak diperlukan.
- Gunakan query filtering yang konsisten.
- Pertimbangkan streaming untuk export berukuran besar.

Jangan menambahkan caching, queue, Redis, atau infrastruktur tambahan tanpa kebutuhan aktual.

Target performa kuantitatif ditentukan setelah baseline dan kebutuhan penggunaan diketahui.

## 35. Testing Strategy

### 35.1 Existing Frontend Tests

Pertahankan seluruh existing automated tests.

Jalankan baseline sebelum implementasi.

Perubahan test hanya diperbolehkan apabila diperlukan untuk menyesuaikan integration contract, tanpa melemahkan assertion bisnis.

### 35.2 Backend Unit Tests

Uji:

- Business rule.
- Workflow transition.
- Completion gate.
- Completion lock.
- Revision eligibility.
- Reactivation eligibility.
- Parallel workflow.
- Validation helper.

### 35.3 Backend Feature Tests

Uji:

- Authentication.
- Authorization.
- API response.
- Project creation.
- Master data.
- Converting.
- Offset.
- Finish / Closing.
- Attachment.
- Search dan filter.
- Export data.
- History.
- Concurrency conflict.

### 35.4 Database Tests

Uji:

- Foreign key.
- Unique constraint.
- Relationship.
- Transaction rollback.
- Migration.
- Data integrity.

Gunakan database testing yang terpisah dari database development dan production.

### 35.5 Regression Testing

Bandingkan behavior frontend sebelum dan sesudah integrasi.

Verifikasi:

- Seluruh route.
- Seluruh role.
- Seluruh workflow.
- Seluruh status transition.
- Seluruh completion gate.
- Seluruh revision.
- Seluruh attachment operation.
- Seluruh search dan filter.
- Seluruh export.
- Seluruh history.

### 35.6 Manual Testing

Manual testing melalui browser dilakukan oleh pengguna atau pihak yang diberi persetujuan.

Jangan menjalankan browser automation tanpa persetujuan pengguna.

Jangan menyatakan functional equivalence hanya berdasarkan production build yang berhasil.

## 36. Development Phases

### Phase 0 — Audit and Planning

- Environment audit.
- Frontend source audit.
- Baseline verification.
- Business rule mapping.
- Workflow transition mapping.
- Role permission mapping.
- Storage mapping.
- Backend implementation plan.

Deliverable: audit report dan implementation plan.

### Phase 1 — Laravel Foundation

- Laravel initialization.
- Environment configuration.
- Database connection development.
- API routing.
- Response handling.
- Error handling.
- Backend folder architecture.

Deliverable: Laravel foundation yang dapat dijalankan.

### Phase 2 — Database Design

- Entity identification.
- Relationship mapping.
- ERD.
- Data dictionary.
- Database migration design.
- Database constraint design.

Deliverable: database design yang siap direview.

Jangan melanjutkan ke migration domain bisnis sebelum database design disetujui.

### Phase 3 — Authentication and Authorization

- User model.
- Role dan permission.
- Sanctum authentication.
- Middleware.
- Policy.
- Authentication endpoint.
- Frontend authentication integration.

Deliverable: authentication dan authorization berbasis server.

### Phase 4 — Master Data and System

- Master data.
- Board Type Management.
- User management sesuai scope.
- API integration.
- Testing.

### Phase 5 — Project and Incoming Design

- Project entity.
- Incoming Design.
- Project creation.
- Requirement.
- Workflow initialization.
- Attachment foundation.
- Issue Log.
- API integration.

### Phase 6 — Converting Workflow

- Converting by Design.
- Converting by Production.
- Order Tooling.
- Order Rubber.
- Material Request.
- Sample Progress.
- Parallel preparation.
- Completion validation.
- API integration.

### Phase 7 — Offset Workflow

- Offset preparation.
- Offset production.
- Seluruh stage existing.
- Parallel workflow.
- Completion gate.
- API integration.

### Phase 8 — Finish / Closing

- QC Check.
- FA Report.
- Ready to Submit.
- Sample Decision.
- Parallel finishing.
- Revision.
- Reactivation.
- History & Archive.
- API integration.

### Phase 9 — Attachment and Export Completion

- Seluruh attachment type.
- File replacement.
- File access.
- File validation.
- Excel export.
- Search dan filtering consistency.

### Phase 10 — Existing Data Migration

- Backup.
- Dry-run.
- Data import.
- Attachment migration.
- Data reconciliation.
- Verification.
- Controlled cutover.

### Phase 11 — Final Verification

- Backend tests.
- Frontend tests.
- TypeScript checking.
- ESLint.
- Production build.
- API verification.
- Database verification.
- Security verification.
- Manual testing.

### Phase 12 — Deployment Preparation

- Production configuration.
- Deployment documentation.
- Database migration procedure.
- Backup procedure.
- Recovery procedure.
- Logging.
- Monitoring.
- CI/CD preparation sesuai kebutuhan.

## 37. Documentation Requirements

Seluruh dokumentasi harus mencerminkan implementasi aktual.

Target dokumentasi:

```text
dokumentasi/
├── architecture/
│   ├── PROJECT_STRUCTURE.md
│   ├── FILE_MIGRATION_MAP.md
│   └── ROUTE_MAPPING.md
│
├── backend/
│   ├── EXISTING_SYSTEM_AUDIT.md
│   ├── BACKEND_ARCHITECTURE.md
│   ├── BUSINESS_RULE_MAPPING.md
│   ├── ROLE_PERMISSION_MATRIX.md
│   ├── WORKFLOW_TRANSITION_MATRIX.md
│   ├── STORAGE_MAPPING.md
│   ├── FRONTEND_BACKEND_MAPPING.md
│   └── IMPLEMENTATION_PROGRESS.md
│
├── database/
│   ├── DATABASE_DESIGN.md
│   ├── DATA_DICTIONARY.md
│   ├── ENTITY_RELATIONSHIP_DIAGRAM.md
│   └── DATABASE_MIGRATION_PLAN.md
│
├── api/
│   ├── API_DOCUMENTATION.md
│   └── openapi.yaml
│
└── testing/
    ├── BASELINE_TEST_REPORT.md
    ├── BACKEND_TEST_REPORT.md
    ├── REGRESSION_TEST_REPORT.md
    └── MANUAL_TEST_CHECKLIST.md
```

Pertahankan dokumentasi hasil restrukturisasi sebelumnya.

API documentation harus mencakup:

- Endpoint.
- Method.
- Authentication.
- Permission.
- Request.
- Response.
- Validation.
- Error response.
- Business rule.

## 38. Git and Branch Management

Pengembangan backend wajib dilakukan pada branch khusus.

Nama branch yang direkomendasikan:

```text
feature/backend-laravel
```

Branch backend harus dibuat dari commit frontend yang telah diverifikasi dan disetujui.

Pastikan hasil restrukturisasi frontend telah memiliki checkpoint Git yang jelas sebelum membuat branch backend.

Ketentuan:

- Periksa branch aktif.
- Periksa Git working directory.
- Periksa tracked dan untracked changes.
- Periksa stash.
- Jangan menghapus perubahan existing.
- Jangan melakukan reset.
- Jangan berpindah branch tanpa kebutuhan dan persetujuan.
- Jangan melakukan commit tanpa persetujuan.
- Jangan melakukan push tanpa persetujuan.
- Jangan melakukan merge tanpa persetujuan.
- Jangan menambahkan `.env`, credential, atau attachment pengguna ke Git.

## 39. Acceptance Criteria

Backend dianggap memenuhi requirement apabila:

### Architecture

- Laravel berhasil dijalankan.
- Frontend dan backend memiliki tanggung jawab yang jelas.
- Struktur folder terorganisasi.
- API contract terdokumentasi.

### Database

- Database schema sesuai kebutuhan aktual.
- Migration berhasil pada environment testing.
- Relationship valid.
- Data integrity terjaga.
- Existing data migration telah diverifikasi.

### Authentication and Authorization

- Login dan logout berjalan.
- Session berjalan.
- Permission diterapkan pada server.
- Unauthorized operation ditolak.

### Business Logic

- Seluruh workflow existing berjalan.
- Parallel preparation berjalan.
- Parallel finishing berjalan.
- Completion gate berjalan.
- Completion lock berjalan.
- Revision berjalan.
- Reactivation berjalan.
- Cancellation berjalan.
- History dipertahankan.

### Frontend

- Tampilan tetap sama.
- Layout tetap sama.
- Navigation tetap sama.
- URL tetap sama.
- User interaction tetap setara.
- Seluruh modul yang telah diintegrasikan menggunakan backend sebagai source of truth.

### Attachment

- Upload berjalan.
- Download berjalan.
- Multiple attachment berjalan.
- Replacement berjalan.
- Duplicate prevention berjalan.
- File authorization berjalan.
- File lama tidak hilang tanpa alasan bisnis yang valid.

### Verification

- Backend tests lulus.
- Existing frontend tests lulus atau perubahan baseline telah dijelaskan dan disetujui.
- TypeScript checking lulus.
- ESLint lulus.
- Production build lulus.
- Tidak terdapat regression baru yang belum diselesaikan.
- Manual testing telah dilakukan dan disetujui.

## 40. Strict Business Logic Preservation Policy

Business logic existing merupakan referensi utama implementasi backend.

Dilarang:

- Mengubah workflow tanpa persetujuan.
- Mengubah urutan stage tanpa persetujuan.
- Mengubah requirement tanpa persetujuan.
- Mengubah status bisnis tanpa persetujuan.
- Menghapus parallel workflow.
- Menyederhanakan completion gate.
- Menghapus completion lock.
- Mengubah revision behavior.
- Mengubah reactivation behavior.
- Menghapus history.
- Mengubah role dan permission tanpa persetujuan.
- Mengubah format export tanpa persetujuan.
- Mengubah tampilan frontend tanpa persetujuan.

Pemindahan business logic dari frontend ke backend diperbolehkan apabila menghasilkan behavior yang setara.

Implementasi PHP tidak harus menyalin struktur TypeScript secara literal, tetapi seluruh aturan, kondisi, input, output, dan efek bisnis wajib dipertahankan.

Apabila ditemukan business rule yang ambigu atau saling bertentangan, dokumentasikan dan minta persetujuan sebelum mengubahnya.

## 41. Implementation Control Policy

Pengembangan backend tidak boleh dilakukan sekaligus dalam satu task besar.

Setiap phase wajib memiliki:

1. Scope.
2. Implementation plan.
3. Dependency.
4. Implementation.
5. Verification.
6. Documentation.
7. Final report.
8. Review dan approval.

Jangan melanjutkan ke phase berikutnya tanpa persetujuan pengguna.

Apabila ditemukan blocker, regression, atau ketidaksesuaian requirement, hentikan bagian implementasi yang terdampak dan laporkan.

Jangan memaksakan implementasi berdasarkan asumsi.

Prioritas pengerjaan:

1. Keamanan data.
2. Integritas data.
3. Business logic preservation.
4. Functional equivalence.
5. Authorization.
6. Stabilitas aplikasi.
7. Maintainability.
8. Performance.
9. Kesempurnaan struktur folder.

## 42. Implementation Report

Setiap phase harus menghasilkan laporan:

- Phase yang dikerjakan.
- Branch aktif.
- Scope implementasi.
- File baru.
- File yang diubah.
- Database migration yang dibuat.
- API endpoint yang dibuat.
- Business rule yang diimplementasikan.
- Frontend integration yang dilakukan.
- Hasil pengujian.
- Perbandingan baseline.
- Existing issues.
- New issues.
- Blocker.
- Penyimpangan dari PRD.
- Keterbatasan.
- Rekomendasi phase berikutnya.

Jangan menyatakan seluruh backend selesai apabila hanya sebagian domain yang telah diimplementasikan.

## 43. Definition of Done

Pengembangan backend COTS dianggap selesai apabila seluruh phase yang disetujui telah diimplementasikan, seluruh domain existing telah terintegrasi, database menjadi sumber data utama, authentication dan authorization diterapkan pada server, attachment tersimpan secara aman, dan seluruh workflow telah diverifikasi.

Frontend harus tetap memiliki tampilan dan behavior bisnis yang setara dengan versi sebelum integrasi backend.

Seluruh dokumentasi harus diperbarui sesuai implementasi aktual.

Deployment, commit, push, dan merge tetap membutuhkan persetujuan pengguna.

## 44. Phase 0 Audit Decisions and Clarifications

Berdasarkan hasil Phase 0 — Audit and Planning, keputusan berikut menjadi acuan pengembangan backend dan menggantikan ketentuan sebelumnya apabila terdapat pertentangan.

### 44.1 Technology Stack

Target teknologi development yang disetujui:

- PHP 8.3.38 dari Laragon.
- Laravel 12.
- MySQL 8.4.3 dari Laragon.
- Laravel Sanctum.
- Composer existing yang kompatibel.
- Next.js frontend existing.
- Ubuntu sebagai target deployment; MySQL 8.4 LTS menjadi target sementara production. Verifikasi versi patch, collation, SQL mode, dan parity DDL/query pada Ubuntu adalah gate sebelum deployment, bukan penghambat implementasi lokal.

Versi final package dan koneksi database harus diverifikasi pada environment development dan deployment. Rencana upgrade PHP dan Laravel sebelum akhir dukungan keamanan berada di `dokumentasi/backend/UPGRADE_PLAN.md`; status verifikasi berada di `dokumentasi/backend/ENVIRONMENT_READINESS.md`.

Jangan menghapus atau mengganti instalasi XAMPP existing tanpa persetujuan pengguna.

### 44.2 Role and Permission

Pertahankan empat role aktual:

- Superadmin.
- Designer.
- QC.
- Intern.

Role admin dan manager yang ditemukan pada TypeScript type tidak boleh diaktifkan sebagai role produk tanpa persetujuan.

Authorization backend harus ditentukan berdasarkan permission per aksi, bukan hanya akses halaman.

### 44.3 Authentication

Ganti mekanisme demo login dengan autentikasi server menggunakan Laravel Sanctum.

Jangan menggunakan password demo sebagai credential akun production.

Pertahankan identitas user yang diperlukan untuk relationship dan history.

Mekanisme aktivasi akun ditentukan pada Phase 3.

### 44.4 Issue Log

Implementasikan persistence Issue Log menggunakan database.

Perubahan ini merupakan peningkatan persistence yang disetujui sebagai bagian dari pengembangan backend, tanpa mengubah tampilan dan interaksi existing.

### 44.5 Ready to Submit

Pertahankan behavior Ready to Submit berdasarkan source code aktual.

Jangan menambahkan Save Draft, attachment submission, field baru, atau status baru yang tidak tersedia pada implementasi existing.

Pertahankan submission date, validation, workflow transition, dan parallel finishing gate.

Ketentuan ini menggantikan requirement Save Draft dan submission attachment pada Bab 22.3.

### 44.6 Existing Data Preservation

Jangan menghapus Local Storage, IndexedDB, atau data existing.

Strategi migrasi final ditentukan setelah inventaris data aktual dan persetujuan pemilik data.

### 44.7 Database Design

Sebanyak 22 kelompok entity kandidat yang ditemukan pada Phase 0 merupakan inventaris awal, bukan jumlah tabel final.

Database schema, relationship, normalization, constraint, dan ERD ditentukan pada Phase 2 berdasarkan kebutuhan aktual.

### 44.8 Implementation Approval

Seluruh keputusan yang belum final harus diselesaikan sebelum implementasi phase terkait.

Jangan menambahkan fitur bisnis baru berdasarkan asumsi atau ketidaksesuaian dokumentasi.

### 44.9 Keputusan review Phase 2

- Pengguna menyetujui prinsip rancangan 29 tabel domain COTS. Tabel infrastruktur Laravel dihitung dan didokumentasikan terpisah; tidak dibuat tabel bisnis baru tanpa kebutuhan yang terbukti.
- Timezone bisnis adalah `Asia/Jakarta`. Timestamp database disimpan sebagai UTC; nilai date-only tidak dikonversi timezone.
- Role produk hanya Superadmin, Designer, QC, dan Intern. Akun dinonaktifkan, bukan dihapus fisik. ID, kode project, actor snapshot, dan seluruh histori existing dipertahankan.
- `project_workflows` menjadi sumber tunggal stage/status workflow dan nilai display yang diperlukan source. Field display tidak diduplikasi di `projects` dan hanya berubah sebagai bagian dari aksi workflow transaksional.
- Sanctum SPA memakai autentikasi session/cookie. ID user string dan kolom `password_hash` memerlukan konfigurasi model Authenticatable yang sesuai; akun impor tanpa hash tidak dapat login sampai diaktivasi. Session file yang dipakai saat ini tidak memerlukan tabel `sessions`.
- File yang masih dirujuk data current atau history tidak dihapus. Upload/replacement memakai staging privat, hash/ukuran, promosi file sebelum commit metadata, dan cleanup orphan yang terverifikasi; database transaction tidak dianggap transaksi filesystem.
- `request_correlation_id` boleh berulang pada beberapa event satu request. `idempotency_key` hanya ditaruh pada satu anchor event per mutasi dan unik untuk mengendalikan retry; keduanya tidak disamakan.
- Notification read dan opsi MANF Join 1 tetap mengikuti perilaku browser existing. Drawing lama dipindahkan sebatas metadata serta binary asli yang tersedia dan dapat diverifikasi, tanpa menganggap object URL sebagai file persisten.
- Akun migration development/testing terpisah dari akun runtime. `cots_app` tidak mendapat DDL. Parity Ubuntu diverifikasi sebelum deployment production.
