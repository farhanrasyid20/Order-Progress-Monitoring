# API Phase 5

Bulk Import Excel dan Draft Activation: lihat `BULK_IMPORT_EXCEL.md` untuk `GET /projects/import/schema`, `POST /projects/import/preview`, `POST /projects/import`, serta action `draft_save`/`draft_activate`. Add Project manual tetap memakai kontrak existing.

Semua path di bawah `/api/v1`, memakai Sanctum session dan CSRF pada mutation. Project dan drawing dibaca empat role; create/edit/workflow Designer dan Superadmin; Issue Log Superadmin. Response JSON mengikuti `{ "data": ... }`, error memakai envelope API existing. Mutation project memakai `lockVersion` dan menolak versi stale dengan HTTP 409.

| Method | Path | Fungsi |
|---|---|---|
| GET | `/projects` | Project backend untuk dashboard/queue, termasuk stage, display, requirement, history dan drawing metadata. |
| GET | `/projects/{id}` | Detail project backend. |
| POST | `/projects` | Create/version up. JSON atau multipart `payload` JSON + `designFile`. |
| POST | `/projects/standalone` | Project Tooling/Rubber mandiri sesuai workflow existing. |
| POST | `/projects/{id}/actions` | `drawing_status`, `preparation`, `incoming_requirement_update`, `submit_drawing`, `review_advance`, `design_decision`, `edit`, `cancel`. Body JSON `action`, `lockVersion`, `values`; edit juga mendukung multipart `values` JSON + `designFile`. |
| POST | `/projects/{id}/drawing` | Upload/replacement file drawing privat dengan `lockVersion`. |
| GET | `/projects/{id}/drawing` | Download drawing aktif dengan session dan otorisasi. |
| GET | `/projects/{id}/drawings/{assetId}` | Download drawing historis yang direferensikan history project. |
| GET, POST | `/issues` | List/create Issue Log backend. |
| PUT | `/issues/{id}` | Update Issue Log dengan `expectedUpdatedAt`; history append-only. |

File drawing disimpan di disk `private` di `storage/app/cots-private`, staging diverifikasi SHA-256 dan ukuran sebelum metadata dikomit. File lama tetap immutable saat replacement. `file_assets.source_kind=drawing` serta pointer FK di workflow/history menambahkan relasi drawing tanpa tabel domain baru. `DRAWING_MAX_BYTES` mengatur batas upload, default 100 MiB. Upload gagal setelah promosi file bisa meninggalkan orphan privat; cleanup tetap konservatif sesuai migration plan.

`GET /projects` dan detail kini juga menyertakan `workflow.drawingAvailable`, hasil pemeriksaan attachment aktif pada private storage. `POST /projects/{id}/drawing` serta `edit` multipart mengevaluasi ulang gate preparation setelah file berhasil tersimpan. Jika gate lengkap, stage dan history transisi diperbarui dalam transaksi yang sama. Tautan Drawing lama atau status `drawing_available` manual tidak memenuhi gate file privat.
