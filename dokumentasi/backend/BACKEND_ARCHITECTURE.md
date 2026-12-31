# Backend architecture — Phase 1

## Boundary

`frontend/` remains the existing Next.js application and owns the current UI and browser state. `backend/` is a standalone Laravel 12 application. No frontend integration or business endpoint exists yet. The Phase 0 mappings and `backend/PRD-backend-laravel.md` remain the design source for later phases.

## Runtime structure

| Location | Responsibility |
|---|---|
| `backend/bootstrap/app.php` | Registers `/api/v1` routing, Sanctum stateful API middleware, and sanitized API exception rendering. |
| `backend/routes/api.php` | Versioned API routes; currently only health. |
| `backend/app/Support/ApiResponse.php` | JSON success/error envelope. |
| `backend/config/cors.php` | Credentialed CORS for `FRONTEND_URL` on API and Sanctum CSRF path. |
| `backend/.env.example` | Non-secret local configuration template. |
| `backend/tests/Feature/FoundationApiTest.php` | Foundation API and CORS checks, isolated from MariaDB. |

Laravel's default web route and framework `/up` health route remain. The default scaffold migrations were removed without execution. The scaffold `User` model and authentication configuration are placeholders; role policy, login, user schema, and token/session behavior require Phase 2/3 decisions and tests.

## API contract now

| Method/path | Response | Authentication |
|---|---|---|
| `GET /api/v1/health` | `200 {"data":{"status":"ok"}}` | Public liveness probe; does not check database. |
| `GET /sanctum/csrf-cookie` | `204`, CSRF/session cookie | Sanctum framework endpoint for future first-party SPA auth. |

API errors use `{"error":{"code":"...","message":"..."}}`; validation errors additionally carry `error.details`. An unknown API path returns 404 with `not_found`, and unexpected exceptions return a sanitized 500 with `server_error`. Domain-specific errors and authorization rules are deferred until their phases. No protected domain endpoint exists.

Development origin is `http://localhost:3000`, backend `http://localhost:8000`, MariaDB TCP `127.0.0.1:3306`. `FRONTEND_URL` controls allowed CORS origins, `SANCTUM_STATEFUL_DOMAINS` controls first-party domains, and `SESSION_DOMAIN` is `localhost` in the template. Production values must match approved HTTPS domains and cookie topology; Ubuntu parity is not yet tested. The app's database account must be restricted to COTS schema; runtime must never use root. `.env`, vendor, logs, and generated files are ignored by Git.

## Phase gates

The approved backup and repair cleared the `mysql.global_priv` blocker. Empty `cots_development` and `cots_testing` schemas and separate local accounts now exist. Schema grants and Laravel connections remain blocked because MariaDB's internal `mysql.db` index is corrupt. Local credentials are kept in ignored `.env` and `.env.testing`; no root credentials are configured in Laravel. Do not run migrations, add business routes, or start Phase 2 until this new database blocker is resolved with separate approval. The deployment database engine/version remains a required decision before finalizing Phase 2 design.
