/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(relative, mocks = {}) {
  const source = fs.readFileSync(path.resolve(__dirname, "../src", relative), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loadedModule = { exports: {} };
  new Function("require", "module", "exports", code)((name) => {
    if (!(name in mocks)) throw new Error(`Unexpected dependency: ${name}`);
    return mocks[name];
  }, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}

test("backend Drawing availability takes precedence over legacy links", () => {
  const { hasActiveDrawing } = load("lib/workflow/workspace/incoming-design/drawing-availability.ts");
  assert.equal(hasActiveDrawing({ workflow: { drawingLink: "https://example.test/link.pdf", drawingAssetId: null, drawingAvailable: false } }), false);
  assert.equal(hasActiveDrawing({ workflow: { drawingLink: null, drawingAssetId: "asset", drawingAvailable: true } }), true);
  assert.equal(hasActiveDrawing({ workflow: { drawingLink: "https://example.test/legacy.pdf" } }), true);
});

test("Drawing Required uses preparation readiness and ignores legacy projects", () => {
  const { isDrawingRequired } = load("lib/workflow/shared/drawing-required.ts", {
    "@/lib/workflow/workspace/incoming-design/drawing-availability": { hasActiveDrawing: (order) => Boolean(order.workflow.drawingAvailable) },
    "@/lib/workflow/shared/requirement-queue": { isParallelPreparationComplete: (order) => order.ready },
    "@/lib/workflow/workspace/offset/offset-readiness": { evaluateOffsetReadiness: (order) => ({ ready: order.ready }) },
  });
  const backend = { stage: "converting-design", ready: true, workflow: { drawingAssetId: null, drawingAvailable: false, currentStatus: "in_progress", preparationType: "converting" } };
  assert.equal(isDrawingRequired(backend), true);
  assert.equal(isDrawingRequired({ ...backend, ready: false }), false);
  assert.equal(isDrawingRequired({ ...backend, workflow: { ...backend.workflow, drawingAvailable: true } }), false);
  assert.equal(isDrawingRequired({ ...backend, workflow: { ...backend.workflow, drawingAssetId: undefined } }), false);
  assert.equal(isDrawingRequired({ ...backend, stage: "offset-material-request", workflow: { ...backend.workflow, preparationType: "offset" } }), true);
  assert.equal(isDrawingRequired({ ...backend, stage: "offset-press", workflow: { ...backend.workflow, preparationType: "offset" } }), false);
});

test("navigation and status warning expose one Drawing route and a single pulse", () => {
  const view = fs.readFileSync(path.resolve(__dirname, "../src/app/(workspace)/orders/components/orders-view.tsx"), "utf8");
  const details = fs.readFileSync(path.resolve(__dirname, "../src/app/(workspace)/orders/components/order-history-modal.tsx"), "utf8");
  const alert = fs.readFileSync(path.resolve(__dirname, "../src/components/shared/workflow/modals/drawing-required-alert.tsx"), "utf8");
  const table = fs.readFileSync(path.resolve(__dirname, "../src/app/(workspace)/orders/components/incoming-orders-table.tsx"), "utf8");
  assert.match(alert, /All preparation requirements have been completed\. Please upload a Drawing before proceeding to/);
  assert.match(alert, /drawingProject=/);
  assert.match(view, /setDetailOrder\(order\)/);
  assert.match(details, /drawing-edit-pulse/);
  assert.match(table, /No Drawing/);
});
