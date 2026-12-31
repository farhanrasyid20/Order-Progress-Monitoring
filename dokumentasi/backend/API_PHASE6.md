# Phase 6 API

All routes use the existing Sanctum session, CSRF, permission checks, and project `lockVersion`.

- `POST /api/v1/projects/{id}/actions` with `action=save_requirement`: `values.kind` (`tooling|rubber`), `detail`, `continueWorkflow`, `saveMode` (`draft|repeat`), and optional `snapshot`. Backend keeps each sequence and enforces the parallel completion gate.
- The same route with `action=save_material_request`: `values.detail` and `continueWorkflow`. Each MI save creates a numbered historical record.
- The same route with `action=complete_sample_progress`: `values.sample` with `pic`, `sampleNumber`, and `notes`. Completion moves the project to read-only QC.
- `GET /api/v1/projects` and `GET /api/v1/projects/{id}` expose `toolingOrders`, `rubberOrders`, `materialRequests`, `sampleProgress`, workflow flags, lock version, and history.

Backend project mutations have no browser storage fallback. Legacy browser projects retain their existing provider path.

Incoming Design mengaktifkan MI untuk Converting by Design/Production. Untuk `by_production`, backend selalu menyimpan pilihan `tooling` dan `rubber` meskipun request mengirim pilihan kosong/sebagian; kedua requirement dan MI wajib selesai sebelum Sample Progress. `save_material_request` dengan `continueWorkflow=true` memerlukan MI Number, status sesuai workflow, Requested By, Request Date, Material, Quantity, dan Unit; Remark opsional. `save_requirement` memvalidasi field completion Tooling/Rubber sesuai status; Remark opsional. Ketiganya dapat diselesaikan paralel. `by_design` hanya memerlukan MI dan Drawing. Transisi ke Sample Progress memerlukan Drawing aktif di private storage; tanpa Drawing, preparation dan history tetap tersimpan. Project Production aktif dengan pilihan lama parsial dapat melengkapi cabang yang hilang melalui `save_requirement` tanpa membuat duplikat.
