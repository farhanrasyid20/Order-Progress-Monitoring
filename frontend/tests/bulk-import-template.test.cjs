/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const ExcelJS = require("exceljs");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(relative, mocks = {}) {
  const source = fs.readFileSync(path.resolve(__dirname, "../src", relative), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", code)((specifier) => mocks[specifier] ?? require(specifier), mod, mod.exports);
  return mod.exports;
}

test("download template is an XLSX with text codes, required headers and instructions but no project rows", async () => {
  const { buildImportTemplate } = load("lib/workflow/workspace/incoming-design/import-template.ts");
  const schema = { fields: { mcNo: "MC No", custName: "Customer Name", partNo: "PartNo", component: "Component", preparationType: "Preparation Type" },
    required: ["mcNo", "custName", "partNo", "component"], choices: { preparationType: ["converting", "offset"] }, maxRows: 2, maxBytes: 2097152 };
  const bytes = await buildImportTemplate(schema);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  const projects = workbook.getWorksheet("Projects");
  assert.deepEqual(projects.getRow(1).values.slice(1), Object.values(schema.fields));
  assert.equal(projects.getCell("A2").numFmt, "@");
  assert.equal(projects.getCell("C2").numFmt, "@");
  assert.equal(projects.getCell("E2").dataValidation.type, "list");
  assert.equal(projects.getRow(2).getCell(1).value, null);
  assert.match(workbook.getWorksheet("Instructions").getCell("B2").value, /leading zeros/);
  assert.match(workbook.getWorksheet("Instructions").getCell("B2").value, /PartNo/);
  assert.match(workbook.getWorksheet("Instructions").getCell("B3").value, /Customer Name \+ PartNo/);
});

test("Incoming import modal keeps one dropzone and requires preview and explicit confirmation", () => {
  const ui = load("app/(workspace)/orders/components/import-projects-modal.tsx", {
    "@/components/ui/attachment-group": {
      AttachmentDropzone: ({ label, buttonLabel }) => React.createElement("div", { "data-upload": label }, buttonLabel),
      formatAttachmentSize: () => "1 KB",
    },
    "@/components/ui/button": { Button: ({ children, ...props }) => React.createElement("button", { type: props.type, disabled: props.disabled }, children) },
    "@/components/ui/icon": { Icon: () => null },
    "@/lib/api/client": { api: () => Promise.reject(), csrf: () => Promise.resolve() },
    "@/lib/workflow/workspace/incoming-design/import-template": { buildImportTemplate: () => Promise.resolve(new Uint8Array()), },
  });
  const html = renderToStaticMarkup(React.createElement(ui.ImportProjectsModal, { onClose: () => {}, onImported: async () => {} }));
  assert.match(html, /Import Projects/);
  assert.match(html, /Download Template/);
  assert.match(html, /Select File/);
  assert.match(html, /Preview Data/);
  assert.match(html, /class="modal-dialog import-projects-dialog"/);
  assert.match(html, /class="modal-form import-projects-form"/);
  assert.match(html, /class="modal-actions import-projects-actions"/);
  assert.equal((html.match(/data-upload=/g) ?? []).length, 1);
  assert.doesNotMatch(html, /Import Valid Rows/);
  const css = fs.readFileSync(path.resolve(__dirname, "../src/app/globals.css"), "utf8");
  assert.match(css, /\.modal-dialog \{[^}]*width: min\(560px, 100%\)/);
  assert.match(css, /\.import-projects-dialog \{[^}]*overflow: hidden/);
  assert.doesNotMatch(css, /\.import-projects-dialog \{[^}]*width:/);
  assert.match(css, /\.import-preview-scroll \{[^}]*max-height:[^}]*overflow: auto/);
  assert.match(css, /\.import-confirmation input\[type="checkbox"\] \{[^}]*width: 16px; height: 16px/);
  const source = fs.readFileSync(path.resolve(__dirname, "../src/app/(workspace)/orders/components/import-projects-modal.tsx"), "utf8");
  assert.match(source, /Converting Method/);
  assert.match(source, /Refresh Preview/);
  assert.match(source, /variant=\{preview \? "secondary" : "primary"\}/);
  assert.match(source, /row\.status === "valid" \? "badge-success"/);
});
