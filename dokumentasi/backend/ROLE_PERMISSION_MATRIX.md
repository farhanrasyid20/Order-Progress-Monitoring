# Role dan permission — current behavior

Sumber: `frontend/src/lib/auth/auth.ts`, `lib/auth/permissions.ts`, `app/(system)/users/components/user-table.tsx`, `context/workflow-provider.tsx`, `context/board-types-provider.tsx`, `lib/workflow/finish-closing/fa-report/fa-report.ts`, `components/layout/app-frame.tsx`. Ini matriks **UI/client**, belum policy backend.

| Akses route | Superadmin | Designer | QC | Intern |
|---|---|---|---|---|
| Semua route termasuk System | Ya | Tidak | Tidak | Tidak |
| `/dashboard`, `/history-archive` | Ya | Ya | Ya | Ya |
| `/orders`, `/converting/*`, `/offset/*`, `/design-drawing`, `/review-approval` | Ya | Ya | Tidak | Hanya dua route tooling/rubber |
| `/quality-control`, `/fa-report`, `/submit-sample`, `/after-sample`, `/closing` | Ya | Tidak | Ya | Tidak |
| `/users`, `/board-types` | Ya | Tidak | Tidak | Tidak |

`canAccessPath` mengizinkan path sama atau descendant dari route yang diizinkan. Route `/` tidak tercantum dalam daftar non-Superadmin; `AppFrame` memakai `canAccessPath`. Ini perlu ditinjau bersama UI login/redirect sebelum policy server dibuat, tanpa mengubah baseline Phase 0.

| Operasi yang dicek langsung di source | Superadmin | Designer | QC | Intern | Bukti |
|---|---|---|---|---|---|
| Kelola board type | Ya | Tidak | Tidak | Tidak | `canManageBoardTypes` |
| Ubah drawing status | Ya | Ya | Tidak | Tidak | `canUpdateDrawingStatus` |
| Save FA, submit sample, reaktivasi FA | Ya | Tidak | Ya | Tidak | `canManageFaReport` dan provider |
| Upload sample file | Ya | Ya | Tidak | Tidak | `attachSampleFile` |
| Request revision | Ya | Ya | Ya | Tidak | `returnRevision`; akses halaman tetap membatasi UI |
| Akses/ubah menu closing | Ya | Tidak | Ya | Tidak | Route gate + `canEditClosingStage` untuk eligibility project |
| Kelola user | Ya | Tidak | Tidak | Tidak | Route gate `/users`; `UsersView` mengubah UsersProvider |

`ProjectRole` juga mencantumkan `admin` dan `manager`, dan `lib/auth/permissions.ts` berisi permission placeholder (`canCreateProject`, `canEditProject`, `canUpdateWorkflow`). Keduanya **tidak** ada pada `UserRole` UI atau seed account. Jangan menerjemahkan placeholder menjadi hak server tanpa persetujuan. Beberapa provider method tidak memeriksa role sendiri, mengandalkan route/UI; backend harus menetapkan policy eksplisit per action dan menguji direct API call. Tidak ada public registration pada UI.

Isu identitas: `authenticateUser` menerima nama/email pengguna Active dan password literal demo `password`. `ManagedUser` tidak menyimpan password hash. Policy akun nyata, bootstrap Superadmin, reset credential, serta pemetaan actor string historis perlu keputusan sebelum Phase 3.
