# Bulk Import Excel — perbaikan end-to-end, 2026-12-30

## Penyebab

- UI: aturan lokal `width: min(760px, 100%)` mengalahkan lebar modal Edit standar 560px. Struktur footer berada di luar `.modal-form`, sehingga tidak mendapat jarak yang sama dengan Edit. Checkbox mewarisi `.modal-field input { width: 100%; height: 40px; padding: 0 11px; }`; ini membuatnya besar dan menggeser teks.
- Import: frontend mengirim `confirmed=1`, `rows[0]=2`, `rows[1]=3`, `rows[2]=4`. Laravel memvalidasi nilai multipart sebagai integer, tetapi tidak mengubah tipe string. `XlsxProjectImportService::import()` memakai `is_int()` sehingga menolak baris valid. Reproduksi HTTP PHP Laragon pada file asli: login 200, preview 200/3 valid, import 422 `An invalid or duplicate Excel row was selected`, project 0 sebelum dan sesudah. Tidak ada exception baru pada Laravel log karena respons ini berasal dari validasi.

## Perbaikan dan uji HTTP

- Controller melakukan cast hanya setelah validasi angka dan rentang; pemeriksaan ketat service, duplicate detection, fingerprint, transaksi, dan idempotency tetap aktif. Preview sekarang menyertakan Converting Method.
- Modal memakai shell Edit standar dan `.modal-form`; body/tabel dapat di-scroll sendiri, footer tetap, checkbox 16px, file/ringkasan ringkas, status badge, serta Refresh Preview sekunder setelah preview. File dan hasil preview dipertahankan bila import gagal.
- File asli `COTS_Import_3_Test_Projects.xlsx` (16.662 byte) diuji via HTTP multipart dengan PHP Laragon 8.3.38, Sanctum session/CSRF, akun Superadmin khusus testing, dan schema `cots_testing`. Hasil: preview 3 valid; import 201 membuat Draft `2612001` (MC `000901`, converting/by_design), `2612002` (MC `000902`, converting/by_production), `2612003` (MC `000903`, offset). Semua `current_status=draft`, tanpa preparation selection. Retry file/payload identik: HTTP 201, `count=0`, total project tetap 3. Tiga Draft uji dipertahankan di `cots_testing`; akun probe dinonaktifkan. Tidak ada import ke `cots_development`.
- Regression test memakai nomor baris string seperti multipart; duplicate row tetap 422. Fixture Phase 10 dipindah ke nomor project khusus tes agar suite MySQL tetap lulus ketika schema testing berisi Draft uji, tanpa mengurangi assertion.

Gate: backend 76 passed / 654 assertions; MySQL integration 24 passed / 356 assertions pada `cots_testing` dengan `cots_test@127.0.0.1` tanpa DDL; frontend 181 passed; TypeScript, ESLint, production build lulus. Pengujian browser visual diserahkan kepada pengguna.
