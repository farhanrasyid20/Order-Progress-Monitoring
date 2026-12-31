# Workflow transition matrix — audit Phase 0

Sumber: `frontend/src/types/order.ts` (`WorkflowStage`), `context/workflow-provider.tsx` (`workflowStageDetails`, `nextWorkflowStage`, action methods), helper `lib/workflow/`, serta tes existing. `stage` dan `workflow.currentStatus` adalah state tersimpan; queue membership, filter, dan sidebar adalah proyeksi terpisah.

| Dari / domain | Aksi dan prasyarat source | Hasil |
|---|---|---|
| New/Incoming Design (`order`, `design-incoming`) | Add project, pemilihan route, drawing dan preparation; update yang valid | `design-progress` atau Offset `offset-prepress` menurut jenis project |
| `design-progress` | Drawing submitted/advance | `review-approval` |
| `review-approval` | Design decision approve/revision | Jalur Converting yang dipilih atau pembukaan ulang drawing |
| `converting-design` / `converting-production` | Simpan preparation sesuai jalur | MI dan optional Tooling/Rubber sebagai tugas yang dapat berjalan paralel |
| `tooling-progress`, `rubber-order-setting`, `material-request` | Draft tidak menyelesaikan; Continue valid pada seluruh requirement terpilih | `sample-progress` setelah gate gabungan terpenuhi |
| `sample-progress` | Sampel selesai/advance | `quality-control` |
| Offset `offset-design` / `offset-prepress` | Design/prepress valid, plan branch disubmit | `offset-material-request` dan optional Tooling/Varnish queue; tidak selalu stage linear |
| Offset `offset-material-request`, `offset-plate`, `offset-varnish` | Completion setiap branch terpilih, fingerprint/revision sah; urutan dapat bervariasi | `offset-press` hanya saat seluruh gate terpenuhi |
| `offset-press` | Printing, Glue, Finishing, Diecut semuanya Done; handoff valid | `quality-control` |
| `quality-control` | QC continue atau QC revision ke target valid | `fa-report`/finishing atau target revision, history ditambah |
| `fa-report` dan `submit-sample` | FA valid dengan Returned/Not return; submission date valid; dua gate independen | `sample-completed` setelah keduanya selesai, tanpa mensyaratkan urutan simpan tertentu |
| `sample-completed` | Approve, Cancel, atau Revision | `completed` dengan currentStatus completed/cancelled, atau target revision |
| `order-production` | Legacy/generic advance yang diizinkan | `completed` |
| `completed` FA Not return | Reactivation oleh QC/Superadmin, belum update-only; Save Update harus Returned | Tetap `completed`, tidak kembali ke queue utama |

`WorkflowStage` juga mencakup `offset-plate`, `offset-varnish`, `converting-design`, `converting-production`, `order-production` yang dapat berfungsi sebagai stage, queue projection, atau legacy adapter. Daftar nilai lengkap ada di `types/order.ts:456`; jangan membuat tabel transisi linear tunggal dari daftar enum.

Status penting: project `new/waiting/in_progress/completed/cancelled`; FA `Pending/Returned/Not return`; requirement `needed/ordered/received/ready/available/on_hold/cancelled/repair/issue`; MI `draft/requested/released/received/on_hold`; sample decision `approve/revision/cancel`; Offset Prepress `Ready/Waiting`; printing substatus `Waiting/Done`. String display `Order.status` dapat berbeda dari status bisnis. Revision dan cancellation menyimpan riwayat sebelumnya.

Tes `frontend/tests/offset-preparation.test.cjs` menguji urutan dan gate completion Offset; `parallel-preparation.test.cjs` menguji kombinasi Converting dan parallel finishing. Matriks ini ringkasan audit, bukan pengganti semua predicate source. Phase implementasi harus mengubah setiap predicate menjadi contract test server dan membandingkan hasil terhadap fixture/frontend sebelum cutover.
