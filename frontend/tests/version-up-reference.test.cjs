/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

const source = fs.readFileSync(path.resolve(__dirname, "../src/lib/workflow/workspace/incoming-design/version-up-reference.ts"), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const moduleRef = { exports: {} };
new Function("module", "exports", compiled)(moduleRef, moduleRef.exports);
const { eligibleVersionUpReference, searchVersionUpReferences, versionUpFormValues } = moduleRef.exports;

function project(id, no, status = "new", overrides = {}) {
  return { id, no, lineage: { entryType: "new", rootProjectNo: no, sourceProjectNo: null, versionNumber: 0 },
    mainData: { custName: "Sharp", partNo: "PN-001", component: "Carton", boardQua: "Ivory" },
    workflow: { currentStatus: status, preparationType: "converting", convertingRoute: "by_production",
      drawingLink: "https://example.test/old-drawing.pdf" },
    pic: "Designer", requirementBranch: null, ...overrides };
}

test("Version Up search includes completed references and searches four fields", () => {
  const completed = project("a", "2612006", "completed");
  const draft = project("b", "2612007", "draft");
  const cancelled = project("c", "2612008", "cancelled");
  const standalone = project("d", "2612009", "new", { requirementBranch: "tooling" });
  const orders = [completed, draft, cancelled, standalone];
  for (const query of ["2612006", "PN-001", "sharp", "carton", "sharp PN-001"]) {
    assert.deepEqual(searchVersionUpReferences(orders, query).map(({ id }) => id), ["a"]);
  }
  assert.equal(eligibleVersionUpReference(completed, orders), true);
  assert.deepEqual(searchVersionUpReferences(orders, "2612007"), []);
  assert.deepEqual(searchVersionUpReferences(orders, "2612008"), []);
  assert.deepEqual(searchVersionUpReferences(orders, "2612009"), []);
});

test("Version Up autofill keeps identity and route but clears previous drawing", () => {
  const source = project("a", "2612006", "completed");
  const filled = versionUpFormValues(source);
  assert.equal(filled.previousProjectCode, source.no);
  assert.deepEqual(filled.mainData, source.mainData);
  assert.equal(filled.preparationType, "converting");
  assert.equal(filled.convertingRoute, "by_production");
  assert.equal(filled.drawingLink, "");
  filled.mainData.boardQua = "Duplex";
  assert.equal(source.mainData.boardQua, "Ivory");
});
