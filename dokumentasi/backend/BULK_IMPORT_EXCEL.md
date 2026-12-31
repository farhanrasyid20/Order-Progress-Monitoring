# Bulk Import Excel dan Draft Activation

Backend lokal memerlukan ekstensi PHP ZIP untuk membaca XLSX. Gunakan PHP Laragon yang sudah dikonfigurasi (`C:\laragon\bin\php\php-8.3.38-Win32-vs16-x64\php.exe`); dari folder `backend`, jalankan `scripts\serve-laragon.cmd`. Script memeriksa ZIP sebelum server dimulai. Jika ZIP belum aktif, aktifkan `extension=zip` pada `php.ini` PHP Laragon lalu restart server. Error konfigurasi ini dijawab HTTP 503 tanpa stack trace; workbook tidak valid dijawab HTTP 422 dengan rincian validasi.

## Template dan mapping

`GET /api/v1/projects/import/schema` (izin `projects.create`) memberikan header, field wajib, pilihan aktif Board Type, dan batas. UI menghasilkan `.xlsx` dengan sheet `Projects` dan `Instructions`; sheet Projects hanya memiliki header, tanpa contoh project. Kolom kode memakai format teks untuk menjaga leading zero. Drawing, Sample Number, status, creator, dan workflow stage tidak ada di template.

| Kolom template | Field backend | Tujuan |
|---|---|---|
| MC No, Customer Name, Component | `mainData.mcNo`, `mainData.custName`, `mainData.component` | `project_main_data.mc_no/cust_name/component`; ketiganya wajib khusus import |
| Project Type, Previous Sample Number | `entryType`, `previousProjectCode` | `projects.entry_type`, lineage existing; Version Up memerlukan kode sebelumnya |
| Preparation Type, Converting Method | `preparationType`, `convertingRoute` | `project_workflows.preparation_type/converting_route`; boleh kosong selama Draft |
| Designer, Project Date, Deadline | `pic`, `projectDate`, `deadline` | Kolom `projects` terkait; tanggal `YYYY-MM-DD` atau kosong |
| Field Add Project lainnya | Nama field `ProjectService::importMainFields()` dari respons schema | `project_main_data` dengan mapping snake_case existing, kecuali `set` → `set_value` |

Pilihan tetap di template mengikuti `schema.choices`; Board Type berasal dari master aktif. Kolom dengan pilihan bergantung pada jalur, seperti Material Offset, tetap divalidasi sesuai Preparation Type. Maksimum 200 baris project dan 2 MB. Kode harus berupa cell teks Excel. Baris kosong diabaikan; header harus sama persis. Formula, hyperlink eksternal, macro/embedded content, error cell, tanggal/pilihan tidak valid, dan input yang diawali karakter formula ditolak. Backend membaca file sementara request tanpa menyimpannya sebagai asset.

## API dan alur

Nomor Excel row pada multipart (`rows[0]=2`, dst.) tiba sebagai string. Controller mengonversi nilainya menjadi integer setelah validasi Laravel `integer|min:2|max:201`; service tetap memeriksa tipe, status baris, duplikasi, dan idempotency secara ketat. Preview mengembalikan `convertingRoute` agar By Design dan By Production terlihat berbeda pada tabel.

| Endpoint | Aksi |
|---|---|
| `GET /api/v1/projects/import/schema` | Header dan pilihan untuk template |
| `POST /api/v1/projects/import/preview` multipart `file` | Validasi read-only, status/error tiap baris, ringkasan valid/invalid/duplicate; tidak membuat project atau nomor |
| `POST /api/v1/projects/import` multipart `file`, `confirmed=1`, `rows[]=nomor_baris` | Validasi ulang; transaksi semua baris terpilih; hanya baris valid dan retry idempotent diproses |
| `POST /api/v1/projects/{id}/actions`, `action=draft_save` / `draft_activate`, `lockVersion`, `values` | Simpan Draft atau aktifkan melalui optimistic lock, history, dan audit |

Semua endpoint memerlukan Sanctum session/CSRF; tiga endpoint import memakai izin `projects.create`, sama seperti Add Project. Preview membedakan duplikat persis dalam workbook dan baris yang sudah diimpor. MC No yang sama pada project berbeda tetap sah. Idempotency per actor + SHA-256 file + nomor baris memakai unique `audit_events.idempotency_key`; retry mengembalikan project lama. Semua project baru mendapat ID UUID, Sample Number melalui allocator `ProjectService`, `bulk_import_draft` history, audit, status `draft`, dan tanpa record preparation. Kegagalan baris berikutnya membatalkan transaksi semua baris baru.

Draft boleh tanpa Preparation Type. `draft_save` mempertahankan stage `order`/status `draft`, termasuk saat melengkapi tanggal, metadata, atau Drawing privat. `draft_activate` menolak Preparation Type kosong; Converting juga memerlukan method `by_design` atau `by_production`. Setelah aktivasi, Converting kembali ke Incoming Design aktif untuk preparation; Offset masuk Prepress sesuai Add Project existing. Gate Drawing dan seluruh workflow sesudahnya tetap berlaku. Project lama tidak diubah.

Migration `2026_12_30_000001` mengubah hanya nullability `project_workflows.preparation_type` menjadi nullable. Tipe `VARCHAR(16)`, charset, dan collation tetap. Backend membatasi NULL pada Draft. Migration testing dijalankan sebelum development; `down()` menolak pengembalian NOT NULL bila masih ada Draft tanpa tipe sehingga tidak menghilangkan data.
