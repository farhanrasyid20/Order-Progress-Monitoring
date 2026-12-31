# API Phase 8 — Finish & Closing

Semua endpoint memakai Sanctum session, CSRF untuk mutasi, user aktif, dan `lockVersion` pada mutasi project. Respons project memakai proyeksi yang sama dengan Phase 5–7.

| Endpoint | Aksi | Izin |
|---|---|---|
| `POST /api/v1/projects/{id}/actions` | `qc_advance`, `sample_submit`, `sample_decision` | `closing.manage` |
| Sama | `qc_revision`, `sample_revision` | `revision.request` |
| Sama | `fa_save`, `fa_reactivate` | `fa.manage` |
| `GET /api/v1/projects/{id}` | Proyeksi `finishing`, `faReport`, `qcRevisions`, `sampleSubmissions`, history | `projects.read` |

`qc_revision`/`sample_revision` menerima `targets[]` dan `notes`; target diverifikasi terhadap route project. `fa_save` menerima `values.report` dan `values.files`; file baru dikirim sebagai multipart `faFiles[]` dengan `uploadIndex`, sedangkan file yang tetap aktif memakai `assetId`. Status Pending tetap menunggu; Returned dan Not return memenuhi gate FA. `sample_submit` hanya menerima tanggal submission. Perpindahan ke Sample Decision terjadi setelah FA lengkap dan sample submitted. `fa_reactivate` hanya untuk project completed dengan FA Not return, lalu `fa_save` update-only wajib Returned. Semua versi dan history tetap tersimpan. Konflik `lockVersion` menghasilkan 409; validasi 422; izin 403.
