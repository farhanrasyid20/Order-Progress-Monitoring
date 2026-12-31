# ERD COTS — Phase 2 proposal

Diagram mencakup semua **29 tabel domain** yang dirinci di [DATA_DICTIONARY.md](DATA_DICTIONARY.md). Tabel infrastruktur Laravel `migrations` berada di luar ERD bisnis dan belum dibuat. `||` = tepat satu parent; `o|` = opsional satu; `o{` = nol atau banyak. FK actor nullable tidak semuanya digambar agar hubungan bisnis terbaca; daftar lengkap ada setelah diagram. Tidak ada cascade delete bisnis.

```mermaid
erDiagram
    users {
        varchar id PK
        varchar email UK
        varchar role
        varchar status
        varchar password_hash
        varchar remember_token
    }
    board_types {
        varchar id PK
        varchar name UK
        varchar category
        varchar status
    }
    projects {
        varchar id PK
        varchar project_no UK
        varchar source_project_id FK
        varchar active_offset_tooling_id FK
        bigint active_sample_file_id FK
        bigint lock_version
    }
    project_main_data {
        varchar project_id PK, FK
        varchar mc_no
        varchar part_no
        varchar fg_quantity
    }
    project_workflows {
        varchar project_id PK, FK
        varchar preparation_type
        varchar stage
        varchar current_stage
        varchar current_status
        varchar display_status
        varchar display_tone
        boolean fa_completed
        boolean sample_submitted
    }
    project_preparation_selections {
        varchar project_id PK, FK
        varchar kind PK
    }
    process_history {
        bigint id PK
        varchar project_id FK
        varchar actor_user_id FK
        varchar process
        datetime occurred_at
    }
    requirements {
        bigint id PK
        varchar project_id FK
        varchar kind
        int sequence
        varchar status
    }
    material_requests {
        bigint id PK
        varchar project_id FK
        int sequence
        varchar status
    }
    sample_progress {
        bigint id PK
        varchar project_id FK
        int sequence
    }
    offset_spks {
        varchar id PK
        varchar project_id FK
        varchar status
    }
    offset_prepress {
        varchar project_id PK, FK
        varchar proof_color
        varchar plot
        varchar plate
        varchar ink
    }
    offset_preparation_plans {
        varchar project_id PK, FK
        datetime updated_at
    }
    offset_preparation_branches {
        varchar project_id PK, FK
        varchar kind PK
        varchar draft_tooling_id FK
        varchar state
    }
    offset_branch_submissions {
        varchar id PK
        varchar project_id FK
        varchar kind
        datetime created_at
    }
    offset_preparation_progress {
        varchar project_id PK, FK
        varchar step PK
        int revision
        char fingerprint
    }
    offset_tooling_records {
        varchar id PK
        varchar project_id FK
        varchar status
    }
    offset_varnish {
        varchar project_id PK, FK
        varchar status
        int revision
        char fingerprint
    }
    offset_printing {
        varchar project_id PK, FK
        varchar printing_status
        varchar glue_status
        varchar finishing_status
        varchar diecut_status
    }
    qc_revisions {
        bigint id PK
        varchar project_id FK
        varchar revision_group_id
        varchar target_stage
        json previous_data_json
    }
    fa_reports {
        varchar project_id PK, FK
        varchar return_status
        int current_revision
    }
    fa_report_versions {
        bigint id PK
        varchar project_id FK
        int revision_no
        json snapshot_json
    }
    sample_submissions {
        bigint id PK
        varchar project_id FK
        date submitted_date
    }
    file_assets {
        varchar id PK
        varchar storage_disk
        varchar storage_key
        char sha256
    }
    fa_report_files {
        bigint fa_report_version_id PK, FK
        varchar file_asset_id PK, FK
        smallint position
    }
    sample_files {
        bigint id PK
        varchar project_id FK
        varchar file_asset_id FK
        bigint process_history_id FK
    }
    issues {
        bigint id PK
        varchar project_id FK
        varchar status
        date date_found
    }
    issue_history {
        bigint id PK
        bigint issue_id FK
        varchar actor_user_id FK
    }
    audit_events {
        bigint id PK
        varchar project_id FK
        varchar actor_user_id FK
        varchar entity_type
        varchar entity_id
        varchar request_correlation_id
        varchar idempotency_key UK
    }

    projects o|--o{ projects : source_version
    projects ||--|| project_main_data : has
    projects ||--|| project_workflows : has
    projects ||--o{ project_preparation_selections : selects
    projects ||--o{ process_history : history
    projects ||--o{ requirements : orders
    projects ||--o{ material_requests : requests
    projects ||--o{ sample_progress : samples
    projects ||--o{ offset_spks : spks
    projects ||--o| offset_prepress : prepress
    projects ||--o| offset_preparation_plans : offset_plan
    offset_preparation_plans ||--o{ offset_preparation_branches : branches
    projects ||--o{ offset_branch_submissions : submissions
    projects ||--o{ offset_preparation_progress : progress
    projects o|--o{ offset_tooling_records : tooling_or_manual
    offset_tooling_records o|--o{ offset_preparation_branches : draft_tooling
    projects ||--o| offset_varnish : varnish
    projects ||--o| offset_printing : printing
    projects ||--o{ qc_revisions : revisions
    projects ||--o| fa_reports : current_fa
    fa_reports ||--o{ fa_report_versions : saved_versions
    fa_report_versions ||--o{ fa_report_files : version_files
    file_assets ||--o{ fa_report_files : fa_binary
    projects ||--o{ sample_submissions : submitted_dates
    projects ||--o{ sample_files : sample_history
    file_assets ||--o{ sample_files : sample_binary
    process_history o|--o{ sample_files : file_event
    projects o|--o{ issues : optional_issue
    issues ||--o{ issue_history : changes
    projects o|--o{ audit_events : optional_audit
    users o|--o{ process_history : actor
    users o|--o{ issue_history : actor
    users o|--o{ audit_events : actor
```

## Relasi tambahan dan cardinality

- `projects.active_offset_tooling_id` menunjuk **0 atau 1** dari banyak `offset_tooling_records` milik project; `projects.active_sample_file_id` menunjuk **0 atau 1** dari banyak `sample_files`. FK ini ditambahkan sesudah child table agar tidak ada siklus saat create table. Kesesuaian `project_id` pada pointer wajib divalidasi saat mutasi dan audit integritas.
- `users.id` menjadi FK nullable pada `offset_prepress`, `offset_preparation_plans`, `offset_branch_submissions`, `offset_preparation_progress`, `offset_tooling_records`, `offset_varnish`, `offset_printing`, `qc_revisions`, `fa_reports`, `fa_report_versions`, `sample_submissions`, `file_assets`, `sample_files`, `issue_history`, dan `audit_events` bila kolom actor tersedia. Nama actor snapshot selalu dipertahankan. Tidak ada FK user untuk string PIC/requestedBy yang source-nya tidak menyimpan ID user.
- `board_types` sengaja berdiri sendiri; project menyimpan nilai material/board sebagai teks dan tidak mempunyai `boardTypeId`. Menghubungkannya dengan FK akan mengubah makna record legacy.
- `issues.project_id` nullable: issue bebas dapat berdiri tanpa project. `offset_tooling_records.project_id` nullable: tooling manual juga berdiri sendiri. `source_project_id` nullable karena source project historis belum tentu tersedia pada browser yang sama.
- `fa_report_versions` dan `fa_report_files` menahan file lama saat FA current berubah; file tidak boleh dibersihkan hanya karena tidak lagi current. `qc_revisions.previous_data_json` menahan snapshot target sebelum reopening. `process_history` menahan decision/transition; `audit_events` menahan aksi dan pelaku lintas entitas.
- `project_workflows` adalah satu-satunya row untuk stage dan pasangan current/display. `projects` tidak memiliki kolom display; response adapter tidak dapat memutasi display. Satu action server mengunci project dan menulis workflow, history, audit, serta `lock_version` secara atomik.
- `audit_events.request_correlation_id` mengelompokkan banyak event dari satu request dan tidak unique. Hanya satu anchor event pada mutasi idempotent membawa `idempotency_key` unik; event lain memakai NULL. Nilai `storage_disk` dan `storage_key` file unik sebagai pasangan, walaupun ERD ringkas tidak menggambar unique kompositnya.

## Diagram aliran gate paralel

```mermaid
flowchart LR
  C[Converting selections] --> MI[Material request complete]
  C --> T[Tooling selected and ready]
  C --> R[Rubber selected and ready]
  MI --> G1{Converting gate}
  T --> G1
  R --> G1
  G1 --> S[Sample progress]
  O[Offset plan submitted] --> P[Prepress complete]
  O --> OM[Material complete]
  O --> OT[Tooling if selected]
  O --> OV[Varnish if selected]
  P --> G2{Offset gate}
  OM --> G2
  OT --> G2
  OV --> G2
  G2 --> PR[Press four statuses Done]
  PR --> QC[Quality Control]
  S --> QC
  QC --> FA[FA valid]
  QC --> SS[Sample submitted]
  FA --> G3{Both finish gates}
  SS --> G3
  G3 --> D[Sample decision]
```

Diagram gate adalah dependency data, **bukan** penggantian predicate dan permission source. Aksi revision mengosongkan completion hanya pada branch target, menambah snapshot/history, dan menghitung ulang gate dalam transaksi.
