# Storage mapping — Phase 0

Pemetaan ini berasal dari `frontend/src/context`, `lib/storage`, `components/layout/header.tsx`, dan `app/(workspace)/orders/components/add-project-modal.tsx`. Isi browser pengguna tidak dibaca pada Phase 0; ukuran, jumlah record, dan konflik data lintas perangkat belum diketahui.

| Storage / key | Isi dan pemilik source | Perilaku dan perhatian migrasi |
|---|---|---|
| Local Storage `cots-workflow-orders-v1` | `Order[]`; `context/workflow-provider.tsx` | Sumber utama project, workflow, history, revision, FA metadata, sample attachment Base64. Saat hydrate dinormalisasi dan legacy code/record dimigrasi. Commit membandingkan snapshot untuk mendeteksi tab lain dan menggabungkan perubahan tak terkait. Harus diekspor dari setiap browser yang menyimpan data sebelum cutover; jangan menimpa data asli. |
| Local Storage `cots-offset-manual-tooling-v1` | Offset tooling manual; `workflow-provider.tsx` | State terpisah dari project. Periksa relasi aktif/historis dengan record Offset sebelum pemindahan. |
| Local Storage `cots-users-v1` | `ManagedUser[]`; `users-provider.tsx` | Akun demo tanpa password hash; default users muncul bila data tidak tersedia. ID, status, role, dan nama actor historis perlu rekonsiliasi. |
| Local Storage `cots-board-types-v1` | BoardType[]; `board-types-provider.tsx` | Master data browser. Project menyimpan teks material, tidak ada FK eksplisit. |
| Local atau Session Storage `cots:demo-session` | User ID; `auth-provider.tsx` | Pilihan remember me menentukan storage. Ini bukan token yang layak dimigrasikan sebagai sesi server; strategi login ulang diperlukan. |
| Local Storage `cots:notification-read:${userId}` | Daftar notification ID yang sudah dibaca; `components/layout/header.tsx` | Preferensi per pengguna/per browser; ID notification berasal dari data project. Putuskan apakah perlu sinkron lintas perangkat. |
| Local Storage `order-progress-monitoring:manfJoin1-options` | Opsi input MANF Join 1; `add-project-modal.tsx` | Referensi input UI lokal; perlu putuskan sebagai master data atau preferensi browser. |
| IndexedDB `cots-fa-report-files` v2, store `reports` | Batch file FA (`fileBatchId`, daftar lampiran dengan Base64); `lib/storage/fa-report-storage.ts` | Metadata `Order.faReport.fileBatchId` menunjuk batch. Riwayat/revision bisa menunjuk batch lama. Migrasi harus menjaga file aktif **dan** file historis yang direferensikan, lalu memverifikasi checksum/ukuran. |
| IndexedDB `cots-fa-report-files` v2, store `write-lock` | Koordinasi penulisan fallback; `fa-report-storage.ts` | `navigator.locks` dipakai jika tersedia; fallback IDB lock. Ini mekanisme konkurensi client, bukan data bisnis untuk dipindah. |
| `URL.createObjectURL` untuk drawing | File desain saat add/edit project; `workflow-provider.tsx` | URL blob disimpan sebagai `drawingLink` dan dicabut saat lifecycle provider selesai. Binary drawing tidak persisten di Local Storage/IndexedDB. Metadata nama/path/link mungkin tersimpan; URL blob lama tidak boleh dianggap file yang dapat dipulihkan. Perlu inventaris sumber file asli secara terpisah. |

## Lampiran dan validasi aktual

- **FA:** file aktif berbentuk metadata pada `Order.faReport.attachments`, konten pada batch IndexedDB. Legacy `faReport.attachment` dapat berisi satu Base64. Batas 10 MB per file, nama unik, penggantian eksplisit; cleanup batch memeriksa referensi history/revision (`lib/workflow/finish-closing/fa-report/fa-report.ts`, `lib/storage/fa-report-storage.ts`).
- **Sample:** `Order.sampleAttachment` berisi nama, ukuran, MIME, Base64, waktu, dan actor. Maksimal 1 MB (`lib/storage/sample-attachment.ts`); dapat ditambahkan pada decision/revision atau arsip sesuai gate.
- **Drawing:** file dipakai sebagai object URL sementara; alternatif `drawingNetworkPath`/`drawingLink` dan `drawingFileName` tersedia. Tidak ada jaminan binary drawing dapat diekspor dari browser setelah reload.
- **Ready to Submit:** operasi `submitSample` hanya menyimpan tanggal; source saat ini tidak memiliki attachment submission atau draft.

## Urutan migrasi yang harus dirancang pada fase berikutnya

1. Dapatkan persetujuan dan mekanisme ekspor per browser/per origin; inventaris project, user, board type, manual tooling, dan batch FA tanpa menghapus sumber.
2. Validasi schema dan ID; rekonsiliasi project sama dari browser berbeda, lineage, actor nama historis, serta referensi batch FA; karantina record rusak.
3. Impor pada staging secara idempotent, cocokkan jumlah/ID/checksum, dan uji rollback/read-only. Simpan salinan data asal sampai penerimaan eksplisit.
4. Uji sesi server dan cutover bertahap. Phase 0 tidak menjalankan langkah migrasi atau mengakses browser pengguna.
