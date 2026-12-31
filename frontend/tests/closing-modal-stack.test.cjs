/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

test("stacked dialogs keep scroll locked and trap Tab in the foreground", () => {
  const source = fs.readFileSync(path.join(__dirname, "../src/hooks/use-modal-focus.ts"), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const effects = [];
  const loadedModule = { exports: {} };
  new Function("require", "module", "exports", output)(
    () => ({ useEffect: (effect) => effects.push(effect()) }), loadedModule, loadedModule.exports,
  );

  const listeners = new Set();
  const previousDocument = global.document;
  const previousHTMLElement = global.HTMLElement;
  const document = {
    body: { style: { overflow: "auto" } },
    activeElement: null,
    getElementById(id) { return dialogs[id]; },
    addEventListener(_name, handler) { listeners.add(handler); },
    removeEventListener(_name, handler) { listeners.delete(handler); },
  };
  const element = () => ({ isConnected: true, getClientRects: () => [1], focus() { document.activeElement = this; } });
  const outside = element();
  const detailButtons = [element(), element()];
  const editButtons = [element(), element()];
  const dialog = (buttons) => ({
    querySelector: () => null,
    querySelectorAll: () => buttons,
    contains: (candidate) => buttons.includes(candidate),
    focus() { document.activeElement = this; },
  });
  const dialogs = { detail: dialog(detailButtons), edit: dialog(editButtons) };
  global.document = document;
  global.HTMLElement = Object;
  try {
    outside.focus();
    loadedModule.exports.useModalFocus("detail");
    assert.equal(document.activeElement, detailButtons[0]);
    assert.equal(document.body.style.overflow, "hidden");

    loadedModule.exports.useModalFocus("edit");
    assert.equal(document.activeElement, editButtons[0]);
    effects[0]();
    assert.equal(document.body.style.overflow, "hidden");
    editButtons[1].focus();
    let prevented = false;
    for (const listener of listeners) listener({ key: "Tab", shiftKey: false, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(document.activeElement, editButtons[0]);

    effects[1]();
    assert.equal(document.body.style.overflow, "auto");
  } finally {
    global.document = previousDocument;
    global.HTMLElement = previousHTMLElement;
  }
});
