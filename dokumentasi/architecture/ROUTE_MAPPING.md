# Route Mapping

Semua path relatif terhadap root repository. Segmen dalam tanda kurung adalah Route Group Next.js dan tidak muncul dalam URL. Tidak ada `layout.tsx` baru di dalam Route Group.

| Menu | Original Page Path | New Page Path | URL |
|---|---|---|---|
| Landing | `frontend/src/app/page.tsx` | `frontend/src/app/page.tsx` | `/` |
| Sample Decision | `frontend/src/app/after-sample/page.tsx` | `frontend/src/app/(finish-closing)/after-sample/page.tsx` | `/after-sample` |
| Board Type Management | `frontend/src/app/board-types/page.tsx` | `frontend/src/app/(system)/board-types/page.tsx` | `/board-types` |
| Closing | `frontend/src/app/closing/page.tsx` | `frontend/src/app/(finish-closing)/closing/page.tsx` | `/closing` |
| Material Request / MI | `frontend/src/app/converting/material-request/page.tsx` | `frontend/src/app/(workspace)/converting/material-request/page.tsx` | `/converting/material-request` |
| Order Rubber | `frontend/src/app/converting/rubber-order-setting/page.tsx` | `frontend/src/app/(workspace)/converting/rubber-order-setting/page.tsx` | `/converting/rubber-order-setting` |
| Sample Progress | `frontend/src/app/converting/sample/page.tsx` | `frontend/src/app/(workspace)/converting/sample/page.tsx` | `/converting/sample` |
| Order Tooling | `frontend/src/app/converting/tooling-progress/page.tsx` | `frontend/src/app/(workspace)/converting/tooling-progress/page.tsx` | `/converting/tooling-progress` |
| Dashboard | `frontend/src/app/dashboard/page.tsx` | `frontend/src/app/(workspace)/dashboard/page.tsx` | `/dashboard` |
| Design Drawing | `frontend/src/app/design-drawing/page.tsx` | `frontend/src/app/(workspace)/design-drawing/page.tsx` | `/design-drawing` |
| Fa Report | `frontend/src/app/fa-report/page.tsx` | `frontend/src/app/(finish-closing)/fa-report/page.tsx` | `/fa-report` |
| History Archive | `frontend/src/app/history-archive/page.tsx` | `frontend/src/app/(finish-closing)/history-archive/page.tsx` | `/history-archive` |
| Issue Log | `frontend/src/app/issue-log/page.tsx` | `frontend/src/app/(workspace)/issue-log/page.tsx` | `/issue-log` |
| Login | `frontend/src/app/login/page.tsx` | `frontend/src/app/(auth)/login/page.tsx` | `/login` |
| Offset | `frontend/src/app/offset/page.tsx` | `frontend/src/app/(workspace)/offset/page.tsx` | `/offset` |
| Offset/Design | `frontend/src/app/offset/design/page.tsx` | `frontend/src/app/(workspace)/offset/design/page.tsx` | `/offset/design` |
| Offset/Material | `frontend/src/app/offset/material/page.tsx` | `frontend/src/app/(workspace)/offset/material/page.tsx` | `/offset/material` |
| Offset/Plate | `frontend/src/app/offset/plate/page.tsx` | `frontend/src/app/(workspace)/offset/plate/page.tsx` | `/offset/plate` |
| Offset/Prepress | `frontend/src/app/offset/prepress/page.tsx` | `frontend/src/app/(workspace)/offset/prepress/page.tsx` | `/offset/prepress` |
| Offset/Press | `frontend/src/app/offset/press/page.tsx` | `frontend/src/app/(workspace)/offset/press/page.tsx` | `/offset/press` |
| Offset/Spk | `frontend/src/app/offset/spk/page.tsx` | `frontend/src/app/(workspace)/offset/spk/page.tsx` | `/offset/spk` |
| Offset/Varnish | `frontend/src/app/offset/varnish/page.tsx` | `frontend/src/app/(workspace)/offset/varnish/page.tsx` | `/offset/varnish` |
| Order Production | `frontend/src/app/order-production/page.tsx` | `frontend/src/app/(workspace)/order-production/page.tsx` | `/order-production` |
| Incoming Design | `frontend/src/app/orders/page.tsx` | `frontend/src/app/(workspace)/orders/page.tsx` | `/orders` |
| QC Check | `frontend/src/app/quality-control/page.tsx` | `frontend/src/app/(finish-closing)/quality-control/page.tsx` | `/quality-control` |
| Review Approval | `frontend/src/app/review-approval/page.tsx` | `frontend/src/app/(workspace)/review-approval/page.tsx` | `/review-approval` |
| Ready to Submit | `frontend/src/app/submit-sample/page.tsx` | `frontend/src/app/(finish-closing)/submit-sample/page.tsx` | `/submit-sample` |
| Master Data | `frontend/src/app/users/page.tsx` | `frontend/src/app/(system)/users/page.tsx` | `/users` |

## Hierarki layout dan provider

`frontend/src/app/layout.tsx` tetap menjadi satu-satunya layout root. Urutan JSX tetap `UsersProvider` ? `AuthProvider` ? `BoardTypesProvider` ? `AuthenticatedWorkflowProvider` ? `IssuesProvider` ? `AppFrame` ? page. `AppFrame` tetap memuat sidebar, header, guard, dan content wrapper. Tidak ada layout tambahan pada `(auth)`, `(workspace)`, `(finish-closing)`, atau `(system)`.

## Verifikasi route

Sebelum dan sesudah migrasi terdapat 28 file `page.tsx`; URL yang dihitung dari segment route sama persis. Production build juga menampilkan daftar URL yang sama. `/_not-found` adalah route framework yang muncul di build, bukan file page aplikasi.
