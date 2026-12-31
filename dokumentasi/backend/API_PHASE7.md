# Phase 7 API — Offset

All endpoints use Sanctum session and CSRF. Project actions use `POST /api/v1/projects/{id}/actions` with `lockVersion`, `action`, and `values`; successful responses return `data.project` with server workflow/display state and a new lock version. Mutations enforce role and stage in the backend and append audit/history in a transaction.

| Action | `values` | Result |
|---|---|---|
| `offset_spk` | `detail`, `continueWorkflow` | Append SPK; optional handoff to Prepress. |
| `offset_plan_draft` | `plan` | Save Prepress plan and optional Tooling draft. |
| `offset_plan_submit` | `rows`, optional `toolingDraft`, `remark` | Freeze selected Material, Tooling, Varnish branches and open Offset MI. |
| `offset_prepress` | `detail`, `saveAction` (`draft` or `continue`) | Save four statuses and independent completion. |
| `offset_material` | `detail`, `saveAction` | Save Offset MI and independent completion. |
| `offset_tooling` | `detail`, `saveAction` | Update the selected project Tooling record and completion. |
| `offset_varnish` | `detail`, `saveAction` | Update submitted Varnish branch and completion. |
| `offset_printing` | `statuses`, `notes`, `complete` | Save Press draft; route to QC only when every status is `Done` and all submitted preparation completions remain valid. |

`GET /api/v1/projects` and `GET /api/v1/projects/{id}` include Offset SPK, Prepress, plan, branch submissions, completion revisions/fingerprints, project Tooling, Varnish, and Printing. Optional queues are projected from submitted branches; `project_workflows` remains the sole linear stage and display source.

Manual projectless Tooling: `GET /api/v1/offset/manual-tooling`, `POST /api/v1/offset/manual-tooling`, and `PUT /api/v1/offset/manual-tooling/{toolingId}`. The update requires `expectedSnapshot`; Superadmin, Designer, and Intern can manage it. A project-owned Tooling record cannot be updated through this endpoint.

Transisi otomatis ke Press / Printing memerlukan seluruh cabang Prepress yang dipilih selesai dan attachment Drawing aktif yang valid. Bila Drawing belum ada, completion tetap tersimpan; upload berikutnya melalui Incoming Design mengulang evaluasi gate tanpa membuat transisi atau record Printing ganda. QC kini mengikuti API Phase 8. Project browser legacy tetap memakai workflow dan storage terpisah.
