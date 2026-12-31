/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(filename, cache = new Map()) {
  if (cache.has(filename)) return cache.get(filename).exports;
  const loadedModule = { exports: {} };
  cache.set(filename, loadedModule);
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const localRequire = (name) => {
    if (!name.startsWith("@/") && !name.startsWith(".")) return require(name);
    const base = name.startsWith("@/") ? path.resolve(__dirname, "../src", name.slice(2)) : path.resolve(path.dirname(filename), name);
    return load([base, base + ".ts", base + ".tsx"].find((file) => fs.existsSync(file) && fs.statSync(file).isFile()), cache);
  };
  new Function("require", "module", "exports", code)(localRequire, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}
const { projectNotifications } = load(path.resolve(__dirname, "../src/lib/workflow/shared/project-notifications.ts"));
const record = (process, date, stage) => ({ process, stage, date, status: "updated", user: "User", remark: "", changeSummary: process + " saved" });
const project = { id: "project-1", no: "2601001", processHistory: [
  record("new_project", "2026-01-01T08:00:00Z"),
  record("offset_tooling", "2026-01-02T08:00:00Z", "offset-plate"),
  record("QC Checking", "2026-01-03T08:00:00Z"),
  record("qc_revision", "2026-01-04T08:00:00Z", "quality-control"),
], qcRevisions: [{ target: "offset-plate", date: "2026-01-04T08:00:00Z", label: "Tooling / Plate", notes: "Fix plate" }] };

test("notifications use real project events, role routes, and targeted revisions", () => {
  const admin = projectNotifications([project], "Superadmin");
  assert.deepEqual(admin.map((item) => item.href), ["/offset/plate", "/quality-control", "/offset/plate", "/orders"]);
  assert.match(admin[0].message, /Fix plate/);
  assert.ok(admin.every((item) => item.title.includes("2601001")));
  const intern = projectNotifications([project], "Intern");
  assert.deepEqual(intern.map((item) => item.href), ["/converting/tooling-progress", "/converting/tooling-progress"]);
  assert.equal(intern.some((item) => item.href === "/quality-control"), false);
  assert.deepEqual(projectNotifications([project], "QC").map((item) => item.href), ["/quality-control"]);
  assert.deepEqual(projectNotifications([project], "Designer").map((item) => item.href), ["/offset/plate", "/offset/plate", "/orders"]);
  assert.deepEqual(projectNotifications([project], "Intern").map((item) => item.id), intern.map((item) => item.id));
});

test("notifications ignore invalid dates and limit the most recent results", () => {
  const history = Array.from({ length: 55 }, (_, i) => record("new_project", new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()));
  history.push(record("new_project", "invalid"));
  const result = projectNotifications([{ ...project, processHistory: history, qcRevisions: [] }], "Superadmin");
  assert.equal(result.length, 50);
  assert.equal(result[0].date, history[54].date);
  assert.equal(result.at(-1).date, history[5].date);
});

test("read notifications persist independently per account and merge without duplicates", () => {
  const { notificationStorageKey, parseReadNotifications, storeReadNotifications } = load(path.resolve(__dirname, "../src/lib/storage/notification-read-storage.ts"));
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  storeReadNotifications(storage, "design", ["event-1"]);
  storeReadNotifications(storage, "qc", ["event-2"]);
  storeReadNotifications(storage, "design", ["event-1", "event-3"]);
  assert.deepEqual(parseReadNotifications(storage.getItem(notificationStorageKey("design"))), ["event-1", "event-3"]);
  assert.deepEqual(parseReadNotifications(storage.getItem(notificationStorageKey("qc"))), ["event-2"]);
  assert.deepEqual(parseReadNotifications("invalid"), []);
});
