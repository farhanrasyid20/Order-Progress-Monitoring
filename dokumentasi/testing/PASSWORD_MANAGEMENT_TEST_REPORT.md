# Password management gate — 2026-12-29

- Migration `2026_12_29_000001` berhasil pada `cots_testing` melalui `cots_test_migrator`, lalu pada `cots_development` melalui `cots_migrator`. Keduanya memakai Laragon. Tidak ada `migrate:fresh` atau penghapusan akun.
- Development sebelum migration: 2 akun, 1 tanpa hash. Sesudahnya: 2 akun, 0 tanpa hash, 1 wajib ganti password, 1 audit `password_initialized`.
- Backend SQLite: 55 tes / 429 assertion lulus. MySQL runtime pada `cots_testing`: 20 tes / 303 assertion lulus. Frontend: 175 tes lulus; TypeScript, ESLint, dan production build lulus.
- Kasus yang diuji: Add User empat role, hash default, kewajiban ganti, validasi password lama/baru, reset Superadmin, penolakan role lain, pencabutan sesi dan remember token, audit tanpa nilai password, serta regresi workflow existing.
- Browser automation tidak dijalankan. Pengujian visual/interaksi browser dilakukan manual oleh pengguna.
