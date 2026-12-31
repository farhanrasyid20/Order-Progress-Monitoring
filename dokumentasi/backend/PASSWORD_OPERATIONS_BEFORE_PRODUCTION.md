# Pengelolaan password internal

User baru menerima password awal `password123` dalam bentuk hash Laravel dan wajib menggantinya pada login pertama. Akun existing tanpa hash valid diinisialisasi oleh migration `2026_12_29_000001`; hash valid existing tidak diubah. Superadmin dapat reset password melalui User Management; user kemudian wajib menggantinya. Reset mencabut remember token dan sesi lama. `user:set-password <id>` tetap tersedia sebagai recovery CLI dengan prompt tersembunyi.

Sebelum production, tentukan cara penyerahan password awal/reset kepada pemilik akun, verifikasi identitas peminta reset, pembatasan operator CLI, rotasi saat staf keluar, dan monitoring audit. Tidak ada registrasi publik, reset berbasis email/username publik, OTP, atau email reset.
