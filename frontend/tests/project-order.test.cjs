/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

const source = fs.readFileSync(path.resolve(__dirname, "../src/lib/workflow/shared/project-order.ts"), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const moduleRef = { exports: {} };
new Function("module", "exports", compiled)(moduleRef, moduleRef.exports);
const { sortProjectsByCreation } = moduleRef.exports;

test("creation order survives equal timestamps, edits, filters, and page slicing", () => {
  const rows = [
    { no: "S270003", createdAt: "2027-01-02T09:00:00.000Z", updatedAt: "2027-01-02T09:00:00.000Z", pic: "A" },
    { no: "S270002", createdAt: "2027-01-02T09:00:00.000Z", updatedAt: "2027-01-02T09:00:00.000Z", pic: "B" },
    { no: "S270001", createdAt: "2027-01-02T09:00:00.000Z", updatedAt: "2027-01-03T09:00:00.000Z", pic: "A" },
    { no: "2612009", createdAt: "2026-12-31T09:00:00.000Z", updatedAt: "2027-01-04T09:00:00.000Z", pic: "A" },
  ];
  const ordered = sortProjectsByCreation([rows[3], ...rows.slice(0, 3)]);
  assert.deepEqual(ordered.map(({ no }) => no), ["S270003", "S270002", "S270001", "2612009"]);
  assert.deepEqual(ordered.filter(({ pic }) => pic === "A").slice(0, 2).map(({ no }) => no), ["S270003", "S270001"]);
  assert.deepEqual(ordered.filter(({ no }) => no.includes("270")).slice(1, 3).map(({ no }) => no), ["S270002", "S270001"]);
  assert.equal(rows[0].no, "S270003");
});
