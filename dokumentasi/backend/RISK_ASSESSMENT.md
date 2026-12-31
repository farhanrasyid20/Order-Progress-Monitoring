# Risk assessment dan keputusan terbuka — Phase 0

Skala: Tinggi = dapat menghilangkan data/akses atau mengubah hasil workflow; Sedang = memerlukan kontrak/operasional tambahan; Rendah = dapat ditunda tanpa mengubah data bisnis. Bukti menunjuk audit source, bukan data browser pengguna.

| ID | Risiko / bukti aktual | Dampak | Mitigasi dan gate keputusan |
|---|---|---|---|
| R1 Tinggi | Data project, user, board type, manual tooling berada per browser/origin; Issue Log malah hanya state sesi. | Data dari beberapa perangkat dapat hilang atau saling menimpa saat cutover. | Tetapkan pemilik data dan semua browser sumber; ekspor read-only, backup, dry-run, deduplikasi ID/lineage, rekonsiliasi sebelum cutover. |
| R2 Tinggi | FA binary di IndexedDB batch, sample Base64 di Order, drawing file berupa object URL sementara. | Lampiran historis terputus; drawing binary mungkin tidak dapat dipulihkan. | Inventaris referensi batch termasuk history/revision, checksum, backfill file asli drawing dari pemilik bila tersedia; jangan klaim object URL sebagai binary migratable. |
| R3 Tinggi | Login demo memakai password literal; `ManagedUser` tanpa password hash. | Akun tidak punya credential server dan hak akses dapat salah. | Setujui bootstrap Superadmin, aktivasi/reset, mapping ID, policy role/action sebelum Auth Phase 3. Jangan impor password demo. |
| R4 Tinggi | Offset/Converting/finishing memiliki branch paralel, completion fingerprint, revision, dan update-only. | Implementasi linear mengubah gate dan history. | Jadikan predicate source dan 168 test baseline sebagai kontrak; tambah test backend per aksi dan urutan, cek concurrency atomik. |
| R5 Tinggi | Source memakai Local Storage snapshot compare/merge dan `expectedUpdatedAt`; backend akan melayani multi-user. | Lost update, duplikasi sequence/nomor, history rusak. | Optimistic concurrency dan transaksi untuk aksi project; tetapkan kebijakan konflik dan idempotency sebelum mutasi. |
| R6 Tinggi | Development MariaDB 10.4.32 XAMPP telah disetujui dan koneksi TCP read-only berhasil. MariaDB 10.4 sudah EOL. Root lokal dapat login tanpa argumen password; listener pada `0.0.0.0:3306`. Engine production Ubuntu belum dipilih. | Risiko keamanan environment development dan perbedaan DDL/fitur/kolasi production. | Jangan pakai root untuk aplikasi; periksa firewall/akses jaringan tanpa mengubah XAMPP pada fase ini; pilih engine/versi production sebelum finalisasi desain database Phase 2, uji parity dan ikuti `UPGRADE_PLAN.md`. |
| R7 Sedang | UI punya empat role; type juga `admin`/`manager`; sebagian method hanya mengandalkan route gate. | API policy terlalu luas/sempit. | Setujui matriks aksi final, termasuk status Intern dan role placeholder; test direct API access. |
| R8 Sedang | PRD §22.3 menyebut Save Draft/file Ready to Submit, source hanya submission tanggal. Issue Log source session-only. | Scope fitur baru terselip sebagai preservasi. | Keputusan PRD §44.4–44.5 telah menyetujui Issue Log persistent serta melarang penambahan draft/file Ready to Submit; uji parity saat fase domain. |
| R9 Sedang | History menyimpan nama actor, user bisa dihapus; issue relasi project nullable. | FK ketat atau cascade delete dapat membuang sejarah. | Retain actor snapshot, tentukan deactivation/delete policy, izinkan issue tanpa project. |
| R10 Sedang | Export Finish `.xlsx` dan area lain CSV; filter/date range/queue tiap domain berbeda. | Data export tidak cocok dengan UI atau PRD. | Catat format aktual per menu dan setujui target; contract test dataset dan filter sebelum ubah implementasi. |
| R11 Sedang | Tanggal bisnis berbentuk date-only; history timestamp ISO; timezone deployment belum ditetapkan. | Off-by-one day/filter salah. | Setujui timezone storage/display, definisi interval tanggal inklusif, dan serialization date-only. |
| R12 Sedang | Sanctum SPA auth bergantung origin, cookie, CORS, HTTPS dan deployment frontend/backend. | Sesi gagal atau CSRF terlewati. | Tetapkan topologi domain development/production pada Phase 1, lalu dokumentasikan cookie/CORS/CSRF. |

## Keputusan yang membutuhkan persetujuan pemilik produk/teknis

1. **Data dan cutover:** browser/perangkat mana sumber otoritatif, siapa pemiliknya, apakah data demo juga diimpor, dan bagaimana menangani project/ID bentrok? Beri akses/export terotorisasi sebelum Phase 10.
2. **Database:** MariaDB XAMPP untuk development sudah diputuskan dan koneksi TCP terverifikasi; engine/versi Ubuntu production harus dikonfirmasi sebelum finalisasi desain database Phase 2. Kredensial aplikasi disediakan melalui kanal aman, tidak ditulis di dokumentasi.
3. **Identitas:** akun mana aktif, metode aktivasi/reset password, bootstrap Superadmin, aturan hapus/nonaktif user, dan bagaimana actor historis tanpa ID diperlakukan.
4. **Role/action:** apakah `admin`/`manager` benar-benar role produk; matrix final untuk setiap mutasi termasuk Intern, drawing, revision, lampiran, dan delete.
5. **Gap fitur:** Issue Log persistent dan Ready to Submit tanpa Save Draft/file baru telah diputuskan di PRD §44.4–44.5. Target format export CSV lainnya masih perlu diputuskan sebelum fase export.
6. **Attachment:** sumber file drawing asli yang hanya tersisa object URL/path; format/ukuran/MIME file yang diizinkan di server; retensi file dan hak akses unduh.
7. **Operasional:** origin frontend/backend untuk Sanctum, timezone, target environment, kebijakan konflik multi-user dan masa read-only saat migrasi.

Persetujuan Phase 1 tidak otomatis menyelesaikan keputusan domain di atas. Keputusan yang belum ada menjadi gate sebelum fase yang membutuhkannya; jangan mengisi celah dengan asumsi implementasi.
