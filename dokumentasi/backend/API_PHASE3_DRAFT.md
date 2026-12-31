# API Phase 3–4

Base path `/api/v1`. Autentikasi SPA memakai cookie session Laravel Sanctum; frontend memanggil `GET /sanctum/csrf-cookie` sebelum request mutasi dan mengirim cookie serta header `X-XSRF-TOKEN`.

| Method | Endpoint | Keterangan |
|---|---|---|
| GET | `/health` | Health check publik |
| POST | `/auth/login` | `identity` (email), `password`, `remember`; respons `data.user` |
| GET | `/auth/me` | User sesi aktif; perlu autentikasi |
| POST | `/auth/logout` | Hapus sesi dan regenerasi CSRF; perlu autentikasi |
| POST | `/auth/change-password` | User aktif: `currentPassword`, `newPassword`, `confirmNewPassword`; minimal 8 karakter, tidak boleh `password123`; respons user tanpa credential |
| GET | `/users` | Daftar user; Superadmin |
| POST | `/users` | Buat user dengan hash password awal `password123`, wajib ganti saat login pertama; Superadmin |
| PUT | `/users/{id}` | Ubah nama, email, role, status; Superadmin |
| DELETE | `/users/{id}` | Nonaktifkan akun, bukan hard delete; Superadmin |
| POST | `/users/{id}/reset-password` | Superadmin: `newPassword`, `confirmNewPassword`; minimal 8 karakter, wajib ganti setelah login; sesi lama dan remember token dicabut |
| GET | `/board-types` | Daftar board type untuk user terautentikasi |
| POST | `/board-types` | Buat board type; Superadmin |
| PUT | `/board-types/{id}` | Ubah board type; Superadmin |
| DELETE | `/board-types/{id}` | Nonaktifkan board type; Superadmin |

Error memakai envelope `error.code`, `error.message`, opsional `error.details`. Saat `mustChangePassword=true`, hanya `/auth/me`, `/auth/logout`, dan `/auth/change-password` yang tersedia; endpoint bisnis mengembalikan 403 `password_change_required`. Sesi lama yang dicabut mengembalikan 401 `session_revoked`. Bootstrap pertama dan recovery tetap tersedia lewat CLI `user:bootstrap-superadmin` dan `user:set-password` dengan prompt tersembunyi. Audit tidak menyimpan password/hash.

Frontend memakai cookie session dan API; key legacy browser tidak dihapus atau dibaca sebagai fallback master. Route/URL dan tampilan existing dipertahankan. Lima board type default source code disediakan di database lewat seeder, bukan hasil impor browser nyata.
