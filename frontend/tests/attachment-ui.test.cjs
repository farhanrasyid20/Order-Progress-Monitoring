/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const root = path.resolve(__dirname, "../src");
const cache = new Map();
function load(filename) {
  if (cache.has(filename)) return cache.get(filename).exports;
  const loadedModule = { exports: {} }; cache.set(filename, loadedModule);
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const localRequire = (specifier) => {
    if (specifier.startsWith("@/") || specifier.startsWith(".")) {
      const base = specifier.startsWith("@/") ? path.join(root, specifier.slice(2)) : path.resolve(path.dirname(filename), specifier);
      return load([base, `${base}.ts`, `${base}.tsx`].find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()));
    }
    return require(specifier);
  };
  new Function("require", "module", "exports", output)(localRequire, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}

test("FA upload has one multi-file dropzone and compact file actions", () => {
  const { AttachmentDropzone, AttachmentRow } = load(path.join(root, "components/ui/attachment-group.tsx"));
  const zone = renderToStaticMarkup(React.createElement(AttachmentDropzone, {
    label: "FA Report Files", multiple: true, onSelect: () => {},
  }));
  assert.equal((zone.match(/type="file"/g) ?? []).length, 1);
  assert.match(zone, /multiple=""/);
  assert.match(zone, /Select Files/);
  assert.match(zone, /Drag and drop files/);
  const row = renderToStaticMarkup(React.createElement(AttachmentRow, {
    item: { id: "1", name: "report.pdf", size: 2048, status: "Saved" },
    onPreview: () => {}, onDownload: () => {}, onReplace: () => {}, onRemove: () => {},
  }));
  assert.match(row, /2\.0 KB/);
  assert.match(row, /<details/);
  assert.match(row, /Preview/);
  assert.match(row, /Replace/);
  assert.match(row, /Remove/);
});

test("preview is limited to PDF and images", () => {
  const { canPreviewAttachment } = load(path.join(root, "lib/api/attachment-preview.ts"));
  assert.equal(canPreviewAttachment("application/pdf"), true);
  assert.equal(canPreviewAttachment("image/png"), true);
  assert.equal(canPreviewAttachment("image/svg+xml"), false);
  assert.equal(canPreviewAttachment("application/zip"), false);
});

test("FA details show only active files and their active count", () => {
  const { FaReportDetails } = load(path.join(root, "components/finish-closing/fa-report/fa-report-details.tsx"));
  const order = {
    id: "project-1", no: "P-1", customer: "Customer", mainData: { custName: "Customer" }, processHistory: [],
    faReport: { attachments: [{ id: "active", assetId: "asset-active", name: "active.pdf", size: 100, mimeType: "application/pdf" }],
      iibPartCode: "", numberFa: "FA-1", submissionDate: "2026-12-30", submissionStatus: "Submitted", pic: "QC",
      returnStatus: "Pending", returnDate: null, picCustomer: "", notes: "", recordedAt: "2026-12-30", updatedBy: "QC" },
  };
  const html = renderToStaticMarkup(React.createElement(FaReportDetails, { order }));
  assert.match(html, /FA Report Files \(1\)/);
  assert.equal((html.match(/class="attachment-row"/g) ?? []).length, 1);
  assert.doesNotMatch(html, /Previous FA Report versions|Version 1|File Name/);
});
