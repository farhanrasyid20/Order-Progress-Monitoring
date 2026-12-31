/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

const sourceRoot = path.resolve(__dirname, "../src");

function sourceFile(relativePath) {
  return fs.readFileSync(path.resolve(sourceRoot, relativePath), "utf8");
}

/** Executes the provider with synchronous hook state and in-memory storage. */
function workflowHarness() {
  const states = [];
  const refs = [];
  const persisted = new Map();
  let refCursor = 0;
  let cursor = 0;
  const react = {
    createContext: () => ({ Provider: "provider" }),
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], (value) => {
        states[index] = typeof value === "function" ? value(states[index]) : value;
      }];
    },
    useCallback: (callback) => callback,
    useMemo: (factory) => factory(),
    useRef: (current) => (refs[refCursor++] ??= { current }),
    useEffect: () => {},
  };
  const cache = new Map();

  function load(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;

    const loaded = { exports: {} };
    cache.set(filename, loaded);
    const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    const localRequire = (specifier) => {
      if (specifier === "react") return react;
      if (specifier.startsWith("@/") || specifier.startsWith(".")) {
        const base = specifier.startsWith("@/")
          ? path.resolve(sourceRoot, specifier.slice(2))
          : path.resolve(path.dirname(filename), specifier);
        const resolved = [base, `${base}.ts`, `${base}.tsx`]
          .find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
        if (!resolved) throw new Error(`Cannot resolve ${specifier} from ${filename}`);
        return load(resolved);
      }
      return require(specifier);
    };

    new Function("require", "module", "exports", "window", source)(localRequire, loaded, loaded.exports, {
      localStorage: { getItem: (key) => persisted.get(key) ?? null, setItem: (key, value) => { persisted.set(key, value); } },
    });
    return loaded.exports;
  }

  const { WorkflowOrdersProvider } = load(path.resolve(sourceRoot, "context/workflow-provider.tsx"));
  states[2] = true;
  const api = () => {
    cursor = 0;
    refCursor = 0;
    return WorkflowOrdersProvider({ children: null, currentUserName: "Continue Test" }).props.value;
  };

  return { api };
}

function manualRubberValues(status) {
  return {
    customer: "Manual Customer",
    product: "Manual Rubber Product",
    partNo: "RB-MANUAL",
    material: "Board",
    priority: "Medium",
    pic: "Rubber PIC",
    projectDate: "2026-10-30",
    deadline: "2026-11-10",
    description: "Manual rubber order",
    requirement: {
      requirementType: "Rubber 4MM",
      status,
      requestedBy: "Rubber PIC",
      supplier: "Supplier",
      orderDate: "2026-10-30",
      expectedDate: "2026-11-04",
      arrivalDate: null,
      invoiceNumber: "INV-RUBBER",
      price: "100",
      remark: "Continue test",
    },
  };
}

function inputAttributes(source, label) {
  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = source.match(new RegExp(`<span>${escapedLabel}</span>[\\s\\S]{0,300}?<input\\b([\\s\\S]*?)/>`));
  assert.ok(match, `Expected an input for ${label}`);
  return match[1];
}

test("Tooling Edit and Rubber Edit pass Save & Continue as a draft-mode continuation", () => {
  const tooling = sourceFile("app/(workspace)/converting/components/tooling-edit-modal.tsx");
  const rubber = sourceFile("app/(workspace)/converting/components/rubber-edit-modal.tsx");

  for (const [source, save] of [
    [tooling, "saveToolingRequirement"],
    [rubber, "saveRubberRequirement"],
  ]) {
    assert.match(source, /useRequirementSave/);
    assert.ok(source.includes(save + '(order.id, values, complete, "draft", convertingRequirementSnapshot'));
    assert.match(source, /value="continue"/);
  }
});

test("Add Tooling and Add Rubber keep fulfilment fields optional, while Edit requires them", () => {
  const add = sourceFile("app/(workspace)/converting/components/standalone-requirement-modal.tsx");
  const toolingEdit = sourceFile("app/(workspace)/converting/components/tooling-edit-modal.tsx");
  const editSources = [sourceFile("app/(workspace)/converting/components/rubber-edit-modal.tsx")];
  const addFields = ["Received Date", "Supplier / Vendor", "Invoice Number", "Price"];
  const editFields = addFields.map((label) => `${label} {status !== "ready" ? "*" : ""}`);

  for (const label of addFields) {
    assert.doesNotMatch(inputAttributes(add, label), /\brequired\b/);
  }

  for (const source of editSources) {
    assert.match(source, /const \[supplier, setSupplier\] = useState/);
    for (const label of editFields) {
      assert.match(inputAttributes(source, label), /required=\{status !== "ready"\}/);
    }
    const supplier = inputAttributes(source, editFields[1]);
    assert.match(supplier, /onChange=\{\(event\) => setSupplier\(event\.target\.value\)\}/);
    assert.doesNotMatch(supplier, /\bdisabled\b/);
    assert.match(inputAttributes(source, editFields[0]), /disabled=\{status === "ready"\}/);
  }
  assert.match(toolingEdit, /required=\{status !== "ready"\}/);
  assert.match(toolingEdit, /disabled=\{status === "ready"\}/);
});

test("Add Tooling and Rubber share confirmation and validate again before saving", () => {
  const source = sourceFile("app/(workspace)/converting/components/standalone-requirement-modal.tsx");
  const save = sourceFile("app/(workspace)/converting/components/requirement-save.tsx");
  assert.match(source, /validateConvertingRequirement\(requirement, complete, kind\)/);
  assert.match(save, /validate\(complete\) \|\| persist\(complete\)/);
  assert.match(save, /confirmLabel="Continue"/);
});

test("manual Add Rubber validates Continue and preserves its Material Request handoff", () => {
  const harness = workflowHarness();
  const values = manualRubberValues("received");
  assert.match(harness.api().createStandaloneRequirementOrder("rubber", values, true), /Received Date/);
  values.requirement.arrivalDate = "2026-11-04";
  assert.equal(harness.api().createStandaloneRequirementOrder("rubber", values, true), "");
  const order = harness.api().orders[0];
  assert.equal(order.rubberOrders.at(-1).continued, true);
  assert.equal(order.stage, "material-request");
});

test("manual Add Rubber saves an Ordered record without receipt details", () => {
  const harness = workflowHarness();
  const values = manualRubberValues("ordered");
  values.requirement.arrivalDate = null;
  values.requirement.supplier = "";
  values.requirement.invoiceNumber = "";
  values.requirement.price = "";

  harness.api().createStandaloneRequirementOrder("rubber", values, false);
  const order = harness.api().orders[0];

  assert.equal(order.rubberOrders.length, 1);
  assert.equal(order.rubberOrders[0].status, "ordered");
  assert.equal(order.rubberOrders[0].arrivalDate, null);
  assert.equal(order.rubberOrders[0].supplier, "");
  assert.equal(order.stage, "rubber-order-setting");
});
