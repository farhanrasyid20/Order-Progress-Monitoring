# Phase 10 — export, dry run, dan migrasi legacy

Status: tooling dan pengujian fixture selesai; **backup browser nyata belum diimpor ke `cots_development`**. Semua perintah di bawah dijalankan dari root repository pada Laragon existing. Simpan backup JSON di luar web root dan perlakukan sebagai data rahasia (berisi data user, project, dan lampiran). Jangan mengedit backup asli; gunakan salinan untuk koreksi yang disetujui.

## 1. Inventaris dan export manual

1. Pada **setiap profil browser dan setiap origin** COTS yang pernah dipakai, buka aplikasi dan pastikan tab lain tidak sedang mengubah data. Origin `localhost` dan `127.0.0.1`, atau port yang berbeda, mempunyai storage terpisah.
2. Buka DevTools Console pada tab COTS tersebut. Salin seluruh isi [script export](../../frontend/scripts/export-legacy-browser.js) dan jalankan sekali. Browser akan mengunduh `cots-legacy-...json`; catat SHA-256 yang dicetak di Console. Script hanya membaca storage dan tidak menghapusnya.
3. Simpan dua salinan backup pada lokasi terpisah. Hitung hash file dengan `Get-FileHash -Algorithm SHA256 -LiteralPath 'C:\path\backup.json'`; cocokkan dengan hash Console. Jangan menaruh backup di Git, direktori publik, atau log aplikasi.
4. Catat profil browser, origin, waktu, jumlah project dan FA batch per backup. Ulangi untuk profil/origin lain sebelum membandingkan ID/kode antarbackup. Jalankan export saat Issue Log sedang terbuka jika ingin mencoba menangkap state sesi; data Issue Log ini tidak persisten dan memuat contoh bawaan. Import Issue Log sesi memerlukan opsi eksplisit `--include-session-issues` setelah review.

Sumber yang ditangkap: `cots-workflow-orders-v1`, `cots-offset-manual-tooling-v1`, `cots-users-v1`, `cots-board-types-v1`, IndexedDB `cots-fa-report-files/reports`, dan snapshot Issue Log sesi bila provider tersedia. Preferensi `cots:demo-session`, notification-read, dan MANF Join 1 dicatat tetapi tidak diimpor. IndexedDB `write-lock` bukan data bisnis. Drawing `blob:` hanya URL sementara; cari file aslinya untuk upload melalui API drawing setelah rekonsiliasi. Jangan menandai URL itu sebagai lampiran berhasil.

## 2. Verifikasi target dan dry run

Gunakan PHP Laragon yang sudah tersedia. Jalankan dari `backend`:

```powershell
$php = 'C:\laragon\bin\php\php-8.3.38-Win32-vs16-x64\php.exe'
& $php tests/db-identity.php testing
& $php artisan legacy:reconcile 'C:\path\backup.json' --report='C:\path\dry-run.json' --env=testing
```

Periksa `target.schema=cots_testing`, `target.account=cots_test@127.0.0.1`, datadir Laragon, `sourceSha256`, `summary`, `masters`, setiap `projects[*].status/errors/warnings/assets`. Dry run tidak menulis domain. `blockingErrors > 0` mencegah import; selesaikan konflik/invalid pada **salinan** backup atau melalui keputusan rekonsiliasi. Cocokkan project ID dan kode antar semua backup serta dengan backend existing; tool menolak konflik dan tidak melakukan overwrite. Missing FA batch atau binary rusak adalah blocker. Missing drawing `blob:` dilaporkan sebagai warning dan memerlukan file asli.

## 3. Uji import salinan di `cots_testing`

Gunakan hanya salinan fixture/backup yang boleh diuji pada schema testing. Simpan snapshot database dan private storage testing lebih dulu bila diperlukan. Pastikan identitas testing kembali sebelum apply:

```powershell
& $php tests/db-identity.php testing
$sha = (Get-FileHash -Algorithm SHA256 -LiteralPath 'C:\path\backup-copy.json').Hash.ToLowerInvariant()
& $php artisan legacy:reconcile 'C:\path\backup-copy.json' --apply --sha256=$sha --report='C:\path\testing-import.json' --env=testing
```

Periksa `importResult.projects`, `alreadyImported`, `faFiles`, `sampleFiles`, `reconciled[*].records`, `history`, dan `attachmentChecksums`. Cocokkan dengan backup dan UI/API pada target testing; cek relasi lineage, selection, status dan stage, revisi QC, versi FA, submission, Offset branches, dan lampiran yang dapat diunduh. Jalankan command yang sama sekali lagi: project yang telah diimpor harus menjadi `alreadyImported`, tanpa row/file baru. Konflik backend atau backup yang berubah harus menghasilkan blocking error. Import project bersifat transaksi per project; jika satu project gagal, project itu dan file barunya dibatalkan, sedangkan project yang telah sukses tetap dilaporkan agar dapat direkonsiliasi lalu retry. Jangan gunakan `migrate:fresh` pada development.

## 4. Persetujuan dan import development

**Jangan jalankan langkah ini sebelum pemilik data menyetujui backup + dry run + hasil testing nyata.** Setelah persetujuan, cocokkan hash backup final, buat backup database dan private storage development, lalu jalankan:

```powershell
& $php tests/db-identity.php runtime
$sha = (Get-FileHash -Algorithm SHA256 -LiteralPath 'C:\path\backup-approved.json').Hash.ToLowerInvariant()
& $php artisan legacy:reconcile 'C:\path\backup-approved.json' --apply --sha256=$sha --development-approved --report='C:\path\development-import.json' --env=runtime
```

Pastikan identity menunjukkan `cots_development` / `cots_app@127.0.0.1`. Flag ini adalah pengaman teknis, bukan pengganti persetujuan. Jangan impor password demo: user baru dibuat tanpa hash password dan harus melalui prosedur aktivasi kredensial yang aman. Jangan menghapus localStorage/IndexedDB atau mematikan alur legacy sebelum hasil nyata diverifikasi.

## Batas dan penanganan konflik

- Backup adalah snapshot per profil/origin. ID/kode yang sama dari backup berbeda perlu rekonsiliasi manual; importer tidak menggabungkan atau menimpa project backend.
- File FA dan sample hanya diimpor jika binary Base64 tersedia dan lolos ukuran, tipe, serta checksum. Batch FA lama yang sudah dibersihkan browser tidak bisa dibuat ulang; proses history tetap dicatat, kehilangan file dilaporkan.
- Issue Log sesi tidak setara dengan data persisten. Data contoh bawaan perlu dipisahkan secara manual sebelum opsi import sesi dipakai.
- Label relatif user seperti `lastActive: "Just now"` tidak punya waktu absolut; `last_active_at` backend dibiarkan kosong dan label aslinya tetap dalam backup. Preferensi browser dan sesi demo tetap lokal. Data sumber asli selalu dipertahankan sampai cutover yang disetujui pada fase berikutnya.
