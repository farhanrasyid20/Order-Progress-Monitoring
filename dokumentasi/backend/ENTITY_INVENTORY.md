# Entity inventory — observasi source, bukan schema final

Sumber utama: `frontend/src/types/order.ts`, `types/issue.ts`, `context/board-types-provider.tsx`, `app/(system)/users/components/user-table.tsx`. Cardinality di bawah mencerminkan bentuk data TypeScript; nama tabel masih kandidat dan akan dirancang/review pada Phase 2.

| Data aktual | Identitas dan atribut kunci | Hubungan aktual / catatan |
|---|---|---|
| User (`ManagedUser`) | string `id`, name, email, role, Active/Inactive, lastActive | Session menyimpan user ID; history menyimpan **nama actor**, bukan FK. Password tidak ada pada record. |
| BoardType | string `id`, name, category, fluteType, status | Daftar mandiri; project menyimpan field material pada `mainData`, bukan `boardTypeId` eksplisit. |
| Order/project | string `id`, `no`, customer, product, PIC, dates, priority, stage/status, `mainData`, `workflow` | Agregat utama; `no` adalah Sample Number/project code, `id` identitas internal. `sourceProjectId` dan lineage menghubungkan version-up/standalone secara opsional. |
| ProjectMainData | banyak field string desain, board layer, Offset | Satu objek per project; `ProjectMainDataKey`, `BoardMaterialLayerKey`, `OffsetProjectDataKey` mendefinisikan atribut. |
| ProjectWorkflow | preparationType, convertingRoute, selections, drawing, readiness flags, currentStage/process/status, progress | Satu objek per project; flag parallel preparation dan display status harus dipertahankan. |
| ProcessHistoryRecord | process, status, date, user, remark, optional stage/source/PIC/deadline/changeSummary | Banyak per project; event append-only dan audit actor berbentuk string. |
| RequirementRecord | sequence, type/status, requestedBy, supplier, order/expected/arrival dates, invoice/price/remark | Dua koleksi per project: `toolingOrders[]` dan `rubberOrders[]`; sequence lokal, repeat/revision mungkin lebih dari satu. |
| MaterialRequestRecord | sequence, MI number, status, source, offsetNextStep, request date, material, quantity/unit/remark | Banyak per project; Converting dan Offset memakai record dengan konteks berbeda. |
| SampleProgressRecord | sequence, sampleNumber, PIC, deadline, notes, recordedAt | Banyak per project. |
| OffsetSpkRecord | string `id`, status, mesin/material/dimensi/jumlah, createdAt, dll. | Banyak per project; record SPK mengikuti workflow Offset. |
| OffsetPrepressRecord | proofColor/plot/plate/ink, plate type, FG qty, remark, recordedAt/updatedBy | Opsional satu per project, legacy bisa kosong. |
| OffsetPreparationPlan / BranchRecord | plan projectId, branch material/tooling/varnish, draft/submitted; branch record ID, kind, timestamps | Satu plan dan banyak immutable submission record per project; bukan bukti completion. |
| OffsetPreparationProgress | revision + completion actor/timestamp/fingerprint untuk prepress/material/tooling | Opsional per project; fingerprint menjaga bukti completion. |
| OffsetToolingRecord / manual tooling | ID, MC code, status, spec, dates, supplier, price, recordedAt | Project memiliki banyak record historis dan `offsetToolingId` aktif; manual tooling berdiri sendiri. Legacy `offsetTooling` masih dibaca. |
| OffsetVarnishRecord / printing | status/revision/completion/remark; printing/glue/finishing/diecut statuses | Opsional satu current record masing-masing per project; completion dan lock terpisah. |
| QC revision | target stage, date, actor, notes, `previousData`, source | Banyak snapshot per project; perlu mempertahankan data historis, jangan cascade delete. QC input lain berada pada `processHistory` handoff. |
| FA Report | IIB code, number FA, submission date/status, PIC, return status/date, customer PIC, notes, recordedAt | Opsional satu current report per project; history event dan snapshot lama tetap relevan. |
| FA attachment | ID, name, size, MIME; `fileBatchId` | Banyak metadata aktif pada report; binary disimpan terpisah di IndexedDB batch. Legacy single `attachment` mungkin berisi Base64. |
| Sample submission | submittedDate, recordedAt | Banyak per project; `finishing.sampleSubmitted` adalah current gate flag. |
| Sample decision / sample attachment | event `sample_decision` (approve/revision/cancel); optional file Base64 + upload metadata | Keputusan ada dalam history, bukan field `sampleDecision` terpisah. Satu file sample aktif per project. |
| IssueRecord / IssueHistory | numeric ID, nullable incomingDesignId, projectCode, Open/Closed, dates, correction, actor history | Banyak issue; relasi ke project opsional. Issue tanpa project dapat memakai source/partCode/productDescription bebas. Saat ini hanya state sesi. |
| Notification read state | `string[]` notification IDs per user | UI-only Local Storage; notification sendiri dihitung dari project event, bukan entity persisted mandiri. |

Relasi kandidat utama: User 1:N activity/history (perlu resolusi nama actor historis), Project 1:N process history/requirements/material requests/sample progress/SPK/branch submissions/revisions/submissions, Project 0:1 current FA/Offset records/sample attachment, FA 1:N attachment metadata. Jangan membuat FK BoardType→Project atau Issue→Project mandatory sebelum memeriksa data browser nyata.

Field `Order.status`, `process`, `tone`, `progress` adalah display adapter yang dapat tidak setara dengan `workflow.currentStatus/currentProcess`; jangan menghapusnya saat migrasi sebelum kontrak response disepakati. `lineage` (`rootProjectNo`, `sourceProjectNo`, `versionNumber`) dan legacy `productionOrder: tooling_and_rubber` perlu migrasi kompatibel.
