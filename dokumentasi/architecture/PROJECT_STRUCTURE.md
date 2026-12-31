# Project Structure

Seluruh path dalam dokumen ini relatif terhadap root repository. Struktur ini mencatat source setelah refactoring; folder generated `.next/`, `node_modules/`, dan cache TypeScript tidak termasuk arsitektur source.

## Root project

- `frontend/`: aplikasi Next.js, konfigurasi, source, tes, dan PRD.
- `backend/`: folder existing; tidak disentuh dalam refactoring ini.
- `dokumentasi/architecture/`: dokumentasi struktur, migrasi file, dan pemetaan route.
- `README.md` dan `package-lock.json`: file root existing yang tetap di tempat.

## Frontend

- `frontend/public/`: lokasi static assets existing; saat audit tidak berisi file source yang perlu dipindahkan.
- `frontend/src/app/`: App Router.
  - `layout.tsx`: root layout dan urutan provider.
  - `page.tsx`: route `/`; memakai komponen `app/components/landing/` yang tetap page-local.
  - `globals.css`: seluruh styling existing, tidak dipindahkan.
  - `(auth)/login/`: login; URL `/login`.
  - `(workspace)/`: dashboard, incoming design pada segment `orders`, issue log, design drawing, review approval, order production, Converting, dan seluruh route Offset.
  - `(finish-closing)/`: legacy route `closing`, QC Check, FA Report, Ready to Submit, Sample Decision, dan History & Archive.
  - `(system)/`: master data pada segment `users` dan board types.
  - Folder `components/` di dalam route tetap menampung komponen yang hanya dipakai route atau kumpulan route tersebut. Folder Converting dan Offset di sini menampung komponen route-local bersama subroute masing-masing.
- `frontend/src/components/`: komponen di luar route-local.
  - `layout/`: `app-frame.tsx`, `sidebar.tsx`, dan `header.tsx` untuk shell aplikasi.
  - `ui/`: button, badge, icon, file picker, section header, pagination, dan kontrol export date range.
  - `auth/`: modal change password.
  - `workspace/issue-log/`: modal issue.
  - `workspace/offset/`: details Prepress, preparation, Tooling, Varnish, serta detail bersama Offset.
  - `finish-closing/`: detail dan modal menurut QC, FA Report, Ready to Submit, Sample Decision, History & Archive; `shared/` menampung closing views.
  - `shared/workflow/`: tabel, filter, detail, ringkasan, modal riwayat/handoff, dan stage view yang dipakai lintas domain.
- `frontend/src/context/`: enam provider existing: users, auth, board types, authenticated workflow, workflow, dan issues. File provider dipindah tanpa mengubah isi state/lifecycle selain path import.
- `frontend/src/hooks/`: `use-table-pagination.ts`, hook pagination reusable.
- `frontend/src/lib/`: fungsi non-UI.
  - `auth/`: autentikasi dan permission.
  - `workflow/workspace/`: aturan Dashboard, Incoming Design, Issue Log, Converting, dan Offset.
  - `workflow/finish-closing/`: aturan QC, FA Report, dan closing queue bersama.
  - `workflow/shared/`: queue, requirement, status aktif, notifikasi, dan sidebar count lintas fitur.
  - `storage/`: penyimpanan FA Report, notification read state, dan helper attachment.
  - `export/`: date-range report dan finishing Excel report.
  - `utils/`: formatting tanggal detail dan definisi navigasi.
- `frontend/src/data/`: `orders.ts`, `issues.ts`, `users.ts`; data existing tetap di lokasi semula dan tidak diubah.
- `frontend/src/types/`: `order.ts` dan `issue.ts`; definisi type existing tetap di lokasi semula.
- `frontend/tests/`: sembilan file test/fixture existing; hanya referensi lokasi source yang disesuaikan.
- `frontend/package.json`, `package-lock.json`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, dan konfigurasi lain tetap di lokasi semula.
- `frontend/PRD-pemetaan-folder.md`: PRD untracked existing, tidak diubah. `frontend/PRD-OFFSET.md` tetap dalam kondisi terhapus secara unstaged sesuai baseline.

## Layout dan state

- Hierarki JSX pada `frontend/src/app/layout.tsx`: `UsersProvider` → `AuthProvider` → `BoardTypesProvider` → `AuthenticatedWorkflowProvider` → `IssuesProvider` → `AppFrame` → page.
- `AppFrame` tetap menjadi shell tunggal untuk sidebar, header, guard, dan content wrapper. Route Groups tidak memiliki layout tambahan, sehingga perpindahan antar kategori tetap berada di bawah root provider yang sama.
- File provider, queue, completion gate, lock, reactivation, dan permission hanya berpindah lokasi; identifier dan urutan state tetap sama.

## Persistence dan export

- Workflow dan manual Offset Tooling memakai Local Storage melalui `context/workflow-provider.tsx`. Session berada di `context/auth-provider.tsx`; users dan board types memiliki provider masing-masing.
- FA attachment memakai `lib/storage/fa-report-storage.ts`: IndexedDB `cots-fa-report-files` versi 2 dengan object store `reports` dan `write-lock`. Mekanisme file, metadata, dan referensi tidak diubah.
- `lib/export/date-range-export.ts` menyusun report existing; `lib/export/closing-export.ts` menyusun report Finish. `components/ui/date-range-export-controls.tsx` tetap menangani download CSV/.xlsx dan date range sesuai behavior baseline.

## Tes dan integrasi backend kelak

- Tes existing tetap dalam `frontend/tests/`; TypeScript, ESLint, tests, dan production build dijalankan dari `frontend/`.
- Integrasi backend di masa depan memerlukan PRD tersendiri. Halaman dan komponen saat ini memakai context serta helper workflow/storage lokal; kontrak data, API client, dan database belum diperkenalkan oleh restrukturisasi ini.

## Penyimpangan dan batas verifikasi

- Route aktual `/orders`, `/converting/sample`, `/converting/rubber-order-setting`, `/users`, dan `/board-types` tetap menggunakan nama segment existing. Contoh nama route pada PRD tidak dipaksakan karena akan mengubah URL.
- `material-request-details.tsx` dan `sample-progress-details.tsx` berada di `components/shared/workflow/details/` karena detail tersebut dipakai dari modal riwayat lintas proses; `app/components/landing/` dan komponen route-local tetap di lokasi page-local.
- Tidak ada perubahan backend, schema, storage key, data fixture, atau business logic. Pemeriksaan persistence dilakukan lewat kesetaraan source dan tes existing, tanpa inspeksi browser terhadap data pengguna.

## Kondisi existing dan hasil verifikasi

- Baseline sebelum pemindahan: TypeScript, ESLint, 168 tes existing, dan production build lulus. Tidak ada kegagalan teknis baseline yang terdeteksi.
- Setelah pemindahan: hasil pemeriksaan yang sama lulus; 28 file page menghasilkan URL yang identik. Perbandingan source setelah normalisasi line ending dan literal path menunjukkan tidak ada perubahan di luar path reference.
- Kondisi Git existing milik pengguna: `frontend/PRD-OFFSET.md` terhapus secara unstaged dan `frontend/PRD-pemetaan-folder.md` untracked. Keduanya tidak disentuh.
- `git diff --check` lulus. Git menampilkan peringatan konversi LF/CRLF untuk dua file existing; tidak ada trailing whitespace pada source atau dokumentasi baru.
