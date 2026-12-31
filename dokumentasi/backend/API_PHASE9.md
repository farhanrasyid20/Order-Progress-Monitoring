# API Phase 9 — Attachment & Export

Semua file tersimpan di disk `private`, memakai path UUID, staging, verifikasi ukuran dan SHA-256, serta respons download `no-store` dan `nosniff`. Akses project diperlukan untuk download; mutasi membutuhkan CSRF dan `lockVersion`.

| Endpoint | Kegunaan | Izin |
|---|---|---|
| `POST /api/v1/projects/{id}/actions` (`fa_save`) | Tambah, hapus, replace, replace all file pada versi FA baru; maksimal 10 MB/file | `fa.manage` |
| `GET /api/v1/projects/{id}/fa-files/{assetId}` | Download file FA aktif atau historis yang terhubung ke project | `projects.read` |
| `GET /api/v1/projects/{id}/fa-versions` | Snapshot, metadata, urutan file dan checksum tiap versi FA | `projects.read` |
| `POST /api/v1/projects/{id}/actions` (`sample_decision`/`sample_revision`, multipart `sampleFile`) | File opsional saat keputusan; maksimal 1 MB | `sample.upload` serta izin aksi |
| `POST /api/v1/projects/{id}/sample-file` | Tambah satu file pada project arsip yang punya Sample Decision | `sample.upload` |
| `GET /api/v1/projects/{id}/sample-file` | Download file sample aktif | `projects.read` |
| `GET /api/v1/projects/{id}/sample-files/{sampleId}` | Download file sample historis yang terhubung | `projects.read` |
| `POST /api/v1/projects/{id}/actions` (`submit_drawing`, multipart `designFile`) | Kirim Drawing privat sekaligus menjalankan handoff Design & Drawing | `drawing.update` |
| `GET /api/v1/projects/{id}/drawing-versions` | Metadata, checksum, dan versi Drawing aktif/historis | `projects.read` |
| `POST /api/v1/projects/{id}/drawing` | Replace Drawing aktif tanpa menghapus versi lama | `drawing.update` |

Endpoint unduhan Drawing, FA, dan Sample menerima `?preview=1`: PDF/gambar yang didukung dikirim dengan `Content-Disposition: inline` dan MIME hasil inspeksi; format lain tetap `attachment`. Semua endpoint tetap privat dan memeriksa hak akses. UI mengambil file dengan cookie sesi, lalu membuka preview dalam tab baru.

FA lama tetap direferensikan oleh `fa_report_versions` dan `fa_report_files`. Ekspor CSV/ExcelJS existing tetap dilakukan frontend dari hasil API project lengkap, termasuk data legacy browser yang belum dimigrasi. Input report memakai hasil pencarian/filter sebelum pagination; date range diterapkan saat ekspor. `projects.read` menjaga akses data backend, sedangkan route/menu existing membatasi halaman export per role. Filter All memakai seluruh hasil relevan, tidak hanya halaman tabel.

`fa_save` menerima `values.attachmentOperation="replace_all"` saat pengguna menjalankan Replace All. Backend membandingkan attachment ID dan asset ID versi aktif sebelum/sesudah save; hanya perubahan file menulis aktivitas `fa_files_uploaded`, `fa_file_added`, `fa_file_replaced`, `fa_files_replaced`, atau `fa_file_removed` ke Process History. Nama file, asset/attachment ID, SHA-256, dan nomor versi disimpan pada aktivitas; aktor dan waktu dicatat oleh history writer. Perubahan metadata saja tidak membuat aktivitas file. Upload file FA dengan nama, ukuran, dan checksum identik terhadap asset yang sudah terhubung ke project memakai asset tersebut kembali tanpa salinan fisik. Detail pengguna menampilkan file versi aktif; `GET .../fa-versions` dan unduhan historis tetap tersedia bagi user berwenang.

`php artisan attachments:prune-orphans` hanya menghitung file privat tanpa metadata yang berumur lebih dari 48 jam. Opsi `--apply` diperlukan untuk penghapusan; command memakai lock, pola path UUID, dan pemeriksaan ulang DB serta umur file. Command ini tidak dijalankan pada data development selama implementasi.
