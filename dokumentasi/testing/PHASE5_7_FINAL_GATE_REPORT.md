# Phase 5–7 final automated gate — 2026-12-28

**Result: passed.** Phase 5 Project/Incoming Design, Issue Log, and private drawing; Phase 6 Converting/MI/Sample Progress; and Phase 7 Offset/SPK/Prepress/parallel preparation/Press are active. Browser QA remains for the user; no browser automation was run.

- Laragon MySQL 8.4.3, datadir `C:\laragon\data\mysql-8.4\`. Migrations `000004`–`000015` have status `Ran` on `cots_testing` and `cots_development`. Each phase was migrated to testing first; development after its automated gate. Testing migrator `cots_test_migrator`, development migrator `cots_migrator`; runtime `cots_test` and `cots_app` have no DDL grant.
- Backend suite: 39 tests, 307 assertions passed. Covers role permission, action validation, parallel gates, history, drawing replacement, optimistic locks, Offset fingerprints/SPK/Tooling/Varnish/Press, and QC read-only.
- MySQL integration: 8 tests, 104 assertions passed against **cots_testing** using runtime DML account and rollback. No destructive test ran on development.
- Frontend regression: 168 tests passed. TypeScript check, ESLint, and production build passed.
- No `migrate:fresh`, foreign key bypass, browser data migration, browser automation, commit, push, merge, or reset was used.

Manual checklist: create Converting and Offset projects from existing UI; verify Incoming Design filters/status and Save Draft/Continue; upload/replace/download drawing and refresh; verify Issue Log create/edit/history; complete both Converting branches in different orders, MI, Sample Progress, then QC read-only; submit Offset plan with Material only and with optional Tooling/Varnish, complete branches in different orders, verify Press remains locked until all are continued, then complete all four Press statuses and inspect QC read-only; refresh after each step; verify legacy browser projects still follow their original workflow and keep their browser data.
