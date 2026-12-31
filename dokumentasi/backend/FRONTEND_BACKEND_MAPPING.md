# Frontend–backend mapping — rancangan integrasi dari source aktual

Phase 0 hanya memetakan tanggung jawab. Endpoint, payload, dan schema final belum disahkan. Seluruh 28 URL Next.js tetap menjadi URL aplikasi (`dokumentasi/architecture/ROUTE_MAPPING.md`); API Laravel kelak adalah sumber data dan validasi, bukan pengganti halaman.

| Halaman/domain frontend | Source state dan aturan sekarang | Kapabilitas backend yang diperlukan kelak | Fase PRD |
|---|---|---|---|
| `/login`, guard seluruh route | `auth-provider.tsx`, `users-provider.tsx`, `lib/auth/auth.ts`; sesi ID browser dan password demo | Identitas, sesi Sanctum, authorization per action; bootstrap/reset akun | 3 |
| `/users`, `/board-types` | Provider Local Storage, UI System | Manajemen user, status/role, board type; audit perubahan | 4 |
| `/orders`, `/issue-log` | `workflow-provider.tsx`, `issue-provider.tsx`, helper incoming/issue | Project/incoming, lineage, requirement awal, Issue Log opsional terkait project, history | 5 |
| `/design-drawing`, `/review-approval`, `/dashboard` | Workflow state dan proyeksi dashboard/drawing | Read model/status dan action drawing/review yang valid | 5–7 sesuai alur aktual |
| `/converting/tooling-progress`, `/converting/rubber-order-setting`, `/converting/material-request`, `/converting/sample` | `requirement-queue.ts`, `requirement-branches.ts`, provider | Requirement berulang, MI, sample progress, gate gabungan Converting; concurrency/expectedUpdatedAt | 6 |
| `/offset`, `/offset/design`, `/offset/prepress`, `/offset/material`, `/offset/plate`, `/offset/varnish`, `/offset/press`, `/offset/spk` | `lib/workflow/workspace/offset/*`, provider dan manual tooling key | Plan/branch submission, revision/completion fingerprint, tooling/SPK, varnish, printing, gate parallel Offset | 7 |
| `/quality-control`, `/fa-report`, `/submit-sample`, `/after-sample`, `/closing`, `/history-archive` | QC revision, FA, submission, sample decision, export/filter, history | QC dan revision atomik, dua gate finishing, FA reactivation, archive, history, file, filter/export | 8–9 |
| `/order-production` | Generic/legacy stage pada provider | Kompatibilitas read/action yang terbukti dipakai, setelah inventaris record legacy | 5–8 |
| Header, sidebar, notification | `project-notifications.ts`, `sidebar-project-counts.ts`, `notification-read-storage.ts` | Proyeksi counter dan notifikasi sesuai source; status baca per user jika diputuskan | lintas fase |

## Batas kontrak yang harus dipertahankan

- `Order.id`, `Order.no`, lineage, version, status bisnis, display adapter, dan riwayat tidak boleh berubah makna. `expectedUpdatedAt` yang dipakai pada aksi sensitif harus menjadi pemeriksaan konflik server. Detail error dan HTTP status akan dirancang pada Phase 1/kontrak domain.
- Server perlu mengevaluasi permission dan completion gate untuk direct API request. Route gate client hanya salah satu lapisan UI. Model action lebih tepat daripada memberi izin mutasi umum berdasarkan menu.
- Queue dan sidebar adalah proyeksi berbeda dari agregat project. Query/filter/export harus memakai predicate source yang sesuai domain; Excel Finish saat ini memakai `.xlsx`, export lain yang ditemukan dapat berupa CSV. Jangan mengubah format tanpa keputusan produk.
- Attachment FA dan sample harus dipindahkan bersama metadata dan riwayat. Drawing object URL tidak merepresentasikan file yang bertahan; desain upload perlu memisahkan metadata dari binary dan menangani path/link lama.
- Peralihan provider ke API harus dilakukan bertahap dengan fixture kontrak, baseline 168 test/28 route, dan rencana rekonsiliasi data browser. Tidak ada API atau perubahan frontend dibuat pada Phase 0.
