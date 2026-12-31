/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { faFileStorage, finishReport } = require("./fa-report-fixtures.cjs");

function loadTypeScript(filename, cache = new Map()) {
  if (cache.has(filename)) return cache.get(filename).exports;
  const loadedModule = { exports: {} };
  cache.set(filename, loadedModule);
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const localRequire = (specifier) => {
    if (specifier.startsWith("@/") || specifier.startsWith(".")) {
      const base = specifier.startsWith("@/")
        ? path.resolve(__dirname, "../src", specifier.slice(2))
        : path.resolve(path.dirname(filename), specifier);
      const resolved = [base, base + ".ts", base + ".tsx"].find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
      return loadTypeScript(resolved, cache);
    }
    return require(specifier);
  };
  new Function("require", "module", "exports", source)(localRequire, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}

function loadTypeScriptWithMocks(filename, mocks, cache = new Map()) {
  if (cache.has(filename)) return cache.get(filename).exports;
  const loadedModule = { exports: {} };
  cache.set(filename, loadedModule);
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const localRequire = (specifier) => {
    if (mocks.has(specifier)) return mocks.get(specifier);
    if (specifier.startsWith("@/") || specifier.startsWith(".")) {
      const base = specifier.startsWith("@/")
        ? path.resolve(__dirname, "../src", specifier.slice(2))
        : path.resolve(path.dirname(filename), specifier);
      const resolved = [base, base + ".ts", base + ".tsx"].find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
      return loadTypeScriptWithMocks(resolved, mocks, cache);
    }
    return require(specifier);
  };
  new Function("require", "module", "exports", source)(localRequire, loadedModule, loadedModule.exports);
  return loadedModule.exports;
}

function memoryStorage() {
  const entries = new Map();
  return {
    failWrites: false,
    getItem: (key) => entries.get(key) ?? null,
    setItem(key, value) {
      if (this.failWrites) throw new Error("Quota exceeded");
      entries.set(key, value);
    },
  };
}

test("closing queues edit from details only for an authorized active project", () => {
  const h = providerHarness();
  const original = h.api().orders[0];
  let orders = [];
  const states = [];
  let cursor = 0;
  const mocks = new Map([
    ["@/context/workflow-provider", { useWorkflowOrders: () => ({ orders }) }],
    ["react", {
      ...require("react"), useMemo: (factory) => factory(), useCallback: (callback) => callback, useEffect: () => {},
      useState(initial) {
        const index = cursor++;
        if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
        return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
      },
    }],
  ]);
  const { WorkflowStageView } = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/components/shared/workflow/views/workflow-stage-view.tsx"), mocks);
  function find(node, component) {
    if (!node) return undefined;
    if (Array.isArray(node)) return node.map((child) => find(child, component)).find(Boolean);
    return node.type?.name === component ? node.props : find(node.props?.children, component);
  }
  for (const stage of ["quality-control", "fa-report", "submit-sample", "sample-completed"]) {
    states.length = 0;
    const order = { ...original, stage, workflow: { ...original.workflow, currentStatus: "waiting" } };
    orders = [order];
    const editCalls = [];
    const render = (canEditDetail = true) => {
      cursor = 0;
      return WorkflowStageView({ stage, detailEditOnly: true, canEditDetail, renderEditModal: (props) => { editCalls.push(props); return null; } });
    };
    const table = find(render(), "OrderTable");
    assert.equal(table.onEditOrder, undefined, stage);
    assert.equal(table.orders.length, 1, stage);
    const filters = find(render(), "QueueTableFilters");
    assert.ok(filters, stage);
    assert.equal(find(render(), "ProcessSummary"), undefined, stage);
    assert.deepEqual(filters.controls.map((control) => control.label),
      ["PIC", "Preparation Type", stage === "fa-report" ? "Return Status" : "Project Status"]);
    assert.equal(filters.controls[2].defaultValue, stage === "fa-report" ? "Pending" : "Active");
    table.onViewOrder(order);
    assert.equal(find(render(false), "ProjectHistoryModal").onEditPreparation, undefined, stage);
    assert.equal(typeof find(render(), "ProjectHistoryModal").onEditPreparation, "function", stage);
    orders = [{ ...order, workflow: { ...order.workflow, currentStatus: "cancelled" } }];
    assert.equal(find(render(), "ProjectHistoryModal").onEditPreparation, undefined, stage);
    orders = [{ ...order, stage: "completed" }];
    assert.equal(find(render(), "ProjectHistoryModal").onEditPreparation, undefined, stage);
    orders = [order];
    find(render(), "ProjectHistoryModal").onEditPreparation();
    const edited = render();
    assert.equal(find(edited, "ProjectHistoryModal").covered, true, stage);
    assert.equal(editCalls.at(-1).order, order, stage);
    const saved = { ...order, stage: "completed", processHistory: [{ process: "sample_decision", date: "2026-07-02T00:00:00.000Z" }] };
    orders = [saved];
    editCalls.at(-1).onClose();
    const detailAfterSave = find(render(), "ProjectHistoryModal");
    assert.equal(detailAfterSave.covered, false, stage);
    assert.equal(detailAfterSave.order, saved, stage);
  }

  states.length = 0;
  const pending = { ...original, id: "pending", no: "FA-001", customer: "Customer A", product: "Carton",
    pic: "Designer A", stage: "fa-report", finishing: { faCompleted: false, sampleSubmitted: false },
    workflow: { ...original.workflow, preparationType: "converting", convertingRoute: "by_design", currentStatus: "waiting" } };
  const returned = { ...pending, id: "returned", no: "FA-002", stage: "completed", pic: "Designer B",
    faReport: { returnStatus: "Returned", pic: "FA Staff", picCustomer: "Customer PIC" },
    finishing: { faCompleted: true, sampleSubmitted: true },
    workflow: { ...pending.workflow, preparationType: "offset", currentStatus: "completed" } };
  const production = { ...pending, id: "production", no: "FA-003", pic: "Designer A",
    workflow: { ...pending.workflow, convertingRoute: "by_production" } };
  orders = [pending, production, returned, returned];
  const renderFa = () => {
    cursor = 0;
    return WorkflowStageView({ stage: "fa-report", detailEditOnly: true, canEditDetail: true, renderEditModal: () => null });
  };
  const filterProps = () => find(renderFa(), "QueueTableFilters");
  const tableIds = () => find(renderFa(), "OrderTable").orders.map((order) => order.id);
  assert.deepEqual(tableIds(), ["pending", "production"]);
  assert.deepEqual(filterProps().controls[0].options, ["Designer A", "Designer B"]);
  assert.equal(filterProps().controls[2].allowAll, true);
  filterProps().onValueChange("preparationType", "Converting");
  filterProps().onQueryChange("dEsIgNeR a");
  assert.deepEqual(tableIds(), ["pending", "production"]);
  filterProps().onValueChange("returnStatus", "Returned");
  assert.deepEqual(tableIds(), []);
  filterProps().onValueChange("preparationType", "Offset");
  filterProps().onQueryChange("fa-002");
  assert.deepEqual(tableIds(), ["returned"]);
  filterProps().onValueChange("pic", "Designer A");
  assert.deepEqual(tableIds(), []);
  filterProps().onValueChange("pic", "Designer B");
  assert.deepEqual(tableIds(), ["returned"]);
});

const providerModuleSources = new Map();

function providerHarness(storage = memoryStorage()) {
  const faStorage = faFileStorage();
  const states = [];
  const callbacks = [];
  const effectDependencies = [];
  let effects;
  let cursor = 0;
  const react = {
    createContext: () => ({ Provider: "provider" }),
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
    },
    useCallback(callback, dependencies) {
      const index = cursor++;
      const previous = callbacks[index];
      if (!previous || dependencies.some((value, i) => !Object.is(value, previous.dependencies[i]))) {
        callbacks[index] = { callback, dependencies };
      }
      return callbacks[index].callback;
    },
    useMemo: (factory) => factory(),
    useRef(current) {
      const isOrdersRef = cursor === 3;
      const [ref] = react.useState(() => ({ current }));
      // Fixtures replace the first hook's state directly between renders.
      if (isOrdersRef) ref.current = current;
      return ref;
    },
    useEffect(effect, dependencies) {
      const index = cursor++;
      const previous = effectDependencies[index];
      if (!previous || dependencies.some((value, i) => !Object.is(value, previous[i]))) {
        effects.push(() => {
          effectDependencies[index] = dependencies;
          effect();
        });
      }
    },
  };
  const cache = new Map();
  const load = (filename) => {
    if (cache.has(filename)) return cache.get(filename).exports;
    const loadedModule = { exports: {} };
    cache.set(filename, loadedModule);
    if (!providerModuleSources.has(filename)) {
      const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
      }).outputText;
      providerModuleSources.set(filename, source);
    }
    const localRequire = (specifier) => {
      if (specifier === "@/lib/storage/fa-report-storage") return faStorage;
      if (specifier === "react") return react;
      if (specifier.startsWith("@/") || specifier.startsWith(".")) {
        const base = specifier.startsWith("@/") ? path.resolve(__dirname, "../src", specifier.slice(2)) : path.resolve(path.dirname(filename), specifier);
        const resolved = [base, base + ".ts", base + ".tsx"].find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
        return load(resolved);
      }
      return require(specifier);
    };
    new Function("require", "module", "exports", "window", providerModuleSources.get(filename))(
      localRequire, loadedModule, loadedModule.exports, { localStorage: storage },
    );
    return loadedModule.exports;
  };
  const { WorkflowOrdersProvider } = load(path.resolve(__dirname, "../src/context/workflow-provider.tsx"));
  const api = (commitEffects = true, currentUserRole = "design") => {
    cursor = 0;
    effects = [];
    const value = WorkflowOrdersProvider({ children: null, currentUserName: "Offset User", currentUserRole }).props.value;
    if (commitEffects) effects.forEach((effect) => effect());
    const completePrinting = value.completeOffsetPrinting;
    return { ...value, completeOffsetPrintingRaw: completePrinting, completeOffsetPrinting: (id, notes, updatedAt) => completePrinting(id, notes, updatedAt, { printing: "Done", glue: "Done", finishing: "Done", diecut: "Done" }) };
  };
  const original = structuredClone(api(false).orders[0]);
  states[0] = [{
    ...original,
    id: "offset-parallel-foundation",
    no: "2611001",
    stage: "offset-prepress",
    processHistory: [],
    workflow: { ...original.workflow, preparationType: "offset", convertingRoute: null, currentStatus: "in_progress" },
  }];
  api();
  api();
  return { api, states, storage };
}

const readiness = loadTypeScript(path.resolve(__dirname, "../src/lib/workflow/workspace/offset/offset-readiness.ts"));

function submitPlan(h, rows, toolingDraft, remark = "") {
  const api = h.api();
  const order = api.orders[0];
  return api.submitOffsetMaterialPreparation(order.id, { rows, toolingDraft, remark }, readiness.offsetPlanSnapshot(order));
}

function saveStep(h, step, values, action = "draft", snapshot) {
  const api = h.api();
  const order = api.orders[0];
  const save = { prepress: api.saveOffsetPrepress, material: api.saveOffsetMaterial, tooling: api.saveOffsetTooling };
  return save[step](order.id, values, action, snapshot ?? readiness.offsetPreparationSnapshot(order, step));
}

test("sample file appears within decision details when uploaded and stays above when missing", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { ProjectHistoryModal } = loadTypeScript(path.resolve(__dirname, "../src/components/shared/workflow/modals/project-history-modal.tsx"));
  const original = providerHarness().api().orders[0];
  const sampleAttachment = { name: "proof.pdf", base64: "SGVsbG8=", size: 5, mimeType: "application/pdf", uploadedBy: "Design", uploadedAt: "2026-11-30T00:00:00Z" };
  for (const preparationType of ["converting", "offset"]) {
    for (const archived of [false, true]) {
      const order = { ...original, stage: archived ? "completed" : "sample-completed", sampleAttachment,
        workflow: { ...original.workflow, preparationType }, processHistory: [{ process: "sample_decision", status: "approve", date: "2026-11-30T00:00:00Z", user: "Design", remark: "" }] };
      const render = (project) => renderToStaticMarkup(React.createElement(ProjectHistoryModal, {
        order: project, archiveDetails: archived, onClose: () => {}, onAttachSampleFile: () => "",
      }));
      const uploaded = render(order);
      const decisionStart = uploaded.indexOf('aria-label="Sample Decision - Latest Input"');
      const decisionEnd = uploaded.indexOf("</section>", decisionStart);
      assert.ok(decisionStart >= 0);
      assert.match(uploaded.slice(decisionStart, decisionEnd), /Sample Decision File/);
      assert.match(uploaded.slice(decisionStart, decisionEnd), /proof\.pdf/);
      assert.doesNotMatch(uploaded, /aria-label="Sample decision file"/);
      const missing = render({ ...order, sampleAttachment: undefined });
      assert.ok(missing.indexOf('aria-label="Sample decision file"') < missing.indexOf('aria-label="Sample Decision - Latest Input"'));
      assert.match(missing, archived ? /Upload File/ : /No sample file has been uploaded/);
    }
  }
});

test("Offset preparation helper retains project identity, one tooling draft, and deduplicates submitted branches", () => {
  const preparation = loadTypeScript(path.resolve(__dirname, "../src/lib/workflow/workspace/offset/offset-preparation.ts"));
  const toolingDraft = {
    mcNo: "MC-OFFSET-01", status: "ordered", grammage: "310 gsm", openWidth: "700", openLength: "1000",
    priority: "Hard", machine: "DC TMZ", orderDate: "2026-11-23", expectedDate: "2026-11-25", receivedDate: "", supplier: "", invoiceNumber: "", price: "", remark: "Draft only",
  };
  const draft = preparation.createOffsetPreparationPlan("project-offset-1", {
    material: { state: "draft" }, tooling: { state: "draft", draft: toolingDraft },
  }, "Design", "2026-11-24T01:00:00.000Z");
  assert.equal(draft.projectId, "project-offset-1");
  assert.equal(draft.tooling.state, "draft");
  assert.deepEqual(draft.tooling.draft, toolingDraft);
  assert.deepEqual(preparation.appendOffsetPreparationRecords([], draft, "Design", draft.updatedAt), []);

  const submitted = preparation.createOffsetPreparationPlan("project-offset-1", {
    material: { state: "submitted" }, tooling: { state: "submitted" }, varnish: { state: "submitted" },
  }, "Design", "2026-11-24T01:01:00.000Z");
  const records = preparation.appendOffsetPreparationRecords([], submitted, "Design", submitted.updatedAt);
  const repeated = preparation.appendOffsetPreparationRecords(records, submitted, "Design", "2026-11-24T01:02:00.000Z");
  assert.deepEqual(records.map((record) => [record.projectId, record.kind]), [
    ["project-offset-1", "material"], ["project-offset-1", "tooling"], ["project-offset-1", "varnish"],
  ]);
  assert.equal(repeated.length, 3);
});

test("Offset preparation provider persists drafts and append-only submission history without moving the linear workflow", () => {
  const h = providerHarness();
  const original = structuredClone(h.api().orders[0]);
  const toolingDraft = {
    mcNo: "MC-OFFSET-01", status: "ordered", grammage: "310 gsm", openWidth: "700", openLength: "1000",
    priority: "Hard", machine: "DC TMZ", orderDate: "2026-11-23", expectedDate: "2026-11-25", receivedDate: "", supplier: "", invoiceNumber: "", price: "", remark: "Draft only",
  };
  h.api().saveOffsetPreparationPlan("offset-parallel-foundation", {
    material: { state: "draft" }, tooling: { state: "draft", draft: toolingDraft },
  }, readiness.offsetPlanSnapshot(original));
  let saved = h.api().orders[0];
  assert.equal(saved.id, original.id);
  assert.equal(saved.no, original.no);
  assert.deepEqual(saved.mainData, original.mainData);
  assert.equal(saved.stage, "offset-prepress");
  assert.equal(saved.offsetPreparationPlan.tooling.state, "draft");
  assert.deepEqual(saved.offsetPreparationPlan.tooling.draft, toolingDraft);
  assert.equal(saved.offsetPreparationRecords.length, 0);
  assert.equal(saved.processHistory.at(-1).process, "offset_preparation_plan");
  assert.equal(saved.processHistory.at(-1).status, "draft");

  const firstHistoryLength = saved.processHistory.length;
  assert.match(h.api().saveOffsetPreparationPlan(saved.id, {
    material: { state: "submitted" }, tooling: { state: "submitted", draft: toolingDraft }, varnish: { state: "submitted" },
  }, readiness.offsetPlanSnapshot(saved)), /Use Update/);
  assert.equal(h.api().orders[0].processHistory.length, firstHistoryLength);
  assert.equal(h.api().orders[0].offsetPreparationRecords.length, 0);
});

test("Offset preparation submits project-owned Tooling and Varnish records in parallel with MI", () => {
  const h = providerHarness();
  const original = structuredClone(h.api().orders[0]);
  const toolingDraft = {
    mcNo: "MC-OFFSET-02", status: "ordered", grammage: "310 gsm", openWidth: "700", openLength: "1000",
    priority: "Hard", machine: "DC TMZ", orderDate: "2026-11-23", expectedDate: "2026-11-25", receivedDate: "", supplier: "", invoiceNumber: "", price: "", remark: "Keep draft",
  };
  submitPlan(h, ["tooling", "varnish"], toolingDraft, "Create MI");
  let saved = h.api().orders[0];
  assert.equal(saved.id, original.id);
  assert.equal(saved.no, original.no);
  assert.deepEqual(saved.mainData, original.mainData);
  assert.equal(saved.stage, "offset-material-request");
  assert.equal(saved.materialRequests.length, 0);
  assert.deepEqual(saved.offsetPreparationRecords.map((record) => record.kind), ["material", "tooling", "varnish"]);
  assert.equal(saved.offsetToolingRecords.length, 1);
  assert.equal(saved.offsetToolingId, saved.offsetToolingRecords[0].id);
  assert.deepEqual(saved.offsetToolingRecords[0].mcNo, toolingDraft.mcNo);
  assert.deepEqual(saved.offsetPreparationPlan.tooling.draft, toolingDraft);
  assert.equal(saved.offsetPreparationPlan.varnish.state, "submitted");
  assert.ok(saved.processHistory.some((entry) => entry.process === "offset_preparation_plan"));
  assert.ok(saved.processHistory.some((entry) => entry.process === "offset_tooling" && entry.status === "submitted"));
  assert.ok(saved.processHistory.some((entry) => entry.process === "offset_varnish" && entry.status === "submitted"));
  assert.ok(saved.processHistory.some((entry) => entry.process === "Offset Material / Create MI"));

  const historyLength = saved.processHistory.length;
  submitPlan(h, ["tooling", "varnish"], toolingDraft, "Create MI");
  saved = h.api().orders[0];
  assert.equal(saved.offsetToolingRecords.length, 1);
  assert.equal(saved.processHistory.length, historyLength);

  assert.equal(saveStep(h, "tooling", { ...toolingDraft, status: "ordered", remark: "Supplier confirmed" }), "");
  saved = h.api().orders[0];
  assert.equal(saved.offsetToolingRecords[0].status, "ordered");
  assert.ok(saved.processHistory.some((entry) => entry.process === "offset_tooling" && entry.status === "ordered"));

  const mi = { miNumber: "OMI-2611001-1", status: "requested", requestedBy: "Offset User", requestDate: "2026-11-24", material: "Attempted override", quantity: "1000", unit: "pcs", remark: "Requested" };
  assert.equal(saveStep(h, "material", mi), "");
  saved = h.api().orders[0];
  assert.equal(saved.stage, "offset-material-request");
  assert.equal(saved.materialRequests.length, 1);
  assert.equal(saved.materialRequests[0].material, saved.mainData.boardQua || (saved.material === "-" ? "" : saved.material));
  assert.equal(saved.materialRequests[0].unit, "pcs");
  assert.equal(saved.workflow.materialReady, false);

  assert.equal(saveStep(h, "material", { ...mi, status: "released", remark: "Released" }), "");
  saved = h.api().orders[0];
  assert.equal(saved.materialRequests.length, 1);
  assert.equal(saved.materialRequests[0].status, "released");
  assert.equal(saved.workflow.materialReady, true);
  assert.equal(saved.processHistory.filter((entry) => entry.process === "material_request").length, 2);
});

test("Offset Varnish submission persists and is projected to its queue independently of Material and Tooling", () => {
  const preparation = loadTypeScript(path.resolve(__dirname, "../src/lib/workflow/workspace/offset/offset-preparation.ts"));
  const h = providerHarness();
  submitPlan(h, ["varnish"], undefined, "Parallel varnish");

  const submitted = h.api().orders[0];
  assert.equal(submitted.stage, "offset-material-request");
  assert.equal(submitted.offsetPreparationPlan.varnish.state, "submitted");
  assert.equal(submitted.offsetPreparationRecords.filter((record) => record.kind === "varnish").length, 1);
  assert.equal(preparation.isOffsetVarnishQueueOrder(submitted), true);

  // Mirrors the localStorage JSON round-trip used after browser refresh.
  const restored = JSON.parse(JSON.stringify(submitted));
  assert.equal(preparation.isOffsetVarnishQueueOrder(restored), true);

  const withoutMaterialReadiness = {
    ...restored,
    workflow: { ...restored.workflow, materialReady: false },
    offsetToolingRecords: [],
    offsetToolingId: undefined,
  };
  assert.equal(preparation.isOffsetVarnishQueueOrder(withoutMaterialReadiness), true);
  assert.equal(preparation.isOffsetVarnishQueueOrder({
    ...withoutMaterialReadiness,
    offsetPreparationRecords: withoutMaterialReadiness.offsetPreparationRecords.filter((record) => record.kind !== "varnish"),
  }), false);
});

test("Details Prepress closes without submission and keeps Update validation and persistence", () => {
  let h = providerHarness();
  const order = h.api().orders[0];
  const states = [];
  let cursor = 0;
  let closed = 0;
  const mocks = new Map([
    ["../../../../context/workflow-provider", { useOptionalWorkflowOrders: () => h.api() }],
    ["react", {
      ...require("react"),
      useId: () => "prepress-details",
      useEffect: () => {},
      useState(initial) {
        const index = cursor++;
        if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
        return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
      },
    }],
  ]);
  const { OffsetPrepressPreparationDetails } = loadTypeScriptWithMocks(
    path.resolve(__dirname, "../src/components/workspace/offset/prepress-preparation/offset-prepress-preparation-details.tsx"), mocks,
  );
  const { ProjectHistoryModal } = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/components/shared/workflow/modals/project-history-modal.tsx"), mocks);
  function find(node, predicate) {
    if (!node) return undefined;
    if (Array.isArray(node)) return node.map((child) => find(child, predicate)).find(Boolean);
    if (predicate(node)) return node.props;
    return find(node.props?.children, predicate);
  }
  function render(disabled) {
    cursor = 0;
    const tree = OffsetPrepressPreparationDetails({ order });
    const byClass = (className) => find(tree, (node) => node.props?.className === className);
    const update = byClass("table-update-button");
    assert.equal(update.disabled, disabled);
    assert.equal(byClass("table-cancel-button"), undefined);
    return { update, byClass, alert: find(tree, (node) => node.props?.role === "alert") };
  }

  render(true).byClass("preparation-select").onChange({ target: { value: "material" } });
  const modal = ProjectHistoryModal({ order, offsetDetails: true, onClose: () => { closed++; } });
  const close = find(modal, (node) => node.props?.children === "Close");
  assert.equal(close.variant, "secondary");
  close.onClick();
  assert.equal(closed, 1);
  assert.equal(h.api().orders[0], order);
  states.length = 0;
  render(true).byClass("preparation-select").onChange({ target: { value: "material" } });
  render(false).byClass("preparation-add-button").onClick();
  render(true).byClass("table-action preparation-row-remove").onClick();
  h.storage.failWrites = true;
  render(false).update.onClick();
  assert.match(render(false).alert.children, /could not be saved to browser storage/);
  h.storage.failWrites = false;
  render(false).update.onClick();
  assert.equal(render(true).alert, undefined);
  assert.equal(closed, 1);

  states.length = 0;
  render(true);
  h = providerHarness(h.storage);
  states.length = 0;
  render(true);
});

test("Incoming Offset Details show the actual stage, fixed Next Preparation, and initial saved Prepress remark", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const h = providerHarness();
  const initial = h.api().orders[0];
  const mocks = new Map([
    ["@/context/workflow-provider", { useWorkflowOrders: () => h.api() }],
    ["@/context/board-types-provider", { useBoardTypes: () => ({ boardTypes: [] }) }],
  ]);
  const { OrderHistoryModal } = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/app/(workspace)/orders/components/order-history-modal.tsx"), mocks);
  const summary = (order) => renderToStaticMarkup(React.createElement(OrderHistoryModal, { order, onClose() {} }));
  const blank = summary(initial);
  assert.doesNotMatch(blank, /<span>Next Preparation<\/span>/i);
  assert.match(blank, /<span>Remarks<\/span><input[^>]+readonly=""[^>]+value="-"/i);
  assert.match(blank, /Drawing Status/);
  assert.match(blank, /Add Issue/);
  assert.match(blank, />\s*Edit<\/button>/);
  assert.match(blank, /class="button button-secondary"[^>]*>Close<\/button>/);

  const record = (stage, process, remark) => ({ stage, process, remark, status: "updated", user: "Offset User", date: "2026-11-26T03:00:00.000Z" });
  const downstream = {
    ...initial, stage: "quality-control", process: "QC Checking",
    offsetPrepress: { remark: "Later Prepress note" },
    processHistory: [
      record("offset-prepress", "offset_preparation_plan", "Preparation plan remark"),
      record("offset-prepress", "offset_prepress", "First saved Prepress note"),
      record("offset-prepress", "offset_prepress", "Later Prepress note"),
      record("offset-material-request", "material_request", "MI note"),
    ],
  };
  const html = summary(downstream);
  assert.match(html, /<span>Current Process<\/span><strong>QC Checking<\/strong>/);
  assert.match(html, /<span>Remarks<\/span><input[^>]+value="First saved Prepress note"/);
  assert.match(summary({ ...downstream, processHistory: [] }), /<span>Remarks<\/span><input[^>]+value="Later Prepress note"/);
});

test("Incoming Offset Cancel uses project cancellation even when Update is disabled", () => {
  const h = providerHarness();
  const mocks = new Map([
    ["@/context/workflow-provider", { useWorkflowOrders: () => h.api() }],
    ["react", { ...require("react"), useState: (initial) => [initial, () => {}] }],
  ]);
  const { IncomingPreparationDetails } = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/app/(workspace)/orders/components/incoming-preparation-details.tsx"), mocks);
  function find(node, className) {
    if (!node) return undefined;
    if (Array.isArray(node)) return node.map((child) => find(child, className)).find(Boolean);
    return node.props?.className === className ? node.props : find(node.props?.children, className);
  }
  let requestedCancellation;
  const render = (order) => IncomingPreparationDetails({ order, onCancel: (candidate) => { requestedCancellation = candidate; },
    onUpdatePreparation: (id, values) => h.api().completeIncomingPreparation(id, values) });
  const original = h.api().orders[0];
  h.states[0] = [{ ...original, stage: "order" }];
  const update = find(render(h.api().orders[0]), "table-update-button");
  assert.equal(update.disabled, false);
  update.onClick();
  const moved = h.api().orders[0];
  assert.equal(moved.stage, "offset-prepress");
  const details = render(moved);
  assert.equal(find(details, "table-update-button").disabled, true);
  const cancel = find(details, "table-cancel-button");
  assert.equal(cancel.disabled, false);
  cancel.onClick();
  assert.equal(requestedCancellation, moved);
  assert.equal(h.api().orders[0], moved);
  h.api().cancelIncomingProject(requestedCancellation.id, "Confirmed cancellation");
  const cancelled = h.api().orders[0];
  assert.equal(cancelled.workflow.currentStatus, "cancelled");
  assert.equal(find(render(cancelled), "table-cancel-button").disabled, true);
});

test("Details Prepress keeps the legacy Varnish fixture as monitoring only without an extra submit action", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const sourceOrder = structuredClone(providerHarness().api().orders[0]);
  const fixture = {
    ...sourceOrder,
    id: "project-legacy-varnish-draft",
    no: "legacy-varnish-sample",
    stage: "offset-material-request",
    workflow: { ...sourceOrder.workflow, preparationType: "offset", currentStatus: "waiting", materialReady: true },
    offsetPreparationPlan: {
      projectId: "project-legacy-varnish-draft",
      material: { state: "submitted" },
      tooling: { state: "submitted" },
      varnish: { state: "draft" },
      remark: "",
      updatedAt: "2026-11-25T00:00:00.000Z",
      updatedBy: "Offset User",
    },
    offsetPreparationRecords: [
      { id: "material", projectId: "project-legacy-varnish-draft", kind: "material", state: "submitted", createdAt: "2026-11-25T00:00:00.000Z", updatedAt: "2026-11-25T00:00:00.000Z", updatedBy: "Offset User" },
      { id: "tooling", projectId: "project-legacy-varnish-draft", kind: "tooling", state: "submitted", createdAt: "2026-11-25T00:00:00.000Z", updatedAt: "2026-11-25T00:00:00.000Z", updatedBy: "Offset User" },
    ],
    processHistory: [{ process: "offset_preparation_plan", status: "submitted", date: "2026-11-25T00:00:00.000Z", user: "Offset User", changeSummary: "Offset Material preparation submitted: material, tooling.", remark: "" }],
  };
  const mocks = new Map([["@/data/orders", { orders: [fixture] }]]);
  const moduleCache = new Map();
  const providerModule = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/context/workflow-provider.tsx"), mocks, moduleCache);
  const detailsModule = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/components/workspace/offset/prepress-preparation/offset-prepress-preparation-details.tsx"), mocks, moduleCache);
  const html = renderToStaticMarkup(React.createElement(
    providerModule.WorkflowOrdersProvider,
    { currentUserName: "Offset User" },
    React.createElement(detailsModule.OffsetPrepressPreparationDetails, { order: fixture, onClose: () => {} }),
  ));

  assert.match(html, /Block \/ Spot Varnish/);
  assert.doesNotMatch(html, /Submit Varnish/);
});

test("Offset Varnish recovery restores only verified submissions without changing Material or Tooling", () => {
  const { reconcileOffsetVarnishSubmission } = loadTypeScript(path.resolve(__dirname, "../src/context/workflow-provider.tsx"));
  const h = providerHarness();
  const toolingDraft = {
    mcNo: "MC-VARNISH-01", status: "ordered", grammage: "310 gsm", openWidth: "700", openLength: "1000",
    priority: "Hard", machine: "DC TMZ", orderDate: "2026-11-23", expectedDate: "2026-11-25", receivedDate: "", supplier: "", invoiceNumber: "", price: "", remark: "Tooling",
  };
  submitPlan(h, ["tooling", "varnish"], toolingDraft, "Submit Varnish");
  const submitted = h.api().orders[0];
  const withoutVarnishRecord = {
    ...submitted,
    offsetPreparationRecords: submitted.offsetPreparationRecords.filter((record) => record.kind !== "varnish"),
  };
  const restored = reconcileOffsetVarnishSubmission(withoutVarnishRecord, "2026-11-25T02:00:00.000Z");
  assert.equal(restored.offsetPreparationRecords.filter((record) => record.kind === "varnish").length, 1);
  assert.deepEqual(restored.materialRequests, withoutVarnishRecord.materialRequests);
  assert.deepEqual(restored.offsetToolingRecords, withoutVarnishRecord.offsetToolingRecords);
  assert.ok(restored.processHistory.some((entry) => /record restored/.test(entry.changeSummary)));
  assert.equal(reconcileOffsetVarnishSubmission(restored, "2026-11-25T02:01:00.000Z"), restored);

  const historicalDraft = {
    ...withoutVarnishRecord,
    offsetPreparationPlan: { ...withoutVarnishRecord.offsetPreparationPlan, varnish: { state: "draft" } },
    processHistory: [{ process: "offset_preparation_plan", status: "submitted", date: new Date(Date.parse(withoutVarnishRecord.offsetPreparationPlan.updatedAt) + 1000).toISOString(), user: "Offset User", changeSummary: "Offset Material preparation submitted: material, tooling.", remark: "" }],
  };
  const recoveredDraft = reconcileOffsetVarnishSubmission(historicalDraft, "2026-11-25T02:02:00.000Z");
  assert.equal(recoveredDraft.offsetPreparationPlan.varnish.state, "submitted");
  assert.equal(recoveredDraft.offsetPreparationRecords.filter((record) => record.kind === "varnish").length, 1);
  assert.equal(recoveredDraft.offsetVarnish?.completion, undefined);
  assert.equal(recoveredDraft.stage, historicalDraft.stage);

  const unverifiedDraft = {
    ...historicalDraft,
    offsetPreparationPlan: { ...historicalDraft.offsetPreparationPlan, material: { state: "draft" } },
    offsetPreparationRecords: historicalDraft.offsetPreparationRecords.filter((record) => record.kind !== "material"),
    processHistory: [{ process: "offset_preparation_plan", status: "draft", date: new Date(Date.parse(withoutVarnishRecord.offsetPreparationPlan.updatedAt) + 1000).toISOString(), user: "Design", changeSummary: "Offset preparation plan saved as draft.", remark: "" }],
  };
  assert.equal(reconcileOffsetVarnishSubmission(unverifiedDraft, "2026-11-25T02:03:00.000Z"), unverifiedDraft);

  const evidence = historicalDraft.processHistory[0];
  for (const invalid of [
    { ...historicalDraft, processHistory: [{ ...evidence, date: "bad date" }] },
    { ...historicalDraft, processHistory: [{ ...evidence, user: "Different actor" }] },
    { ...historicalDraft, processHistory: [{ ...evidence, date: new Date(Date.parse(evidence.date) + 86400000).toISOString() }] },
    { ...historicalDraft, processHistory: [{ ...evidence, process: "offset_varnish" }] },
    { ...historicalDraft, offsetPreparationRecords: [] },
    { ...historicalDraft, offsetPreparationPlan: { ...historicalDraft.offsetPreparationPlan, projectId: "another-project" } },
    { ...withoutVarnishRecord, processHistory: [] },
  ]) {
    assert.equal(reconcileOffsetVarnishSubmission(invalid, "2026-11-25T02:03:00.000Z"), invalid);
  }

  const storage = memoryStorage();
  storage.setItem("cots-workflow-orders-v1", JSON.stringify([historicalDraft]));
  const hydrated = providerHarness(storage).api().orders[0];
  const reloaded = providerHarness(storage).api().orders[0];
  assert.equal(hydrated.offsetPreparationPlan.varnish.state, "submitted");
  assert.equal(reloaded.offsetPreparationRecords.filter((record) => record.kind === "varnish").length, 1);
  assert.equal(reloaded.processHistory.filter((entry) => entry.user === "System").length, 1);
});

function submittedVarnishHarness() {
  const harness = providerHarness();
  const id = harness.api().orders[0].id;
  submitPlan(harness, ["varnish"], undefined, "Prepress handoff");
  const { offsetVarnishSnapshot } = loadTypeScript(path.resolve(__dirname, "../src/lib/workflow/workspace/offset/offset-preparation.ts"));
  const { preparationChecks } = loadTypeScript(path.resolve(__dirname, "../src/app/(workspace)/orders/components/incoming-orders-table.tsx"));
  const current = () => harness.api().orders[0];
  const save = (status, remark, action = "draft", snapshot = offsetVarnishSnapshot(current())) =>
    harness.api().saveOffsetVarnish(id, { status, remark }, action, snapshot);
  const check = (order = current()) => preparationChecks(order).find((item) => item.label === "Block / Spot Varnish")?.state;
  return { ...harness, id, current, save, check, offsetVarnishSnapshot };
}

test("Varnish Draft and Continue are independent, validated, and persist across hydration", () => {
  const h = submittedVarnishHarness();
  const original = h.current();
  assert.equal(original.offsetVarnish.status, "ordered");
  assert.match(h.save("Revision Required", "  "), /select a Varnish status/i);
  assert.match(h.save("Unknown", ""), /select a Varnish status/i);
  assert.match(h.save("ordered", "", "continue"), /must be Received/);
  assert.equal(h.current(), original);
  h.states[0] = [{ ...original, offsetPreparationRecords: [] }];
  assert.match(h.save("received", "", "continue"), /submitted Varnish/);
  h.states[0] = [original];

  assert.equal(h.save("received", "Artwork confirmed"), "");
  const draft = h.current();
  assert.equal(draft.offsetVarnish.completion, undefined);
  assert.equal(h.check(), "empty");
  assert.match(draft.processHistory.at(-1).changeSummary, /Save Draft/);

  assert.equal(h.save("received", "Artwork confirmed", "continue"), "");
  const saved = h.current();
  assert.equal(saved.stage, original.stage);
  assert.deepEqual(saved.mainData, original.mainData, "master varnish specification is untouched");
  assert.deepEqual(saved.materialRequests, original.materialRequests, "Material is untouched");
  assert.deepEqual(saved.offsetToolingRecords, original.offsetToolingRecords, "Tooling is untouched");
  assert.equal(saved.processHistory.length, original.processHistory.length + 2);
  const event = saved.processHistory.at(-1);
  assert.match(event.changeSummary, /Save & Continue/);
  assert.equal(event.remark, "Artwork confirmed");
  assert.equal(saved.offsetVarnish.completion.actor, "Offset User");
  assert.equal(saved.offsetVarnish.completion.timestamp, event.date);
  assert.equal(h.check(), "complete");
  assert.equal(h.check({ ...saved, offsetPreparationRecords: [] }), "empty");
  assert.equal(h.check({ ...saved, offsetVarnish: { ...saved.offsetVarnish, completion: undefined } }), "empty");
  const reloaded = providerHarness(h.storage).api().orders[0];
  assert.deepEqual(reloaded.offsetVarnish, saved.offsetVarnish);
  assert.equal(reloaded.stage, original.stage);
  assert.equal(h.check(reloaded), "complete");
});

test("Varnish rejects stale drafts and locks after a single successful Continue", () => {
  const h = submittedVarnishHarness();
  const originalSnapshot = h.offsetVarnishSnapshot(h.current());
  const api = h.api();
  assert.equal(api.saveOffsetVarnish(h.id, { status: "received", remark: "" }, "draft", originalSnapshot), "");
  assert.match(api.saveOffsetVarnish(h.id, { status: "received", remark: "" }, "continue", originalSnapshot), /changed/);
  assert.equal(h.save("received", "", "continue"), "");
  const continued = h.current();
  assert.match(h.save("received", "", "continue"), /cannot be edited/);
  assert.match(h.save("received", ""), /cannot be edited/);
  assert.equal(h.current(), continued);
  assert.match(h.save("ordered", "stale", "draft", originalSnapshot), /cannot be edited/);
  assert.match(h.save("received", "Remark only"), /cannot be edited/);
  assert.deepEqual(h.current().offsetVarnish.completion, continued.offsetVarnish.completion);
  assert.equal(h.check(), "complete");
  assert.match(h.save("ordered", ""), /cannot be edited/);
  assert.equal(h.current(), continued);
});

test("Varnish preserves completed coating specifications and blocks preparation edits at Press, QC and terminal stages", () => {
  const h = submittedVarnishHarness();
  h.save("received", "", "continue");
  const continued = h.current();
  const editMaster = (varnish) => h.api().editProject(h.id, {
    preparationType: "offset", mainData: { ...h.current().mainData, varnish }, projectDate: "", deadline: "",
  });
  assert.equal(h.check({ ...continued, mainData: { ...continued.mainData, varnish: "OPV Spot Varnish" } }), "empty");
  editMaster("OPV Spot Varnish");
  assert.equal(h.current().mainData.varnish, continued.mainData.varnish);
  assert.deepEqual(h.current().offsetVarnish.completion, continued.offsetVarnish.completion);
  assert.equal(h.check(), "complete");
  assert.match(h.save("received", "", "continue", h.offsetVarnishSnapshot(continued)), /cannot be edited/);
  const beforeHandoff = h.current();

  for (const [stage, currentStatus] of [
    ["offset-press", "waiting"], ["quality-control", "in_progress"], ["fa-report", "in_progress"],
    ["completed", "completed"], ["completed", "cancelled"],
  ]) {
    const locked = { ...beforeHandoff, stage, workflow: { ...beforeHandoff.workflow, currentStatus } };
    h.states[0] = [locked];
    assert.match(h.save("received", "blocked", "continue"), /cannot be edited|active project/);
    assert.match(h.save("ordered", "blocked"), /cannot be edited|active project/);
    assert.equal(h.current(), locked);
    editMaster("OPV Block Varnish");
    assert.equal(h.current().mainData.varnish, locked.mainData.varnish);
    assert.deepEqual(h.current().offsetVarnish, locked.offsetVarnish);
  }
});

test("Varnish keeps the last saved snapshot when persistence fails and rejects a changed storage snapshot", () => {
  const h = submittedVarnishHarness();
  const key = "cots-workflow-orders-v1";
  const original = h.current();
  const lastSaved = h.storage.getItem(key);
  h.storage.failWrites = true;
  assert.match(h.save("received", "", "continue"), /could not be saved/);
  assert.equal(h.current(), original);
  assert.equal(h.storage.getItem(key), lastSaved);
  h.storage.failWrites = false;

  h.storage.setItem(key, JSON.stringify([{ ...original, updatedAt: "external edit" }]));
  assert.match(h.save("received", "", "continue"), /another tab/);
  assert.match(h.save("ordered", ""), /another tab/);
  assert.equal(h.current(), original);
});

test("Shared workflow persistence merges edits on different projects and rejects stale edits, cancel, and Update", () => {
  const key = "cots-workflow-orders-v1";
  const storage = memoryStorage();
  const fixture = providerHarness().api().orders[0];
  const second = { ...fixture, id: "second-project", no: "2611002" };
  storage.setItem(key, JSON.stringify([fixture, second]));
  const tabA = providerHarness(storage);
  const tabB = providerHarness(storage);
  const firstA = tabA.api().orders[0];
  const firstB = tabB.api().orders[0];
  const edit = (order, remark) => ({
    mainData: { ...order.mainData, remark },
    projectDate: "2026-11-28",
    deadline: "2026-12-01",
    preparationType: "offset",
  });

  assert.equal(saveReadyStep(tabA, "prepress"), "");
  const completed = JSON.parse(storage.getItem(key))[0];
  assert.ok(completed.offsetPreparationProgress.prepress.completion);
  assert.equal(tabB.api().editProject(second.id, edit(second, "Independent edit")), "");
  const latest = storage.getItem(key);
  const [savedFirst, savedSecond] = JSON.parse(latest);
  assert.deepEqual(savedFirst, completed);
  assert.equal(savedSecond.mainData.remark, "Independent edit");
  assert.match(tabB.api().editProject(firstB.id, edit(firstB, "Stale edit")), /another tab.*Reload/);
  assert.match(tabB.api().cancelIncomingProject(firstB.id, "Stale cancellation"), /another tab.*Reload/);
  assert.match(tabB.api().submitOffsetMaterialPreparation(firstB.id, { rows: [], remark: "" },
    readiness.offsetPlanSnapshot(firstB)), /another tab.*Reload/);
  assert.equal(storage.getItem(key), latest);

  storage.failWrites = true;
  assert.match(tabA.api().editProject(firstA.id, edit(firstA, "Unsaved edit")), /could not be saved/);
  assert.equal(storage.getItem(key), latest);
  assert.equal(tabA.api().orders[0].mainData.remark, completed.mainData.remark);
  storage.failWrites = false;
  const reloaded = providerHarness(storage).api().orders;
  assert.deepEqual(reloaded[0].processHistory, completed.processHistory);
  assert.deepEqual(reloaded[0].offsetPreparationProgress, completed.offsetPreparationProgress);
  assert.equal(reloaded[1].mainData.remark, "Independent edit");
});

test("Varnish UI keeps the existing fields and exposes Draft and Received-only Continue", () => {
  const modalSource = fs.readFileSync(path.resolve(__dirname, "../src/app/(workspace)/offset/components/offset-varnish-modal.tsx"), "utf8");
  assert.match(modalSource, /<span>Coating Side<\/span>[^\n]+<\/label>\s*<label className="modal-field"><span>Varnish Status[^\n]+<\/label>\s*<label className="modal-field modal-field-full"><span>Remark/);
  const detailsSource = fs.readFileSync(path.resolve(__dirname, "../src/components/workspace/offset/varnish/offset-varnish-details.tsx"), "utf8");
  const tableSource = fs.readFileSync(path.resolve(__dirname, "../src/components/shared/workflow/tables/order-table.tsx"), "utf8");
  assert.match(modalSource, /modal-form-grid/);
  for (const label of ["Sample Number", "MC No. \/ Code", "Customer", "Description \/ Component", "PIC", "Target Completion Date", "Varnish Type", "Lamination", "Coating Side", "Varnish Status", "Remark"]) assert.match(modalSource, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(modalSource, /Save Draft/);
  assert.match(modalSource, /useOffsetPreparationSave\(/);
  assert.match(modalSource, /value="continue">Save &amp; Continue/);
  assert.match(modalSource, /persist: \(action\) => saveOffsetVarnish\(order.id, \{ status, remark \}, action, snapshot\)/);
  assert.doesNotMatch(modalSource, /Complete &amp; Continue|advanceOrder/);
  assert.match(modalSource, /validateOffsetVarnishValues/);
  assert.match(detailsSource, /Varnish Status/);
  assert.match(detailsSource, /Remark/);
  assert.match(tableSource, /offsetVarnish\?\.remark\.trim\(\) \|\| "-"/);
  assert.doesNotMatch(tableSource, /previousProcess = "offset_varnish"/);
});

const readyPrepress = { noJoPnCode: "", idPlate: "PLATE", plateType: "CD102", fgQuantity: "100", proofColor: "Ready", plot: "Ready", plate: "Ready", ink: "Ready", remark: "" };
const readyMaterial = { miNumber: "MI-TEST", status: "released", requestedBy: "Offset User", requestDate: "2026-11-26", material: "", quantity: "100", unit: "sheet", remark: "" };
const readyTooling = { mcNo: "MC", status: "received", grammage: "310 gsm", priority: "Medium", machine: "DC TMZ", orderDate: "2026-11-23", expectedDate: "2026-11-25", receivedDate: "2026-11-26", supplier: "Vendor", invoiceNumber: "INV", price: "100", remark: "" };

const printingEvents = (order) => order.processHistory.filter((entry) => entry.process === "offset_printing_routed");
const { offsetVarnishSnapshot } = loadTypeScript(path.resolve(__dirname, "../src/lib/workflow/workspace/offset/offset-preparation.ts"));
const readySteps = { prepress: readyPrepress, material: readyMaterial, tooling: readyTooling, varnish: { status: "received", remark: "" } };
const { isInOffsetQueue, isOffsetQueueCompleted, offsetQueueStatusFilter } = loadTypeScript(path.resolve(__dirname, "../src/lib/workflow/workspace/offset/offset-queue.ts"));
const offsetStages = ["offset-prepress", "offset-material-request", "offset-plate", "offset-varnish", "offset-press"];

function saveReadyStep(h, step, action = "continue") {
  if (step !== "varnish") return saveStep(h, step, readySteps[step], action);
  const api = h.api();
  const order = api.orders[0];
  return api.saveOffsetVarnish(order.id, readySteps.varnish, action, offsetVarnishSnapshot(order));
}

test("Offset Ready Tooling needs no purchase dates or receipt, persists, and still requires Continue", () => {
  const h = providerHarness();
  const ready = { ...readyTooling, status: "ready", priority: "", orderDate: "", expectedDate: "", receivedDate: "", supplier: "", invoiceNumber: "", price: "" };
  assert.equal(readiness.validateOffsetToolingValues(ready, "add"), "");
  assert.equal(readiness.validateOffsetToolingValues(ready, "continue"), "");
  assert.match(readiness.validateOffsetToolingValues({ ...ready, orderDate: "2026-11-20" }, "continue"), /Dates must be empty/);
  assert.equal(submitPlan(h, ["tooling"], ready), "");
  assert.equal(saveStep(h, "tooling", ready, "draft"), "");
  assert.equal(readiness.evaluateOffsetReadiness(h.api().orders[0]).branches.tooling, "not-continued");
  assert.equal(saveStep(h, "tooling", ready, "continue"), "");
  const reloaded = providerHarness(h.storage).api().orders[0];
  assert.equal(readiness.activeOffsetTooling(reloaded).status, "ready");
  assert.equal(readiness.activeOffsetTooling(reloaded).orderDate, "");
  assert.equal(readiness.evaluateOffsetReadiness(reloaded).branches.tooling, "ready");
  assert.equal(isOffsetQueueCompleted(reloaded, "offset-plate"), true);
});

test("switching existing Offset Tooling to Ready clears its saved dates on continuation", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling"], { ...readyTooling, status: "ordered" }), "");
  const ready = { ...readyTooling, status: "ready", orderDate: "", expectedDate: "", receivedDate: "", supplier: "", invoiceNumber: "", price: "" };
  assert.equal(saveStep(h, "tooling", ready, "continue"), "");
  const order = providerHarness(h.storage).api().orders[0];
  const record = readiness.activeOffsetTooling(order);
  assert.deepEqual([record.orderDate, record.expectedDate, record.receivedDate], ["", "", ""]);
  assert.equal(readiness.evaluateOffsetReadiness(order).branches.tooling, "ready");
});

test("Add Tooling shows Incoming Design Gramatur, hides Priority, and disables dates for Ready", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const h = providerHarness();
  const order = { ...h.api().orders[0], mainData: { ...h.api().orders[0].mainData, grammage: "230 gsm" } };
  const mocks = new Map([["@/context/workflow-provider", { useWorkflowOrders: () => h.api() }]]);
  const { OffsetToolingDraftModal } = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/app/(workspace)/offset/components/offset-tooling-management-modals.tsx"), mocks);
  const normal = renderToStaticMarkup(React.createElement(OffsetToolingDraftModal, { order, mode: "add", onSaveDraft: () => "", onClose() {} }));
  assert.match(normal, /<span>Gramatur<\/span><input[^>]*readOnly[^>]*value="230 gsm"/);
  assert.doesNotMatch(normal, /<span>Priority<\/span>/);
  const ready = { ...readyTooling, status: "ready", orderDate: "", expectedDate: "", receivedDate: "", priority: "", supplier: "", invoiceNumber: "", price: "" };
  const readyHtml = renderToStaticMarkup(React.createElement(OffsetToolingDraftModal, { order, mode: "edit", draftValues: ready, onSaveDraft: () => "", onClose() {} }));
  const inputs = [...readyHtml.matchAll(/<label class="modal-field"><span>(Order Date|Expected Date|Received Date)[^<]*<\/span><input([^>]*)/g)];
  assert.equal(inputs.length, 3);
  for (const input of inputs) assert.match(input[2], /disabled/);
});

test("QC revisions reopen each selected Offset step and return through Printing to QC", () => {
  for (const [target, step] of [["offset-prepress", "prepress"], ["offset-material-request", "material"], ["offset-plate", "tooling"], ["offset-varnish", "varnish"], ["offset-press", "printing"]]) {
    const h = providerHarness();
    assert.equal(submitPlan(h, ["tooling", "varnish"], readyTooling), "");
    for (const name of ["prepress", "material", "tooling", "varnish"]) assert.equal(saveReadyStep(h, name), "");
    let order = h.api().orders[0];
    assert.equal(h.api().completeOffsetPrinting(order.id, "Before revision", order.updatedAt), "");
    order = h.api().orders[0];
    assert.equal(h.api().returnQcRevision(order.id, target, "Please correct", order.updatedAt), "", target);
    order = h.api().orders[0];
    assert.equal(order.stage, target);
    assert.ok(order.qcRevisions[0].previousData);
    assert.equal(isOffsetQueueCompleted(order, "offset-press"), false);
    if (step === "varnish") assert.equal(h.api().saveOffsetVarnish(order.id, { ...readySteps.varnish, remark: "Corrected" }, "continue", offsetVarnishSnapshot(order)), "", target);
    else if (step !== "printing") assert.equal(saveStep(h, step, { ...readySteps[step], remark: "Corrected" }, "continue"), "", target);
    order = h.api().orders[0];
    assert.equal(order.stage, "offset-press", target);
    assert.equal(h.api().completeOffsetPrinting(order.id, "After revision", order.updatedAt), "", target);
    order = h.api().orders[0];
    assert.equal(order.stage, "quality-control", target);
    assert.equal(order.qcRevisions[0].notes, "Please correct");
  }
});

test("QC can reopen multiple Offset branches and keeps Printing blocked until all are continued", () => {
  let h = providerHarness();
  assert.equal(submitPlan(h, ["tooling", "varnish"], readyTooling), "");
  for (const step of ["prepress", "material", "tooling", "varnish"]) assert.equal(saveReadyStep(h, step), "");
  let order = h.api().orders[0];
  assert.equal(h.api().completeOffsetPrinting(order.id, "Before", order.updatedAt), "");
  order = h.api().orders[0];
  assert.equal(h.api().returnQcRevision(order.id, ["offset-plate", "offset-varnish", "offset-press"], "Fix both", order.updatedAt), "");
  order = h.api().orders[0];
  assert.deepEqual(order.qcRevisions.map((item) => item.label), ["Tooling / Plate", "Block / Spot Varnish", "Press / Printing"]);
  assert.equal(readiness.evaluateOffsetReadiness(order).ready, false);
  assert.equal(saveReadyStep(h, "varnish"), "");
  assert.notEqual(h.api().orders[0].stage, "offset-press");
  h = providerHarness(h.storage);
  assert.deepEqual(h.api().orders[0].qcRevisionTargets, ["offset-plate", "offset-varnish", "offset-press"]);
  assert.equal(readiness.evaluateOffsetReadiness(h.api().orders[0]).ready, false);
  assert.equal(saveReadyStep(h, "tooling"), "");
  order = h.api().orders[0];
  assert.equal(order.stage, "offset-press");
  assert.equal(h.api().completeOffsetPrinting(order.id, "After", order.updatedAt), "");
  assert.equal(h.api().orders[0].stage, "quality-control");
  assert.equal(h.api().orders[0].qcRevisions.length, 3);
});

test("Sample Decision revisions reopen Offset branches and pass Printing again before QC", async () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling", "varnish"], readyTooling), "");
  for (const step of ["prepress", "material", "tooling", "varnish"]) assert.equal(saveReadyStep(h, step), "");
  let order = h.api().orders[0];
  assert.equal(h.api().completeOffsetPrinting(order.id, "Before", order.updatedAt), "");
  h.api().advanceOrder(order.id);
  await finishReport(h.api(true, "qc"), h.api().orders[0]);
  assert.equal(await h.api(true, "qc").submitSample(order.id, "2026-11-30"), "");
  order = h.api().orders[0];
  assert.equal(order.stage, "sample-completed");
  assert.equal(h.api().returnSampleRevision(order.id, ["offset-plate", "offset-varnish"], "Fix both", order.updatedAt), "");
  order = h.api().orders[0];
  assert.equal(order.stage, "offset-plate");
  assert.equal(isOffsetQueueCompleted(order, "offset-press"), false);
  assert.equal(saveReadyStep(h, "tooling"), "");
  assert.notEqual(h.api().orders[0].stage, "offset-press");
  assert.equal(saveReadyStep(h, "varnish"), "");
  order = h.api().orders[0];
  assert.equal(order.stage, "offset-press");
  assert.equal(h.api().completeOffsetPrinting(order.id, "After", order.updatedAt), "");
  order = h.api().orders[0];
  assert.equal(order.stage, "quality-control");
  assert.equal(order.qcRevisions[0].source, "sample-decision");
});

test("Offset queues retain the same project and per-menu completions across Printing, QC, completion, and reload", async () => {
  const h = providerHarness();
  const order = () => h.api().orders[0];
  const original = order();
  const membership = (project) => offsetStages.filter((stage) => isInOffsetQueue(project, stage));
  const completed = (project) => offsetStages.filter((stage) => isOffsetQueueCompleted(project, stage));
  assert.deepEqual(membership(original), ["offset-prepress"]);
  assert.equal(submitPlan(h, ["tooling", "varnish"], { ...readyTooling, status: "ordered" }), "");
  assert.deepEqual(membership(order()), offsetStages.slice(0, -1));
  assert.equal(saveReadyStep(h, "varnish", "draft"), "");
  assert.equal(saveReadyStep(h, "tooling", "draft"), "");
  assert.deepEqual(completed(order()), []);
  assert.equal(saveReadyStep(h, "tooling"), "");
  assert.deepEqual(completed(order()), ["offset-plate"]);
  for (const step of ["prepress", "material", "varnish"]) assert.equal(saveReadyStep(h, step), "");
  assert.deepEqual(membership(order()), offsetStages);
  assert.deepEqual(completed(order()), offsetStages.slice(0, -1));
  assert.equal(h.api().completeOffsetPrinting(order().id, "Printed and sent to QC", order().updatedAt), "");
  assert.equal(order().stage, "quality-control");
  assert.deepEqual(completed(order()), offsetStages);
  const downstreamStorage = memoryStorage();
  downstreamStorage.setItem("cots-workflow-orders-v1", h.storage.getItem("cots-workflow-orders-v1"));

  for (const stage of ["fa-report", "sample-completed", "completed"]) {
    if (stage === "sample-completed") {
      await finishReport(h.api(true, "qc"), order());
      assert.equal(order().stage, "fa-report");
      assert.equal(await h.api(true, "qc").submitSample(order().id, "2026-11-28"), "");
    }
    else if (stage === "completed") h.api().completeSampleDecision(order().id, "approve", "Offset User", "");
    else h.api().advanceOrder(order().id);
    assert.equal(order().stage, stage);
    assert.deepEqual(membership(order()), offsetStages);
    assert.deepEqual(completed(order()), offsetStages);
  }
  const terminal = order();
  const reloaded = providerHarness(h.storage).api().orders;
  assert.equal(reloaded.filter((project) => project.id === original.id).length, 1);
  assert.equal(reloaded[0].no, original.no);
  assert.deepEqual(reloaded[0].mainData, original.mainData);
  assert.deepEqual(reloaded[0].offsetPreparationRecords, terminal.offsetPreparationRecords);
  assert.deepEqual(reloaded[0].processHistory, JSON.parse(JSON.stringify(terminal.processHistory)));
  assert.deepEqual(membership(reloaded[0]), offsetStages);
  assert.deepEqual(completed(reloaded[0]), offsetStages);

  assert.match(h.api().cancelIncomingProject(order().id, "Already closed"), /already been closed/);
  const downstream = providerHarness(downstreamStorage);
  const before = downstream.api().orders[0];
  assert.equal(downstream.api().cancelIncomingProject(before.id, "Retain completed records"), "");
  const cancelled = providerHarness(downstreamStorage).api().orders[0];
  assert.equal(cancelled.workflow.currentStatus, "cancelled");
  assert.deepEqual(membership(cancelled), offsetStages);
  assert.deepEqual(completed(cancelled), []);
  assert.deepEqual(cancelled.offsetPreparationProgress, before.offsetPreparationProgress);
  assert.deepEqual(cancelled.offsetVarnish, before.offsetVarnish);
  assert.deepEqual(cancelled.processHistory.slice(0, -1), before.processHistory);
});

test("Offset queue admission avoids unselected branches and legacy completion requires recorded proof", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, []), "");
  for (const step of ["prepress", "material"]) assert.equal(saveReadyStep(h, step), "");
  const printed = h.api().orders[0];
  assert.equal(isInOffsetQueue(printed, "offset-plate"), false);
  assert.equal(isInOffsetQueue(printed, "offset-varnish"), false);

  const date = "2026-11-26T03:00:00.000Z";
  const event = (process, extra = {}) => ({ process, date, user: "Offset User", status: "updated", remark: "", ...extra });
  const legacy = {
    ...printed, stage: "quality-control", offsetPreparationPlan: undefined, offsetPreparationProgress: undefined,
    offsetPreparationRecords: undefined, offsetPrepress: undefined, materialRequests: [],
    processHistory: [event("Prepress / Pra-Cetak"), event("Offset Material Request"), event("QC Checking")],
  };
  assert.deepEqual(offsetStages.filter((stage) => isInOffsetQueue(legacy, stage)), offsetStages.slice(0, 2));
  assert.deepEqual(offsetStages.filter((stage) => isOffsetQueueCompleted(legacy, stage)), []);
  const entries = [event("Press / Cetak"), event("QC Checking")];
  assert.equal(isInOffsetQueue({ ...legacy, processHistory: entries }, "offset-press"), true);
  assert.equal(isOffsetQueueCompleted({ ...legacy, processHistory: entries }, "offset-press"), false);
  const handoff = event("handoff_details_updated");
  assert.equal(isOffsetQueueCompleted({ ...legacy, processHistory: [entries[0], handoff, entries[1]] }, "offset-press"), true);
  assert.equal(isOffsetQueueCompleted({ ...legacy, processHistory: [entries[0], { ...handoff, stage: "offset-varnish" }, entries[1]] }, "offset-press"), false);
});

test("Offset cancellation keeps only owned queues before preparation, during preparation, and at Printing", () => {
  for (const timing of ["incoming", "partial", "printing"]) {
    const h = providerHarness();
    if (timing !== "incoming") {
      assert.equal(submitPlan(h, ["varnish"]), "");
      assert.equal(saveReadyStep(h, "prepress"), "");
    }
    if (timing === "printing") {
      assert.equal(saveReadyStep(h, "material"), "");
      assert.equal(saveReadyStep(h, "varnish"), "");
    }
    const before = h.api().orders[0];
    const owned = offsetStages.filter((stage) => isInOffsetQueue(before, stage));
    assert.equal(h.api().cancelIncomingProject(before.id, timing), "");
    const after = providerHarness(h.storage).api().orders[0];
    assert.deepEqual(offsetStages.filter((stage) => isInOffsetQueue(after, stage)), owned);
    assert.equal(isInOffsetQueue(after, "offset-plate"), false);
    assert.deepEqual(offsetStages.filter((stage) => isOffsetQueueCompleted(after, stage)), []);
    assert.deepEqual(after.offsetPreparationProgress, before.offsetPreparationProgress);
    assert.match(h.api().saveOffsetVarnish(before.id, readySteps.varnish, "draft", offsetVarnishSnapshot(before)), /cancelled/i);
    assert.equal(after.processHistory.at(-1).remark, timing);
  }
});

test("Global cancellation is atomic across project IDs and preserves existing Converting queues and records", () => {
  const { hasCancelledConvertingQueueEntry } = loadTypeScript(path.resolve(__dirname, "../src/lib/workflow/shared/requirement-queue.ts"));
  const key = "cots-workflow-orders-v1";
  const base = providerHarness().api().orders[0];
  const project = {
    ...base, id: "converting-parent", stage: "sample-progress",
    workflow: { ...base.workflow, preparationType: "converting", convertingRoute: "by_production", preparationOrders: ["tooling"], materialRequested: true },
    materialRequests: [{ id: "mi", status: "released", remark: "Historical MI" }],
  };
  const child = { ...project, id: "legacy-rubber", sourceProjectId: project.id, requirementBranch: "rubber", stage: "rubber-order-setting", materialRequests: [] };
  const unrelated = { ...project, id: "unrelated-same-sample" };
  const storage = memoryStorage();
  storage.setItem(key, JSON.stringify([project, child, unrelated]));
  const h = providerHarness(storage);
  const original = storage.getItem(key);
  assert.match(h.api().cancelIncomingProject(project.no, "Sample number is not an ID"), /not be found/);
  storage.failWrites = true;
  assert.match(h.api().cancelIncomingProject(project.id, "Quota failure"), /could not be saved/);
  assert.equal(storage.getItem(key), original);
  assert.ok(h.api().orders.every((order) => order.workflow.currentStatus !== "cancelled"));
  storage.failWrites = false;
  const changedChild = { ...child, status: "Changed elsewhere", updatedAt: "2026-11-29T10:00:00.000Z" };
  storage.setItem(key, JSON.stringify([project, changedChild, unrelated]));
  const changed = storage.getItem(key);
  assert.match(h.api().cancelIncomingProject(project.id, "Stale cancellation"), /changed in another tab/);
  assert.equal(storage.getItem(key), changed);

  const fresh = providerHarness(storage);
  assert.equal(fresh.api().cancelIncomingProject(project.id, "Customer cancellation"), "");
  const [cancelled, cancelledChild, other] = providerHarness(storage).api().orders;
  assert.equal(cancelled.workflow.currentStatus, "cancelled");
  assert.equal(cancelledChild.workflow.currentStatus, "cancelled");
  assert.notEqual(other.workflow.currentStatus, "cancelled");
  assert.deepEqual(cancelled.materialRequests, project.materialRequests);
  const event = cancelled.processHistory.at(-1);
  assert.equal(event.remark, "Customer cancellation");
  assert.equal(event.date, cancelledChild.processHistory.at(-1).date);
  for (const stage of ["tooling-progress", "material-request", "sample-progress"]) {
    assert.equal(hasCancelledConvertingQueueEntry(cancelled, stage), true);
  }
  assert.equal(hasCancelledConvertingQueueEntry(cancelled, "rubber-order-setting"), false);
  assert.equal(hasCancelledConvertingQueueEntry(cancelledChild, "rubber-order-setting"), true);
  assert.equal(hasCancelledConvertingQueueEntry(cancelledChild, "tooling-progress"), false);
});

test("Offset status filters exclude cancelled projects from Completed and retain historical Details", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { OrderTable } = loadTypeScript(path.resolve(__dirname, "../src/components/shared/workflow/tables/order-table.tsx"));
  const { ProjectHistoryModal } = loadTypeScript(path.resolve(__dirname, "../src/components/shared/workflow/modals/project-history-modal.tsx"));
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling", "varnish"], readyTooling), "");
  for (const step of ["prepress", "material", "tooling", "varnish"]) assert.equal(saveReadyStep(h, step), "");
  const printing = h.api().orders[0];
  assert.equal(h.api().completeOffsetPrinting(printing.id, "Printed and sent to QC", printing.updatedAt), "");
  const completed = h.api().orders[0];
  const draft = { ...printing, id: "legacy-draft", no: "2611002", offsetPreparationProgress: undefined,
    offsetVarnish: { ...printing.offsetVarnish, completion: undefined },
    offsetPreparationRecords: printing.offsetPreparationRecords.map((record) => ({ ...record, projectId: "legacy-draft" })),
    offsetPreparationPlan: { ...printing.offsetPreparationPlan, projectId: "legacy-draft" },
  };
  const cancelled = {
    ...completed, id: "cancelled-project", no: "2611003",
    offsetPreparationPlan: { ...completed.offsetPreparationPlan, projectId: "cancelled-project" },
    offsetPreparationRecords: completed.offsetPreparationRecords.map((record) => ({ ...record, projectId: "cancelled-project" })),
    workflow: { ...completed.workflow, currentStatus: "cancelled" },
  };
  const states = [];
  let cursor = 0;
  const mocks = new Map([
    ["@/context/workflow-provider", { useWorkflowOrders: () => ({ orders: [completed, draft, cancelled] }) }],
    ["react", {
      ...require("react"), useMemo: (factory) => factory(), useCallback: (callback) => callback, useEffect: () => {},
      useState(initial) {
        const index = cursor++;
        if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
        return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
      },
    }],
  ]);
  const { WorkflowStageView } = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/components/shared/workflow/views/workflow-stage-view.tsx"), mocks);
  function find(node, component) {
    if (!node) return undefined;
    if (Array.isArray(node)) return node.map((child) => find(child, component)).find(Boolean);
    return node.type?.name === component ? node.props : find(node.props?.children, component);
  }
  for (const stage of offsetStages) {
    states.length = 0;
    const tooling = stage === "offset-plate";
    const render = () => {
      cursor = 0;
      return WorkflowStageView({
        stage, convertingTableFilter: tooling ? "offset-tooling" : undefined,
        queueTableFilters: tooling ? undefined : {
          searchPlaceholder: "Search", matchesSearch: () => true, filters: [offsetQueueStatusFilter(stage)],
        },
      });
    };
    const all = render();
    const cards = find(all, "RecordFilterCards");
    const changeStatus = tooling ? cards.onChange : (value) => find(render(), "QueueTableFilters").onValueChange("status", value);
    assert.deepEqual(find(all, "OrderTable").orders, [completed, draft, cancelled]);
    if (tooling) {
      assert.equal(cards.totalCount, 3);
      assert.equal(cards.countForValue("completed"), 1);
      assert.equal(cards.countForValue("received"), 2);
      cards.onChange("received");
      assert.deepEqual(find(render(), "OrderTable").orders, [completed, draft]);
    } else assert.equal(cards, undefined);
    changeStatus("cancelled");
    assert.deepEqual(find(render(), "OrderTable").orders, [cancelled]);
    changeStatus("completed");
    const filtered = render();
    if (tooling) assert.equal(find(filtered, "RecordFilterCards").selectedValue, "completed");
    else assert.equal(find(filtered, "QueueTableFilters").values.status, "completed");
    const table = find(filtered, "OrderTable");
    assert.deepEqual(table.orders, [completed]);
    table.onViewOrder(completed);
    const details = find(render(), "ProjectHistoryModal");
    assert.equal(details.order, completed);
    if (stage === "offset-press" || stage === "offset-material-request") {
      const html = renderToStaticMarkup(React.createElement(ProjectHistoryModal, details));
      assert.match(html, stage === "offset-press" ? /Press \/ Printing - Latest Input/ : /Material Request \/ MI Details - Latest Input/);
    }

    const html = renderToStaticMarkup(React.createElement(OrderTable, table));
    if (stage !== "offset-press") {
      assert.match(html, /<button[^>]+aria-label="Edit 2611001"(?![^>]*disabled)[^>]*>/);
      assert.match(html, /class="offset-preparation-status-complete">(?:Received|Released|Proof: Ready)/);
      if (stage === "offset-prepress") {
        assert.equal(typeof details.onEditProject, "function");
        assert.equal(details.onEditPreparation, undefined);
      } else {
        assert.equal(typeof details.onEditPreparation, "function");
      }
      assert.doesNotMatch(renderToStaticMarkup(React.createElement(OrderTable, { ...table, orders: [draft] })), /offset-preparation-status-complete/);
    }
    else assert.match(html, /<button[^>]+aria-label="Edit 2611001"(?![^>]*disabled)[^>]*>/);
    assert.match(html, /<button[^>]+aria-label="View details and history for 2611001"(?![^>]*disabled)[^>]*>/);
  }
});

test("Varnish and Printing Edit open the correct editor and unavailable records explain the lock", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, ["varnish"]), "");
  const varnish = h.api().orders[0];
  const react = { ...require("react"), useState: (initial) => [typeof initial === "function" ? initial() : initial, () => {}] };
  const mocks = new Map([["react", react]]);
  const { OffsetStageView } = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/app/(workspace)/offset/components/offset-stage-view.tsx"), mocks);
  const view = (stage, order) => {
    const root = OffsetStageView({ stage, title: "Printing", nextLabel: "QC" });
    const shell = Array.isArray(root.props.children) ? root.props.children[0] : root.props.children;
    return shell.props.renderEditModal({ order, onClose() {} });
  };
  assert.equal(view("offset-varnish", varnish).type.name, "OffsetVarnishModal");
  assert.equal(saveReadyStep(h, "varnish"), "");
  assert.equal(view("offset-varnish", h.api().orders[0]).type.name, "OffsetCompletedPreparationDialog");
  for (const step of ["prepress", "material"]) assert.equal(saveReadyStep(h, step), "");
  const printing = h.api().orders[0];
  assert.equal(view("offset-press", printing).type.name, "OffsetStageModal");
  assert.equal(h.api().completeOffsetPrinting(printing.id, "", printing.updatedAt), "");
  assert.equal(view("offset-press", h.api().orders[0]).type.name, "OffsetPreparationLockedDialog");
});

test("Intern tooling combines project queues and filters by PIC, process and saved status", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling"], readyTooling), "");
  const offset = { ...h.api().orders[0], pic: "Offset PIC" };
  const converting = { ...structuredClone(offset), id: "converting-tooling", no: "CON-001", pic: "Design PIC", stage: "tooling-progress",
    toolingOrders: [{ sequence: 1, requirementType: "Tooling", requestedBy: "Converting PIC", status: "ordered", orderDate: null, expectedDate: null, arrivalDate: null, supplier: "", invoiceNumber: "", price: "", remark: "" }],
    workflow: { ...offset.workflow, preparationType: "converting", convertingRoute: "by_production", preparationOrders: ["tooling"], toolingForwarded: false, toolingReady: false, currentStatus: "in_progress" },
  };
  const unrelated = { ...converting, id: "no-tooling", toolingOrders: [], stage: "order", workflow: { ...converting.workflow, preparationOrders: [] } };
  const combined = loadTypeScript(path.resolve(__dirname, "../src/lib/workflow/workspace/converting/intern-tooling.ts"));
  const exported = combined.internToolingExport([offset, converting, unrelated]);
  assert.deepEqual(exported.rows.map((row) => row.values["Process Type"]), ["Converting", "Offset"]);
  assert.equal(exported.rows.find((row) => row.values["Process Type"] === "Offset").values["Sample Number"], offset.no);
  const counts = loadTypeScript(path.resolve(__dirname, "../src/lib/workflow/shared/sidebar-project-counts.ts"));
  const designerCounts = counts.sidebarProjectCounts([offset, converting, unrelated], false);
  const internCounts = counts.sidebarProjectCounts([offset, converting, unrelated], true);
  assert.equal(designerCounts["/converting/tooling-progress"], 1);
  assert.equal(designerCounts["/offset/plate"], 1);
  assert.equal(internCounts["/converting/tooling-progress"], 2);
  assert.equal(internCounts["/orders"], 3);
  const closed = { ...unrelated, id: "closed", stage: "completed", workflow: { ...unrelated.workflow, currentStatus: "completed" } };
  assert.equal(counts.sidebarProjectCounts([offset, converting, unrelated, closed], true)["/orders"], 3);
  const changed = { ...converting, stage: "quality-control" };
  assert.equal(counts.sidebarProjectCounts([changed], true)["/quality-control"], 1);
  assert.equal(counts.sidebarProjectCounts([{ ...changed, stage: "fa-report" }], true)["/quality-control"], 0);
  const queue = combined.internToolingQueue([offset, converting, unrelated]);
  assert.deepEqual(queue.map((order) => order.id), [offset.id, converting.id]);
  assert.deepEqual(combined.filterInternTooling(queue, "", "", "offset", "").map((order) => order.id), [offset.id]);
  assert.deepEqual(combined.filterInternTooling(queue, "", "Converting PIC", "converting", "ordered").map((order) => order.id), [converting.id]);
  assert.deepEqual(combined.filterInternTooling(queue, "CON-001", "", "", "").map((order) => order.id), [converting.id]);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { OrderTable } = loadTypeScript(path.resolve(__dirname, "../src/components/shared/workflow/tables/order-table.tsx"));
  const html = renderToStaticMarkup(React.createElement(OrderTable, { orders: queue, queueLayout: true, combinedTooling: true, statusPresentation: "combined-tooling", personForOrder: combined.internToolingPic, onEditOrder() {}, onViewOrder() {} }));
  assert.match(html, /Process Type/);
  assert.ok(html.includes(">Converting</td>"));
  assert.ok(html.includes(">Offset</td>"));
  assert.match(html, /Converting PIC/);
  assert.match(html, /Offset PIC/);
});

test("Intern sidebar shows direct workspace links without process groups", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const mocks = new Map([
    ["next/navigation", { usePathname: () => "/converting/tooling-progress" }],
    ["next/link", { __esModule: true, default: ({ href, children, ...props }) => React.createElement("a", { href, ...props }, children) }],
    ["@/context/auth-provider", { useAuth: () => ({ user: { role: "Intern" } }) }],
    ["@/context/workflow-provider", { useWorkflowOrders: () => ({ orders: [] }) }],
  ]);
  const { Sidebar } = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/components/layout/sidebar.tsx"), mocks);
  const html = renderToStaticMarkup(React.createElement(Sidebar, { open: false, visible: true, onClose() {} }));
  for (const label of ["Dashboard", "Order Tooling", "Order Rubber", "History &amp; Archive"]) assert.ok(html.includes(label), label);
  assert.match(html, /aria-label="0 projects"/);
  const dashboard = html.match(/<a[^>]+href="\/dashboard"[\s\S]*?<\/a>/)?.[0] ?? "";
  const archive = html.match(/<a[^>]+href="\/history-archive"[\s\S]*?<\/a>/)?.[0] ?? "";
  assert.doesNotMatch(dashboard + archive, /aria-label="0 projects"/);
  assert.doesNotMatch(html, /nav-flow|>Converting<|>Offset</);
  assert.ok(!html.includes("Tooling / Plate"));
});

test("Prepress Details edits the project and shows the saved data and history on return", () => {
  const h = providerHarness();
  let editing = false;
  const mocks = new Map([["react", {
    ...require("react"),
    useEffect: () => {},
    useId: () => "prepress-project",
    useState: () => [editing, (value) => { editing = value; }],
  }]]);
  const { ProjectHistoryModal } = loadTypeScriptWithMocks(
    path.resolve(__dirname, "../src/components/shared/workflow/modals/project-history-modal.tsx"), mocks,
  );
  const order = () => h.api().orders[0];
  const projectId = order().id;
  const render = () => ProjectHistoryModal({
    order: order(), offsetDetails: true, onClose() {},
    onEditProject: (values) => h.api().editProject(projectId, values, "offset-prepress"),
  });
  function findEdit(node) {
    if (Array.isArray(node)) return node.map(findEdit).find(Boolean);
    if (node?.props?.children === "Edit") return node.props;
    return node?.props ? findEdit(node.props.children) : undefined;
  }
  findEdit(render()).onClick();
  const form = render();
  assert.equal(form.type.name, "AddProjectModal");
  assert.equal(form.props.order.id, projectId);
  assert.equal(form.props.onSubmit({
    preparationType: "offset",
    mainData: { ...order().mainData, component: "Updated Prepress Project" },
    pic: order().pic,
    projectDate: "",
    deadline: "",
  }), "");
  form.props.onClose();

  assert.equal(editing, false);
  const { ProjectHistoryModal: LiveDetails } = loadTypeScript(
    path.resolve(__dirname, "../src/components/shared/workflow/modals/project-history-modal.tsx"),
  );
  const html = require("react-dom/server").renderToStaticMarkup(
    require("react").createElement(LiveDetails, { order: order(), offsetDetails: true, onClose() {} }),
  );
  assert.match(html, /Updated Prepress Project/);
  assert.match(html, /Project data edited from Offset Prepress details/);
  assert.equal(order().stage, "offset-prepress");
  assert.equal(order().offsetPrepress, form.props.order.offsetPrepress);
  const saved = providerHarness(h.storage).api().orders[0];
  assert.equal(saved.mainData.component, "Updated Prepress Project");
  assert.equal(saved.processHistory.at(-1).process, "project_updated");
});

test("Preparation confirmation dialogs recover an already-open native dialog and safely replay their effects", () => {
  for (const [file, exportName] of [
    ["offset-continue-confirmation.tsx", "PreparationSaveDialog"],
    ["offset-tooling-management-modals.tsx", "OffsetToolingErrorDialog"],
  ]) {
    let effect;
    let dismissed = 0;
    let opens = 0;
    const element = {
      open: true,
      close() { this.open = false; },
      showModal() {
        if (this.open) throw new Error("InvalidStateError: dialog is already open");
        this.open = true;
        opens++;
      },
    };
    const mocks = new Map([["react", {
      ...require("react"), useId: () => "dialog", useRef: () => ({ current: element }),
      useState: (value) => [value, () => {}], useEffect: (callback) => { effect = callback; },
    }], ["@/context/workflow-provider", { useWorkflowOrders: () => ({}) }]]);
    const Component = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/app/(workspace)/offset/components", file), mocks)[exportName];
    const props = { message: "Confirm", onCancel: () => { dismissed++; }, onClose: () => { dismissed++; } };
    const node = Component(props);
    if (typeof node.type === "function") node.type(node.props);
    const cleanup = effect();
    assert.equal(element.open, true);
    cleanup();
    assert.equal(element.open, false);
    const replayCleanup = effect();
    assert.equal(element.open, true);
    replayCleanup();
    assert.equal(element.open, false);
    assert.equal(opens, 2);
    assert.equal(dismissed, 0);
  }
});

test("Offset Continue confirmation defers saves, and Cancel keeps all five editors open", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling", "varnish"], { ...readyTooling, status: "ordered" }), "");
  for (const step of ["prepress", "material", "tooling", "varnish"]) assert.equal(saveReadyStep(h, step, "draft"), "");
  const states = [];
  let cursor = 0;
  let closed = 0;
  const react = {
    ...require("react"),
    useId: () => "test-dialog",
    useEffect: () => {},
    useRef: () => ({ current: { open: true, close() { this.open = false; } } }),
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
    },
  };
  const mocks = new Map([["react", react], ["@/context/workflow-provider", { useWorkflowOrders: () => h.api() }]]);
  function find(node, predicate) {
    if (!node) return undefined;
    if (Array.isArray(node)) return node.map((child) => find(child, predicate)).find(Boolean);
    return predicate(node) ? node : find(node.props?.children, predicate);
  }
  const current = () => h.api().orders[0];
  const cases = [
    ["offset-prepress-modal.tsx", "OffsetPrepressModal"],
    ["offset-material-request-modal.tsx", "OffsetMaterialRequestModal"],
    ["offset-tooling-management-modals.tsx", "OffsetToolingEditModal"],
    ["offset-varnish-modal.tsx", "OffsetVarnishModal"],
    ["offset-stage-modal.tsx", "OffsetStageModal"],
  ];
  for (const [file, name] of cases) {
    const before = current();
    const previouslyClosed = closed;
    const { [name]: Modal } = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/app/(workspace)/offset/components", file), mocks);
    states.length = 0;
    const render = () => { cursor = 0; return Modal({ order: before, onClose: () => { closed++; } }); };
    const submit = () => find(render(), (node) => node.type === "form").props.onSubmit({
      preventDefault() {}, nativeEvent: { submitter: { getAttribute: () => "continue" } },
    });
    if (name === "OffsetStageModal") {
      const walk = (node) => !node ? [] : Array.isArray(node) ? node.flatMap(walk) : [node, ...walk(node.props?.children)];
      for (let index = 0; index < 4; index++) {
        const selects = walk(render()).filter((node) => node.type === "select");
        selects[index].props.onChange({ target: { value: "Done" } });
      }
    }
    const tooling = name === "OffsetToolingEditModal";
    const confirmation = () => find(render(), (node) => node.type?.name === (tooling ? "ToolingContinueDialog" : "OffsetContinueConfirmation"));
    const dialog = () => { const element = confirmation(); return element.type(element.props); };
    if (tooling) {
      const status = () => find(render(), (node) => node.type?.name === "ToolingStatusField");
      status().props.onChange("ordered");
      submit();
      assert.ok(find(dialog(), (node) => node.props?.children === "Please complete all required tooling information before continuing."));
      find(dialog(), (node) => node.props?.children === "OK").props.onClick();
      assert.equal(confirmation(), undefined);
      assert.equal(status().props.value, "ordered");
      assert.equal(current(), before);
      assert.equal(closed, previouslyClosed);
      status().props.onChange("received");
    }
    submit();
    assert.equal(current(), before);
    const alert = dialog();
    assert.equal(alert.props.role, "alertdialog");
    assert.ok(find(alert, (node) => node.props?.children === (tooling ? "Have you completed all tooling information correctly?" : "Are you sure you want to save and continue? Once submitted, this record will be locked and can no longer be edited.")));
    find(alert, (node) => node.props?.children === "Cancel").props.onClick();
    assert.equal(confirmation(), undefined);
    assert.equal(current(), before);
    assert.equal(closed, previouslyClosed);
    submit();
    if (name !== "OffsetStageModal") {
      h.storage.failWrites = true;
      find(dialog(), (node) => node.props?.children === (tooling ? "Continue" : "Confirm")).props.onClick();
      assert.match(find(dialog(), (node) => node.props?.role === "alert").props.children, /could not be saved/i);
      if (tooling) assert.equal(find(render(), (node) => node.props?.placeholder === "Enter invoice number").props.value, readyTooling.invoiceNumber);
      assert.equal(current(), before);
      assert.equal(closed, previouslyClosed);
      h.storage.failWrites = false;
    }
    find(dialog(), (node) => node.props?.children === (tooling ? "Continue" : "Confirm")).props.onClick();
    assert.ok(current().processHistory.length > before.processHistory.length);
    assert.equal(closed, previouslyClosed + 1);
  }
  assert.equal(current().stage, "quality-control");
});

test("Prepress remains locked after reload while Update Preparation is still available", () => {
  const h = providerHarness();
  assert.equal(saveReadyStep(h, "prepress"), "");
  const reloaded = providerHarness(h.storage);
  const order = reloaded.api().orders[0];
  assert.equal(order.stage, "offset-prepress");
  assert.equal(readiness.canEditOffsetPreparation(order, "prepress"), false);
  assert.equal(readiness.canChangeOffsetPreparationPlan(order), true);
  reloaded.api().advanceOrder(order.id, { description: "Bypass plan" });
  reloaded.api().updateOrder(order.id, { material: "Changed material", offsetPreparationProgress: {} });
  const afterEdit = reloaded.api().orders[0];
  assert.equal(afterEdit.stage, "offset-prepress");
  assert.equal(afterEdit.mainData.boardQua, order.mainData.boardQua);
  assert.equal(readiness.canEditOffsetPreparation(afterEdit, "prepress"), false);
  assert.equal(submitPlan(reloaded, []), "");
  assert.deepEqual(reloaded.api().orders[0].offsetPreparationProgress.prepress, order.offsetPreparationProgress.prepress);
  assert.equal(saveReadyStep(reloaded, "material"), "");
  assert.equal(reloaded.api().orders[0].stage, "offset-press");
});

test("Printing statuses start Waiting, persist drafts, and gate QC until all are Done", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, []), "");
  for (const step of ["prepress", "material"]) assert.equal(saveReadyStep(h, step), "");
  let order = h.api().orders[0];
  const waiting = { printing: "Waiting", glue: "Waiting", finishing: "Waiting", diecut: "Waiting" };
  assert.deepEqual(order.offsetPrinting.statuses, waiting);
  for (const key of Object.keys(waiting)) {
    const incomplete = { printing: "Done", glue: "Done", finishing: "Done", diecut: "Done", [key]: "Waiting" };
    assert.match(h.api().completeOffsetPrintingRaw(order.id, "", order.updatedAt, incomplete), /must all be Done/);
    assert.equal(h.api().orders[0].stage, "offset-press");
  }
  const draft = { ...waiting, printing: "Done", glue: "Done" };
  assert.equal(h.api().saveOffsetPrinting(order.id, "Working", order.updatedAt, draft), "");
  order = providerHarness(h.storage).api().orders[0];
  assert.deepEqual(order.offsetPrinting.statuses, draft);
  assert.equal(order.offsetPrinting.notes, "Working");
  const done = { printing: "Done", glue: "Done", finishing: "Done", diecut: "Done" };
  assert.equal(h.api().completeOffsetPrintingRaw(order.id, "Finished", order.updatedAt, done), "");
  order = h.api().orders[0];
  assert.equal(order.stage, "quality-control");
  assert.deepEqual(order.offsetPrinting.statuses, done);
  assert.equal(h.api().returnQcRevision(order.id, ["offset-press"], "Revise", order.updatedAt), "");
  order = h.api().orders[0];
  assert.deepEqual(order.qcRevisions.at(-1).previousData.statuses, done);
  assert.deepEqual(order.offsetPrinting.statuses, waiting);
});

test("Printing handoff is atomic and rejects stale, generic, and repeated submissions", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, []), "");
  for (const step of ["prepress", "material"]) assert.equal(saveReadyStep(h, step), "");
  const api = h.api();
  const order = api.orders[0];
  api.advanceOrder(order.id, { description: "Bypass" });
  api.moveOrderToStage(order.id, "quality-control");
  assert.equal(h.api().orders[0], order);
  assert.match(api.completeOffsetPrinting(order.id, "", "stale"), /changed/);
  assert.match(api.completeOffsetPrinting(order.id, 42, order.updatedAt), /valid Process Notes/);
  h.storage.failWrites = true;
  assert.match(api.completeOffsetPrinting(order.id, "Note", order.updatedAt), /could not be saved/);
  assert.equal(h.api().orders[0], order);
  assert.equal(readiness.canEditOffsetPrinting(order), true);
  h.storage.failWrites = false;
  assert.equal(api.completeOffsetPrinting(order.id, "Note", order.updatedAt), "");
  assert.match(api.completeOffsetPrinting(order.id, "Note", order.updatedAt), /cannot be edited/);
  const reloaded = providerHarness(h.storage);
  const saved = reloaded.api().orders[0];
  assert.equal(saved.stage, "quality-control");
  assert.equal(saved.processHistory.filter((entry) => entry.stage === "offset-press" && entry.process === "handoff_details_updated").length, 1);
  assert.equal(readiness.canEditOffsetPrinting(saved), false);
  assert.match(reloaded.api().completeOffsetPrinting(order.id, "Note", saved.updatedAt), /cannot be edited/);
});

const designSpk = {
  customer: "Existing customer", productName: "Offset readiness", fgQuantity: "100", paperType: "Ivory",
  grammage: "310", planoSize: "65 x 100 cm", up: "2", waste: "0", planoSheets: "50", colors: "4C",
  machine: "CD102", finishing: "Varnish", deadline: "2026-12-02", remark: "SPK", status: "design_offset",
};

test("Direct Offset transitions cannot bypass readiness, create an unselected queue, or relabel an active project", () => {
  const h = providerHarness();
  const key = "cots-workflow-orders-v1";
  assert.equal(submitPlan(h, []), "");
  const api = h.api();
  const order = api.orders[0];
  const stored = h.storage.getItem(key);
  assert.equal(readiness.evaluateOffsetReadiness(order).branches.material, "invalid-data");
  for (const stage of ["offset-design", "offset-prepress", "offset-plate", "offset-varnish", "offset-press",
    "sample-progress", "quality-control", "fa-report", "submit-sample", "sample-completed", "completed"]) {
    api.moveOrderToStage(order.id, stage, { description: "Bypass" });
  }
  api.advanceOrder(order.id, { description: "Bypass" });
  api.saveOffsetSpk(order.id, designSpk, true);
  api.saveOffsetSpk(order.id, designSpk, false);
  api.createOffsetTooling(order.id, readyTooling);
  assert.match(api.saveOffsetVarnish(order.id, { status: "received", remark: "" }, "continue", offsetVarnishSnapshot(order)), /submitted Varnish/);
  assert.match(api.completeOffsetPrinting(order.id, "", order.updatedAt), /cannot be edited/);
  assert.match(api.editProject(order.id, { preparationType: "converting" }), /preparation type cannot be changed/);
  assert.equal(h.api().orders[0], order);
  assert.equal(h.storage.getItem(key), stored);
  for (const stage of ["offset-plate", "offset-varnish"]) {
    assert.equal(isInOffsetQueue({ ...order, stage }, stage), false);
  }

  const legacyPress = { ...order, stage: "offset-press", offsetPreparationPlan: undefined, offsetPreparationRecords: [] };
  h.storage.setItem(key, JSON.stringify([legacyPress]));
  const legacy = providerHarness(h.storage);
  const existing = legacy.api().orders[0];
  const legacyStored = h.storage.getItem(key);
  assert.equal(existing.stage, "offset-press");
  assert.equal(readiness.canEditOffsetPrinting(existing), false);
  assert.match(legacy.api().completeOffsetPrinting(existing.id, "", existing.updatedAt), /valid completion/);
  assert.equal(h.storage.getItem(key), legacyStored);

  h.storage.setItem(key, JSON.stringify([{ ...order, stage: "quality-control",
    workflow: { ...order.workflow, preparationType: "converting" } }]));
  const converting = providerHarness(h.storage);
  const other = converting.api().orders[0];
  converting.api().moveOrderToStage(other.id, "offset-design");
  assert.equal(converting.api().orders[0], other);
  converting.api().updateOrder(other.id, { stage: "offset-plate", workflow: order.workflow });
  assert.equal(converting.api().orders[0].stage, other.stage);
  assert.equal(converting.api().orders[0].workflow.preparationType, "converting");
  assert.match(converting.api().editProject(other.id, { preparationType: "offset" }), /preparation type cannot be changed/);
});

test("Legacy Offset Design SPK can enter Prepress only through a valid design submission", () => {
  const storage = memoryStorage();
  const key = "cots-workflow-orders-v1";
  const original = providerHarness().api().orders[0];
  storage.setItem(key, JSON.stringify([{ ...original, stage: "offset-design" }]));
  const h = providerHarness(storage);
  const starting = h.api().orders[0];
  h.api().advanceOrder(starting.id);
  h.api().moveOrderToStage(starting.id, "offset-prepress");
  h.api().saveOffsetSpk(starting.id, { ...designSpk, machine: "" }, true);
  assert.equal(h.api().orders[0], starting);
  h.api().saveOffsetSpk(starting.id, designSpk, true);
  const prepress = h.api().orders[0];
  assert.equal(prepress.stage, "offset-prepress");
  assert.equal(prepress.offsetSpks.length, 1);
  h.api().saveOffsetSpk(starting.id, designSpk, true);
  assert.equal(h.api().orders[0], prepress);
});

test("All 38 preparation completion orders route once and require Printing completion before QC", () => {
  function permutations(steps) {
    if (!steps.length) return [[]];
    return steps.flatMap((step) => permutations(steps.filter((item) => item !== step)).map((rest) => [step, ...rest]));
  }
  let tested = 0;
  for (const optional of [[], ["tooling"], ["varnish"], ["tooling", "varnish"]]) {
    for (const sequence of permutations(["prepress", "material", ...optional])) {
      const h = providerHarness();
      const order = () => h.api().orders[0];
      const initial = order();
      assert.equal(submitPlan(h, optional, optional.includes("tooling") ? readyTooling : undefined), "");
      for (const step of sequence) {
        assert.equal(order().stage, "offset-material-request", sequence.join(" → "));
        h.api().moveOrderToStage(order().id, "quality-control");
        assert.equal(saveReadyStep(h, step), "");
      }
      const printing = order();
      assert.equal(printing.stage, "offset-press");
      assert.equal(printingEvents(printing).length, 1);
      for (const [branch, stage] of [["tooling", "offset-plate"], ["varnish", "offset-varnish"]]) {
        assert.equal(isInOffsetQueue(printing, stage), optional.includes(branch));
      }
      h.api().advanceOrder(printing.id);
      h.api().moveOrderToStage(printing.id, "quality-control");
      assert.equal(order(), printing);
      assert.equal(h.api().completeOffsetPrinting(printing.id, "", printing.updatedAt), "");
      const after = providerHarness(h.storage).api().orders[0];
      assert.equal(after.stage, "quality-control");
      assert.equal(after.id, initial.id);
      assert.equal(after.no, initial.no);
      assert.equal(printingEvents(after).length, 1);
      assert.equal(isOffsetQueueCompleted(after, "offset-press"), true);
      tested++;
    }
  }
  assert.equal(tested, 38);
});

test("Offset partial drafts persist while direct Continue and malformed draft calls are rejected", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling", "varnish"], { ...readyTooling, status: "ordered" }), "");
  const cases = [
    ["prepress", { ...readyPrepress, proofColor: "", ink: "Waiting", idPlate: "", plateType: "", fgQuantity: "" }, { fgQuantity: "-1" }, /Remark is required.*Ready/],
    ["material", { ...readyMaterial, requestDate: "", quantity: "", unit: "" }, { quantity: "ten" }, /Request Date and Request Quantity are required/],
    ["tooling", { ...readyTooling, receivedDate: "", supplier: "", invoiceNumber: "", price: "" }, { price: "-10" }, /Complete Received Date, Supplier, Invoice Number, and Price/],
    ["varnish", { status: "ordered", remark: "" }, { remark: 10 }, /must be Received/],
  ];
  const current = () => h.api().orders[0];
  const save = (step, values, action) => step === "varnish"
    ? h.api().saveOffsetVarnish(current().id, values, action, offsetVarnishSnapshot(current()))
    : saveStep(h, step, values, action);
  for (const [step, partial, invalid, continueReason] of cases) {
    assert.equal(save(step, partial, "draft"), "");
    const saved = current();
    const reloaded = providerHarness(h.storage).api().orders[0];
    const record = step === "varnish" ? reloaded.offsetVarnish : readiness.offsetPreparationRecord(reloaded, step);
    assert.equal(record.remark, partial.remark);
    assert.notEqual(readiness.evaluateOffsetReadiness(reloaded).branches[step], "ready");
    assert.match(save(step, partial, "continue"), continueReason);
    assert.notEqual(save(step, { ...partial, ...invalid }, "draft"), "");
    assert.equal(current(), saved);
  }
  assert.equal(current().workflow.materialReady, false);
  assert.equal(save("prepress", { ...readyPrepress, idPlate: "", plateType: "", fgQuantity: "" }, "continue"), "");
  for (const step of ["material", "tooling", "varnish"]) assert.equal(saveReadyStep(h, step), "");
  assert.equal(current().stage, "offset-press");
  assert.equal(h.api().completeOffsetPrinting(current().id, "", current().updatedAt), "");
  assert.equal(current().stage, "quality-control");
  assert.ok(current().processHistory.some((record) => record.stage === "offset-press" && record.process === "handoff_details_updated"));
});

test("Offset preparation editors allow incomplete drafts and keep Continue clickable without inline validation", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling", "varnish"], { ...readyTooling, receivedDate: "", supplier: "", invoiceNumber: "", price: "" }), "");
  const order = h.api().orders[0];
  const mocks = new Map([["@/context/workflow-provider", { useWorkflowOrders: () => h.api() }]]);
  const cases = [
    ["offset-prepress-modal.tsx", "OffsetPrepressModal", /Proof Color, Plot, Plate, and Ink must be Ready/],
    ["offset-material-request-modal.tsx", "OffsetMaterialRequestModal", /Request Date and Request Quantity are required/],
    ["offset-tooling-management-modals.tsx", "OffsetToolingEditModal", /Complete Received Date, Supplier, Invoice Number, and Price/],
    ["offset-varnish-modal.tsx", "OffsetVarnishModal", /Varnish Status must be Received/],
  ];
  for (const [file, name, reason] of cases) {
    const { [name]: Modal } = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/app/(workspace)/offset/components", file), mocks);
    const html = renderToStaticMarkup(React.createElement(Modal, { order, onClose() {} }));
    const draft = html.match(/<button(?=[^>]*value="draft")[^>]*>/)?.[0];
    const submit = html.match(/<button(?=[^>]*value="continue")[^>]*>/)?.[0];
    assert.ok(draft && submit);
    assert.doesNotMatch(draft, /disabled/);
    assert.doesNotMatch(submit, /disabled/);
    assert.doesNotMatch(html, reason);
    assert.doesNotMatch(html, / required=""/);
  }
});

test("New Tooling completion requires all editable fields and preserves saved specifications", () => {
  const h = providerHarness();
  const partial = { ...readyTooling, mcNo: "", grammage: "", priority: "", machine: "" };
  assert.equal(submitPlan(h, ["tooling"], partial), "");
  assert.equal(saveStep(h, "tooling", partial), "");
  const before = h.api().orders[0];
  for (const field of ["mcNo", "grammage", "machine", "receivedDate", "supplier", "invoiceNumber", "price"]) {
    assert.notEqual(saveStep(h, "tooling", { ...readyTooling, [field]: "" }, "continue"), "", field);
  }
  assert.match(saveStep(h, "tooling", { ...readyTooling, status: "ordered" }, "continue"), /Received/);
  assert.match(saveStep(h, "tooling", { ...readyTooling, grammage: "invalid" }), /valid Tooling Gramatur/);
  assert.match(saveStep(h, "tooling", { ...readyTooling, receivedDate: "2026-02-30" }, "continue"), /valid Tooling date/);
  assert.equal(h.api().orders[0], before);
  assert.equal(saveStep(h, "tooling", readyTooling), "");
  assert.equal(saveStep(h, "tooling", { ...readyTooling, mcNo: "Override", grammage: "400 gsm", priority: "Hard", machine: "DC Flat", orderDate: "2026-11-27", expectedDate: "2026-11-28" }, "continue"), "");
  const reloaded = providerHarness(h.storage).api().orders[0];
  const record = readiness.activeOffsetTooling(reloaded);
  for (const field of ["mcNo", "grammage", "priority", "machine", "orderDate", "expectedDate", "remark"]) assert.equal(record[field], readyTooling[field]);
  assert.equal(readiness.canEditOffsetPreparation(reloaded, "tooling"), false);
});

test("Tooling Draft and Continue normalize Rupiah prices without changing completion semantics", () => {
  for (const price of ["21000000", "21.000.000", "Rp21.000.000"]) {
    const h = providerHarness();
    const input = { ...readyTooling, price };
    assert.equal(submitPlan(h, ["tooling"], { ...readyTooling, price: "" }), "");
    assert.equal(readiness.validateOffsetToolingValues(input, "draft"), "");
    assert.equal(readiness.validateOffsetToolingValues(input, "continue"), "");
    assert.match(saveStep(h, "tooling", { ...input, price: "Rp21.00.000" }), /valid Tooling Price/);
    assert.equal(saveStep(h, "tooling", input, "draft"), "");
    let order = h.api().orders[0];
    assert.equal(readiness.activeOffsetTooling(order).price, "21000000");
    assert.equal(readiness.evaluateOffsetReadiness(order).branches.tooling, "not-continued");
    assert.equal(saveStep(h, "tooling", input, "continue"), "");
    order = providerHarness(h.storage).api().orders[0];
    assert.equal(readiness.activeOffsetTooling(order).price, "21000000");
    assert.equal(readiness.evaluateOffsetReadiness(order).branches.tooling, "ready");
  }
});

test("A-R1.4 migrates old defaults on hydration without changing other statuses or completion", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling", "varnish"], readyTooling), "");
  assert.equal(saveReadyStep(h, "tooling"), "");
  const legacy = structuredClone(h.api().orders[0]);
  legacy.toolingOrders = [{ status: "needed" }, { status: "on_hold" }];
  legacy.rubberOrders = [{ status: "" }, { status: "available" }];
  legacy.offsetPreparationPlan.tooling.draft.status = "not_ordered";
  legacy.offsetVarnish.status = "not_ordered";
  const key = "cots-workflow-orders-v1";
  h.storage.setItem(key, JSON.stringify([legacy]));
  const stored = providerHarness(h.storage).api().orders[0];
  assert.deepEqual(stored.toolingOrders.map(({ status }) => status), ["ordered", "on_hold"]);
  assert.deepEqual(stored.rubberOrders.map(({ status }) => status), ["ordered", "available"]);
  assert.equal(stored.offsetPreparationPlan.tooling.draft.status, "ordered");
  assert.equal(stored.offsetVarnish.status, "ordered");
  assert.deepEqual(stored.processHistory, JSON.parse(JSON.stringify(legacy.processHistory)));
  assert.deepEqual(stored.offsetPreparationProgress.tooling.completion, legacy.offsetPreparationProgress.tooling.completion);
  assert.equal(readiness.hasCurrentOffsetCompletion(stored, "tooling"), true);
  legacy.offsetToolingRecords[0].status = "";
  delete legacy.offsetPreparationProgress.tooling.completion;
  h.storage.setItem(key, JSON.stringify([legacy]));
  const draft = providerHarness(h.storage).api().orders[0];
  assert.equal(readiness.activeOffsetTooling(draft).status, "ordered");
  assert.equal(readiness.evaluateOffsetReadiness(draft).branches.tooling, "not-ready");
});

test("Tooling Edit respects all draft statuses, lifecycle locks, and persisted completion", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling"], { ...readyTooling, status: "ordered" }), "");
  const statuses = ["ordered", "received", "cancelled"];
  for (const status of statuses) {
    assert.equal(saveStep(h, "tooling", { ...readyTooling, status }), "");
    const reloaded = providerHarness(h.storage).api().orders[0];
    assert.equal(readiness.activeOffsetTooling(reloaded).status, status);
    assert.equal(readiness.offsetToolingEditAccess(reloaded).kind, "edit");
  }
  assert.equal(saveReadyStep(h, "tooling"), "");
  const after = providerHarness(h.storage);
  const completed = after.api().orders[0];
  const lock = { kind: "locked", reason: "This record has already been completed and can no longer be edited." };
  assert.deepEqual(readiness.offsetToolingEditAccess(completed), lock);
  for (const status of statuses) assert.equal(saveStep(after, "tooling", { ...readyTooling, status }), lock.reason);
  assert.equal(after.api().orders[0], completed);

  const mismatched = structuredClone(completed);
  readiness.activeOffsetTooling(mismatched).status = "ordered";
  h.storage.setItem("cots-workflow-orders-v1", JSON.stringify([mismatched]));
  const restored = providerHarness(h.storage);
  const saved = restored.api().orders[0];
  assert.match(readiness.offsetToolingEditAccess(saved).reason, /completion could not be verified/);
  assert.match(saveStep(restored, "tooling", readyTooling), /completion could not be verified/);
  assert.deepEqual(restored.api().orders[0].offsetPreparationProgress, completed.offsetPreparationProgress);
});

test("Tooling Edit distinguishes missing records from saved Ordered on legacy stages", () => {
  const h = providerHarness();
  const legacy = { ...h.api().orders[0], stage: "offset-plate", process: "Tooling / Plate" };
  const key = "cots-workflow-orders-v1";
  const restore = (order) => {
    h.storage.setItem(key, JSON.stringify([order]));
    return providerHarness(h.storage);
  };
  const { offsetToolingStatusLabel } = loadTypeScript(path.resolve(__dirname, "../src/lib/workflow/workspace/offset/offset-preparation-status.ts"));
  const active = restore(legacy);
  const empty = active.api().orders[0];
  assert.equal(offsetToolingStatusLabel(empty), "-");
  assert.match(readiness.offsetToolingEditAccess(empty).reason, /Use Add Tooling/);
  assert.match(saveStep(active, "tooling", readyTooling), /Use Add Tooling/);
  assert.equal(active.api().createOffsetTooling(empty.id, { ...readyTooling, status: "ordered" }), "");
  const created = active.api().orders[0];
  assert.equal(offsetToolingStatusLabel(created), "Ordered");
  assert.equal(readiness.offsetToolingEditAccess(created).kind, "edit");
  assert.match(saveStep(active, "tooling", readyTooling, "continue"), /no submitted preparation branch/);
  assert.equal(created.offsetPreparationPlan, undefined);

  for (const source of [legacy, created]) {
    const downstream = restore({ ...source, stage: "fa-report", process: "FA Report" });
    const order = downstream.api().orders[0];
    assert.equal(offsetToolingStatusLabel(order), source === legacy ? "-" : "Ordered");
    assert.match(readiness.offsetToolingEditAccess(order).reason, /moved to FA Report/);
    assert.match(saveStep(downstream, "tooling", readyTooling), /moved to FA Report/);
    assert.equal(downstream.api().orders[0], order);
  }
  const cancelled = restore({ ...created, workflow: { ...created.workflow, currentStatus: "cancelled" } });
  assert.match(readiness.offsetToolingEditAccess(cancelled.api().orders[0]).reason, /was cancelled/);
  assert.match(saveStep(cancelled, "tooling", readyTooling), /was cancelled/);
});

test("Tooling creation requires both dates in the correct order on both Add paths", () => {
  const h = providerHarness();
  const current = () => h.api().orders[0];
  const savePrepressDraft = (draft) => h.api().saveOffsetPreparationPlan(current().id, {
    material: { state: "draft" }, tooling: { state: "draft", draft },
  }, readiness.offsetPlanSnapshot(current()));
  const missing = { ...readyTooling, expectedDate: undefined };
  const reversed = { ...readyTooling, expectedDate: "2026-11-22" };
  const sameDay = { ...readyTooling, expectedDate: readyTooling.orderDate };
  assert.match(savePrepressDraft(missing), /Order Date and Expected Date are required/);
  assert.match(savePrepressDraft(reversed), /on or after Order Date/);
  assert.match(submitPlan(h, ["tooling"], missing), /Order Date and Expected Date are required/);
  assert.equal(typeof savePrepressDraft(sameDay), "object");
  assert.match(savePrepressDraft(readyTooling), /dates cannot be changed/);
  assert.match(submitPlan(h, ["tooling"], readyTooling), /dates cannot be changed/);
  assert.equal(submitPlan(h, ["tooling"], sameDay), "");
  assert.equal(readiness.activeOffsetTooling(current()).expectedDate, sameDay.expectedDate);

  const legacy = providerHarness();
  const order = legacy.api().orders[0];
  legacy.states[0] = [{ ...order, stage: "offset-plate" }];
  const api = legacy.api();
  assert.match(api.createOffsetTooling(order.id, missing), /Order Date and Expected Date are required/);
  assert.match(api.createOffsetTooling(order.id, reversed), /on or after Order Date/);
  legacy.storage.failWrites = true;
  assert.match(api.createOffsetTooling(order.id, sameDay), /could not be saved/);
  assert.equal(readiness.activeOffsetTooling(legacy.api().orders[0]), undefined);
  legacy.storage.failWrites = false;
  assert.equal(api.createOffsetTooling(order.id, sameDay), "");
  assert.equal(readiness.activeOffsetTooling(legacy.api().orders[0]).expectedDate, sameDay.expectedDate);
  assert.match(saveStep(legacy, "tooling", sameDay, "continue"), /no submitted preparation branch/);
});

test("Legacy Tooling keeps its status until explicit save and can fill dates without bypassing completion checks", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling"], readyTooling), "");
  const legacy = structuredClone(h.api().orders[0]);
  const record = readiness.activeOffsetTooling(legacy);
  record.status = "available";
  record.orderDate = "";
  delete record.expectedDate;
  h.storage.setItem("cots-workflow-orders-v1", JSON.stringify([legacy]));
  const restored = providerHarness(h.storage);
  const current = () => restored.api().orders[0];
  const before = current();
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const mocks = new Map([["@/context/workflow-provider", { useWorkflowOrders: () => restored.api() }]]);
  const { OffsetToolingEditModal } = loadTypeScriptWithMocks(path.resolve(__dirname, "../src/app/(workspace)/offset/components/offset-tooling-management-modals.tsx"), mocks);
  const html = renderToStaticMarkup(React.createElement(OffsetToolingEditModal, { order: before, onClose() {} }));
  assert.match(html, /<option value="" disabled="" selected="">Select Status<\/option>/);
  assert.doesNotMatch(html, /Available \/ Existing/);
  const { OffsetToolingDetails } = loadTypeScript(path.resolve(__dirname, "../src/components/workspace/offset/tooling/offset-tooling-details.tsx"));
  const detail = renderToStaticMarkup(React.createElement(OffsetToolingDetails, { order: before }));
  assert.match(detail, /<dt>Status<\/dt><dd>-<\/dd>/);
  assert.doesNotMatch(detail, /Legacy:|Available \/ Existing/);
  assert.match(html, /<button(?=[^>]*value="draft")(?![^>]*disabled)[^>]*>/);
  assert.match(saveStep(restored, "tooling", record), /Select a Tooling Status/);
  assert.equal(readiness.activeOffsetTooling(current()).status, "available");
  const noDates = { ...record, status: "received" };
  const snapshot = readiness.offsetPreparationSnapshot(before, "tooling");
  assert.match(saveStep(restored, "tooling", noDates, "continue"), /Order Date and Expected Date are required/);
  assert.equal(saveStep(restored, "tooling", { ...noDates, orderDate: readyTooling.orderDate }), "");
  assert.match(saveStep(restored, "tooling", readyTooling, "continue", snapshot), /data changed/);
  assert.match(saveStep(restored, "tooling", { ...readyTooling, expectedDate: "2026-11-22" }, "continue"), /on or after Order Date/);
  assert.equal(saveStep(restored, "tooling", readyTooling, "continue"), "");
  const saved = providerHarness(h.storage).api().orders[0];
  assert.equal(readiness.activeOffsetTooling(saved).expectedDate, readyTooling.expectedDate);
  assert.equal(readiness.hasCurrentOffsetCompletion(saved, "tooling"), true);
  const tampered = structuredClone(saved);
  readiness.activeOffsetTooling(tampered).expectedDate = "2026-11-29";
  assert.equal(readiness.hasCurrentOffsetCompletion(tampered, "tooling"), false);
  assert.notEqual(readiness.evaluateOffsetReadiness(tampered).branches.tooling, "ready");
});

test("Verified legacy completions keep their readiness with historical numeric formatting", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling"], readyTooling), "");
  for (const step of ["material", "tooling"]) assert.equal(saveReadyStep(h, step), "");
  const legacy = structuredClone(h.api().orders[0]);
  legacy.materialRequests.at(-1).quantity = "1,000";
  Object.assign(readiness.activeOffsetTooling(legacy), { price: "IDR 500,000", mcNo: "", grammage: "", priority: "", machine: "" });
  delete readiness.activeOffsetTooling(legacy).expectedDate;
  for (const step of ["material", "tooling"]) {
    const completion = legacy.offsetPreparationProgress[step].completion;
    completion.fingerprint = readiness.offsetPreparationFingerprint(legacy, step);
  }
  h.storage.setItem("cots-workflow-orders-v1", JSON.stringify([legacy]));
  const restored = providerHarness(h.storage);
  const reloaded = restored.api().orders[0];
  assert.equal(readiness.evaluateOffsetReadiness(reloaded).branches.material, "ready");
  assert.equal(readiness.evaluateOffsetReadiness(reloaded).branches.tooling, "ready");
  assert.equal(saveReadyStep(restored, "prepress"), "");
  assert.equal(restored.api().orders[0].stage, "offset-press");
});

test("Offset legacy statuses retain exact values and only verifiable legacy completions count", () => {
  const h = providerHarness();
  assert.match(submitPlan(h, ["tooling", "varnish"], { ...readyTooling, status: "needed" }), /Select a Tooling Status/);
  assert.equal(submitPlan(h, ["tooling", "varnish"], { ...readyTooling, status: "ordered" }), "");
  const initial = h.api().orders[0];
  assert.equal(readiness.activeOffsetTooling(initial).status, "ordered");
  assert.equal(initial.offsetVarnish.status, "ordered");
  for (const step of ["prepress", "tooling", "varnish"]) assert.equal(saveReadyStep(h, step), "");

  const legacy = structuredClone(h.api().orders[0]);
  const tooling = readiness.activeOffsetTooling(legacy);
  tooling.status = "available";
  legacy.offsetPreparationProgress.tooling.completion.fingerprint = readiness.offsetPreparationFingerprint(legacy, "tooling");
  const varnish = legacy.offsetVarnish;
  varnish.status = "Ready";
  const { offsetVarnishFingerprint } = loadTypeScript(path.resolve(__dirname, "../src/lib/workflow/workspace/offset/offset-preparation.ts"));
  varnish.completion.fingerprint = offsetVarnishFingerprint(legacy);
  const key = "cots-workflow-orders-v1";
  h.storage.setItem(key, JSON.stringify([legacy]));
  const reloaded = providerHarness(h.storage);
  const saved = reloaded.api().orders[0];
  assert.deepEqual(readiness.activeOffsetTooling(saved), tooling);
  assert.deepEqual(saved.offsetVarnish, varnish);
  assert.equal(readiness.evaluateOffsetReadiness(saved).branches.tooling, "ready");
  assert.equal(readiness.evaluateOffsetReadiness(saved).branches.varnish, "ready");
  assert.equal(saved.stage, "offset-material-request");

  const draftOnly = { ...saved, offsetPreparationProgress: { ...saved.offsetPreparationProgress, tooling: undefined },
    offsetVarnish: { ...varnish, completion: undefined } };
  assert.notEqual(readiness.evaluateOffsetReadiness(draftOnly).branches.tooling, "ready");
  assert.notEqual(readiness.evaluateOffsetReadiness(draftOnly).branches.varnish, "ready");
  assert.match(saveStep(reloaded, "tooling", tooling, "continue"), /select a tooling status/i);
  assert.match(reloaded.api().saveOffsetVarnish(saved.id, varnish, "continue", offsetVarnishSnapshot(saved)), /select a varnish status/i);
  assert.equal(saveReadyStep(reloaded, "material"), "");
  assert.equal(reloaded.api().orders[0].stage, "offset-press");

  legacy.offsetVarnish.status = "Revision Required";
  tooling.status = "repair";
  h.storage.setItem(key, JSON.stringify([legacy]));
  const ambiguous = providerHarness(h.storage).api().orders[0];
  assert.equal(ambiguous.offsetVarnish.status, "Revision Required");
  assert.equal(readiness.activeOffsetTooling(ambiguous).status, "repair");
  assert.notEqual(readiness.evaluateOffsetReadiness(ambiguous).branches.tooling, "ready");
  assert.notEqual(readiness.evaluateOffsetReadiness(ambiguous).branches.varnish, "ready");
});

test("Offset Received drafts and Cancelled branches do not complete Incoming or release Printing", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling", "varnish"], { ...readyTooling, status: "ordered" }), "");
  const { preparationChecks } = loadTypeScript(path.resolve(__dirname, "../src/app/(workspace)/orders/components/incoming-orders-table.tsx"));
  const current = () => h.api().orders[0];
  const saveVarnish = (status, action) => h.api().saveOffsetVarnish(current().id, { status, remark: "" }, action, offsetVarnishSnapshot(current()));
  const checks = () => preparationChecks(current()).slice(2).map((item) => item.state);
  assert.equal(saveReadyStep(h, "prepress"), "");
  assert.equal(saveReadyStep(h, "tooling", "draft"), "");
  assert.equal(saveReadyStep(h, "varnish", "draft"), "");
  assert.equal(saveReadyStep(h, "material"), "");
  assert.deepEqual(checks(), ["empty", "empty"]);
  assert.equal(current().stage, "offset-material-request");
  assert.equal(saveVarnish("cancelled", "draft"), "");
  assert.match(saveVarnish("cancelled", "continue"), /must be Received/);
  assert.deepEqual(checks(), ["empty", "empty"]);
  assert.equal(printingEvents(current()).length, 0);
  assert.equal(saveStep(h, "tooling", { ...readyTooling, status: "cancelled" }), "");
  assert.match(saveStep(h, "tooling", { ...readyTooling, status: "cancelled" }, "continue"), /must be Received/);
  assert.equal(saveReadyStep(h, "varnish"), "");
  assert.deepEqual(checks(), ["empty", "complete"]);
  assert.equal(printingEvents(current()).length, 0);
  assert.equal(saveReadyStep(h, "tooling"), "");
  assert.equal(current().stage, "offset-press");
  assert.equal(printingEvents(current()).length, 1);
});

test("Offset Prepress, MI, Varnish, and Printing keep their filters without a reset button", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const mocks = new Map([["@/context/workflow-provider", { useWorkflowOrders: () => ({ orders: [] }) }]]);
  const cache = new Map();
  const load = (file) => loadTypeScriptWithMocks(path.resolve(__dirname, "../src/app/(workspace)/offset", file), mocks, cache);
  const { OffsetStageView } = load("components/offset-stage-view.tsx");
  const { OffsetMaterialRequestView } = load("components/offset-material-request-view.tsx");
  mocks.set("../components", { OffsetStageView, OffsetMaterialRequestView });

  for (const [route, filters] of [
    ["prepress", ["Plate Type", "PIC"]],
    ["material", ["MI Status", "Material"]],
    ["varnish", ["Varnish", "Coating Side", "Status"]],
    ["press", ["Machine", "Printing Side"]],
  ]) {
    const { default: Page } = load(route + "/page.tsx");
    const html = renderToStaticMarkup(React.createElement(Page));
    assert.doesNotMatch(html, /Reset Filters/);
    assert.match(html, /aria-label="Search queue"/);
    assert.match(html, />Completed<\//);
    for (const filter of filters) assert.ok(html.includes(`aria-label="Filter by ${filter}"`));
  }
});

test("Offset dropdowns and queue filters expose the three business statuses", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling", "varnish"], { ...readyTooling, status: "ordered" }), "");
  const order = h.api().orders[0];
  const source = (file) => path.resolve(__dirname, "../src", file);
  const mocks = new Map([["@/context/workflow-provider", { useWorkflowOrders: () => h.api() }]]);
  const cache = new Map();
  const load = (file) => loadTypeScriptWithMocks(source(file), mocks, cache);
  const modals = load("app/(workspace)/offset/components/offset-tooling-management-modals.tsx");
  const { OffsetVarnishModal } = load("app/(workspace)/offset/components/offset-varnish-modal.tsx");
  const labels = ["Ordered", "Received", "Cancelled"];
  for (const Modal of [modals.OffsetToolingAddModal, modals.OffsetToolingDraftModal, modals.OffsetToolingEditModal, OffsetVarnishModal]) {
    const html = renderToStaticMarkup(React.createElement(Modal, { order, onClose() {} }));
    const status = html.match(/<select[^>]*><option value="ordered" selected="">Ordered<\/option>.*?<\/select>/)?.[0];
    assert.ok(status);
    assert.deepEqual(Array.from(status.matchAll(/<option[^>]*>([^<]+)<\/option>/g), (option) => option[1]), Modal === OffsetVarnishModal ? labels : [...labels, "Ready"]);
  }

  const { OffsetStageView } = load("app/(workspace)/offset/components/offset-stage-view.tsx");
  mocks.set("../components", { OffsetStageView });
  const { default: OffsetVarnishPage } = load("app/(workspace)/offset/varnish/page.tsx");
  const varnishQueue = renderToStaticMarkup(React.createElement(OffsetVarnishPage));
  const varnishFilter = varnishQueue.match(/<select[^>]*aria-label="Filter by Status"[^>]*>.*?<\/select>/)?.[0];
  assert.ok(varnishFilter);
  assert.deepEqual(Array.from(varnishFilter.matchAll(/<option[^>]*>([^<]+)<\/option>/g), (option) => option[1]), ["Status: All", "Ordered", "Received", "Completed", "Cancelled"]);
  const statusFilter = OffsetVarnishPage().props.queueTableFilters.filters.find((filter) => filter.key === "status");
  assert.equal(statusFilter.matches(order, "ordered"), true);
  assert.equal(statusFilter.matches({ ...order, offsetVarnish: { ...order.offsetVarnish, status: "Ready" } }, "received"), false);
  assert.match(varnishQueue, /<strong>Ordered<\/strong>/);

  const plateQueue = renderToStaticMarkup(React.createElement(OffsetStageView, { stage: "offset-plate" }));
  const plateFilter = plateQueue.match(/<section[^>]*aria-label="Tooling Status filter"[^>]*>.*?<\/section>/)?.[0];
  assert.ok(plateFilter);
  assert.deepEqual(Array.from(plateFilter.matchAll(/<span>([^<]+)<\/span>/g), (option) => option[1]), ["All", ...labels, "Ready", "Completed"]);
  assert.match(plateQueue, /<strong>Ordered<\/strong>/);

  const { ProjectHistoryModal } = load("components/shared/workflow/modals/project-history-modal.tsx");
  for (const [kind, heading] of [["tooling", "Tooling / Plate Details"], ["varnish", "Block / Spot Varnish Details"]]) {
    const html = renderToStaticMarkup(React.createElement(ProjectHistoryModal, { order, offsetDetails: true, offsetPreparationDetails: kind, onClose() {} }));
    assert.ok(html.includes(heading));
    assert.match(html, /<dd>Ordered<\/dd>/);
  }
});

test("Offset Tooling preserves legacy Open Size through draft, submission, and completion", () => {
  const h = providerHarness();
  const legacy = { openWidth: "300", openLength: "400" };
  const order = () => h.api().orders[0];
  const saveDraft = (draft) => {
    const result = h.api().saveOffsetPreparationPlan(order().id, {
      material: { state: "draft" }, tooling: { state: "draft", draft },
    }, readiness.offsetPlanSnapshot(order()));
    assert.equal(typeof result, "object");
    return result.offsetPreparationPlan.tooling.draft;
  };
  assert.deepEqual(saveDraft(readyTooling), readyTooling);
  assert.deepEqual(saveDraft({ ...readyTooling, ...legacy }), { ...readyTooling, ...legacy });
  const tooling = { ...readyTooling, remark: "Updated without dimensions" };
  assert.deepEqual(saveDraft(tooling), { ...tooling, ...legacy });
  assert.equal(submitPlan(h, ["tooling"], tooling), "");
  assert.equal(saveStep(h, "tooling", readyTooling), "");
  assert.equal(saveReadyStep(h, "tooling"), "");

  const saved = structuredClone(order());
  const record = readiness.activeOffsetTooling(saved);
  assert.equal(record.openWidth, legacy.openWidth);
  assert.equal(record.openLength, legacy.openLength);
  const completion = saved.offsetPreparationProgress.tooling.completion;
  delete record.expectedDate;
  const legacyFingerprint = JSON.parse(readiness.offsetPreparationFingerprint(saved, "tooling"));
  assert.equal(legacyFingerprint[3][4], tooling.priority);
  legacyFingerprint[3].splice(4, 0, "200", "300");
  completion.fingerprint = JSON.stringify(legacyFingerprint);
  h.storage.setItem("cots-workflow-orders-v1", JSON.stringify([saved]));
  const reloaded = providerHarness(h.storage).api().orders[0];
  assert.equal(readiness.evaluateOffsetReadiness(reloaded).branches.tooling, "ready");
  assert.deepEqual(readiness.activeOffsetTooling(reloaded), record);
  assert.equal(readiness.offsetPreparationFingerprint(reloaded, "tooling"), readiness.offsetPreparationFingerprint({
    ...reloaded, offsetToolingRecords: [{ ...record, openWidth: "", openLength: "" }],
  }, "tooling"));
  assert.equal(readiness.evaluateOffsetReadiness({
    ...reloaded, offsetToolingRecords: [{ ...record, supplier: "Different vendor" }],
  }).branches.tooling, "invalid-data");
});

test("Offset Tooling Add and legacy Edit accept values without Open Size", () => {
  const h = providerHarness();
  const order = h.api().orders[0];
  h.states[0] = [{ ...order, stage: "offset-plate" }];
  h.api().createOffsetTooling(order.id, readyTooling);
  let record = readiness.activeOffsetTooling(h.api().orders[0]);
  assert.ok(record);
  assert.equal(Object.hasOwn(record, "openWidth"), false);
  assert.equal(Object.hasOwn(record, "openLength"), false);

  const legacy = { openWidth: "300", openLength: "400" };
  const created = h.api().orders[0];
  h.states[0] = [{ ...created, offsetToolingRecords: [{ ...record, ...legacy }] }];
  h.api().updateOffsetTooling(created.id, record.id, { ...readyTooling, remark: "Edited" });
  record = readiness.activeOffsetTooling(h.api().orders[0]);
  assert.equal(record.remark, "Edited");
  assert.equal(record.openWidth, legacy.openWidth);
  assert.equal(record.openLength, legacy.openLength);
});

test("Offset Tooling Add, Edit, Details, and Prepress pencil omit Open Size labels", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const h = providerHarness();
  const draft = { ...readyTooling, openWidth: "300", openLength: "400" };
  assert.equal(submitPlan(h, ["tooling"], draft), "");
  const order = h.api().orders[0];
  const mocks = new Map([["@/context/workflow-provider", { useWorkflowOrders: () => h.api() }]]);
  const components = loadTypeScriptWithMocks(
    path.resolve(__dirname, "../src/app/(workspace)/offset/components/offset-tooling-management-modals.tsx"), mocks,
  );
  const { OffsetToolingDetails } = loadTypeScript(path.resolve(__dirname, "../src/components/workspace/offset/tooling/offset-tooling-details.tsx"));
  for (const [Component, label] of [
    [components.OffsetToolingAddModal, "Save Tooling"],
    [components.OffsetToolingEditModal, "Save &amp; Continue"],
    [components.OffsetToolingDraftModal, "Save Tooling Draft"],
    [OffsetToolingDetails, "Recorded At"],
  ]) {
    const html = renderToStaticMarkup(React.createElement(Component, { order, draftValues: draft, onClose() {} }));
    assert.ok(html.includes(label));
    assert.doesNotMatch(html, /Open Size Width|Open Size Length/);
  }
});

for (const [rows, last] of [
  [[], "material"], [["tooling"], "tooling"], [["varnish"], "varnish"], [["tooling", "varnish"], "prepress"],
]) {
  test("Offset routes MI" + rows.map((row) => " + " + row).join("") + " when " + last + " continues last", () => {
    const h = providerHarness();
    const current = () => h.api().orders[0];
    const initial = current();
    const prepressBeforeUpdate = last === "material" || last === "tooling";
    if (prepressBeforeUpdate) {
      assert.equal(saveReadyStep(h, "prepress"), "");
      assert.equal(current().stage, "offset-prepress");
      assert.equal(readiness.evaluateOffsetReadiness(current()).branches.prepress, "ready");
      assert.equal(readiness.evaluateOffsetReadiness(current()).ready, false);
    }
    if (last === "prepress") {
      assert.equal(saveStep(h, "prepress", { ...readyPrepress, ink: "Waiting", remark: "Awaiting ink" }), "");
    }
    assert.equal(submitPlan(h, rows, { ...readyTooling, status: "ordered" }), "");
    assert.equal(current().stage, "offset-material-request");
    assert.equal(printingEvents(current()).length, 0);
    if (prepressBeforeUpdate) assert.equal(readiness.evaluateOffsetReadiness(current()).branches.prepress, "ready");

    const steps = ["material", ...rows, ...(prepressBeforeUpdate ? [] : ["prepress"])];
    for (const step of steps.filter((step) => step !== last)) {
      assert.equal(saveReadyStep(h, step), "");
      assert.equal(current().stage, "offset-material-request");
    }
    assert.equal(saveReadyStep(h, last, "draft"), "");
    const beforeLast = current();
    assert.equal(beforeLast.stage, "offset-material-request");
    assert.equal(readiness.evaluateOffsetReadiness(beforeLast).branches[last], "not-continued");
    const partialReload = providerHarness(h.storage).api().orders[0];
    assert.equal(partialReload.stage, beforeLast.stage);
    assert.deepEqual(partialReload.offsetPreparationProgress, JSON.parse(JSON.stringify(beforeLast.offsetPreparationProgress)));
    assert.equal(printingEvents(partialReload).length, 0);

    assert.equal(saveReadyStep(h, last), "");
    const printed = current();
    assert.equal(printed.stage, "offset-press");
    assert.equal(printed.id, initial.id);
    assert.equal(printed.no, initial.no);
    assert.deepEqual(printed.mainData, initial.mainData);
    assert.deepEqual(printed.offsetPreparationPlan, beforeLast.offsetPreparationPlan);
    assert.deepEqual(printed.offsetPreparationRecords, beforeLast.offsetPreparationRecords);
    assert.ok(Object.values(readiness.evaluateOffsetReadiness(printed).branches).every((state) => ["ready", "not-selected"].includes(state)));
    const [continued, routed] = printed.processHistory.slice(-2);
    assert.match(continued.changeSummary, /Save & Continue/);
    assert.equal(continued.user, "Offset User");
    assert.equal(routed.user, "System");
    assert.equal(routed.stage, "offset-press");
    assert.equal(routed.date, continued.date);
    assert.deepEqual(printingEvents(printed), [routed]);
    assert.notEqual(saveReadyStep(h, last), "");
    assert.equal(current(), printed);
    const reloaded = providerHarness(h.storage).api().orders[0];
    assert.equal(reloaded.stage, "offset-press");
    assert.deepEqual(printingEvents(reloaded), [routed]);
    assert.deepEqual(reloaded.offsetPreparationProgress, printed.offsetPreparationProgress);
    assert.deepEqual(reloaded.offsetVarnish, printed.offsetVarnish);
    h.api().moveOrderToStage(current().id, "offset-prepress");
    assert.equal(current(), printed);
  });
}

test("Offset Continue rejects routing when a selected record or the submitted plan is invalid", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling", "varnish"], { ...readyTooling, status: "ordered" }), "");
  for (const step of ["prepress", "tooling", "varnish"]) assert.equal(saveReadyStep(h, step), "");
  const prepared = h.api().orders[0];
  for (const kind of ["tooling", "varnish"]) {
    const admission = prepared.offsetPreparationRecords.find((record) => record.kind === kind);
    const remaining = prepared.offsetPreparationRecords.filter((record) => record.kind !== kind);
    for (const records of [remaining, [...remaining, { ...admission, state: "draft" }], [...remaining, { ...admission, projectId: "foreign" }], [...remaining, { ...admission, createdAt: "invalid" }], [...remaining, admission, admission]]) {
      h.states[0] = [{ ...prepared, offsetPreparationRecords: records }];
      assert.equal(saveReadyStep(h, "material"), "");
      const blocked = h.api().orders[0];
      assert.equal(blocked.stage, "offset-material-request");
      assert.equal(readiness.evaluateOffsetReadiness(blocked).branches[kind], "not-submitted");
      assert.equal(printingEvents(blocked).length, 0);
    }
    h.states[0] = [{ ...prepared, offsetPreparationPlan: { ...prepared.offsetPreparationPlan, [kind]: { state: "draft" } } }];
    assert.equal(saveReadyStep(h, "material"), "");
    assert.equal(h.api().orders[0].stage, "offset-material-request");
  }
  for (const offsetPreparationPlan of [undefined, { ...prepared.offsetPreparationPlan, projectId: "foreign" }, { ...prepared.offsetPreparationPlan, material: { state: "draft" } }]) {
    h.states[0] = [{ ...prepared, offsetPreparationPlan }];
    assert.notEqual(saveReadyStep(h, "material"), "");
    assert.equal(h.api().orders[0].stage, "offset-material-request");
  }
  h.states[0] = [{ ...prepared, offsetVarnish: { ...prepared.offsetVarnish, status: "Unknown" } }];
  assert.equal(saveReadyStep(h, "material"), "");
  assert.equal(h.api().orders[0].stage, "offset-material-request");
});

test("The last Continue persists user completion and System routing together, and retries after storage failure", () => {
  const h = providerHarness();
  const key = "cots-workflow-orders-v1";
  assert.equal(submitPlan(h, []), "");
  assert.equal(saveReadyStep(h, "prepress"), "");
  const original = h.api().orders[0];
  const stored = h.storage.getItem(key);
  h.storage.failWrites = true;
  assert.match(saveReadyStep(h, "material"), /could not be saved/);
  assert.equal(h.api().orders[0], original);
  assert.equal(h.storage.getItem(key), stored);
  h.storage.failWrites = false;

  const api = h.api();
  const snapshot = readiness.offsetPreparationSnapshot(original, "material");
  assert.equal(api.saveOffsetMaterial(original.id, readyMaterial, "continue", snapshot), "");
  assert.notEqual(api.saveOffsetMaterial(original.id, readyMaterial, "continue", snapshot), "");
  const saved = JSON.parse(h.storage.getItem(key))[0];
  assert.equal(saved.stage, "offset-press");
  assert.equal(printingEvents(saved).length, 1);
  assert.equal(saved.processHistory.length, original.processHistory.length + 2);
  assert.equal(h.api().orders[0].stage, saved.stage);
});

test("Offset gate ignores hydration, Save Draft, Save MI and generic or legacy routing even with valid completions", () => {
  const h = providerHarness();
  const key = "cots-workflow-orders-v1";
  assert.equal(submitPlan(h, []), "");
  assert.equal(saveReadyStep(h, "prepress"), "");
  assert.equal(saveReadyStep(h, "material"), "");
  const printed = h.api().orders[0];
  const pending = {
    ...printed,
    stage: "offset-varnish",
    processHistory: printed.processHistory.filter((entry) => entry.process !== "offset_printing_routed"),
  };
  h.storage.setItem(key, JSON.stringify([pending]));
  const hydrated = providerHarness(h.storage);
  const restored = hydrated.api().orders[0];
  assert.equal(readiness.evaluateOffsetReadiness(restored).ready, true);
  assert.equal(restored.stage, "offset-varnish");
  assert.equal(printingEvents(restored).length, 0);

  const api = hydrated.api();
  api.moveOrderToStage(restored.id, "offset-press", { description: "Bypass" });
  api.advanceOrder(restored.id, { description: "Bypass" });
  assert.equal(hydrated.api().orders[0], restored);
  api.saveOffsetSpk(restored.id, { productName: "Legacy SPK", status: "varnish", remark: "" }, true);
  assert.equal(hydrated.api().orders[0].stage, "offset-varnish");
  assert.match(saveStep(hydrated, "prepress", { ...readyPrepress, remark: "Draft only" }), /cannot be edited/);
  assert.match(saveStep(hydrated, "material", { ...readyMaterial, remark: "MI save only" }), /cannot be edited/);
  const beforeContinue = hydrated.api().orders[0];
  assert.equal(beforeContinue.stage, "offset-varnish");
  assert.equal(printingEvents(beforeContinue).length, 0);
  assert.match(saveStep(hydrated, "material", { ...readyMaterial, remark: "MI save only" }, "continue"), /cannot be edited/);
  assert.equal(hydrated.api().orders[0], beforeContinue);

  const legacy = { ...pending, offsetPreparationProgress: undefined };
  const legacyStorage = memoryStorage();
  legacyStorage.setItem(key, JSON.stringify([legacy]));
  const reloadedLegacy = providerHarness(legacyStorage).api().orders[0];
  assert.equal(reloadedLegacy.stage, legacy.stage);
  assert.equal(readiness.evaluateOffsetReadiness(reloadedLegacy).ready, false);
});

test("Offset uses the latest same-turn state and blocks terminal projects", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, []), "");
  const api = h.api();
  const original = api.orders[0];
  const miSnapshot = readiness.offsetPreparationSnapshot(original, "material");
  assert.equal(api.saveOffsetPrepress(original.id, { ...readyPrepress, ink: "Waiting", remark: "Awaiting ink" },
    "draft", readiness.offsetPreparationSnapshot(original, "prepress")), "");
  assert.equal(api.saveOffsetMaterial(original.id, readyMaterial, "continue", miSnapshot), "");
  const waiting = h.api().orders[0];
  assert.equal(waiting.stage, "offset-material-request");
  assert.equal(printingEvents(waiting).length, 0);

  for (const [stage, currentStatus] of [["quality-control", "waiting"], ["completed", "completed"], ["completed", "cancelled"]]) {
    h.states[0] = [{ ...waiting, stage, workflow: { ...waiting.workflow, currentStatus } }];
    const locked = h.api().orders[0];
    assert.notEqual(saveReadyStep(h, "prepress"), "");
    h.api().moveOrderToStage(locked.id, "offset-press");
    assert.equal(h.api().orders[0], locked);
  }

  h.states[0] = [waiting];
  const sameTurn = h.api();
  sameTurn.cancelIncomingProject(waiting.id, "Cancelled before Continue");
  assert.notEqual(sameTurn.saveOffsetPrepress(waiting.id, readyPrepress, "continue", readiness.offsetPreparationSnapshot(waiting, "prepress")), "");
  const cancelled = h.api().orders[0];
  assert.equal(cancelled.workflow.currentStatus, "cancelled");
  assert.equal(printingEvents(cancelled).length, 0);
});

test("Offset Update rejects incomplete rows and freezes the submitted plan across every entry point", () => {
  const h = providerHarness();
  const original = h.api().orders[0];
  assert.match(submitPlan(h, [null]), /empty rows/);
  assert.match(submitPlan(h, ["varnish", "varnish"]), /different preparation order/);
  assert.match(submitPlan(h, ["tooling"]), /Save Tooling details/);
  assert.match(submitPlan(h, ["tooling"], { status: "ordered" }), /valid Tooling/);
  assert.equal(h.api().orders[0], original);
  h.storage.failWrites = true;
  assert.match(submitPlan(h, []), /could not be saved/);
  assert.equal(h.api().orders[0], original);
  h.storage.failWrites = false;
  assert.equal(submitPlan(h, []), "");
  const submitted = h.api().orders[0];
  assert.match(submitPlan(h, ["varnish"]), /no longer/);
  assert.match(h.api().saveOffsetPreparationPlan(submitted.id, { material: { state: "draft" } }, readiness.offsetPlanSnapshot(submitted)), /no longer/);
  h.states[0] = [{ ...submitted, stage: "offset-plate" }];
  const plate = h.api().orders[0];
  h.api().createOffsetTooling(plate.id, readyTooling);
  assert.equal(h.api().orders[0], plate);
});

for (const [step, values, invalid, changed, nonReady] of [
  ["prepress", readyPrepress, { proofColor: "Unknown" }, { fgQuantity: "101" }, { ink: "Waiting", remark: "Await ink" }],
  ["material", readyMaterial, { unit: "invalid" }, { quantity: "101" }, { status: "requested" }],
  ["tooling", readyTooling, { price: "" }, { supplier: "Another supplier" }, { status: "ordered" }],
]) {
  test("Offset " + step + " validates, detects stale saves, and locks only after successful persistence", () => {
    const h = providerHarness();
    assert.equal(submitPlan(h, ["tooling"], { ...readyTooling, status: "ordered" }), "");
    const current = () => h.api().orders[0];
    const original = current();
    const snapshot = readiness.offsetPreparationSnapshot(original, step);
    assert.notEqual(saveStep(h, step, { ...values, ...invalid }, "continue"), "");
    assert.match(saveStep(h, step, { ...values, ...nonReady }, "continue"), step === "tooling" ? /must be Received/ : /must be Ready/);
    h.storage.failWrites = true;
    const stored = h.storage.getItem("cots-workflow-orders-v1");
    assert.match(saveStep(h, step, values, "continue"), /could not be saved/);
    assert.equal(current(), original);
    assert.equal(h.storage.getItem("cots-workflow-orders-v1"), stored);
    h.storage.failWrites = false;
    assert.equal(saveStep(h, step, { ...values, remark: "Draft before confirmation" }), "");
    assert.match(saveStep(h, step, values, "continue", snapshot), /data changed/);
    assert.equal(saveStep(h, step, values, "continue"), "");
    const confirmed = current();
    const lockedMessage = step === "tooling" ? /already been completed and can no longer be edited/ : /cannot be edited/;
    assert.equal(readiness.canEditOffsetPreparation(confirmed, step), false);
    assert.match(saveStep(h, step, values, "continue", snapshot), lockedMessage);
    assert.match(saveStep(h, step, values, "continue"), lockedMessage);
    assert.equal(current(), confirmed);

    assert.match(saveStep(h, step, { ...values, remark: "Remark only" }), lockedMessage);
    assert.match(saveStep(h, step, { ...values, ...changed }), lockedMessage);
    assert.equal(current(), confirmed);
    const restored = providerHarness(h.storage);
    assert.equal(readiness.canEditOffsetPreparation(restored.api().orders[0], step), false);
    assert.match(saveStep(restored, step, values), lockedMessage);

    for (const stage of ["offset-press", "quality-control", "completed"]) {
      const locked = { ...current(), stage };
      h.states[0] = [locked];
      assert.match(saveStep(h, step, values, "continue"), lockedMessage);
      assert.equal(current(), locked);
    }
  });
}

test("Offset completion ignores concurrent changes to other branches and protects completed master input", () => {
  const h = providerHarness();
  assert.equal(submitPlan(h, ["tooling"], { ...readyTooling, status: "ordered" }), "");
  const api = h.api();
  const order = api.orders[0];
  assert.equal(api.saveOffsetMaterial(order.id, readyMaterial, "continue", readiness.offsetPreparationSnapshot(order, "material")), "");
  assert.equal(api.saveOffsetTooling(order.id, readyTooling, "continue", readiness.offsetPreparationSnapshot(order, "tooling")), "");
  let saved = h.api().orders[0];
  const completed = saved;
  assert.equal(readiness.evaluateOffsetReadiness(saved).branches.material, "ready");
  assert.equal(readiness.evaluateOffsetReadiness(saved).branches.tooling, "ready");
  h.api().editProject(order.id, { preparationType: "offset", mainData: { ...saved.mainData, imposition: "4 UP" }, projectDate: "", deadline: "" });
  saved = h.api().orders[0];
  assert.equal(saved.mainData.imposition, completed.mainData.imposition);
  assert.deepEqual(saved.offsetPreparationProgress.tooling.completion, completed.offsetPreparationProgress.tooling.completion);
  assert.equal(readiness.evaluateOffsetReadiness(saved).branches.material, "ready");
  assert.equal(readiness.evaluateOffsetReadiness(saved).branches.tooling, "ready");
});

test("Offset Tooling queue projects submitted Tooling independently of Material readiness and Add Tooling requires a project", () => {
  const stageViewSource = fs.readFileSync(path.resolve(__dirname, "../src/components/shared/workflow/views/workflow-stage-view.tsx"), "utf8");
  const addModalSource = fs.readFileSync(path.resolve(__dirname, "../src/app/(workspace)/offset/components/offset-tooling-management-modals.tsx"), "utf8");
  const providerSource = fs.readFileSync(path.resolve(__dirname, "../src/context/workflow-provider.tsx"), "utf8");
  assert.match(stageViewSource, /stage === "offset-plate"/);
  assert.match(stageViewSource, /workflowQueueOrders\(orders, stage\)/);
  assert.match(stageViewSource, /stage === "offset-varnish"/);
  assert.match(stageViewSource, /showOffsetPrepressPreparation=\{stage === "offset-prepress"\}/);
  assert.match(stageViewSource, /statusPresentation=\{statusPresentation\}/);
  assert.match(addModalSource, /Select Active Project/);
  assert.match(addModalSource, /Select an active Offset project\./);
  assert.doesNotMatch(addModalSource, /Manual Entry \(No Sample Number\)/);
  assert.match(providerSource, /order\.offsetToolingId/);
  assert.match(providerSource, /Offset Tooling \/ Plate .* submitted from Prepress/);
  assert.doesNotMatch(providerSource, /return moveToStage\(\{[\s\S]{0,300}offset-varnish/);
});

test("Offset Prepress remains editable in its persistent queue without resubmitting preparation", () => {
  const h = providerHarness();
  const toolingDraft = {
    mcNo: "MC-PERSISTENT-01", status: "ordered", grammage: "310 gsm", openWidth: "700", openLength: "1000",
    priority: "Hard", machine: "DC TMZ", orderDate: "2026-11-23", expectedDate: "2026-11-25", receivedDate: "", supplier: "", invoiceNumber: "", price: "", remark: "Draft",
  };
  submitPlan(h, ["tooling"], toolingDraft, "Submit once");
  let saved = h.api().orders[0];
  const recordCount = saved.offsetPreparationRecords.length;
  const historyLength = saved.processHistory.length;
  assert.equal(saveStep(h, "prepress", {
    noJoPnCode: saved.mainData.mcNo || saved.no,
    idPlate: "PL-1", plateType: "CD102", fgQuantity: "1000",
    proofColor: "Ready", plot: "Ready", plate: "Ready", ink: "Ready", remark: "Prepress checked",
  }), "");
  saved = h.api().orders[0];
  assert.equal(saved.stage, "offset-material-request");
  assert.equal(saved.offsetPreparationRecords.length, recordCount);
  assert.equal(saved.processHistory.length, historyLength + 1);
  assert.equal(saved.offsetPrepress.remark, "Prepress checked");

  assert.match(submitPlan(h, ["tooling"], toolingDraft, "Repeat"), /no longer/);
  saved = h.api().orders[0];
  assert.equal(saved.offsetPreparationRecords.length, recordCount);
  assert.equal(saved.processHistory.length, historyLength + 1);

  const { isInOffsetQueue, isOffsetQueueCompleted } = loadTypeScript(path.resolve(__dirname, "../src/lib/workflow/workspace/offset/offset-queue.ts"));
  assert.equal(isInOffsetQueue(saved, "offset-prepress"), true);
  assert.equal(isOffsetQueueCompleted(saved, "offset-prepress"), false);
});

test("Prepress Details supports two distinct Tooling and Varnish preparation orders without activating their routing", () => {
  const source = fs.readFileSync(path.resolve(__dirname, "../src/components/workspace/offset/prepress-preparation/offset-prepress-preparation-details.tsx"), "utf8");
  const editSource = fs.readFileSync(path.resolve(__dirname, "../src/app/(workspace)/offset/components/offset-prepress-modal.tsx"), "utf8");
  const offsetMaterialSource = fs.readFileSync(path.resolve(__dirname, "../src/app/(workspace)/offset/components/offset-material-request-modal.tsx"), "utf8");
  const stageViewSource = fs.readFileSync(path.resolve(__dirname, "../src/components/shared/workflow/views/workflow-stage-view.tsx"), "utf8");
  const historySource = fs.readFileSync(path.resolve(__dirname, "../src/components/shared/workflow/modals/project-history-modal.tsx"), "utf8");
  assert.match(source, /Status &amp; Preparation/);
  assert.match(source, /Request Material \/ Create MI/);
  assert.match(source, /Add Preparation Order/);
  assert.match(source, /type PreparationOrder = "tooling" \| "varnish"/);
  assert.match(source, /const canAddPreparationOrder = preparationOrders\.length < 2/);
  assert.match(source, /const hasUnselectedPreparationOrder = preparationOrders\.some/);
  assert.match(source, /canAddPreparationOrder && !hasUnselectedPreparationOrder/);
  assert.match(source, /disabled=\{!workflow \|\| preparationOrderLocked \|\| !canUpdatePreparation\}/);
  assert.match(source, /preparation-order-list is-compact/);
  assert.match(source, /selectedOrders\.includes\("tooling"\) && kind !== "tooling"/);
  assert.match(source, /selectedOrders\.includes\("varnish"\) && kind !== "varnish"/);
  assert.match(source, /Tooling \/ Plate/);
  assert.match(source, /Block \/ Spot Varnish/);
  assert.match(source, /OffsetToolingDraftModal order=\{currentOrder\}/);
  assert.doesNotMatch(source, /table-cancel-button/);
  assert.match(source, /Varnish Type/);
  assert.match(source, /Lamination/);
  assert.match(source, /Coating Side/);
  assert.doesNotMatch(source, /<Badge/);
  assert.doesNotMatch(source, />Draft</);
  assert.doesNotMatch(source, /Press \/ Printing/);
  assert.doesNotMatch(source, /offset-varnish/);
  assert.doesNotMatch(editSource, /Status &amp; Preparation/);
  assert.doesNotMatch(editSource, /Update Preparation/);
  assert.doesNotMatch(editSource, /Save &amp; Continue to Material/);
  assert.match(offsetMaterialSource, /Gramatur/);
  assert.match(offsetMaterialSource, /value=\{masterMaterial \|\| "-"\} disabled/);
  assert.match(offsetMaterialSource, /<option value="sheet">sheet<\/option><option value="pcs">pcs<\/option>/);
  assert.doesNotMatch(offsetMaterialSource, /app\/converting/);
  assert.doesNotMatch(offsetMaterialSource, /Next Step/);
  assert.match(source, /onSubmitted\?\.\(\)/);
  assert.doesNotMatch(source, /Submit Varnish/);
  assert.match(historySource, /showOffsetPrepressPreparation/);
  assert.match(stageViewSource, /Preparation for \$\{displayedHistoryOrder\.no\} was updated and moved to Material Request \/ MI\./);
  assert.match(stageViewSource, /toast-message/);
  assert.ok(historySource.indexOf("history-project-summary") < historySource.lastIndexOf("<OffsetPrepressPreparationDetails"));
  assert.ok(historySource.lastIndexOf("<OffsetPrepressPreparationDetails") < historySource.lastIndexOf("<OffsetPrepressDetails"));
});
