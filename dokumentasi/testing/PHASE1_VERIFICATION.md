# Phase 1 verification — 2026-12-27

## Pembaruan Laragon

PHP 8.3.38 + MySQL 8.4.3 Laragon: Composer validate dan platform requirements lulus, 6 tes backend/18 assertion lulus, route API v1 serta Sanctum terdaftar, health HTTP 200, CORS preflight 204. Bootstrap Laravel development dan testing mengonfirmasi akun/schema masing-masing dan `@@datadir=C:\laragon\data\mysql-8.4\`. Dua schema masih kosong. Frontend tidak diubah; baseline 168 tes/28 route pada tabel historis di bawah tetap acuan, tidak dijalankan ulang pada pembaruan environment ini.

Bagian berikut adalah hasil historis saat konfigurasi XAMPP masih dipakai.

| Check | Phase 0 baseline | Phase 1 result | Difference |
|---|---|---|---|
| Frontend `npx.cmd tsc --noEmit` | Pass | Pass | None |
| Frontend `npm.cmd run lint` | Pass | Pass | None |
| Frontend `npm.cmd test` | 168/168 | 168/168 | None |
| Frontend `npm.cmd run build` | Pass; 28 application routes | Pass; same 28 application routes | None |
| Backend `php artisan test --compact` | Not installed | 6/6 passed, 18 assertions | New Phase 1 suite |
| Backend `composer validate --strict --no-check-publish` | Not installed | Pass | New |
| Backend `composer check-platform-reqs` | Not installed | All requirements pass on XAMPP PHP 8.2.12 | New |
| Backend route list | Not installed | `GET api/v1/health`; Sanctum CSRF cookie route | New |
| Backend live HTTP | Not installed | Health 200; configured CORS preflight 204, termasuk setelah konfigurasi `.env` baru | New |
| Application database connection | Server TCP 3306 reachable | Two COTS schemas/accounts exist; Laravel development and testing configurations load correctly, but both connections fail 1044 because the `mysql.db` privilege index is corrupt | Open Phase 1 blocker |

The production frontend build ran from an isolated copy in the Windows temp directory with a copied `node_modules`, so the live process on port 3000 and original `.next` directory were untouched. An initial isolated attempt using a `node_modules` junction failed because Turbopack rejects a symlink outside its filesystem root; retry with a real dependency copy passed. Route count excludes framework `/_not-found`, as in the baseline. No browser automation or manual UI acceptance test was run. No frontend source, UI, test, or business logic was changed.

The temporary build copy was removed after verification.

The backend tests intentionally use an in-memory SQLite configuration in PHPUnit and do not access the development MariaDB server. The separate `cots_testing` MariaDB schema and ignored `.env.testing` are prepared but cannot be used until schema grants succeed. Thus the backend test pass does not imply the COTS database connection works. The live health endpoint is a liveness check, not a database readiness check.
