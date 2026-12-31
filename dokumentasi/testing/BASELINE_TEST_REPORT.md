# Phase 0 baseline verification

Tanggal audit: 2026-12-27. Branch `feature/backend-laravel`, HEAD `3475fb8bceb2155ec9a41e6a7e1d3f9af6eccf4c`. Perintah dijalankan dari `frontend/` tanpa mengubah source atau test.

| Check | Hasil Phase 0 | Baseline restrukturisasi | Selisih |
|---|---|---|---|
| `npx.cmd tsc --noEmit` | exit 0 | lulus | Tidak ada |
| `npm.cmd run lint` | exit 0 | lulus | Tidak ada |
| `npm.cmd test` | 168/168 lulus, exit 0 | 168/168 lulus | Tidak ada |
| `npm.cmd run build` | exit 0; 28 route page aplikasi | build lulus; 28 route page | Tidak ada |

Build menampilkan `/`, `/orders`, `/dashboard`, `/login`, `/issue-log`, `/design-drawing`, `/review-approval`, `/order-production`, empat Converting, delapan Offset, `/closing`, empat menu proses Finish, `/history-archive`, `/users`, dan `/board-types`. `/_not-found` merupakan route framework, bukan page aplikasi. Pemetaan seluruh URL: `dokumentasi/architecture/ROUTE_MAPPING.md`.

Verifikasi ini mencakup pemeriksaan statis, test existing, dan build. Tidak ada browser automation, inspeksi data pengguna di browser, tes Laravel, atau koneksi database pada Phase 0. Build dapat memperbarui output generated `.next/`; Git status source tetap diperiksa setelahnya.
