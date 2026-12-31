# PRODUCT REQUIREMENTS DOCUMENT (PRD)

# COTS — Project Structure Refactoring & Architecture Standardization

| Informasi | Keterangan |
|---|---|
| Project Name | Customer Order Tracking System (COTS) |
| Repository | order-progress-monitoring |
| Application | Design Workload System |
| Document Type | Technical Product Requirements Document |
| Document Version | 1.0 |
| Document Status | Ready for Implementation |
| Document Location | frontend/PRD-pemetaan-folder.md |
| Technology | Next.js, React, TypeScript |
| Scope | Project Structure & Frontend Architecture |

---

## 1. Background

Customer Order Tracking System (COTS) merupakan aplikasi yang digunakan untuk mengelola dan memantau proses pengerjaan project, mulai dari Incoming Design, Converting, Offset, hingga Finish / Closing dan History & Archive.

Seiring dengan bertambahnya fitur aplikasi, jumlah halaman, komponen, provider, business logic, dan fungsi pendukung mengalami peningkatan.

Saat ini, beberapa file dari berbagai fitur masih berada dalam satu folder tanpa pengelompokan yang cukup jelas, terutama pada:

`frontend/src/components/workflow/`

Kondisi tersebut menyebabkan:

- Sulit menemukan file yang berkaitan dengan fitur tertentu.
- Komponen dari berbagai proses bercampur dalam satu folder.
- Sulit memahami hubungan antara halaman, komponen, dan business logic.
- Struktur project menjadi kurang efisien untuk maintenance.
- Pengembangan fitur baru berpotensi meningkatkan kompleksitas struktur.
- Integrasi frontend dengan backend pada tahap berikutnya menjadi lebih sulit.

Oleh karena itu, diperlukan restrukturisasi folder dan file berdasarkan tanggung jawab, kategori menu, dan fitur aplikasi.

Restrukturisasi menggunakan pendekatan project sebelumnya, yaitu Solusi Digital Pemilihan Duta Wisata Kota Batam Tahun 2026, sebagai referensi pemisahan halaman, komponen, layout, context, business logic, data, dan pengujian.

Restrukturisasi ini tidak bertujuan mengubah tampilan maupun fungsi aplikasi yang sudah berjalan.

---

## 2. Objectives

### 2.1 Primary Objectives

- Menghasilkan struktur project yang rapi, konsisten, dan mudah dipahami.
- Mengelompokkan halaman dan komponen berdasarkan kategori menu sidebar.
- Memisahkan komponen khusus fitur dengan komponen yang digunakan bersama.
- Memisahkan UI, global state, business logic, storage, dan data.
- Mempermudah pencarian dan maintenance file.
- Mempermudah pengembangan fitur pada masa mendatang.
- Mempersiapkan frontend untuk integrasi backend.
- Mempertahankan seluruh fungsi dan tampilan aplikasi existing.

### 2.2 Success Indicators

Restrukturisasi dianggap berhasil apabila:

- Setiap fitur memiliki lokasi file yang jelas.
- Tidak terdapat broken import.
- Tidak terdapat duplicate component.
- Seluruh URL existing tetap dapat digunakan.
- Seluruh workflow berjalan seperti sebelum restrukturisasi.
- Data existing tetap dapat diakses.
- Tidak terdapat regression baru.
- Dokumentasi struktur project tersedia.

---

## 3. Scope of Work

### 3.1 In Scope

Restrukturisasi mencakup:

- Struktur root project.
- Struktur frontend.
- App Router dan page organization.
- Layout organization.
- Component organization.
- Workflow component organization.
- Context dan provider organization.
- Business logic organization.
- Storage organization.
- Export helpers.
- Hooks.
- Types.
- Data dan fixtures.
- Import dan dependency references.
- Existing test references.
- Dokumentasi arsitektur project.

### 3.2 Out of Scope

Task ini tidak mencakup:

- Penambahan fitur baru.
- Redesign aplikasi.
- Perubahan UI/UX.
- Perubahan business logic.
- Perubahan workflow.
- Perubahan database schema.
- Implementasi backend.
- Integrasi API.
- Perubahan authentication.
- Perubahan role dan permission.
- Pembuatan automation testing baru.
- Deployment.
- Git commit dan push.

Task ini merupakan structural refactoring, bukan feature development.

---

## 4. Current Project Structure

Berdasarkan struktur project saat ini, repository memiliki susunan utama sebagai berikut:

```text
order-progress-monitoring/
├── backend/
├── frontend/
│   ├── .next/
│   ├── node_modules/
│   ├── public/
│   ├── src/
│   ├── tests/
│   ├── .gitignore
│   ├── eslint.config.mjs
│   ├── next-env.d.ts
│   ├── next.config.ts
│   ├── package-lock.json
│   ├── package.json
│   ├── postcss.config.mjs
│   ├── PRD-pemetaan-folder.md
│   ├── README.md
│   ├── tsconfig.json
│   └── tsconfig.tsbuildinfo
├── package-lock.json
└── README.md
```

Struktur tersebut merupakan gambaran awal berdasarkan project yang tersedia.

Sebelum implementasi, seluruh struktur aktual wajib diaudit untuk memastikan lokasi file, dependency, konfigurasi, dan penggunaan masing-masing komponen.

Folder generated seperti `.next/`, `node_modules/`, dan file build cache tidak termasuk dalam restrukturisasi source code.

Folder `backend/` yang sudah tersedia harus dipertahankan. Isi dan konfigurasi backend tidak boleh diubah dalam task ini.

---

## 5. Architecture Principles

Struktur project harus mengikuti prinsip berikut.

### 5.1 Feature-Based Organization

File dikelompokkan berdasarkan fitur atau domain aplikasi.

File yang berkaitan dengan satu fitur harus memiliki lokasi yang mudah ditemukan.

### 5.2 Separation of Concerns

Setiap bagian aplikasi memiliki tanggung jawab yang jelas:

- Page bertanggung jawab terhadap halaman dan routing.
- Component bertanggung jawab terhadap tampilan dan interaksi.
- Context bertanggung jawab terhadap shared state.
- Business logic bertanggung jawab terhadap aturan proses.
- Storage bertanggung jawab terhadap penyimpanan data.
- Types bertanggung jawab terhadap definisi struktur data.
- Hooks bertanggung jawab terhadap reusable React behavior.

### 5.3 Single Source of Truth

Setiap komponen, provider, dan business logic harus memiliki satu lokasi utama.

Tidak diperbolehkan membuat salinan file hanya untuk memenuhi struktur folder baru.

### 5.4 Reusability

Komponen yang digunakan oleh beberapa fitur harus ditempatkan pada folder shared yang sesuai dengan cakupan penggunaannya.

### 5.5 Backward Compatibility

Restrukturisasi tidak boleh mengubah behavior aplikasi existing, termasuk URL, workflow, data persistence, dan permission.

### 5.6 Minimal Structural Changes

Pemindahan file harus dilakukan secara proporsional.

Jangan memecah file menjadi terlalu banyak file kecil apabila tidak diperlukan.

Jangan membuat folder kosong atau placeholder yang belum memiliki fungsi.

---

## 6. Application Domain Organization

Pengelompokan utama aplikasi mengikuti kategori sidebar existing.

### 6.1 Workspace

Workspace mencakup:

- Dashboard.
- Incoming Design.
- Issue Log.
- Converting.
  - Order Tooling.
  - Order Rubber.
  - Material Request / MI.
  - Sample Progress.
- Offset.
  - Seluruh submenu Offset existing.

Converting by Design dan Converting by Production tetap berada dalam domain Converting.

### 6.2 Finish / Closing

Finish / Closing mencakup:

- QC Check.
- FA Report.
- Ready to Submit.
- Sample Decision.
- History & Archive.

### 6.3 System

System mencakup:

- Master Data.
- Board Type Management.

### 6.4 Authentication

Authentication mencakup seluruh halaman, komponen, provider, dan helper yang berkaitan dengan:

- Login.
- Logout.
- Session.
- Authentication.
- Authorization.
- Change Password.
- User Profile, apabila tersedia.

### 6.5 Shared

Shared mencakup komponen dan fungsi yang digunakan oleh lebih dari satu fitur atau domain.

Pengelompokan Shared harus ditentukan berdasarkan penggunaan aktual, bukan hanya berdasarkan nama file.

---

## 7. Target Root Project Structure

Struktur root project yang menjadi acuan:

```text
order-progress-monitoring/
├── frontend/
│   ├── public/
│   ├── src/
│   ├── tests/
│   ├── PRD-pemetaan-folder.md
│   ├── README.md
│   └── configuration files
│
├── backend/
│   └── existing files
│
├── dokumentasi/
│   └── architecture/
│       ├── PROJECT_STRUCTURE.md
│       ├── FILE_MIGRATION_MAP.md
│       └── ROUTE_MAPPING.md
│
└── README.md
```

Ketentuan:

- Pertahankan seluruh konfigurasi root existing.
- Pertahankan file PRD pada `frontend/PRD-pemetaan-folder.md`.
- Jangan memindahkan PRD tanpa persetujuan.
- Jangan menghapus package-lock.json atau configuration file tanpa audit.
- Folder dokumentasi digunakan untuk menyimpan hasil restrukturisasi.
- Folder backend existing tidak termasuk dalam implementasi refactoring.

---

## 8. Target Frontend Structure

Struktur utama frontend yang diharapkan:

```text
frontend/
├── public/
├── src/
│   ├── app/
│   ├── components/
│   ├── context/
│   ├── data/
│   ├── hooks/
│   ├── lib/
│   └── types/
├── tests/
├── PRD-pemetaan-folder.md
├── README.md
├── package.json
├── package-lock.json
├── tsconfig.json
├── next.config.ts
├── eslint.config.mjs
└── configuration files
```

### 8.1 Folder Responsibilities

| Folder | Tanggung Jawab |
|---|---|
| public | Logo, gambar, icon, dan static assets |
| app | Routing, halaman, dan layout |
| components | UI dan feature components |
| context | Global state dan provider |
| data | Mock data, seed data, dan initial data |
| hooks | Reusable React hooks |
| lib | Business logic, storage, export, dan utilities |
| types | TypeScript interfaces dan type definitions |
| tests | Existing automated tests dan fixtures |

Struktur aktual dapat disesuaikan berdasarkan hasil audit tanpa menghilangkan prinsip pemisahan tanggung jawab.

---

## 9. App Router Architecture

### 9.1 Objective

Mengelompokkan halaman berdasarkan kategori sidebar tanpa mengubah URL existing.

Gunakan Next.js Route Groups apabila sesuai dengan arsitektur aplikasi saat ini.

Route Groups menggunakan nama folder dalam tanda kurung dan tidak menjadi bagian dari URL.

### 9.2 Target Structure

```text
src/app/
├── layout.tsx
├── page.tsx
├── globals.css
│
├── (auth)/
│   └── login/
│       └── page.tsx
│
├── (workspace)/
│   ├── dashboard/
│   │   └── page.tsx
│   │
│   ├── incoming-design/
│   │   └── page.tsx
│   │
│   ├── issue-log/
│   │   └── page.tsx
│   │
│   ├── converting/
│   │   ├── tooling-progress/
│   │   │   └── page.tsx
│   │   ├── rubber-progress/
│   │   │   └── page.tsx
│   │   ├── material-request/
│   │   │   └── page.tsx
│   │   └── sample-progress/
│   │       └── page.tsx
│   │
│   └── offset/
│       └── existing-routes/
│
├── (finish-closing)/
│   ├── quality-control/
│   │   └── page.tsx
│   ├── fa-report/
│   │   └── page.tsx
│   ├── submit-sample/
│   │   └── page.tsx
│   ├── after-sample/
│   │   └── page.tsx
│   └── history-archive/
│       └── page.tsx
│
└── (system)/
    ├── master-data/
    │   └── page.tsx
    └── board-type-management/
        └── page.tsx
```

Nama route pada struktur tersebut merupakan panduan awal.

Seluruh route segment harus diverifikasi berdasarkan source code aktual sebelum pemindahan.

`existing-routes/` merupakan ilustrasi untuk seluruh route Offset existing, bukan folder yang harus dibuat secara literal.

### 9.3 URL Preservation

| Menu | URL Existing yang Harus Dipertahankan |
|---|---|
| Dashboard | /dashboard, apabila sesuai route aktual |
| Order Tooling | /converting/tooling-progress |
| Material Request | /converting/material-request |
| QC Check | /quality-control |
| FA Report | /fa-report |
| Ready to Submit | /submit-sample |
| Sample Decision | /after-sample |
| History & Archive | /history-archive |

Seluruh URL lainnya wajib dipertahankan berdasarkan hasil audit.

Contoh:

```text
Sebelum:
src/app/fa-report/page.tsx

Sesudah:
src/app/(finish-closing)/fa-report/page.tsx

URL tetap:
/fa-report
```

### 9.4 Routing Requirements

- Tidak mengubah URL existing.
- Tidak menambahkan prefix workspace, finish-closing, atau system pada URL.
- Tidak membuat route conflict.
- Tidak membuat duplicate page.
- Tidak mengubah navigation behavior.
- Tidak mengubah redirect authentication.
- Tidak mengubah middleware atau permission tanpa kebutuhan teknis yang telah diverifikasi.
- Mempertahankan seluruh loading, error, dan not-found boundary existing.

---

## 10. Layout Architecture

Layout harus tetap menggunakan application shell existing.

Komponen layout yang berkaitan dengan sidebar, header, profile menu, notification, dan content wrapper harus dikelompokkan sesuai tanggung jawab.

Struktur referensi:

```text
src/components/layout/
├── sidebar.tsx
├── header.tsx
├── app-shell.tsx
└── existing-layout-components
```

Nama file tersebut merupakan referensi dan harus disesuaikan dengan file aktual.

### 10.1 Layout Hierarchy

Pola arsitektur yang diharapkan:

```text
Root Layout
    │
    ├── Global Providers
    │
    └── Application Shell
         ├── Sidebar
         ├── Header
         └── Page Content
              ├── Workspace
              ├── Finish / Closing
              └── System
```

### 10.2 Layout Requirements

- Mempertahankan root layout existing.
- Mempertahankan provider hierarchy.
- Mempertahankan sidebar dan header.
- Mempertahankan responsive behavior.
- Mempertahankan authentication guard.
- Mempertahankan role-based navigation.
- Tidak membuat application shell duplikat.
- Tidak menyebabkan full page reload akibat perpindahan kategori.
- Tidak menyebabkan global provider remount ketika pengguna berpindah halaman.
- Tidak menyebabkan perubahan visual.

Route Groups tidak wajib memiliki layout masing-masing apabila layout tambahan tidak diperlukan.

---

## 11. Component Architecture

### 11.1 Target Component Structure

Komponen harus dikelompokkan berdasarkan kategori utama aplikasi.

```text
src/components/
├── layout/
├── ui/
├── auth/
│
├── workspace/
│   ├── dashboard/
│   ├── incoming-design/
│   ├── issue-log/
│   │
│   ├── converting/
│   │   ├── order-tooling/
│   │   ├── order-rubber/
│   │   ├── material-request/
│   │   ├── sample-progress/
│   │   └── shared/
│   │
│   └── offset/
│       ├── prepress/
│       ├── prepress-preparation/
│       ├── tooling/
│       ├── varnish/
│       ├── press/
│       └── shared/
│
├── finish-closing/
│   ├── qc-check/
│   ├── fa-report/
│   ├── ready-to-submit/
│   ├── sample-decision/
│   ├── history-archive/
│   └── shared/
│
├── system/
│   ├── master-data/
│   └── board-type-management/
│
└── shared/
    └── workflow/
        ├── tables/
        ├── filters/
        ├── details/
        ├── summaries/
        ├── modals/
        └── views/
```

### 11.2 Organization Rules

- Komponen khusus Workspace berada pada folder workspace.
- Komponen khusus Finish / Closing berada pada folder finish-closing.
- Komponen khusus System berada pada folder system.
- Komponen workflow lintas kategori berada pada shared/workflow.
- Komponen UI dasar berada pada folder ui.
- Komponen authentication berada pada folder auth.
- Komponen layout berada pada folder layout.

Tidak perlu mempertahankan seluruh komponen fitur di bawah satu folder workflow yang besar.

Apabila suatu komponen hanya digunakan oleh satu halaman dan sudah berada pada folder components milik halaman tersebut, pertahankan lokasi tersebut atau pindahkan secara konsisten berdasarkan hasil audit.

Setiap komponen harus memiliki satu lokasi canonical.

Jangan membuat struktur ganda antara page-local components dan global feature components.

---

## 12. Workflow Component Migration Mapping

Bagian ini merupakan pemetaan awal berdasarkan file workflow existing.

Seluruh lokasi final wajib ditentukan berdasarkan dependency dan penggunaan aktual.

### 12.1 Workspace — Converting

```text
components/workspace/converting/
├── material-request/
│   └── material-request-details.tsx
├── sample-progress/
│   └── sample-progress-details.tsx
├── order-tooling/
├── order-rubber/
└── shared/
```

Apabila material-request-details atau sample-progress-details digunakan juga oleh Offset, tempatkan pada shared/workflow atau shared preparation yang sesuai.

### 12.2 Workspace — Offset

```text
components/workspace/offset/
├── prepress/
│   └── offset-prepress-details.tsx
├── prepress-preparation/
│   └── offset-prepress-preparation-details.tsx
├── tooling/
│   └── offset-tooling-details.tsx
├── varnish/
│   └── offset-varnish-details.tsx
└── shared/
    └── offset-project-details.tsx
```

Seluruh komponen Offset lainnya harus dikelompokkan sesuai proses aktual.

### 12.3 Finish / Closing — QC Check

```text
components/finish-closing/qc-check/
├── qc-checking-details.tsx
└── qc-revision-history.tsx
```

### 12.4 Finish / Closing — FA Report

```text
components/finish-closing/fa-report/
├── fa-report-details.tsx
└── fa-report-edit-modal.tsx
```

### 12.5 Finish / Closing — Ready to Submit

```text
components/finish-closing/ready-to-submit/
├── ready-to-submit-details.tsx
└── submit-sample-modal.tsx
```

### 12.6 Finish / Closing — Sample Decision

```text
components/finish-closing/sample-decision/
└── sample-decision-details.tsx
```

### 12.7 Finish / Closing — History & Archive

```text
components/finish-closing/history-archive/
└── archive-project-details.tsx
```

Project history modal harus ditempatkan berdasarkan cakupan penggunaannya.

Apabila digunakan oleh Workspace dan Finish / Closing, tempatkan pada shared/workflow/modals.

### 12.8 Shared Finishing Components

```text
components/finish-closing/shared/
├── closing-stage-view.tsx
└── closing-view.tsx
```

### 12.9 Shared Workflow Components

```text
components/shared/workflow/
├── tables/
│   ├── order-table.tsx
│   └── order-card.tsx
│
├── filters/
│   ├── queue-table-filters.tsx
│   └── record-filter-cards.tsx
│
├── details/
│   ├── project-information.tsx
│   ├── requirement-details.tsx
│   └── sample-attachment-details.tsx
│
├── summaries/
│   ├── process-summary.tsx
│   └── requirement-status-summary.tsx
│
├── modals/
│   ├── handoff-modal.tsx
│   └── project-history-modal.tsx
│
└── views/
    └── workflow-stage-view.tsx
```

### 12.10 Provider Migration

```text
Sebelum:
components/workflow/workflow-provider.tsx

Target:
context/workflow-provider.tsx
```

Provider hanya direlokasi tanpa mengubah state management maupun business logic.

### 12.11 Migration Summary

| Existing File | Target Category |
|---|---|
| archive-project-details.tsx | Finish / Closing — History & Archive |
| closing-stage-view.tsx | Shared Finishing |
| closing-view.tsx | Shared Finishing |
| fa-report-details.tsx | Finish / Closing — FA Report |
| fa-report-edit-modal.tsx | Finish / Closing — FA Report |
| handoff-modal.tsx | Shared Workflow |
| material-request-details.tsx | Converting / Shared Preparation |
| offset-prepress-details.tsx | Workspace — Offset |
| offset-prepress-preparation-details.tsx | Workspace — Offset |
| offset-project-details.tsx | Workspace — Offset Shared |
| offset-tooling-details.tsx | Workspace — Offset |
| offset-varnish-details.tsx | Workspace — Offset |
| order-card.tsx | Shared Workflow |
| order-table.tsx | Shared Workflow |
| process-summary.tsx | Shared Workflow |
| project-history-modal.tsx | Shared Workflow |
| project-information.tsx | Shared Workflow |
| qc-checking-details.tsx | Finish / Closing — QC Check |
| qc-revision-history.tsx | Finish / Closing — QC Check |
| queue-table-filters.tsx | Shared Workflow |
| ready-to-submit-details.tsx | Finish / Closing — Ready to Submit |
| record-filter-cards.tsx | Shared Workflow |
| requirement-details.tsx | Shared Workflow |
| requirement-status-summary.tsx | Shared Workflow |
| sample-attachment-details.tsx | Shared Workflow |
| sample-decision-details.tsx | Finish / Closing — Sample Decision |
| sample-progress-details.tsx | Converting / Shared Preparation |
| submit-sample-modal.tsx | Finish / Closing — Ready to Submit |
| workflow-provider.tsx | Context |
| workflow-stage-view.tsx | Shared Workflow |

Pemetaan tersebut bersifat provisional sampai seluruh dependency selesai diaudit.

File tambahan yang ditemukan selama audit juga wajib dikelompokkan.

---

## 13. Context and Provider Architecture

### 13.1 Target Structure

```text
src/context/
├── auth-provider.tsx
├── workflow-provider.tsx
├── board-types-provider.tsx
└── existing-providers
```

Hanya provider yang benar-benar tersedia pada source code yang perlu dipindahkan.

### 13.2 Provider Responsibilities

| Provider | Responsibility |
|---|---|
| Auth Provider | Authentication, session, dan user state |
| Workflow Provider | Project state, workflow transition, dan completion |
| Board Types Provider | Board type state dan configuration |
| Other Providers | Shared state sesuai tanggung jawab aktual |

### 13.3 Provider Restrictions

Jangan mengubah:

- Context value.
- Initial state.
- Provider hierarchy.
- State lifecycle.
- Hydration.
- Persistence.
- Authentication behavior.
- Permission.
- Workflow transition.
- Completion state.
- Cross-tab synchronization.

Jangan memecah workflow-provider menjadi beberapa provider baru dalam task ini.

Pemecahan provider yang lebih kompleks dapat dilakukan pada task terpisah setelah integrasi backend direncanakan.

---

## 14. Business Logic Architecture

### 14.1 Target Structure

```text
src/lib/
├── auth/
│
├── workflow/
│   ├── workspace/
│   │   ├── converting/
│   │   └── offset/
│   │
│   ├── finish-closing/
│   │   ├── qc-check/
│   │   ├── fa-report/
│   │   ├── ready-to-submit/
│   │   ├── sample-decision/
│   │   └── history-archive/
│   │
│   └── shared/
│
├── system/
│   ├── master-data/
│   └── board-type-management/
│
├── storage/
├── export/
├── validation/
└── utils/
```

Folder hanya dibuat apabila terdapat file existing yang sesuai.

### 14.2 Example Migration

```text
Sebelum:
src/lib/fa-report.ts

Target:
src/lib/workflow/finish-closing/fa-report/fa-report.ts
```

```text
Sebelum:
src/lib/workflow-queues.ts

Target:
src/lib/workflow/shared/workflow-queues.ts
```

```text
Sebelum:
src/lib/fa-report-storage.ts

Target:
src/lib/storage/fa-report-storage.ts
```

### 14.3 Business Logic Requirements

- Business logic dikelompokkan berdasarkan domain.
- Helper lintas fitur ditempatkan pada shared.
- Export helper ditempatkan pada export.
- Storage helper ditempatkan pada storage.
- Authentication helper ditempatkan pada auth.
- Generic utilities ditempatkan pada utils.
- Tidak mengubah public function signature.
- Tidak mengubah return value.
- Tidak mengubah business rules.
- Tidak mengubah validation behavior.
- Tidak memecah file kompleks tanpa kebutuhan struktural yang jelas.

---

## 15. Data and Storage Architecture

Aplikasi saat ini masih menggunakan mekanisme penyimpanan frontend, termasuk Local Storage dan IndexedDB.

### 15.1 Target Organization

```text
src/
├── data/
│   ├── mock-data/
│   └── initial-data/
│
├── lib/
│   └── storage/
│       ├── fa-report-storage.ts
│       └── existing-storage-helpers
│
└── types/
    └── existing-type-definitions
```

### 15.2 Storage Preservation

Restrukturisasi tidak boleh mengubah:

- Local Storage keys.
- Local Storage data format.
- IndexedDB database name.
- IndexedDB object store.
- IndexedDB version.
- IndexedDB schema.
- Attachment references.
- Historical attachment references.
- Revision snapshots.
- Project history.
- Project identity.
- Session persistence.

Data yang tersimpan sebelum restrukturisasi harus tetap dapat digunakan setelah restrukturisasi.

Jangan melakukan clear Local Storage, reset IndexedDB, atau reset data pengguna.

### 15.3 FA Report Attachment Preservation

Pertahankan seluruh mekanisme existing:

- Multiple file upload.
- Add Files.
- Replace File.
- Remove File.
- Replace All Files.
- Download File.
- Duplicate attachment prevention.
- Attachment persistence.
- Historical attachment protection.
- Cross-tab synchronization.
- File size limit 10 MB per file.
- Storage failure handling.
- Cleanup file yang tidak memiliki referensi.

---

## 16. Hooks, Types and Data Organization

### 16.1 Hooks

Reusable React hooks ditempatkan pada:

```text
src/hooks/
├── use-table-pagination.ts
└── existing-hooks
```

### 16.2 Types

TypeScript definitions ditempatkan pada:

```text
src/types/
├── order.ts
└── existing-types
```

Apabila jumlah type bertambah, pengelompokan berdasarkan domain dapat dilakukan tanpa mengubah struktur type existing.

### 16.3 Data

Mock data, seed data, dan initial data ditempatkan pada:

```text
src/data/
```

Ketentuan:

- Jangan mengubah data existing.
- Jangan mengubah enum.
- Jangan mengubah interface.
- Jangan mengganti project code.
- Jangan mengubah format data persistence.
- Jangan menambahkan data dummy baru.

---

## 17. Excel Export Architecture

Seluruh helper yang berkaitan dengan Excel Export harus dikelompokkan secara konsisten.

```text
src/lib/export/
├── shared-export-helpers
├── workspace-export-helpers
└── finishing-export-helpers
```

Nama file final mengikuti source code aktual.

Pertahankan seluruh behavior Excel Export existing, termasuk:

- Export format .xlsx.
- Search-based export.
- PIC filtering.
- Preparation Type filtering.
- Project Status filtering.
- FA Report Return Status filtering.
- Open Month.
- Close Month.
- Export seluruh hasil filtering sebelum pagination.
- Historical project export.
- Multiple attachment filename export.
- Excel formatting.
- Empty data handling.

Restrukturisasi tidak boleh mengubah hasil export maupun basis tanggal yang digunakan.

Export tetap bersifat read-only terhadap project state.

---

## 18. Naming Conventions

Gunakan standar penamaan yang konsisten dengan project existing.

### 18.1 Folder Naming

Gunakan lowercase kebab-case.

Contoh:

```text
incoming-design/
finish-closing/
fa-report/
ready-to-submit/
history-archive/
board-type-management/
```

### 18.2 Component File Naming

Gunakan kebab-case untuk nama file komponen apabila sesuai konvensi existing.

Contoh:

```text
fa-report-details.tsx
fa-report-edit-modal.tsx
project-history-modal.tsx
queue-table-filters.tsx
```

### 18.3 Business Logic File Naming

Gunakan nama yang menjelaskan tanggung jawab file.

Contoh:

```text
fa-report.ts
workflow-queues.ts
fa-report-storage.ts
```

### 18.4 Hook Naming

Gunakan prefix `use-` untuk nama file hook sesuai konvensi existing.

Contoh:

```text
use-table-pagination.ts
```

### 18.5 Component and Function Naming

- React component menggunakan PascalCase.
- Function menggunakan camelCase.
- Variable menggunakan camelCase.
- Constant mengikuti konvensi existing.
- Type dan interface menggunakan PascalCase.

Jangan melakukan mass rename terhadap identifier yang tidak diperlukan dalam structural refactoring.

---

## 19. Dependency and Import Rules

### 19.1 Dependency Direction

Pola dependency yang diharapkan:

```text
Page
  ↓
Feature Component
  ↓
Context / Hook
  ↓
Business Logic
  ↓
Storage / Data
```

Types dan generic utilities dapat digunakan oleh berbagai layer sesuai kebutuhan.

### 19.2 Shared Dependency

Shared component dan generic utilities tidak seharusnya memiliki dependency terhadap fitur tertentu apabila dapat dihindari.

Feature component dapat menggunakan shared component.

Komponen lintas domain harus ditempatkan berdasarkan cakupan penggunaan aktual.

### 19.3 Import Migration

Setelah pemindahan file, perbarui seluruh:

- Static import.
- Relative import.
- Absolute import.
- Dynamic import.
- Re-export.
- Path alias.
- Test references.
- Configuration references.
- Documentation references.

Gunakan alias `@/` sesuai konfigurasi existing apabila tersedia.

Contoh:

```typescript
import { FAReportDetails } from "@/components/finish-closing/fa-report/fa-report-details";
```

Contoh tersebut hanya merupakan ilustrasi path import. Nama export harus mengikuti source code aktual.

### 19.4 Dependency Restrictions

- Tidak membuat circular dependency baru.
- Tidak membuat duplicate provider.
- Tidak membuat duplicate component.
- Tidak membuat barrel file secara berlebihan.
- Tidak membuat compatibility wrapper tanpa kebutuhan.
- Tidak mengubah server/client component boundary.
- Mempertahankan directive `"use client"`.
- Tidak mengubah lazy loading atau dynamic import behavior.
- Tidak mengubah public API module tanpa kebutuhan.

Apabila terdapat dependency issue existing, dokumentasikan dan jangan melakukan refactoring tambahan di luar scope tanpa persetujuan.

---

## 20. Functional Preservation Requirements

Seluruh fitur existing harus tetap berjalan setelah restrukturisasi.

### 20.1 Authentication

- Login.
- Logout.
- Session persistence.
- Role-based access.
- Change Password.
- Permission existing.

### 20.2 Workspace

- Dashboard.
- Incoming Design.
- Issue Log.
- Converting by Design.
- Converting by Production.
- Order Tooling.
- Order Rubber.
- Material Request / MI.
- Sample Progress.
- Seluruh proses Offset existing.
- Parallel preparation workflow.
- Revision dan cancellation.

### 20.3 Finish / Closing

- QC Checking.
- FA Report.
- Ready to Submit.
- Sample Decision.
- History & Archive.
- Parallel finishing workflow.
- Completion gate.
- Completion lock.
- Project history.
- FA Report Reactivation.
- Save Update.
- Multiple attachment.

### 20.4 System

- Master Data.
- Board Type Management.
- Seluruh configuration existing.

### 20.5 Shared Features

- Search.
- Filter.
- Pagination.
- Sidebar counter.
- Notification.
- Details & History.
- Modal Edit.
- Excel Export.
- Local Storage.
- IndexedDB.

---

## 21. Parallel Workflow Protection

Restrukturisasi tidak boleh mengubah aturan parallel preparation maupun parallel finishing.

### 21.1 Preparation Workflow

Pertahankan seluruh business rules yang berlaku pada:

- Converting by Design.
- Converting by Production.
- Offset.

Seluruh requirement preparation, completion gate, dan perpindahan proses harus tetap mengikuti implementasi existing.

### 21.2 Finishing Workflow

Pertahankan aturan berikut:

- FA Report dan Ready to Submit memiliki completion state independen.
- FA Report Pending tidak dapat melanjutkan project ke Sample Decision.
- FA Report Returned dapat menyelesaikan FA Report apabila validasi terpenuhi.
- FA Report Not return dapat menyelesaikan FA Report apabila validasi terpenuhi.
- Project hanya dapat masuk Sample Decision apabila seluruh completion gate terpenuhi.
- Project yang direaktivasi tidak mengulang workflow utama.
- Project Completed tetap berstatus Completed selama FA Report Reactivation.
- Save Update tidak menyebabkan project kembali ke Ready to Submit atau Sample Decision.

### 21.3 Filtering and Sidebar Protection

Pertahankan pemisahan antara:

- Workflow membership.
- Completion state.
- Table visibility.
- Search and filtering.
- Sidebar active counter.

Filtering tidak boleh menentukan workflow transition.

Perhitungan sidebar harus tetap mengikuti definisi pekerjaan aktif existing.

---

## 22. Backend Readiness

Restrukturisasi frontend harus mempermudah integrasi backend pada tahap pengembangan berikutnya.

Pola arsitektur yang menjadi panduan:

```text
Frontend Page
    ↓
Feature Component
    ↓
Context / Hook
    ↓
Business Logic
    ↓
API Client
    ↓
Backend Route
    ↓
Controller
    ↓
Service
    ↓
Model / Database
```

Pada kondisi saat ini, mekanisme penyimpanan existing tetap dipertahankan.

Task ini tidak mengimplementasikan:

- API Client baru.
- Backend routes.
- Controller.
- Service backend.
- Model database.
- Database migration.
- Database seeder.
- Server-based authentication.
- Integrasi frontend-backend.

Folder backend yang sudah tersedia tidak boleh dihapus, dipindahkan, atau diubah.

Struktur backend pada tahap berikutnya dapat ditentukan melalui PRD terpisah berdasarkan kebutuhan aktual aplikasi.

---

## 23. Implementation Strategy

### Phase 1 — Project Audit

Lakukan audit terhadap:

- Root project.
- Frontend source tree.
- Existing routes.
- Existing layouts.
- Components.
- Providers.
- Business logic.
- Hooks.
- Types.
- Data.
- Storage.
- Export helpers.
- Authentication.
- Permission.
- Tests.
- Import dependencies.

Identifikasi file yang digunakan oleh satu fitur dan file yang digunakan lintas fitur.

Catat kondisi Git working directory sebelum melakukan perubahan.

Pertahankan seluruh perubahan existing milik pengguna.

### Phase 2 — Baseline Verification

Catat kondisi aplikasi sebelum restrukturisasi.

Lakukan pemeriksaan:

- TypeScript.
- ESLint.
- Existing automated tests.
- Production build.
- Route mapping.
- Existing known issues.

Jangan memperbaiki unrelated existing issues dalam task ini.

### Phase 3 — Migration Planning

Buat pemetaan:

- Lokasi file lama.
- Lokasi file baru.
- Tanggung jawab file.
- Dependency terkait.
- Import yang perlu diperbarui.

Tentukan struktur final berdasarkan audit aktual.

### Phase 4 — App Router Migration

Kelompokkan halaman berdasarkan kategori sidebar menggunakan Route Groups apabila aman.

Pertahankan seluruh URL dan layout inheritance.

### Phase 5 — Component Migration

Kelompokkan komponen berdasarkan:

- Workspace.
- Finish / Closing.
- System.
- Authentication.
- Shared.
- Layout.
- UI.

Prioritaskan file yang saat ini berada pada folder components/workflow.

### Phase 6 — Provider and Logic Migration

Kelompokkan:

- Context dan provider.
- Business logic.
- Storage.
- Export.
- Hooks.
- Types.
- Data.

Jangan mengubah isi business logic kecuali penyesuaian teknis yang diperlukan akibat perubahan lokasi file.

### Phase 7 — Import Migration

Perbarui seluruh import dan referensi path.

Pastikan tidak ada file yang masih mengacu pada lokasi lama.

### Phase 8 — Final Verification

Jalankan pemeriksaan akhir dan bandingkan dengan baseline.

Pastikan tidak terdapat regression baru.

### Phase 9 — Documentation

Buat dokumentasi struktur project aktual setelah restrukturisasi.

Seluruh phase harus diselesaikan dalam satu task implementasi.

Jangan berhenti hanya pada audit atau implementation plan.

---

## 24. Strict Implementation Restrictions

Selama implementasi, tidak diperbolehkan:

1. Mengubah desain aplikasi.
2. Mengubah layout halaman.
3. Mengubah sidebar.
4. Mengubah header.
5. Mengubah tabel.
6. Mengubah modal.
7. Mengubah search dan filter.
8. Mengubah pagination.
9. Mengubah URL.
10. Mengubah workflow transition.
11. Mengubah business rules.
12. Mengubah completion gate.
13. Mengubah completion lock.
14. Mengubah FA Report Reactivation.
15. Mengubah Excel Export behavior.
16. Mengubah attachment handling.
17. Mengubah Local Storage keys.
18. Mengubah IndexedDB schema.
19. Menghapus data pengguna.
20. Mengubah role dan permission.
21. Mengimplementasikan backend.
22. Menambahkan dependency tanpa kebutuhan.
23. Membuat automation testing baru.
24. Menghapus existing tests.
25. Melemahkan assertion existing tests.
26. Menghapus file tanpa audit penggunaan.
27. Membuat folder kosong yang tidak diperlukan.
28. Membuat duplicate component.
29. Melakukan git reset atau checkout paksa.
30. Menghapus atau menimpa stash existing.
31. Melakukan git commit.
32. Melakukan git push.

Perubahan yang diperbolehkan terutama berupa:

- Pemindahan file.
- Pengelompokan folder.
- Pembaruan import.
- Pembaruan referensi path.
- Penyesuaian konfigurasi path apabila diperlukan.
- Pembaruan dokumentasi.
- Penyesuaian lokasi file pada existing tests.

---

## 25. Verification Requirements

### 25.1 TypeScript Verification

Pastikan tidak terdapat error TypeScript baru setelah restrukturisasi.

Gunakan command TypeScript checking yang tersedia pada project.

### 25.2 ESLint Verification

Jalankan ESLint menggunakan konfigurasi existing.

Bedakan temuan existing dengan temuan akibat restrukturisasi.

### 25.3 Existing Test Verification

Jalankan automated tests yang sudah tersedia pada project.

Apabila test menggunakan hardcoded file path, sesuaikan dengan lokasi file baru.

Jangan mengubah expected behavior atau assertion hanya agar test lulus.

Tidak perlu membuat atau menjalankan Selenium, Playwright, atau browser automation testing baru.

### 25.4 Production Build

Jalankan production build untuk memastikan:

- Seluruh import valid.
- Seluruh route dapat dikompilasi.
- Tidak terdapat route conflict.
- Server/client component boundary tetap valid.
- Seluruh dependency dapat ditemukan.

### 25.5 Route Verification

Bandingkan route sebelum dan sesudah restrukturisasi.

Seluruh URL existing harus tetap tersedia.

### 25.6 Git Diff Verification

Lakukan pemeriksaan Git diff untuk memastikan perubahan sesuai scope.

Pastikan tidak terdapat perubahan business logic yang tidak diperlukan.

### 25.7 Data Persistence Verification

Pastikan storage key, database name, object store, dan data schema tidak berubah.

Apabila dilakukan pemeriksaan menggunakan browser, gunakan lingkungan yang aman dan tidak menghapus data pengguna.

### 25.8 Regression Policy

Apabila ditemukan regression akibat restrukturisasi, perbaiki sebelum task dinyatakan selesai.

Apabila ditemukan masalah yang sudah tersedia sebelum restrukturisasi, dokumentasikan sebagai existing issue.

Jangan mengklaim seluruh fungsi telah diuji secara menyeluruh apabila verifikasi hanya mencakup static checking dan existing automated tests.

---

## 26. Acceptance Criteria

### 26.1 Folder Organization

- [ ] Struktur project telah diaudit.
- [ ] Workspace memiliki pengelompokan yang jelas.
- [ ] Finish / Closing memiliki pengelompokan yang jelas.
- [ ] System memiliki pengelompokan yang jelas.
- [ ] Authentication memiliki pengelompokan yang sesuai.
- [ ] Shared components memiliki lokasi yang jelas.
- [ ] Folder workflow tidak lagi berisi kumpulan file tanpa pengelompokan.
- [ ] Tidak terdapat duplicate component.
- [ ] Tidak terdapat folder placeholder yang tidak diperlukan.

### 26.2 Routing and Layout

- [ ] Seluruh URL existing dipertahankan.
- [ ] Tidak terdapat route conflict.
- [ ] Sidebar tetap sama.
- [ ] Header tetap sama.
- [ ] Layout tetap sama.
- [ ] Provider hierarchy tetap sama.
- [ ] Authentication guard tetap berfungsi.

### 26.3 Business Logic

- [ ] Workflow existing dipertahankan.
- [ ] Parallel preparation tetap dipertahankan.
- [ ] Parallel finishing tetap dipertahankan.
- [ ] Completion gate tidak berubah.
- [ ] Completion lock tidak berubah.
- [ ] FA Report Reactivation tidak berubah.
- [ ] Revision dan cancellation tidak berubah.
- [ ] Excel Export tidak berubah.

### 26.4 Data and Storage

- [ ] Local Storage keys tidak berubah.
- [ ] IndexedDB schema tidak berubah.
- [ ] Attachment references tidak berubah.
- [ ] Project history tetap tersedia.
- [ ] Data pengguna tidak dihapus.
- [ ] Data existing tetap kompatibel.

### 26.5 Technical Verification

- [ ] Seluruh import valid.
- [ ] Tidak terdapat broken import.
- [ ] Tidak terdapat circular dependency baru.
- [ ] Tidak terdapat TypeScript error baru.
- [ ] Tidak terdapat ESLint issue baru.
- [ ] Existing automated tests tidak mengalami regression.
- [ ] Production build berhasil.
- [ ] Git diff check berhasil.

### 26.6 Documentation

- [ ] PROJECT_STRUCTURE.md tersedia.
- [ ] FILE_MIGRATION_MAP.md tersedia.
- [ ] ROUTE_MAPPING.md tersedia.
- [ ] Dokumentasi sesuai struktur aktual.
- [ ] Existing issue dan keterbatasan terdokumentasi.
- [ ] Tidak terdapat commit atau push tanpa persetujuan.

---

## 27. Documentation Deliverables

Setelah restrukturisasi selesai, buat dokumentasi berikut:

```text
dokumentasi/
└── architecture/
    ├── PROJECT_STRUCTURE.md
    ├── FILE_MIGRATION_MAP.md
    └── ROUTE_MAPPING.md
```

### 27.1 PROJECT_STRUCTURE.md

Dokumentasi ini menjelaskan struktur project setelah restrukturisasi.

Isi minimal:

- Root project.
- Frontend structure.
- Public assets.
- App Router.
- Workspace pages.
- Finish / Closing pages.
- System pages.
- Authentication.
- Layout hierarchy.
- Feature components.
- Shared components.
- Context dan provider.
- Business logic.
- Storage.
- Excel Export.
- Hooks.
- Types.
- Data.
- Tests.
- Panduan integrasi backend.

Gunakan format daftar bertingkat.

Jelaskan fungsi setiap folder dan file utama.

Dokumentasi harus mengikuti struktur aktual, bukan hanya menyalin target structure dari PRD.

### 27.2 FILE_MIGRATION_MAP.md

Dokumentasikan seluruh file yang dipindahkan.

Gunakan format:

| Original Path | New Path | Responsibility | Reason |
|---|---|---|---|
| Lokasi lama | Lokasi baru | Fungsi file | Alasan pemindahan |

Sertakan file yang mengalami perubahan import apabila relevan.

### 27.3 ROUTE_MAPPING.md

Dokumentasikan seluruh route aplikasi.

Gunakan format:

| Menu | Original Page Path | New Page Path | URL |
|---|---|---|---|
| Nama menu | Lokasi lama | Lokasi baru | URL existing |

Jelaskan juga layout hierarchy dan provider hierarchy yang digunakan.

### 27.4 Documentation Rules

- Gunakan relative path.
- Jangan menggunakan absolute path perangkat lokal.
- Jangan mendokumentasikan credential atau session data.
- Jangan menuliskan struktur folder yang belum dibuat sebagai struktur aktual.
- Bedakan current architecture dan future architecture.
- Dokumentasikan seluruh penyimpangan dari PRD beserta alasannya.

---

## 28. Future Development Guidelines

Setelah restrukturisasi selesai, setiap pengembangan fitur baru harus mengikuti pola berikut.

### 28.1 New Page

Halaman baru ditempatkan pada Route Group sesuai kategori sidebar.

### 28.2 New Feature Component

Komponen khusus fitur ditempatkan pada folder domain dan fitur terkait.

### 28.3 Shared Component

Komponen yang digunakan oleh beberapa fitur ditempatkan pada shared sesuai cakupan penggunaannya.

### 28.4 Business Logic

Business logic ditempatkan pada folder lib berdasarkan domain dan tanggung jawab.

### 28.5 Global State

Global state ditempatkan pada context atau mekanisme state management existing.

### 28.6 Storage

Fungsi persistence ditempatkan pada storage layer.

### 28.7 Backend Integration

Ketika backend mulai diimplementasikan, buat PRD terpisah untuk:

- Database architecture.
- Entity Relationship Diagram.
- API architecture.
- Authentication and authorization.
- Backend folder structure.
- Workflow services.
- File attachment storage.
- Frontend-backend integration.

Jangan mencampurkan implementasi backend dengan structural refactoring frontend.

---

## 29. Final Implementation Report

Setelah implementasi selesai, laporkan:

1. Ringkasan restrukturisasi.
2. Struktur project sebelum implementasi.
3. Struktur project setelah implementasi.
4. Daftar file yang dipindahkan.
5. Pemetaan lokasi file lama dan baru.
6. Jumlah file yang dipindahkan.
7. Jumlah file yang mengalami pembaruan import.
8. Pemetaan halaman dan URL.
9. Layout hierarchy.
10. Provider hierarchy.
11. Pengelompokan shared components.
12. Hasil TypeScript checking.
13. Hasil ESLint.
14. Hasil existing automated tests.
15. Hasil production build.
16. Hasil Git diff check.
17. Existing issues.
18. Regression yang ditemukan dan perbaikannya.
19. Penyimpangan dari PRD beserta alasannya.
20. Keterbatasan verifikasi.
21. Lokasi dokumentasi hasil restrukturisasi.

Jangan menyatakan implementasi selesai apabila masih terdapat regression baru atau broken import akibat restrukturisasi.

---

## 30. Definition of Done

Task dinyatakan selesai apabila:

- Seluruh file existing telah dikelompokkan secara logis.
- Struktur project mengikuti kategori Workspace, Finish / Closing, System, Authentication, dan Shared.
- Halaman, komponen, context, business logic, storage, hooks, types, dan data memiliki tanggung jawab yang jelas.
- Seluruh import telah diperbarui.
- Seluruh URL existing dipertahankan.
- Tampilan aplikasi tidak berubah.
- Business logic tidak berubah.
- Workflow tidak berubah.
- Data pengguna tidak berubah atau terhapus.
- Tidak terdapat regression baru.
- Production build berhasil.
- Dokumentasi arsitektur tersedia.
- Backend existing tidak diubah.
- Tidak terdapat commit atau push tanpa persetujuan.

---

## 31. Final Implementation Instruction

Jadikan dokumen ini sebagai single source of truth dalam pelaksanaan restrukturisasi project COTS.

Lakukan audit terlebih dahulu untuk memahami struktur aktual project.

Gunakan target structure sebagai standar pengelompokan, tetapi sesuaikan lokasi final berdasarkan dependency, tanggung jawab, dan penggunaan aktual setiap file.

Apabila terdapat perbedaan antara struktur pada PRD dan source code aktual, prioritaskan keamanan aplikasi, konsistensi arsitektur, dan preservation terhadap behavior existing.

Setiap penyimpangan material dari PRD harus didokumentasikan.

Implementasikan seluruh restrukturisasi secara langsung dalam satu task.

Jangan berhenti hanya pada analisis, audit, rekomendasi, atau implementation plan.

Prioritas utama adalah menghasilkan struktur project yang rapi, konsisten, modular, mudah dipelihara, dan siap untuk pengembangan backend tanpa mengubah cara kerja aplikasi existing.

---

## 32. Strict Structural Refactoring Policy

Restrukturisasi ini wajib menggunakan pendekatan move-only refactoring sebagai prioritas utama.

Tujuan utama implementasi adalah mengubah lokasi dan pengelompokan file, bukan memperbaiki, mengoptimalkan, atau menulis ulang implementasi existing.

### 32.1 Source Code Preservation

- Pertahankan isi source code setiap file semaksimal mungkin.
- Prioritaskan pemindahan file tanpa perubahan isi.
- Perubahan isi file hanya diperbolehkan untuk penyesuaian import, export, path reference, dan konfigurasi teknis yang diperlukan akibat pemindahan file.
- Jangan melakukan rewrite terhadap component, function, provider, hook, atau business logic.
- Jangan melakukan code optimization di luar scope.
- Jangan memperbaiki unrelated existing bugs.
- Jangan menggabungkan atau memecah fungsi existing tanpa persetujuan.
- Jangan mengubah nama function, variable, interface, type, dan identifier existing tanpa kebutuhan teknis yang wajib.

### 32.2 Critical File Protection

Berikan perlindungan khusus terhadap file yang mengatur:

- Workflow Provider.
- Authentication Provider.
- Workflow Queues.
- Parallel Preparation.
- Parallel Finishing.
- Completion Gate.
- Completion Lock.
- FA Report Reactivation.
- Local Storage.
- IndexedDB.
- Excel Export.
- Role and Permission.

File tersebut boleh dipindahkan apabila aman, tetapi implementasi internal dan behavior-nya wajib dipertahankan.

### 32.3 Safe Migration

Lakukan pemindahan file secara bertahap berdasarkan domain.

Setiap tahap harus memastikan seluruh import dan dependency tetap valid sebelum melanjutkan ke tahap berikutnya.

Apabila pemindahan suatu file berpotensi mengubah behavior, lifecycle, provider hierarchy, routing, atau data persistence, pertahankan lokasi existing file tersebut dan dokumentasikan alasannya.

Jangan memaksakan target folder structure apabila berpotensi menyebabkan regression.

### 32.4 Functional Equivalence

Aplikasi sebelum dan sesudah restrukturisasi harus memiliki functional equivalence.

Input yang sama harus menghasilkan output, state transition, validation, dan behavior yang sama.

Seluruh tampilan, interaksi, workflow, URL, permission, dan data persistence harus tetap identik secara fungsional.

### 32.5 Change Priority

Gunakan urutan prioritas berikut apabila terdapat konflik requirement:

1. Mempertahankan fungsi existing.
2. Mempertahankan business logic.
3. Mempertahankan data pengguna.
4. Mempertahankan tampilan aplikasi.
5. Mempertahankan URL dan navigation.
6. Merapikan struktur folder.

Keamanan dan stabilitas aplikasi lebih penting daripada kesempurnaan struktur folder.

### 32.6 Final Validation

Bandingkan source code sebelum dan sesudah pemindahan.

Pastikan perubahan hanya berkaitan dengan structural refactoring dan penyesuaian dependency.

Apabila ditemukan perubahan logic yang tidak diperlukan, kembalikan perubahan tersebut tanpa mengganggu perubahan existing milik pengguna.

Tidak diperbolehkan menyatakan implementasi berhasil apabila terdapat regression baru akibat restrukturisasi.

**END OF DOCUMENT**