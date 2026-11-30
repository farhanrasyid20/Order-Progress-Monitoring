CHECKLIST COTS v1.7
Gunakan PRD COTS v1.7 di frontend/PRD-OFFSET.md sebagai sumber utama. Centang setelah pengujian aktual; baseline berikut berdasarkan laporan Codex, bukan audit baru.
A — Checkpoint historis
- [x] A1–A9 (A1 dikoreksi A9), A10, A10.1, A10.2.
- [x] 118 tes, 38 urutan, 10 regresi Converting, 4 E2E terisolasi, build/TypeScript/lint terkait/diff check dilaporkan lulus.
- [x] Push Offset Completed a88e79494aaf521ab10243f5f8b0d39c1b392dd9.
- [ ] QA-01 E2E Chrome pengguna (belum dilakukan).
A-R — Revisi Offset
- [x] A-R1 Edit Tooling / Plate Offset. Save & Continue memerlukan Status Received, Received Date valid, Supplier / Vendor, Invoice Number, Price desimal nonnegatif, MC No. / Code, Gramatur, Priority, dan Machine. Remark opsional; field read-only dan penguncian field yang sudah terisi tetap.
  - Klik Save & Continue saat invalid membuka “Please complete all required tooling information before continuing.” OK hanya menutup alert dan mempertahankan Edit dan input. Hapus pesan kelengkapan inline.
  - Data valid membuka “Have you completed all tooling information correctly?” dengan Cancel dan Continue. Cancel hanya menutup konfirmasi. Continue memvalidasi ulang; jika sukses, record terkunci dan kedua modal ditutup; jika gagal, popup, Edit, dan input tetap terbuka.
  - Save Draft parsial yang valid tanpa popup. Uji aturan yang sama di UI/provider, konflik, retry, reload, history, gate A10.2, dan completion legacy.
- [x] A-R1.1 Tooling / Plate Offset. Edit record completed membuka popup “This record has already been submitted and can no longer be edited.” tanpa membuka modal Edit; provider lock tetap berlaku. Catat pola popup untuk diterapkan di menu lain pada tahap masing-masing.
  - Dropdown hanya Not Ordered, Ordered, Received, dan Cancelled. Status legacy di luar pilihan menampilkan Select Status dan membutuhkan pilihan eksplisit. Pertahankan data dan completion legacy yang sah tanpa mapping otomatis.
  - Save Draft parsial yang valid tanpa popup kelengkapan, dengan feedback jika input atau penyimpanan gagal. Continue invalid atau terblokir gate menampilkan popup. OK/Cancel hanya menutup popup. Gagal simpan tetap mempertahankan form dan input.
  - Order Date dan Expected Date wajib pada kedua jalur Add Tooling dan sebelum completion baru. Expected Date tidak lebih awal dari Order Date. Keduanya tampil di Edit dan Details, terkunci jika sudah terisi, dan dapat dilengkapi jika kosong pada legacy. Uji persistence, history, konflik, reload, gate, dan completion historis.
- [x] A-R1.2 Tooling / Plate Offset. Edit Completed dari tabel dan Details hanya menampilkan “This record has already been completed and can no longer be edited.” OK mempertahankan Details, provider tetap mengunci. Terapkan pola ini pada Tooling, Rubber, Material Converting, Material Offset, dan Varnish di tahap masing-masing.
  - Hapus label dan opsi Legacy dari Status Tooling / Plate. Empat status bisnis, default Not Ordered. Status lama di luar pilihan tetap tersimpan dengan tampilan kosong di tabel/Details dan Select Status di Edit. Pertahankan project, history, serta completion yang sah. Status hijau hanya jika completion sah, termasuk setelah reload.
  - Order Date dan Expected Date wajib saat Add dan sebelum completion baru, Expected Date sama dengan atau setelah Order Date. Tanggal tersimpan read-only dan tanggal kosong pada legacy yang belum Completed dapat diisi sekali.
  - Reproduksi dua kegagalan Save. Price 21000000, 21.000.000, dan Rp21.000.000 menghasilkan nilai yang sama di UI/provider. Input invalid tampil dalam popup, Save Draft tanpa konfirmasi kelengkapan, sukses menutup Edit dan menampilkan toast hijau, gagal mempertahankan Edit/input. Uji gate, konflik, persistence, history, dan regresi.
- [x] Koreksi Edit Lock Tooling / Plate setelah A-R1.2. Tabel dan Details membuka Edit untuk draft yang diizinkan, Add dengan project terpilih untuk project lama yang memenuhi syarat tanpa record, atau Record Locked dengan alasan yang sesuai untuk completion, downstream, batal, tutup, atau data bermasalah. Provider menerapkan aturan yang sama termasuk setelah reload.
  - Jika record tidak ada, Status menampilkan tanda kosong. Pertahankan status yang benar-benar tersimpan pada project legacy downstream, beserta history dan completion. Uji semua status draft dan completion tanpa backfill atau bypass gate.
- [x] A-R1.4. Add Prepress memakai Save Tooling Draft untuk draft baru, pencil existing memakai Edit Tooling dengan Update, tabel dan Details memakai Update Tooling dengan Save Draft / Save & Continue. Record hilang mengarahkan ke Add terpisah. Verifikasi modal, identitas draft dan record, popup Record Locked, toast, history, dan gate.
  - Ketentuan aktif menggantikan empat status sebelumnya. Tooling/Rubber Converting dan Tooling/Plate serta Varnish Offset memakai Ordered (default), Received, dan Cancelled. Not Ordered, kosong, dan Needed lama menjadi Ordered. Nilai historis lainnya tetap tersimpan. Uji tabel, Details, form, filter/card, draft, completion, dan reload.
- [x] A-R2 Prepress, Material / MI, dan Block / Spot Varnish. Form existing, alert untuk Continue invalid, konfirmasi untuk Continue valid, OK/Cancel hanya menutup popup. Save Draft/Save MI tanpa konfirmasi. Kegagalan mempertahankan Edit dan input. Sukses menutup Edit dan menampilkan toast hijau.
  - Edit dari tabel dan Details, Record Locked setelah completion sah, status hijau hanya dengan bukti completion, dan refresh. Prepress Update Preparation serta filter existing tetap berlaku. Varnish memakai Ordered (default), Received, dan Cancelled sesuai A-R1.4.
- [x] A-R3 Prepress card hilang. Dropdown All / Completed / Cancelled sejajar PIC.
- [x] A-R4 MI card hilang. Dropdown MI Status mempertahankan pilihan existing dan menambah Completed / Cancelled dengan label yang konsisten.
- [x] A-R5 Varnish card hilang. Dropdown All / Ordered / Received / Completed / Cancelled.
- [x] A-R6 Printing card hilang. Dropdown All / Completed / Cancelled dan gate tetap. Card Tooling / Plate tetap seperti existing.
- [x] Card Order Tooling dan Order Rubber Converting memakai All, Ordered, Received, Cancelled, dan Completed. Data historis tetap tersedia melalui All dan Details. Completed mengikuti bukti penerusan pesanan terakhir, termasuk setelah project pindah tahap dan refresh. Pilihan form tetap Ordered, Received, dan Cancelled.
- [x] Global Cancel Project. Kedua route dan seluruh antrean/cabang yang dimiliki menggunakan Cancelled sebagai prioritas. All, Cancelled, dan Archive tetap tersedia. Satu penyimpanan berdasarkan ID project mencatat alasan dan history, mempertahankan completion, serta menolak konflik tanpa perubahan sebagian. Uji sebelum, selama, setelah preparation dan downstream, refresh, serta stale Edit.
- [x] Preparation Check Offset. Urutan Prepress, Material, Tooling, Varnish. Prepress dan Material selalu tampil, Tooling/Varnish mengikuti pilihan. Draft netral, hijau hanya completion sah, Cancelled tidak tampil aktif atau sukses. Converting hanya menangani Cancelled.
- [ ] A-R7 regression A1–A10.2, filter gabungan, persistence, legacy, 4 kombinasi/38 urutan jika gate berubah; checkpoint atas izin.
B — Converting
- [ ] B1 verifikasi standar tiga status dari A-R1.4 pada Tooling/Rubber dan filter; status legacy lain dipertahankan.
- [ ] B2 field applicable lengkap sebelum Continue; draft parsial valid.
- [ ] B3 popup invalid dan confirmation; Cancel/OK hanya popup, input utuh; Continue sukses menutup Edit.
- [ ] B4 lock segera setelah completion, direct/stale call ditolak.
  - Order Tooling dan Order Rubber: draft Add/Edit tetap editable, termasuk pesanan ulang. Continue memvalidasi receipt dan menampilkan konfirmasi. Record Locked berlaku pada masing-masing pesanan selesai dari tabel dan Details. Verifikasi manual pengguna tetap pending.
  - Pemeriksaan Completion Lock mencakup ikon pensil Preparation Order di Details Incoming Design. OK hanya menutup popup. Update Preparation dan form stale menolak penulisan ke pesanan selesai. Data legacy ambigu dikenai aturan tahap tanpa klaim completion. Pemeriksaan profil Chrome pengguna tetap pending.
- [ ] B5 Material Request mengikuti MI Offset tanpa card; Completed dropdown, routing Converting tetap.
- [ ] B6 persistent queue/filter termasuk Sample Progress; audit gate design approval/MI; Incoming Update/Cancel tetap.
- [ ] B7 regression kedua route dan checkpoint atas izin.
C — Closing
- [ ] C1 QC Checking Search + Filter Project By.
- [ ] C2 FA Report sama.
- [ ] C3 Ready to Submit sama.
- [ ] C4 Sample Decision sama.
- [ ] C5 persistence/lock/lifecycle filter.
- [ ] C6 kedua route hingga history; Revision Offset/role/reopen TBD; checkpoint atas izin.
DRW-01 — Mandatory Deferred / ON HOLD
Jangan implementasikan sampai disetujui. Seluruh poin wajib dibawa ke setiap revisi, tidak boleh dihapus atau dianggap selesai tanpa implementasi dan pengujian.
- [ ] 1. Upload drawing melalui Add Project dan Edit Project.
- [ ] 2. Drawing Status otomatis No Drawing jika file belum tersedia.
- [ ] 3. Drawing Status otomatis Drawing Available jika file sudah di-upload.
- [ ] 4. Jika drawing tersedia, pengguna tidak dapat memilih No Drawing secara manual.
- [ ] 5. Status Reviewed by Supervisor harus disimpan melalui Update, bukan otomatis ketika dropdown dipilih.
- [ ] 6. Drawing Status tersedia di Details Incoming Design dan Details Prepress Offset dengan sumber data yang sama.
- [ ] 7. Perubahan Drawing Status tidak bergantung pada perubahan Next Preparation.
- [ ] 8. Details Incoming Design untuk Offset dan Converting tetap memiliki tombol Update dan Cancel Project.
- [ ] 9. Validasi drawing sebelum QC Checking melalui Sample Progress Converting dan Press / Printing Offset.
- [ ] 10. Jika drawing belum memenuhi persyaratan, tampilkan alert dan blokir Continue.
- [ ] 11. Tombol Complete Drawing mengarahkan pengguna ke Edit Project yang sesuai dan otomatis scroll ke bagian upload drawing.
- [ ] 12. Drawing ditampilkan pada bagian atas modal QC Checking untuk membandingkan drawing dengan hasil produksi.
- [ ] 13. Perubahan drawing dan status review tercatat di Project History.
- [ ] 14. Hak akses review, aturan penggantian file, dan syarat final status sebelum QC wajib dikonfirmasi sebelum implementasi.
- [ ] Penegasan: field lihat/buka Drawing paling atas Details QC Checking seperti Incoming Design; termasuk scope hold.
- [ ] Konfirmasi gate, role, penggantian file, status final, legacy sebelum implementasi.
D — Export
- [ ] D1 format/kolom/periode dan arti Open/Close Month.
- [ ] D2 pilot Incoming.
- [ ] D3 rentang tanggal, data aktif/selesai/batal sesuai scope.
- [ ] D4 Offset.
- [ ] D5 Converting.
- [ ] D6 final test/checkpoint.
Risiko dan final audit
- [ ] KL-01 concurrent writes atomik belum teratasi.
- [ ] KL-02 legacy Printing tanpa completion perlu review.
- [ ] LEG-01 mapping ambigu.
- [ ] TD-01 lint global existing.
- [ ] Semua TBD PRD ditinjau pada tahap terkait, tanpa asumsi diam-diam.
- [ ] Final regression, build, lint, diff, history, data integrity, role, kedua route.
- [ ] Audit PRD berikutnya terhadap v1.7 dan lampiran; DRW-01 lengkap.
Lampiran — checklist v1.6 historis (bukan instruksi aktif)
CHECKLIST COTS — v1.6
Crosscheck singkat; centang setelah uji browser. Jangan jalankan semua prompt sekaligus.
A. Offset
- [ ] A1 Cancel disabled setelah Update, Close tetap terpisah.
- [ ] A2 Open Size Width/Length Tooling dihapus.
- [ ] A3 Status Varnish di sebelah Coating Side.
- [ ] A4 Tooling/Varnish: Not Ordered, Ordered, Received, Cancelled.
- [ ] A5 Draft boleh belum lengkap; Continue hanya jika required lengkap dan ready.
- [ ] A6 Alert sebelum Continue; setelah sukses Edit terkunci, Details tetap bisa dibuka.
- [ ] A7 Data tetap ada di All dan Completed per menu, termasuk setelah reload.
- [ ] A8 Reset Filter dihapus di empat menu yang ditentukan.
- [ ] A9 Incoming Offset: Prepress otomatis, remark Prepress, tanpa Update/Cancel; Close Prepress konsisten.
- [ ] A10 Uji semua kombinasi sampai QC, history, reload, regression.
- [ ] Commit & push Offset Completed (atas instruksi user).
B. Converting (setelah A dipush)
- [ ] B1 Empat status Tooling/Rubber.
- [ ] B2 Validasi Draft/Continue.
- [ ] B3 Alert sebelum Continue.
- [ ] B4 Edit terkunci setelah Continue.
- [ ] B5 Data tetap ada, All/Completed per menu.
- [ ] B6 Regression; Update/Cancel Incoming Converting tetap ada.
- [ ] Commit & push Converting Completed.
C. Closing (setelah B dipush)
- [ ] C1 QC Checking: Search + Filter Project By.
- [ ] C2 FA Report: sama.
- [ ] C3 Ready to Submit: sama.
- [ ] C4 Sample Decision: sama.
- [ ] C5 Persistent data dan lock sesuai aksi penyelesaian.
- [ ] C6 Uji Converting dan Offset.
- [ ] Commit & push Closing Completed.
D. Export (setelah C dipush)
- [ ] D1 Sepakati format/kolom/periode.
- [ ] D2 Pilot Incoming Design.
- [ ] D3 Open Month/Close Month dan pengujian periode.
- [ ] D4 Terapkan Offset.
- [ ] D5 Audit/penyesuaian Converting.
- [ ] D6 Final test dan checkpoint.
Aturan yang belum final
Existing/legacy mapping, Cancelled, Material readiness, field wajib, reopen/revision, Drawing Status, role, Sheet Size dan format export. Jangan putuskan sekaligus; bahas saat tahap terkait.

Baseline: 8B 12/12 skenario utama dilaporkan PASS; Offset sampai QC dilaporkan berjalan. Checklist A–D belum dinyatakan selesai. Tidak ada perubahan source atau GitHub oleh penyusunan dokumen ini.
