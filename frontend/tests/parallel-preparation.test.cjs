/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { faFile, faValues, faFileStorage, finishReport } = require("./fa-report-fixtures.cjs");

// Exercise the real provider callbacks with synchronous hook state and in-memory storage.
function workflowHarness() {
  const states = [];
  const refs = [];
  const persisted = new Map();
  const faStorage = faFileStorage();
  let failWrites = false;
  let refCursor = 0;
  let actor = "Farhan";
  let actorRole = "design";
  let cursor = 0;
  const react = {
    createContext: () => ({ Provider: "provider" }),
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
    },
    useCallback: (callback) => callback,
    useMemo: (factory) => factory(),
    useRef(current) {
      const isOrdersRef = refCursor === 0;
      const ref = (refs[refCursor++] ??= { current });
      if (isOrdersRef) ref.current = current;
      return ref;
    },
    useEffect: () => {},
  };
  const cache = new Map();
  function load(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const loadedModule = { exports: {} };
    cache.set(filename, loadedModule);
    const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const localRequire = (specifier) => {
      if (specifier === "@/lib/storage/fa-report-storage") return faStorage;
      if (specifier === "react") return react;
      if (specifier.startsWith("@/") || specifier.startsWith(".")) {
        const base = specifier.startsWith("@/")
          ? path.resolve(__dirname, "../src", specifier.slice(2))
          : path.resolve(path.dirname(filename), specifier);
        return load([base, base + ".ts", base + ".tsx"].find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()));
      }
      return require(specifier);
    };
    new Function("require", "module", "exports", "window", source)(localRequire, loadedModule, loadedModule.exports, {
      localStorage: { getItem: (key) => persisted.get(key) ?? null, setItem: (key, value) => {
        if (failWrites) throw new Error("Storage unavailable");
        persisted.set(key, value);
      } },
    });
    return loadedModule.exports;
  }
  const { WorkflowOrdersProvider } = load(path.resolve(__dirname, "../src/context/workflow-provider.tsx"));
  const queue = load(path.resolve(__dirname, "../src/lib/workflow/shared/requirement-queue.ts"));
  const api = () => {
    cursor = 0;
    refCursor = 0;
    return WorkflowOrdersProvider({ children: null, currentUserName: actor, currentUserRole: actorRole }).props.value;
  };
  const original = structuredClone(api().orders[0]);
  states[2] = true;
  function start(kinds, route = "by_production") {
    states[0] = [{ ...structuredClone(original), id: "parallel-project", no: "PSR-TEST", stage: "order",
      toolingOrders: [], rubberOrders: [], materialRequests: [], processHistory: [],
      workflow: { ...original.workflow, preparationType: "converting", convertingRoute: "by_production",
        preparationOrders: [], productionOrder: null, materialRequested: false, materialReady: false,
        toolingForwarded: false, rubberForwarded: false, toolingReady: false, rubberReady: false,
        currentStatus: "new" },
    }];
    api().completeIncomingPreparation("parallel-project", {
      route, preparationOrders: kinds, productionOrder: kinds[0], materialRequested: true, remark: "Plan",
    });
  }
  const requirement = (kind, status = "received") => ({ requirementType: kind, status, requestedBy: "PIC",
    supplier: "Supplier", orderDate: null, expectedDate: null, arrivalDate: "2026-10-29",
    invoiceNumber: "INV-" + kind, price: "100", remark: kind + " latest input" });
  const material = (status = "released") => ({ miNumber: "MI-TEST", status, requestedBy: "PIC",
    requestDate: "2026-10-29", material: "Board", quantity: "100", unit: "sheet", remark: "MI latest input" });
  function save(task, complete = true, status, mode = "draft") {
    const current = api();
    if (task === "mi") return current.saveMaterialRequest("parallel-project", material(status), complete);
    return current[task === "tooling" ? "saveToolingRequirement" : "saveRubberRequirement"]("parallel-project", requirement(task, status), complete, mode);
  }
  return { api, queue, start, save, states, load, persisted, faStorage, failWrites: (fail) => { failWrites = fail; }, loginAs: (name, role = "design") => { actor = name; actorRole = role; } };
}

async function reachSampleDecision(h) {
  h.start(["rubber"]);
  h.save("rubber"); h.save("mi");
  h.api().advanceOrder("parallel-project", {}, { pic: "PIC", deadline: "", sampleNumber: "SAMPLE", notes: "Before" });
  h.api().advanceOrder("parallel-project");
  h.loginAs("QC", "qc");
  await finishReport(h.api(), h.api().orders[0]);
  assert.equal(await h.api().submitSample("parallel-project", "2026-10-30"), "");
  h.loginAs("Farhan", "design");
  assert.equal(h.api().orders[0].stage, "sample-completed");
}

const sampleFile = { name: "sample.bin", size: 5, mimeType: "application/octet-stream", base64: "SGVsbG8=" };

function startFinishing(h) {
  h.start(["rubber"]);
  h.save("rubber"); h.save("mi");
  h.api().advanceOrder("parallel-project", {}, { pic: "PIC", deadline: "", sampleNumber: "SAMPLE", notes: "Before" });
  h.api().advanceOrder("parallel-project");
  h.loginAs("QC", "qc");
  assert.equal(h.api().orders[0].stage, "fa-report");
}

function finishingQueues(h) {
  const { workflowQueueOrders } = h.load(path.resolve(__dirname, "../src/lib/workflow/shared/workflow-queues.ts"));
  return ["fa-report", "submit-sample"].map((stage) => workflowQueueOrders(h.api().orders, stage).map((order) => order.id));
}

test("FA Report validates all statuses and independently gates both synchronized finishing queues", async () => {
  for (const returnStatus of ["Returned", "Not return"]) {
    for (const submissionFirst of [false, true]) {
      const h = workflowHarness();
      startFinishing(h);
      const order = () => h.api().orders[0];
      const save = (values, files) => h.api().saveFaReport(order().id, values, files, order().updatedAt);
      assert.deepEqual(finishingQueues(h), [[order().id], [order().id]]);
      for (const status of ["Pending", "Returned", "Not return"]) {
        assert.match(await save({ ...faValues, returnStatus: status, returnDate: "2026-11-29" }, []), /at least one/);
      }
      assert.match(await save({ ...faValues, returnStatus: "Returned" }, [faFile]), /Return Date/);
      assert.equal(await save({ ...faValues, returnStatus: "Pending", returnDate: "2026-11-29" }, [faFile]), "");
      assert.equal(order().faReport.returnDate, null);
      assert.equal(order().faReport.submissionStatus, "Submitted");
      assert.equal(order().finishing.faCompleted, false);
      const count = order().processHistory.length;
      assert.equal(await save({ ...faValues, returnStatus: "Pending" }, [faFile]), "");
      assert.equal(order().processHistory.length, count);
      if (submissionFirst) {
        assert.equal(await h.api().submitSample(order().id, "2026-11-28"), "");
        assert.equal(order().finishing.sampleSubmitted, true);
        assert.equal(order().stage, "fa-report");
      }
      assert.deepEqual(finishingQueues(h), [[order().id], [order().id]]);
      await finishReport(h.api(), order(), { ...faValues, returnStatus, returnDate: "2026-11-29" });
      if (!submissionFirst) {
        assert.equal(order().stage, "fa-report");
        assert.deepEqual(finishingQueues(h), [[order().id], [order().id]]);
        assert.equal(await h.api().submitSample(order().id, "2026-11-28"), "");
      }
      assert.equal(order().stage, "sample-completed");
      assert.deepEqual(finishingQueues(h), [[], []]);
      assert.equal(order().sampleSubmissions.length, 1);
      assert.match(await h.api().submitSample(order().id, "2026-11-28"), /locked/);
      assert.equal(order().faReport.returnDate, returnStatus === "Returned" ? "2026-11-29" : null);
    }
  }
});

test("closing table history and sidebar workloads remain independent of the parallel finishing gate", async () => {
  const h = workflowHarness();
  startFinishing(h);
  const { closingTableOrders, closingProcessStatus, closingFaReturnStatus } = h.load(path.resolve(__dirname, "../src/lib/workflow/finish-closing/shared/closing-queue.ts"));
  const { sidebarProjectCounts } = h.load(path.resolve(__dirname, "../src/lib/workflow/shared/sidebar-project-counts.ts"));
  const { canEditClosingStage, normalizeFaReport } = h.load(path.resolve(__dirname, "../src/lib/workflow/finish-closing/fa-report/fa-report.ts"));
  const order = () => h.api().orders[0];
  const counts = () => sidebarProjectCounts([order(), order()], false);
  const save = (returnStatus) => h.api().saveFaReport(order().id, { ...faValues, returnStatus, returnDate: "2026-11-29" }, [faFile], order().updatedAt);

  assert.equal(closingFaReturnStatus(order()), "Pending");
  assert.equal(closingProcessStatus(order(), "quality-control"), "completed");
  assert.equal(closingTableOrders([order(), order()], "fa-report").length, 1);
  assert.equal(counts()["/fa-report"], 1);
  assert.equal(counts()["/submit-sample"], 1);
  assert.equal(counts()["/quality-control"], 0);
  assert.equal(await save("Pending"), "");
  assert.equal(await h.api().submitSample(order().id, "2026-11-28"), "");
  assert.equal(closingProcessStatus(order(), "submit-sample"), "completed");
  assert.equal(counts()["/submit-sample"], 0);
  assert.equal(counts()["/fa-report"], 1);
  assert.deepEqual(finishingQueues(h), [[order().id], [order().id]]);
  assert.equal(await save("Not return"), "");
  assert.equal(order().stage, "sample-completed");
  assert.equal(closingFaReturnStatus(order()), "Not return");
  assert.equal(counts()["/fa-report"], 0);
  assert.equal(counts()["/after-sample"], 1);
  assert.equal(canEditClosingStage(order(), "fa-report"), false);
  assert.equal(h.api().completeSampleDecision(order().id, "approve", "QC", ""), "");
  assert.equal(closingProcessStatus(order(), "sample-completed"), "completed");
  assert.equal(counts()["/after-sample"], 0);
  for (const stage of ["quality-control", "fa-report", "submit-sample", "sample-completed"]) {
    assert.deepEqual(closingTableOrders([order()], stage).map((item) => item.id), [order().id]);
    assert.equal(canEditClosingStage(order(), stage), false);
  }
  assert.equal(h.api().reactivateFaReport(order().id, order().updatedAt), "");
  assert.equal(order().faReport.returnStatus, "Not return");
  assert.equal(closingFaReturnStatus(order()), "Pending");
  assert.equal(counts()["/fa-report"], 1);
  assert.equal(order().stage, "completed");
  const restored = { ...JSON.parse(JSON.stringify(order())), faReport: normalizeFaReport(order().faReport) };
  assert.equal(sidebarProjectCounts([restored], false)["/fa-report"], 1);
  assert.equal(await save("Returned"), "");
  assert.equal(closingFaReturnStatus(order()), "Returned");
  assert.equal(counts()["/fa-report"], 0);
  assert.equal(order().stage, "completed");

  const early = { ...order(), id: "early", stage: "order", faReport: undefined, finishing: undefined,
    sampleSubmissions: undefined, processHistory: [], workflow: { ...order().workflow, currentStatus: "new" } };
  for (const stage of ["quality-control", "fa-report", "submit-sample", "sample-completed"]) {
    assert.deepEqual(closingTableOrders([early, order()], stage).map((item) => item.id), [order().id]);
  }
  const qcDraft = { ...early, stage: "quality-control", workflow: { ...early.workflow, currentStatus: "in_progress" },
    processHistory: [{ process: "handoff_details_updated", stage: "quality-control", status: "updated" }] };
  assert.equal(closingProcessStatus(qcDraft, "quality-control"), "active");
  assert.equal(closingProcessStatus({ ...qcDraft, stage: "sample-progress" }, "quality-control"), undefined);
});

test("FA attachment replacement, failure, repeat saves, and archived update preserve exact active files and project history", async () => {
  const h = workflowHarness();
  startFinishing(h);
  const order = () => h.api().orders[0];
  const files = (count) => Array.from({ length: count }, (_, index) => ({ ...faFile, id: `file-${index}`, name: `FA-${index}.pdf` }));
  const save = (values, attachments) => h.api().saveFaReport(order().id, values, attachments, order().updatedAt);
  const pending = { ...faValues, returnStatus: "Pending" };
  const three = files(3);
  assert.equal(await save(pending, three), "");
  const original = structuredClone(order());
  h.faStorage.fail = true;
  assert.match(await save(pending, files(4)), /could not be saved/);
  assert.deepEqual(order(), original);
  h.faStorage.fail = false;
  h.failWrites(true);
  assert.match(await save(pending, files(4)), /could not be saved/);
  assert.deepEqual(order(), original);
  h.failWrites(false);
  for (const count of [4, 2, 3]) {
    assert.equal(await save(pending, files(count)), "");
    assert.deepEqual(order().faReport.attachments.map((file) => file.name), files(count).map((file) => file.name));
    assert.equal(h.faStorage.batches.size, 1);
  }
  assert.match(await save(pending, [faFile, faFile]), /duplicate/);
  assert.equal(await save(faValues, three), "");
  assert.equal(await h.api().submitSample(order().id, "2026-11-28"), "");
  assert.equal(h.api().completeSampleDecision(order().id, "approve", "QC", ""), "");
  const archived = structuredClone(order());
  h.loginAs("Designer", "design");
  assert.match(h.api().reactivateFaReport(order().id, order().updatedAt), /cannot/);
  h.loginAs("QC", "qc");
  assert.equal(h.api().reactivateFaReport(order().id, order().updatedAt), "");
  assert.match(h.api().reactivateFaReport(order().id, order().updatedAt), /eligible/);
  const { normalizePersistedOrder } = h.load(path.resolve(__dirname, "../src/context/workflow-provider.tsx"));
  h.states[0] = JSON.parse(h.persisted.get("cots-workflow-orders-v1")).map(normalizePersistedOrder);
  assert.deepEqual(finishingQueues(h), [[order().id], []]);
  assert.equal(order().stage, "completed");
  assert.deepEqual(await h.faStorage.loadFaFiles(order().faReport), three);
  assert.match(await save(faValues, files(4)), /Returned/);
  assert.equal(await save({ ...faValues, returnStatus: "Returned", returnDate: "2026-12-01" }, files(4)), "");
  assert.deepEqual(finishingQueues(h), [[], []]);
  assert.equal(order().workflow.currentStatus, "completed");
  assert.equal(order().updatedAt, archived.updatedAt);
  assert.deepEqual(order().sampleSubmissions, archived.sampleSubmissions);
  assert.deepEqual(order().processHistory.slice(0, archived.processHistory.length), JSON.parse(JSON.stringify(archived.processHistory)));
  assert.deepEqual(await h.faStorage.loadFaFiles(order().faReport), files(4));
  assert.equal(h.faStorage.batches.size, 1);
  assert.match(h.api().reactivateFaReport(order().id, order().updatedAt), /eligible/);
});

test("FA attachment collection changes are immutable and duplicate names require explicit replacement", () => {
  const { addFaFiles, editFaFiles, canReactivateFaReport, normalizeFaReport } = workflowHarness().load(path.resolve(__dirname, "../src/lib/workflow/finish-closing/fa-report/fa-report.ts"));
  const original = [faFile, { ...faFile, id: "2", name: "second.pdf" }, { ...faFile, id: "3", name: "third.pdf" }];
  assert.deepEqual(addFaFiles(original, [faFile]), original);
  assert.equal(addFaFiles(original, [{ ...faFile, id: "4", name: "fourth.pdf" }]).length, 4);
  const replacement = { ...faFile, id: "new", base64: "V29ybGQ=" };
  const replaced = editFaFiles(original, [replacement], "replace", faFile.id);
  assert.equal(replaced.length, 3);
  assert.equal(replaced[0].id, faFile.id);
  assert.equal(replaced[0].base64, replacement.base64);
  assert.equal(original[0].base64, faFile.base64);
  const four = [...original, { ...faFile, id: "4", name: "fourth.pdf" }];
  assert.equal(editFaFiles(original, four, "all").length, 4);
  assert.equal(editFaFiles(four, original.slice(0, 2), "all").length, 2);
  assert.deepEqual(editFaFiles(original, original.map((file) => ({ ...file, id: "replacement-" + file.id })), "all"), original);
  assert.equal(original.filter((file) => file.id !== faFile.id).length, 2);
  assert.throws(() => addFaFiles(original, [{ ...faFile, base64: "V29ybGQ=" }]), /Replace File/);
  assert.equal(original.length, 3);
  assert.deepEqual(normalizeFaReport({ ...faValues, attachment: faFile }).attachments.map((file) => file.name), [faFile.name]);
  assert.equal(canReactivateFaReport({ stage: "completed", workflow: { currentStatus: "completed" } }), false);
});

test("FA attachments accept 10 MB while the Sample Decision attachment limit remains 1 MB", () => {
  const h = workflowHarness();
  const { validateFaAttachment, validateFaReport, FA_ATTACHMENT_MAX_BYTES } = h.load(path.resolve(__dirname, "../src/lib/workflow/finish-closing/fa-report/fa-report.ts"));
  const { validateSampleAttachment } = h.load(path.resolve(__dirname, "../src/lib/storage/sample-attachment.ts"));
  const large = { ...faFile, size: FA_ATTACHMENT_MAX_BYTES, base64: Buffer.alloc(FA_ATTACHMENT_MAX_BYTES).toString("base64") };
  assert.equal(FA_ATTACHMENT_MAX_BYTES, 10 * 1024 * 1024);
  assert.equal(validateFaAttachment(large), "");
  assert.equal(validateFaReport(faValues, [large], false), "");
  assert.match(validateFaAttachment({ ...large, size: large.size + 1 }), /10 MB/);
  assert.match(validateSampleAttachment(large), /1 MB/);
  assert.match(validateFaAttachment({ ...faFile, size: 3, base64: "AAA\n" }), /could not be read/);
});

test("FA cleanup preserves nested history references and removes only unreferenced batches", async () => {
  const h = workflowHarness();
  startFinishing(h);
  const order = () => h.api().orders[0];
  const pending = { ...faValues, returnStatus: "Pending" };
  const save = (files) => h.api().saveFaReport(order().id, pending, files, order().updatedAt);
  assert.equal(await save([faFile]), "");
  const historicBatch = order().faReport.fileBatchId;
  const retained = JSON.parse(h.persisted.get("cots-workflow-orders-v1"));
  retained[0].processHistory.push({ process: "legacy_fa_snapshot", status: "saved", date: order().updatedAt, user: "QC", remark: "", previousData: { faReport: retained[0].faReport } });
  const { normalizePersistedOrder } = h.load(path.resolve(__dirname, "../src/context/workflow-provider.tsx"));
  h.persisted.set("cots-workflow-orders-v1", JSON.stringify(retained));
  h.states[0] = retained.map(normalizePersistedOrder);
  const { referencedFaFileBatches } = h.load(path.resolve(__dirname, "../src/lib/storage/fa-report-storage.ts"));
  assert.deepEqual([...referencedFaFileBatches(retained)], [historicBatch]);
  h.faStorage.batches.set("unreferenced", [faFile]);
  const replacement = { ...faFile, name: "replacement.pdf" };
  assert.equal(await save([replacement]), "");
  const currentBatch = order().faReport.fileBatchId;
  assert.notEqual(currentBatch, historicBatch);
  assert.deepEqual(order().faReport.attachments.map((file) => file.name), [replacement.name]);
  assert.deepEqual([...h.faStorage.batches.keys()].sort(), [historicBatch, currentBatch].sort());
  assert.deepEqual([...referencedFaFileBatches(order())].sort(), [historicBatch, currentBatch].sort());
  h.failWrites(true);
  assert.match(await save([faFile]), /could not be saved/);
  h.failWrites(false);
  assert.equal(order().faReport.fileBatchId, currentBatch);
  assert.deepEqual([...h.faStorage.batches.keys()].sort(), [historicBatch, currentBatch].sort());
  assert.deepEqual(await h.faStorage.loadFaFiles(order().faReport), [replacement]);
});

test("FA Report persistence retains completion and reactivation state and blocks missing file batches", async () => {
  const h = workflowHarness();
  startFinishing(h);
  const order = () => h.api().orders[0];
  const restore = () => {
    const { normalizePersistedOrder } = h.load(path.resolve(__dirname, "../src/context/workflow-provider.tsx"));
    h.states[0] = JSON.parse(h.persisted.get("cots-workflow-orders-v1")).map(normalizePersistedOrder);
  };
  assert.equal(await h.api().saveFaReport(order().id, { ...faValues, returnStatus: "Returned", returnDate: "2026-11-30" }, [faFile], order().updatedAt), "");
  restore();
  assert.deepEqual(finishingQueues(h), [[order().id], [order().id]]);
  assert.deepEqual(await h.faStorage.loadFaFiles(order().faReport), [faFile]);
  const batch = order().faReport.fileBatchId;
  h.faStorage.batches.delete(batch);
  assert.match(await h.api().submitSample(order().id, "2026-11-30"), /verified/);
  assert.equal(order().stage, "fa-report");
  assert.equal(order().finishing.sampleSubmitted, false);
  h.faStorage.batches.set(batch, [faFile]);
  assert.equal(await h.api().submitSample(order().id, "2026-11-30"), "");
  restore();
  assert.equal(order().stage, "sample-completed");
  assert.deepEqual(finishingQueues(h), [[], []]);
  assert.equal(h.api().completeSampleDecision(order().id, "approve", "QC", ""), "");
  assert.match(h.api().reactivateFaReport(order().id, order().updatedAt), /eligible/);
});

test("Sample Decision atomically saves an optional file, persists it, and enforces one file", async () => {
  const h = workflowHarness();
  await reachSampleDecision(h);
  let order = h.api().orders[0];
  h.loginAs("QC User", "qc");
  assert.match(h.api().completeSampleDecision(order.id, "approve", "PIC", "", sampleFile, order.updatedAt), /Only Design/);
  assert.equal(h.api().orders[0].stage, "sample-completed");
  h.loginAs("Design", "design");
  assert.match(h.api().completeSampleDecision(order.id, "approve", "PIC", "", { ...sampleFile, size: 1024 * 1024 + 1 }, order.updatedAt), /1 MB/);
  assert.match(h.api().completeSampleDecision(order.id, "approve", "PIC", "", { ...sampleFile, base64: "invalid" }, order.updatedAt), /could not be read/);
  h.failWrites(true);
  assert.match(h.api().completeSampleDecision(order.id, "approve", "PIC", "", sampleFile, order.updatedAt), /could not be saved/);
  assert.equal(h.api().orders[0].stage, "sample-completed");
  assert.equal(h.api().orders[0].sampleAttachment, undefined);
  h.failWrites(false);
  assert.equal(h.api().completeSampleDecision(order.id, "approve", "PIC", "Approved", sampleFile, order.updatedAt), "");
  order = h.api().orders[0];
  assert.equal(order.stage, "completed");
  assert.equal(order.sampleAttachment.base64, sampleFile.base64);
  assert.equal(order.sampleAttachment.uploadedBy, "Design");
  assert.equal(JSON.parse(h.persisted.get("cots-workflow-orders-v1"))[0].sampleAttachment.name, sampleFile.name);
  assert.match(h.api().addArchivedSampleAttachment(order.id, sampleFile, order.updatedAt), /already has/);
});

test("History & Archive accepts a missing sample file only from Design or Superadmin", async () => {
  const h = workflowHarness();
  await reachSampleDecision(h);
  let order = h.api().orders[0];
  assert.equal(h.api().completeSampleDecision(order.id, "approve", "PIC", "", undefined, order.updatedAt), "");
  order = h.api().orders[0];
  h.loginAs("QC User", "qc");
  assert.match(h.api().addArchivedSampleAttachment(order.id, sampleFile, order.updatedAt), /Only Design/);
  h.loginAs("Admin", "superadmin");
  assert.match(h.api().addArchivedSampleAttachment(order.id, sampleFile, "stale"), /changed/);
  assert.equal(h.api().addArchivedSampleAttachment(order.id, sampleFile, order.updatedAt), "");
  order = h.api().orders[0];
  assert.equal(order.sampleAttachment.uploadedBy, "Admin");
  assert.equal(order.processHistory.at(-1).process, "sample_attachment_uploaded");
  assert.match(h.api().addArchivedSampleAttachment(order.id, sampleFile, order.updatedAt), /already has/);
});

test("Sample Decision revision stores its file and revision together", async () => {
  const h = workflowHarness();
  await reachSampleDecision(h);
  let order = h.api().orders[0];
  h.failWrites(true);
  assert.match(h.api().returnSampleRevision(order.id, ["rubber-order-setting"], "Fix", order.updatedAt, sampleFile), /could not be saved/);
  assert.equal(h.api().orders[0].stage, "sample-completed");
  assert.equal(h.api().orders[0].sampleAttachment, undefined);
  h.failWrites(false);
  assert.equal(h.api().returnSampleRevision(order.id, ["rubber-order-setting"], "Fix", order.updatedAt, sampleFile), "");
  order = h.api().orders[0];
  assert.equal(order.stage, "rubber-order-setting");
  assert.equal(order.sampleAttachment.name, sampleFile.name);
  assert.equal(order.processHistory.at(-1).process, "sample_decision");
});

test("a file can be added after a Sample Decision cancellation, but not to unrelated archives", async () => {
  const h = workflowHarness();
  await reachSampleDecision(h);
  let order = h.api().orders[0];
  assert.equal(h.api().completeSampleDecision(order.id, "cancel", "PIC", "Cancelled", undefined, order.updatedAt), "");
  order = h.api().orders[0];
  assert.equal(order.workflow.currentStatus, "cancelled");
  assert.equal(h.api().addArchivedSampleAttachment(order.id, sampleFile, order.updatedAt), "");
  assert.equal(h.api().orders[0].sampleAttachment.name, sampleFile.name);

  const unrelated = workflowHarness();
  unrelated.start(["rubber"]);
  assert.equal(unrelated.api().cancelIncomingProject("parallel-project", "Cancelled before sample"), "");
  const cancelled = unrelated.api().orders[0];
  assert.match(unrelated.api().addArchivedSampleAttachment(cancelled.id, sampleFile, cancelled.updatedAt), /Sample Decision/);
});

test("QC revision reopens Rubber, preserves old data, and returns via Sample Progress", () => {
  const h = workflowHarness();
  h.start(["tooling", "rubber"]);
  h.save("tooling"); h.save("rubber"); h.save("mi");
  let order = h.api().orders[0];
  assert.equal(order.stage, "sample-progress");
  h.api().advanceOrder(order.id, {}, { pic: "PIC", deadline: "", sampleNumber: "SAMPLE", notes: "Initial sample" });
  order = h.api().orders[0];
  assert.equal(order.stage, "quality-control");
  const previous = structuredClone(order.rubberOrders.at(-1));
  assert.equal(h.api().returnQcRevision(order.id, "rubber-order-setting", "Rubber needs correction", order.updatedAt), "");
  order = h.api().orders[0];
  assert.equal(order.stage, "rubber-order-setting");
  assert.deepEqual(order.qcRevisions[0].previousData, previous);
  assert.equal(order.qcRevisions[0].notes, "Rubber needs correction");
  const { QcRevisionHistory } = h.load(path.resolve(__dirname, "../src/components/finish-closing/qc-check/qc-revision-history.tsx"));
  const html = require("react-dom/server").renderToStaticMarkup(require("react").createElement(QcRevisionHistory, { order }));
  assert.match(html, /Rubber needs correction/);
  assert.match(html, /rubber latest input/);
  assert.equal(h.queue.convertingRequirementEditError(order, "rubber"), "");
  assert.equal(h.save("rubber"), "");
  order = h.api().orders[0];
  assert.equal(order.stage, "sample-progress");
  h.api().advanceOrder(order.id, {}, { pic: "PIC", deadline: "", sampleNumber: "SAMPLE", notes: "Revised sample" });
  order = h.api().orders[0];
  assert.equal(order.stage, "quality-control");
  assert.deepEqual(order.qcRevisions[0].previousData, previous);
  assert.equal(order.qcRevisionTarget, undefined);
});

test("Converting Ready Tooling continues without purchase details and remains a completed record", () => {
  const h = workflowHarness();
  h.start(["tooling"]);
  const ready = { requirementType: "Tooling", status: "ready", requestedBy: "PIC", supplier: "", orderDate: null, expectedDate: null, arrivalDate: null, invoiceNumber: "", price: "", remark: "Already available" };
  assert.match(h.api().saveToolingRequirement("parallel-project", { ...ready, orderDate: "2026-11-01" }, true), /Dates must be empty/);
  assert.equal(h.api().saveToolingRequirement("parallel-project", ready, false), "");
  assert.equal(h.api().orders[0].workflow.toolingForwarded, false);
  assert.equal(h.api().saveToolingRequirement("parallel-project", ready, true), "");
  let order = h.api().orders[0];
  assert.equal(order.workflow.toolingReady, true);
  assert.equal(h.queue.hasConvertingRequirementCompletion(order, "tooling"), true);
  h.save("mi");
  order = h.api().orders[0];
  assert.equal(order.stage, "sample-progress");
  assert.equal(order.toolingOrders.at(-1).status, "ready");
  const saved = JSON.parse(h.persisted.get("cots-workflow-orders-v1"))[0];
  assert.equal(saved.toolingOrders.at(-1).status, "ready");
  assert.equal(h.queue.validateConvertingRequirement(ready, true, "rubber"), "");
});

test("Rubber Ready clears previously saved dates and continues without receipt details", () => {
  const h = workflowHarness();
  h.start(["rubber"]);
  const ordered = { requirementType: "Rubber 4MM", requestedBy: "PIC", supplier: "Supplier", invoiceNumber: "INV", price: "100", remark: "", status: "ordered", orderDate: "2026-11-01", expectedDate: "2026-11-02", arrivalDate: "2026-11-03" };
  assert.equal(h.api().saveRubberRequirement("parallel-project", ordered, false), "");
  const ready = { ...ordered, status: "ready", orderDate: null, expectedDate: null, arrivalDate: null, supplier: "", invoiceNumber: "", price: "" };
  assert.match(h.api().saveRubberRequirement("parallel-project", { ...ready, orderDate: "2026-11-01" }, true), /Dates must be empty/);
  assert.equal(h.api().saveRubberRequirement("parallel-project", ready, true), "");
  const saved = JSON.parse(h.persisted.get("cots-workflow-orders-v1"))[0];
  assert.equal(saved.rubberOrders.at(-1).status, "ready");
  assert.equal(saved.rubberOrders.at(-1).orderDate, null);
  assert.equal(saved.rubberOrders.at(-1).expectedDate, null);
  assert.equal(saved.rubberOrders.at(-1).arrivalDate, null);
  assert.equal(saved.workflow.rubberForwarded, true);
});

test("QC revision follows each selected Converting step and rejects stale or invalid requests", () => {
  for (const [target, task] of [["tooling-progress", "tooling"], ["material-request", "mi"], ["sample-progress", "sample"]]) {
    const h = workflowHarness();
    h.start(["tooling", "rubber"]);
    h.save("tooling"); h.save("rubber"); h.save("mi");
    h.api().advanceOrder("parallel-project", {}, { pic: "PIC", deadline: "", sampleNumber: "SAMPLE", notes: "Before" });
    let order = h.api().orders[0];
    assert.match(h.api().returnQcRevision(order.id, target, "", "stale"), /changed/i);
    assert.match(h.api().returnQcRevision(order.id, "offset-plate", "", order.updatedAt), /destination/i);
    h.failWrites(true);
    assert.match(h.api().returnQcRevision(order.id, target, "", order.updatedAt), /could not be saved/i);
    assert.equal(h.api().orders[0].stage, "quality-control");
    h.failWrites(false);
    assert.equal(h.api().returnQcRevision(order.id, target, "Fix", order.updatedAt), "");
    order = h.api().orders[0];
    assert.equal(order.stage, target);
    assert.ok(order.qcRevisions[0].previousData);
    if (task !== "sample") h.save(task);
    order = h.api().orders[0];
    assert.equal(order.stage, "sample-progress", target);
    h.api().advanceOrder(order.id, {}, { pic: "PIC", deadline: "", sampleNumber: "SAMPLE", notes: "After" });
    assert.equal(h.api().orders[0].stage, "quality-control");
  }
});

test("QC can reopen Rubber and Tooling together without releasing the project early", () => {
  for (const sequence of [["rubber", "tooling"], ["tooling", "rubber"]]) {
    const h = workflowHarness();
    h.start(["tooling", "rubber"]);
    h.save("tooling"); h.save("rubber"); h.save("mi");
    h.api().advanceOrder("parallel-project", {}, { pic: "PIC", deadline: "", sampleNumber: "SAMPLE", notes: "Before" });
    let order = h.api().orders[0];
    assert.equal(h.api().returnQcRevision(order.id, ["rubber-order-setting", "tooling-progress"], "Fix both", order.updatedAt), "");
    order = h.api().orders[0];
    assert.deepEqual(order.qcRevisions.map((item) => item.label), ["Order Tooling", "Order Rubber"]);
    assert.equal(order.qcRevisions[0].previousData.remark, "tooling latest input");
    assert.equal(order.qcRevisions[1].previousData.remark, "rubber latest input");
    assert.equal(h.queue.convertingRequirementEditError(order, "tooling"), "");
    assert.equal(h.queue.convertingRequirementEditError(order, "rubber"), "");
    assert.equal(h.save(sequence[0]), "");
    assert.notEqual(h.api().orders[0].stage, "sample-progress");
    assert.equal(h.save(sequence[1]), "");
    order = h.api().orders[0];
    assert.equal(order.stage, "sample-progress");
    h.api().advanceOrder(order.id, {}, { pic: "PIC", deadline: "", sampleNumber: "SAMPLE", notes: "After" });
    order = h.api().orders[0];
    assert.equal(order.stage, "quality-control");
    assert.equal(order.qcRevisionTargets, undefined);
    assert.equal(order.qcRevisions.length, 2);
  }
});

test("Sample Decision sends multiple selected Converting steps back and retains the decision history", async () => {
  const h = workflowHarness();
  h.start(["tooling", "rubber"]);
  h.save("tooling"); h.save("rubber"); h.save("mi");
  h.api().advanceOrder("parallel-project", {}, { pic: "PIC", deadline: "", sampleNumber: "SAMPLE", notes: "Before" });
  h.api().advanceOrder("parallel-project");
  h.loginAs("QC", "qc");
  await finishReport(h.api(), h.api().orders[0]);
  assert.equal(await h.api().submitSample("parallel-project", "2026-10-30"), "");
  h.loginAs("Farhan", "design");
  let order = h.api().orders[0];
  assert.equal(order.stage, "sample-completed");
  assert.match(h.api().returnSampleRevision(order.id, [], "", order.updatedAt), /destination/i);
  assert.match(h.api().returnSampleRevision(order.id, ["rubber-order-setting"], "", "stale"), /changed/i);
  h.failWrites(true);
  assert.match(h.api().returnSampleRevision(order.id, ["rubber-order-setting"], "", order.updatedAt), /could not be saved/i);
  assert.equal(h.api().orders[0].stage, "sample-completed");
  h.failWrites(false);
  assert.equal(h.api().returnSampleRevision(order.id, ["rubber-order-setting", "tooling-progress"], "Fix both", order.updatedAt), "");
  order = h.api().orders[0];
  assert.equal(order.stage, "tooling-progress");
  assert.deepEqual(order.qcRevisions.map((item) => item.source), ["sample-decision", "sample-decision"]);
  assert.equal(order.processHistory.at(-1).process, "sample_decision");
  assert.equal(order.processHistory.at(-1).status, "revision");
  assert.match(order.processHistory.at(-1).changeSummary, /Order Tooling, Order Rubber/);
  assert.equal(h.save("rubber"), "");
  assert.notEqual(h.api().orders[0].stage, "sample-progress");
  assert.equal(h.save("tooling"), "");
  assert.equal(h.api().orders[0].stage, "sample-progress");
  h.api().advanceOrder(order.id, {}, { pic: "PIC", deadline: "", sampleNumber: "SAMPLE", notes: "After" });
  assert.equal(h.api().orders[0].stage, "quality-control");
  assert.equal(h.api().orders[0].qcRevisions[0].previousData.remark, "tooling latest input");
});

test("history follows the logged-in user across account changes without rewriting earlier events", () => {
  const h = workflowHarness();
  h.start(["tooling", "rubber"]);
  const originalHistory = structuredClone(h.api().orders[0].processHistory);
  assert.ok(originalHistory.length >= 2);
  assert.ok(originalHistory.every(entry => entry.user === "Farhan"));

  for (const [name, task] of [["Jose", "tooling"], ["Anantha", "rubber"], ["Anantha", "mi"]]) {
    h.loginAs(name);
    const before = h.api().orders[0].processHistory.length;
    h.save(task);
    const added = h.api().orders[0].processHistory.slice(before);
    assert.ok(added.length > 0);
    assert.ok(added.every(entry => entry.user === name));
  }
  const beforeQc = h.api().orders[0].processHistory.length;
  h.loginAs("Anisa");
  h.api().moveOrderToStage("parallel-project", "quality-control", { pic: "Different PIC", description: "QC handoff" });
  const final = h.api().orders[0].processHistory;
  assert.ok(final.slice(beforeQc).every(entry => entry.user === "Anisa"));
  assert.ok(final.slice(beforeQc).length >= 2);
  assert.deepEqual(final.slice(0, originalHistory.length), originalHistory);
});

test("project creation and drawing status audit use the account rather than project PIC", () => {
  const h = workflowHarness();
  const { createEmptyProjectFormDraft } = h.load(path.resolve(__dirname, "../src/app/(workspace)/orders/components/project-form-config.ts"));
  const values = createEmptyProjectFormDraft();
  values.preparationType = "converting";
  values.convertingRoute = "by_production";
  values.pic = "Different PIC";
  values.mainData.component = "Audit test";
  values.mainData.custName = "Customer";
  h.loginAs("Anantha");
  h.api().addProject(values);
  const created = h.api().orders[0];
  assert.equal(created.processHistory.at(-1).user, "Anantha");
  h.loginAs("Farhan");
  h.api().updateDrawingStatus(created.id, "drawing_available");
  assert.equal(h.api().orders[0].processHistory.at(-1).user, "Farhan");
  assert.equal(h.api().orders[0].processHistory[0].user, "Anantha");
});

test("manual Save Draft activation matches direct Converting and Offset entry", () => {
  for (const [type, route] of [["converting", "by_design"], ["converting", "by_production"], ["offset", ""]]) {
    const h = workflowHarness();
    h.states[0] = [];
    const { createEmptyProjectFormDraft } = h.load(path.resolve(__dirname, "../src/app/(workspace)/orders/components/project-form-config.ts"));
    const values = createEmptyProjectFormDraft();
    Object.assign(values, { preparationType: type, convertingRoute: route });
    Object.assign(values.mainData, { mcNo: "00042", custName: `Direct ${type} ${route}`, partNo: "DIRECT-42", component: "Box" });
    assert.equal(h.api().addProject(values), "");
    const direct = h.api().orders[0];
    const draftValues = { ...values, preparationType: "", convertingRoute: "", mainData: { ...values.mainData,
      custName: `Draft ${type} ${route}`, partNo: "" } };
    assert.equal(h.api().addProject(draftValues, "save"), "");
    const draft = h.api().orders[0];
    assert.equal(draft.workflow.currentStatus, "draft");
    assert.equal(draft.stage, "order");
    assert.deepEqual(draft.workflow.preparationOrders, []);
    assert.equal(h.api().editProject(draft.id, { ...values, mainData: { ...draftValues.mainData, partNo: "DRAFT-42" } }, undefined, "activate"), "");
    const active = h.api().orders[0];
    for (const key of ["stage", "process", "status", "progress"]) assert.equal(active[key], direct[key]);
    assert.equal(active.id, draft.id);
    assert.equal(active.no, draft.no);
    assert.equal(active.mainData.partNo, "DRAFT-42");
    assert.equal(active.processHistory.filter((event) => event.process === "Prepress").length, type === "offset" ? 1 : 0);
    assert.match(h.api().editProject(active.id, values, undefined, "activate"), /not a Draft/);
  }
});

test("local Version Up keeps a completed source and starts fresh production preparations", () => {
  const h = workflowHarness();
  h.states[0] = [];
  const { createEmptyProjectFormDraft } = h.load(path.resolve(__dirname, "../src/app/(workspace)/orders/components/project-form-config.ts"));
  const values = createEmptyProjectFormDraft();
  values.preparationType = "converting";
  values.convertingRoute = "by_production";
  Object.assign(values.mainData, { custName: "Archive", partNo: "PN-ARCHIVE", component: "Box" });
  assert.equal(h.api().addProject(values), "");
  const source = h.api().orders[0];
  h.states[0] = [{ ...source, stage: "completed", workflow: { ...source.workflow, currentStatus: "completed" } }];
  const request = { ...values, entryType: "version_up", previousProjectCode: source.no,
    mainData: { ...values.mainData, boardQua: "Ivory" } };
  assert.equal(h.api().addProject(request), "");
  const [version, original] = h.api().orders;
  assert.equal(version.sourceProjectId, source.id);
  assert.equal(version.lineage.rootProjectNo, source.no);
  assert.equal(version.lineage.versionNumber, 1);
  assert.notEqual(version.no, source.no);
  assert.equal(version.process, "Version Up");
  assert.equal(version.status, "Version Up");
  assert.deepEqual(version.workflow.preparationOrders, ["tooling", "rubber"]);
  assert.equal(version.workflow.materialRequested, true);
  assert.equal(version.toolingOrders[0].status, "ordered");
  assert.equal(version.toolingOrders[0].continued, false);
  assert.equal(version.toolingOrders[0].arrivalDate, null);
  assert.equal(version.workflow.drawingLink, null);
  assert.equal(original.id, source.id);
  assert.equal(original.workflow.currentStatus, "completed");
});

test("Offset Dimensions match Converting, retain all values, and keep Weight optional", () => {
  const h = workflowHarness();
  const config = h.load(path.resolve(__dirname, "../src/app/(workspace)/orders/components/project-form-config.ts"));
  const values = config.createEmptyProjectFormDraft();
  values.preparationType = "offset";
  values.mainData.component = "Offset carton";
  values.mainData.custName = "Customer";
  Object.assign(values.mainData, {
    width: "210", length: "297", dieCutSht: "4", iSizeL: "200",
    iSizeW: "150", iSizeH: "80", weight: "", fgWeight: "0.45",
  });

  const dimensions = (draft) => config.getProjectFormConfig(draft)
    .find((section) => section.id === "dimensions").fields;
  const convertingValues = { ...values, preparationType: "converting", convertingRoute: "by_design" };
  const offsetDimensions = dimensions(values);
  const convertingDimensions = dimensions(convertingValues);

  assert.deepEqual(offsetDimensions.map((field) => [field.key, field.label, field.type]), convertingDimensions.map((field) => [field.key, field.label, field.type]));
  assert.deepEqual(offsetDimensions.map((field) => field.key), ["width", "length", "dieCutSht", "iSizeL", "iSizeW", "iSizeH", "weight", "fgWeight"]);
  assert.equal(offsetDimensions.find((field) => field.key === "weight").required, false);
  assert.equal(convertingDimensions.find((field) => field.key === "weight").required, false);

  h.api().addProject(values);
  const created = h.api().orders[0];
  for (const key of offsetDimensions.map((field) => field.key)) {
    assert.equal(created.mainData[key], values.mainData[key]);
  }

  const edited = { ...values, mainData: { ...created.mainData, iSizeH: "85", fgWeight: "0.48" } };
  h.api().editProject(created.id, edited);
  const saved = h.api().orders[0];
  assert.equal(saved.mainData.iSizeH, "85");
  assert.equal(saved.mainData.fgWeight, "0.48");
});

test("Converting saves without Weight and keeps Finishing separate in Printing & Colour", () => {
  const h = workflowHarness();
  const config = h.load(path.resolve(__dirname, "../src/app/(workspace)/orders/components/project-form-config.ts"));
  const draft = config.createEmptyProjectFormDraft();
  draft.preparationType = "converting";
  draft.convertingRoute = "by_design";
  Object.assign(draft.mainData, { component: "Box", custName: "Customer", weight: "", printing: "No", finishing: "Glossy" });

  const sections = config.getProjectFormConfig(draft);
  const printing = sections.find((section) => section.id === "printing-colour").fields;
  const production = sections.find((section) => section.id === "production-finishing").fields;
  assert.equal(printing.filter((field) => field.key === "finishing").length, 1);
  assert.ok(printing.some((field) => field.key === "printing"));
  assert.ok(!production.some((field) => field.key === "finishing"));
  assert.equal(config.isFieldRequired(sections.find((section) => section.id === "dimensions").fields.find((field) => field.key === "weight"), draft), false);

  h.api().addProject(draft);
  assert.equal(h.api().orders[0].mainData.weight, "");
  assert.equal(h.api().orders[0].mainData.finishing, "Glossy");
  assert.equal(h.api().orders[0].mainData.printing, "No");

  const offset = { ...draft, preparationType: "offset" };
  assert.ok(!config.getProjectFormConfig(offset).find((section) => section.id === "printing-colour").fields.some((field) => field.key === "finishing"));
});

test("local project codes use annual SYYXXXX sequence without changing old codes", () => {
  const h = workflowHarness();
  const { nextOrderCode } = h.load(path.resolve(__dirname, "../src/context/workflow-provider.tsx"));
  const december = new Date("2026-12-31T16:59:59Z");
  const january = new Date("2026-12-31T17:00:00Z");
  const existing = [
    { no: "2611001" },
    { no: "S260001" },
    { no: "S260003" },
    { no: "PSR#260860" },
  ];

  assert.equal(nextOrderCode(existing, december), "S260004");
  assert.equal(nextOrderCode(existing, january), "S270001");
  assert.throws(() => nextOrderCode([{ no: "S269999" }], december), /exhausted/);
  assert.equal(existing[3].no, "PSR#260860");

  const { createEmptyProjectFormDraft } = h.load(path.resolve(__dirname, "../src/app/(workspace)/orders/components/project-form-config.ts"));
  const values = createEmptyProjectFormDraft();
  values.preparationType = "converting";
  values.convertingRoute = "by_design";
  values.mainData.component = "Sequential Code";
  values.mainData.custName = "Customer";
  h.states[0] = [];
  h.api().addProject(values);
  h.api().addProject(values);
  const [second, first] = h.api().orders;
  assert.match(first.no, /^S\d{6}$/);
  assert.match(second.no, /^S\d{6}$/);
  assert.equal(Number(second.no.slice(-4)), Number(first.no.slice(-4)) + 1);
  assert.notEqual(first.id, second.id);
});

test("legacy PSR Sample Numbers migrate to monthly Sample Numbers without changing project IDs or lineage", () => {
  const h = workflowHarness();
  const { migrateLegacyProjectCodes } = h.load(path.resolve(__dirname, "../src/context/workflow-provider.tsx"));
  const original = structuredClone(h.api().orders[0]);
  const legacy = {
    ...original,
    id: "stable-project-id",
    no: "PSR#260860",
    createdAt: "2026-11-18T00:00:00.000Z",
    mainData: { ...original.mainData, mcNo: "PSR#260860" },
    lineage: { entryType: "new", rootProjectNo: "PSR#260860", sourceProjectNo: null, versionNumber: 0 },
  };
  const migrated = migrateLegacyProjectCodes([legacy])[0];
  assert.equal(migrated.id, "stable-project-id");
  assert.equal(migrated.no, "2611001");
  assert.equal(migrated.mainData.mcNo, "2611001");
  assert.equal(migrated.lineage.rootProjectNo, "2611001");
});

function permutations(items) {
  return items.length === 0 ? [[]] : items.flatMap((item, index) =>
    permutations(items.filter((_, i) => i !== index)).map((rest) => [item, ...rest]));
}

for (const kinds of [[], ["rubber"], ["tooling"], ["rubber", "tooling"]]) {
  for (const sequence of permutations([...kinds, "mi"])) {
    test(`shared project waits for all tasks: ${sequence.join(" -> ")}`, () => {
      const h = workflowHarness();
      h.start(kinds);
      sequence.forEach((task, index) => {
        const before = h.api().orders[0];
        for (const kind of kinds) assert.equal(h.queue.isInRequirementQueue(before, kind), true);
        assert.equal(h.queue.materialRequestQueueEntries(before).length, 1);
        h.save(task);
        const orders = h.api().orders;
        assert.equal(orders.length, 1);
        const project = orders[0];
        assert.equal(project.id, "parallel-project");
        if (index < sequence.length - 1) {
          assert.notEqual(project.stage, "sample-progress");
          for (const kind of kinds) assert.equal(h.queue.isInRequirementQueue(project, kind), true);
          assert.equal(h.queue.materialRequestQueueEntries(project).length, 1);
        } else {
          assert.equal(project.stage, "sample-progress");
          for (const kind of kinds) {
            assert.equal(h.queue.isInRequirementQueue(project, kind), false);
            assert.equal(project[kind === "tooling" ? "toolingOrders" : "rubberOrders"].at(-1).remark, kind + " latest input");
          }
          assert.equal(h.queue.materialRequestQueueEntries(project).length, 0);
          assert.equal(project.materialRequests.at(-1).remark, "MI latest input");
          assert.equal(project.processHistory.filter((item) => item.changeSummary === "Moved to Sample Process.").length, 1);
          const { SampleProgressDetails } = h.load(path.resolve(__dirname, "../src/components/shared/workflow/details/sample-progress-details.tsx"));
          const html = require("react-dom/server").renderToStaticMarkup(SampleProgressDetails({ order: project }));
          for (const kind of kinds) assert.ok(html.includes(kind + " latest input"));
          assert.ok(html.includes("MI latest input"));
        }
      });
    });
  }
}

test("draft saves and incomplete statuses cannot release the shared project", () => {
  const h = workflowHarness();
  h.start(["rubber", "tooling"]);
  assert.equal(h.save("rubber", false), "");
  h.save("tooling");
  h.save("mi", false);
  assert.notEqual(h.api().orders[0].stage, "sample-progress");
  h.save("mi", true, "draft");
  assert.notEqual(h.api().orders[0].stage, "sample-progress");
  assert.match(h.save("rubber", true, "ordered"), /Received/);
  h.save("mi");
  assert.notEqual(h.api().orders[0].stage, "sample-progress");
  assert.match(h.save("rubber", true, "available"), /valid Status/);
  assert.equal(h.save("rubber"), "");
  assert.equal(h.api().orders[0].stage, "sample-progress");
});

for (const status of ["released", "received"]) {
  test(`Converting By Design continues MI alone from Incoming Design to Sample Progress with ${status}`, () => {
    const h = workflowHarness();
    h.start([], "by_design");
    const order = () => h.api().orders[0];
    assert.equal(order().stage, "design-progress");
    assert.equal(h.queue.materialRequestQueueEntries(order()).length, 1);
    assert.equal(h.queue.isInRequirementQueue(order(), "tooling"), false);
    assert.equal(h.queue.isInRequirementQueue(order(), "rubber"), false);
    h.save("mi", false, status);
    assert.equal(order().stage, "design-progress");
    h.save("mi", true, "requested");
    assert.equal(order().stage, "design-progress");
    h.save("mi", true, status);
    assert.equal(order().stage, "sample-progress");
    assert.equal(order().workflow.materialReady, true);
    assert.equal(h.queue.materialRequestQueueEntries(order()).length, 0);
    assert.equal(order().materialRequests.at(-1).status, status);
    assert.equal(h.api().orders.length, 1);
    h.api().advanceOrder(order().id, {}, { pic: "PIC", deadline: "", sampleNumber: "SAMPLE", notes: "Sample completed" });
    assert.equal(order().stage, "quality-control");
    h.api().advanceOrder(order().id);
    assert.equal(order().stage, "fa-report");
    assert.deepEqual(finishingQueues(h), [[order().id], [order().id]]);
  });
  test(`MI-only project reaches Sample Progress after ${status}, retaining latest MI input`, () => {
    const h = workflowHarness();
    h.start([]);
    const project = h.api().orders[0];
    assert.equal(h.queue.materialRequestQueueEntries(project).length, 1);
    assert.equal(h.queue.isInRequirementQueue(project, "rubber"), false);
    assert.equal(h.queue.isInRequirementQueue(project, "tooling"), false);
    h.save("mi", false, status);
    assert.notEqual(h.api().orders[0].stage, "sample-progress");
    for (const pendingStatus of ["draft", "requested", "on_hold"]) {
      h.save("mi", true, pendingStatus);
      assert.notEqual(h.api().orders[0].stage, "sample-progress");
      assert.equal(h.queue.materialRequestQueueEntries(h.api().orders[0]).length, 1);
    }
    h.save("mi", true, status);
    const completed = h.api().orders[0];
    assert.equal(completed.stage, "sample-progress");
    assert.equal(h.api().orders.length, 1);
    assert.equal(completed.materialRequests.at(-1).status, status);
    assert.equal(h.queue.materialRequestQueueEntries(completed).length, 0);
    const { SampleProgressDetails } = h.load(path.resolve(__dirname, "../src/components/shared/workflow/details/sample-progress-details.tsx"));
    const html = require("react-dom/server").renderToStaticMarkup(SampleProgressDetails({ order: completed }));
    assert.ok(html.includes("MI latest input"));
    assert.ok(!html.includes("Tooling Details"));
    assert.ok(!html.includes("Rubber Details"));
  });
}

test("generic handoff cannot bypass unfinished parallel preparation", () => {
  const h = workflowHarness();
  h.start(["rubber"]);
  h.api().moveOrderToStage("parallel-project", "material-request");
  h.api().advanceOrder("parallel-project");
  assert.equal(h.api().orders[0].stage, "material-request");
});

test("repeat orders after Sample Progress retain a single project without reentering preparation", () => {
  const h = workflowHarness();
  h.start(["rubber"]);
  h.save("rubber"); h.save("mi"); h.save("rubber", false, "ordered", "repeat");
  assert.equal(h.api().orders.length, 1);
  assert.equal(h.api().orders[0].stage, "sample-progress");
  assert.equal(h.queue.isInRequirementQueue(h.api().orders[0], "rubber"), false);
  assert.equal(h.queue.materialRequestQueueEntries(h.api().orders[0]).length, 0);
});

test("Converting completion filters distinguish drafts, independent completions, repeat orders, and cancellation", () => {
  const h = workflowHarness();
  const { normalizePersistedOrder } = h.load(path.resolve(__dirname, "../src/context/workflow-provider.tsx"));
  const latest = () => normalizePersistedOrder(JSON.parse(JSON.stringify(h.api().orders[0])));
  h.start(["tooling", "rubber"]);
  h.save("tooling", false);
  assert.equal(h.queue.hasConvertingRequirementCompletion(latest(), "tooling"), false);
  h.save("tooling");
  assert.equal(h.queue.hasConvertingRequirementCompletion(latest(), "tooling"), true);
  assert.equal(h.queue.hasConvertingRequirementCompletion(latest(), "rubber"), false);
  h.save("rubber");
  h.save("mi");
  assert.equal(latest().stage, "sample-progress");
  for (const kind of ["tooling", "rubber"]) {
    assert.equal(h.queue.isInRequirementQueue(latest(), kind), false);
    assert.equal(h.queue.isInConvertingRequirementHistory(latest(), kind), true);
    assert.equal(h.queue.hasConvertingRequirementCompletion(latest(), kind), true);
  }
  assert.equal(h.save("tooling", false, "received", "repeat"), "");
  assert.equal(h.queue.convertingRequirementEditError(latest(), "tooling"), "");
  assert.equal(h.save("tooling", false, "ordered"), "");
  assert.equal(latest().toolingOrders.length, 2);
  assert.equal(h.save("tooling", false), "");
  assert.equal(latest().toolingOrders.at(-1).status, "received");
  assert.equal(h.queue.hasConvertingRequirementCompletion(latest(), "tooling"), false);
  assert.equal(h.queue.hasConvertingRequirementCompletion(latest(), "rubber"), true);
  assert.equal(h.api().cancelIncomingProject("parallel-project", "Customer cancelled"), "");
  assert.equal(h.queue.hasConvertingRequirementCompletion(latest(), "rubber"), false);
  assert.equal(latest().rubberOrders.at(-1).continued, true);
});

test("Order Tooling queue status mirrors the latest selected requirement status", () => {
  const h = workflowHarness();
  h.start(["tooling"]);

  h.save("tooling", false, "ordered");
  assert.equal(
    h.queue.requirementQueueDisplay(h.api().orders[0], "tooling").status,
    "Ordered",
  );

  const legacy = h.api().orders[0];
  legacy.toolingOrders.at(-1).status = "available";
  assert.equal(
    h.queue.requirementQueueDisplay(h.api().orders[0], "tooling").status,
    "-",
  );
});

test("Order Rubber queue status mirrors the latest selected requirement status", () => {
  const h = workflowHarness();
  h.start(["rubber"]);

  h.save("rubber", false, "ordered");
  assert.equal(
    h.queue.requirementQueueDisplay(h.api().orders[0], "rubber").status,
    "Ordered",
  );

  const legacy = h.api().orders[0];
  legacy.rubberOrders.at(-1).status = "available";
  assert.equal(
    h.queue.requirementQueueDisplay(h.api().orders[0], "rubber").status,
    "-",
  );
});

test("Material Request queue status mirrors the latest selected MI status", () => {
  const h = workflowHarness();
  h.start(["tooling"]);

  h.save("mi", false, "released");
  let queueEntries = h.queue.materialRequestQueueEntries(h.api().orders[0]);
  assert.equal(queueEntries.length, 1);
  assert.equal(queueEntries[0].status, "Released");

  h.save("mi", false, "requested");
  queueEntries = h.queue.materialRequestQueueEntries(h.api().orders[0]);
  assert.equal(queueEntries.length, 1);
  assert.equal(queueEntries[0].status, "Requested");
});

test("Save Draft updates Tooling without forwarding its workflow", () => {
  const h = workflowHarness();
  h.start(["tooling"]);
  const prepared = h.api().orders[0];
  h.states[0] = [{
    ...prepared,
    stage: "converting-production",
    workflow: {
      ...prepared.workflow,
      materialRequested: false,
      toolingForwarded: false,
      toolingReady: false,
      currentStatus: "in_progress",
    },
  }];
  const draft = {
    requirementType: "Auto Peeling",
    status: "ordered",
    requestedBy: "PIC",
    supplier: "Supplier",
    orderDate: "2026-10-29",
    expectedDate: "2026-11-04",
    arrivalDate: null,
    invoiceNumber: "INV-DRAFT",
    price: "100",
    remark: "Initial tooling draft",
  };

  h.api().saveToolingRequirement("parallel-project", draft, false, "draft");
  h.api().saveToolingRequirement("parallel-project", { ...draft, remark: "Revised tooling draft" }, false, "draft");

  const saved = h.api().orders[0];
  assert.equal(saved.stage, "converting-production");
  assert.equal(saved.workflow.toolingForwarded, false);
  assert.equal(saved.toolingOrders.length, 1);
  assert.equal(saved.toolingOrders[0].remark, "Revised tooling draft");
});

test("Tooling Save & Continue only forwards a ready non-parallel requirement", () => {
  const h = workflowHarness();
  h.start(["tooling"]);
  const prepared = h.api().orders[0];
  h.states[0] = [{
    ...prepared,
    stage: "converting-production",
    workflow: {
      ...prepared.workflow,
      materialRequested: false,
      toolingForwarded: false,
      toolingReady: false,
      currentStatus: "in_progress",
    },
  }];
  const requirement = {
    requirementType: "Auto Peeling",
    status: "ordered",
    requestedBy: "PIC",
    supplier: "Supplier",
    orderDate: "2026-10-29",
    expectedDate: "2026-11-04",
    arrivalDate: null,
    invoiceNumber: "INV-CONTINUE",
    price: "100",
    remark: "Awaiting tooling",
  };

  h.api().saveToolingRequirement("parallel-project", requirement, true, "draft");
  const pending = h.api().orders[0];
  assert.equal(pending.stage, "converting-production");
  assert.equal(pending.workflow.toolingForwarded, false);

  h.api().saveToolingRequirement("parallel-project", { ...requirement, status: "received", arrivalDate: "2026-11-04" }, true, "draft");
  const continued = h.api().orders[0];
  assert.equal(continued.workflow.toolingForwarded, true);
  assert.equal(continued.stage, "sample-progress");
});

test("Rubber Save Draft and Save & Continue follow the same workflow rules", () => {
  const h = workflowHarness();
  h.start(["rubber"]);
  const prepared = h.api().orders[0];
  h.states[0] = [{
    ...prepared,
    stage: "converting-production",
    workflow: {
      ...prepared.workflow,
      materialRequested: false,
      rubberForwarded: false,
      rubberReady: false,
      currentStatus: "in_progress",
    },
  }];
  const requirement = {
    requirementType: "Rubber 4MM",
    status: "ordered",
    requestedBy: "PIC",
    supplier: "Supplier",
    orderDate: "2026-10-29",
    expectedDate: "2026-11-04",
    arrivalDate: null,
    invoiceNumber: "INV-RUBBER",
    price: "100",
    remark: "Initial rubber draft",
  };

  h.api().saveRubberRequirement("parallel-project", requirement, false, "draft");
  h.api().saveRubberRequirement("parallel-project", { ...requirement, remark: "Revised rubber draft" }, false, "draft");
  const saved = h.api().orders[0];
  assert.equal(saved.stage, "converting-production");
  assert.equal(saved.workflow.rubberForwarded, false);
  assert.equal(saved.rubberOrders.length, 1);
  assert.equal(saved.rubberOrders[0].remark, "Revised rubber draft");

  h.api().saveRubberRequirement("parallel-project", requirement, true, "draft");
  const pending = h.api().orders[0];
  assert.equal(pending.stage, "converting-production");
  assert.equal(pending.workflow.rubberForwarded, false);

  h.api().saveRubberRequirement("parallel-project", { ...requirement, status: "received", arrivalDate: "2026-11-04" }, true, "draft");
  const continued = h.api().orders[0];
  assert.equal(continued.workflow.rubberForwarded, true);
  assert.equal(continued.stage, "sample-progress");
});

test("repeat Tooling and Rubber orders remain limited to existing By Production projects", () => {
  const h = workflowHarness();
  h.start(["tooling", "rubber"]);
  h.save("tooling"); h.save("rubber"); h.save("mi");

  const project = h.api().orders[0];
  assert.equal(project.stage, "sample-progress");
  assert.equal(h.queue.canRecordConvertingRequirement(project, "tooling"), true);
  assert.equal(h.queue.canRecordConvertingRequirement(project, "rubber"), true);

  const toolingCount = project.toolingOrders.length;
  const rubberCount = project.rubberOrders.length;
  h.save("tooling", false, "ordered", "repeat");
  h.save("rubber", false, "ordered", "repeat");

  const repeated = h.api().orders[0];
  assert.equal(h.api().orders.length, 1);
  assert.equal(repeated.stage, "sample-progress");
  assert.equal(repeated.toolingOrders.length, toolingCount + 1);
  assert.equal(repeated.rubberOrders.length, rubberCount + 1);

  const byDesign = {
    ...repeated,
    workflow: { ...repeated.workflow, convertingRoute: "by_design" },
  };
  const offset = {
    ...repeated,
    workflow: { ...repeated.workflow, preparationType: "offset", convertingRoute: null },
  };
  assert.equal(h.queue.canRecordConvertingRequirement(byDesign, "tooling"), false);
  assert.equal(h.queue.canRecordConvertingRequirement(byDesign, "rubber"), false);
  assert.equal(h.queue.canRecordConvertingRequirement(offset, "tooling"), false);
  assert.equal(h.queue.canRecordConvertingRequirement(offset, "rubber"), false);
});

test("cancelled projects leave every preparation queue", () => {
  const h = workflowHarness();
  h.start(["rubber", "tooling"]);
  h.api().cancelProject("parallel-project", "Cancelled by customer");
  const order = h.api().orders[0];
  assert.equal(h.queue.isInRequirementQueue(order, "rubber"), false);
  assert.equal(h.queue.isInRequirementQueue(order, "tooling"), false);
  assert.equal(h.queue.materialRequestQueueEntries(order).length, 0);
});

test("completed preparation rejects direct, stale, and Incoming Design updates", () => {
  const h = workflowHarness();
  h.start(["rubber"]);
  const snapshot = h.queue.convertingRequirementSnapshot(h.api().orders[0], "rubber");
  h.save("rubber");
  const before = structuredClone(h.api().orders[0]);
  const values = { ...before.rubberOrders.at(-1), status: "ordered" };
  assert.match(h.api().updateIncomingRequirementDetails("parallel-project", "rubber", values), /already been completed/);
  assert.match(h.api().saveRubberRequirement("parallel-project", values, false), /already been completed/);
  assert.match(h.api().saveRubberRequirement("parallel-project", values, false, "draft", snapshot), /already been completed/);
  assert.match(h.api().completeIncomingPreparation("parallel-project", {
    route: "by_production", preparationOrders: ["rubber"], materialRequested: true, rubberRequirement: values, remark: "",
  }), /completed order/);
  assert.deepEqual(h.api().orders[0], before);
  h.save("mi");
  assert.equal(h.api().orders[0].stage, "sample-progress");
});

test("legacy requirement evidence and downstream edit access are resolved per purchase and kind", () => {
  const h = workflowHarness();
  h.start(["tooling", "rubber"]);
  h.save("tooling");
  h.save("rubber");
  h.save("mi");
  const project = h.api().orders[0];
  for (const kind of ["tooling", "rubber"]) {
    const key = kind === "tooling" ? "toolingOrders" : "rubberOrders";
    const [finished] = project[key];
    const unmarked = { ...finished, continued: undefined };
    const legacy = { ...project, [key]: [unmarked], processHistory: [] };
    assert.equal(h.queue.hasConvertingRequirementCompletion(legacy, kind), true);
    assert.equal(h.queue.convertingRequirementEditError(legacy, kind), h.queue.convertingRequirementLockedMessage);

    const multi = { ...legacy, [key]: [{ ...unmarked, sequence: 1 }, { ...unmarked, sequence: 2 }] };
    assert.equal(h.queue.hasConvertingRequirementCompletion(multi, kind), false);
    assert.match(h.queue.convertingRequirementEditError(multi, kind), /current stage/);
    const activity = { process: `${kind}_requirement`, status: "received", changeSummary: `${kind === "tooling" ? "Tooling" : "Rubber"} order #2 completed.` };
    assert.equal(h.queue.hasConvertingRequirementCompletion({ ...multi, processHistory: [activity] }, kind), true);
    assert.equal(h.queue.hasConvertingRequirementCompletion({ ...multi, processHistory: [activity, { ...activity, changeSummary: "Unbound legacy update" }] }, kind), false);

    const repeat = { ...multi, [key]: [finished, { ...unmarked, sequence: 2, status: "ordered", continued: false }] };
    assert.equal(h.queue.convertingRequirementEditError(repeat, kind), "");
    const otherBranch = { ...repeat, sourceProjectId: project.id, requirementBranch: kind === "tooling" ? "rubber" : "tooling" };
    assert.match(h.queue.convertingRequirementEditError(otherBranch, kind), /current stage/);
  }
});

test("a failed Converting Continue leaves the last saved draft editable and can be retried", () => {
  const h = workflowHarness();
  for (const kind of ["tooling", "rubber"]) {
    h.start([kind]);
    assert.equal(h.save(kind, false), "");
    const draft = structuredClone(h.api().orders[0]);
    h.failWrites(true);
    assert.match(h.save(kind), /could not be saved/);
    assert.deepEqual(h.api().orders[0], draft);
    assert.equal(h.queue.convertingRequirementEditError(h.api().orders[0], kind), "");
    h.failWrites(false);
    assert.equal(h.save(kind), "");
    assert.match(h.queue.convertingRequirementEditError(h.api().orders[0], kind), /already been completed/);
  }
});

test("Offset Material readiness remains in its own queue without downstream routing", () => {
  const h = workflowHarness();
  h.start(["rubber"]);
  const order = h.states[0][0];
  h.states[0] = [{ ...order, stage: "offset-material-request", workflow: {
    ...order.workflow, preparationType: "offset", convertingRoute: null, preparationOrders: [], productionOrder: null,
  } }];
  h.save("mi");
  assert.equal(h.api().orders[0].stage, "offset-material-request");
  assert.equal(h.api().orders[0].workflow.materialReady, true);
});

test("Offset MI retains legacy next-step metadata without activating its route", () => {
  const h = workflowHarness();
  h.start(["rubber"]);
  const order = h.states[0][0];
  h.states[0] = [{ ...order, id: "offset-mi-next-step", stage: "offset-material-request", workflow: {
    ...order.workflow, preparationType: "offset", convertingRoute: null, preparationOrders: [], productionOrder: null,
  } }];
  const values = {
    miNumber: "OMI-TEST", status: "released", requestedBy: "PIC", requestDate: "2026-11-23",
    material: "Ivory", quantity: "1000", unit: "sheet", remark: "Material ready", offsetNextStep: "varnish",
  };

  h.api().saveMaterialRequest("offset-mi-next-step", values, true);
  let saved = h.api().orders[0];
  assert.equal(saved.stage, "offset-material-request");
  assert.equal(saved.materialRequests.at(-1).offsetNextStep, "varnish");
  assert.doesNotMatch(saved.processHistory.findLast((entry) => entry.process === "material_request").changeSummary, /Next step:/);

  h.api().saveMaterialRequest("offset-mi-next-step", { ...values, offsetNextStep: "tooling_plate" }, true);
  saved = h.api().orders[0];
  assert.equal(saved.stage, "offset-material-request");
  assert.equal(saved.materialRequests.at(-1).offsetNextStep, "tooling_plate");
  assert.equal(saved.materialRequests.length, 1);
});

test("Offset Tooling / Plate stores one project-owned active record without changing project mainData", () => {
  const h = workflowHarness();
  const incoming = structuredClone(h.api().orders[0]);
  const mainData = { ...incoming.mainData, custName: "Offset Customer", component: "Offset carton", boardQua: "Ivory", imposition: "4 UP" };
  h.states[0] = [{
    ...incoming,
    id: "offset-tooling-test",
    stage: "offset-plate",
    mainData,
    processHistory: [],
    workflow: { ...incoming.workflow, preparationType: "offset", convertingRoute: null, currentStatus: "in_progress" },
  }];
  const values = {
    mcNo: "MC-PL-01", status: "ordered", grammage: "310 gsm", openWidth: "700", openLength: "1000",
    priority: "Hard", machine: "DC TMZ", orderDate: "2026-11-23", expectedDate: "2026-11-25", receivedDate: "2026-11-25",
    supplier: "Plate Supplier", invoiceNumber: "INV-PL-01", price: "500000", remark: "Tooling note",
  };

  h.api().createOffsetTooling("offset-tooling-test", values);
  let saved = h.api().orders[0];
  assert.equal(saved.stage, "offset-plate");
  assert.equal(saved.offsetToolingRecords.length, 1);
  assert.deepEqual({ ...saved.offsetToolingRecords[0], id: undefined, recordedAt: undefined, updatedBy: undefined }, { ...values, id: undefined, recordedAt: undefined, updatedBy: undefined });
  const firstToolingId = saved.offsetToolingRecords[0].id;
  assert.deepEqual(saved.mainData, mainData);
  assert.ok(saved.processHistory.some((entry) => entry.process === "offset_tooling"));

  h.api().createOffsetTooling("offset-tooling-test", { ...values, mcNo: "MC-PL-02", machine: "DC Flat" });
  saved = h.api().orders[0];
  assert.equal(saved.offsetToolingRecords.length, 1);
  assert.equal(saved.offsetToolingId, firstToolingId);
  h.api().updateOffsetTooling("offset-tooling-test", firstToolingId, { ...values, receivedDate: "2026-11-26" });
  saved = h.api().orders[0];
  assert.equal(saved.offsetToolingRecords.find((record) => record.id === firstToolingId).receivedDate, "2026-11-26");
});

test("manual Offset Tooling is retained independently without creating or changing a project", () => {
  const h = workflowHarness();
  const before = structuredClone(h.api().orders);
  h.api().createManualOffsetTooling({
    mcNo: "TOOL-MANUAL-01", customer: "Manual Customer", description: "Manual plate", material: "Ivory",
    imposition: "2 UP", pic: "PIC", status: "ordered", grammage: "310 gsm", openWidth: "700", openLength: "1000",
    priority: "Medium", machine: "DC Flat", orderDate: "", receivedDate: "", supplier: "", invoiceNumber: "", price: "", remark: "",
  });
  const current = h.api();
  assert.equal(current.orders.length, before.length);
  assert.deepEqual(current.orders, before);
  assert.equal(current.manualOffsetToolingRecords.length, 1);
  assert.equal(current.manualOffsetToolingRecords[0].mcNo, "TOOL-MANUAL-01");
  assert.equal(current.manualOffsetToolingRecords[0].receivedDate, "");
});

test("manual Offset Tooling cannot be selected by an Offset project", () => {
  const h = workflowHarness();
  const original = structuredClone(h.api().orders[0]);
  h.api().createManualOffsetTooling({
    mcNo: "TOOL-CATALOG-01", customer: "Catalog Customer", description: "Catalog carton", material: "Ivory",
    imposition: "4 UP", pic: "PIC", status: "ordered", grammage: "310 gsm", openWidth: "700", openLength: "1000",
    priority: "Medium", machine: "DC Flat", orderDate: "", receivedDate: "", supplier: "", invoiceNumber: "", price: "", remark: "",
  });
  h.states[0] = [{
    ...original,
    id: "offset-catalog-select-test",
    stage: "offset-plate",
    mainData: { ...original.mainData, custName: "Catalog Customer", boardQua: "Ivory", imposition: "4 UP" },
    processHistory: [],
    workflow: { ...original.workflow, preparationType: "offset", convertingRoute: null, currentStatus: "in_progress" },
  }];
  const selected = h.api().orders[0];
  assert.equal(selected.stage, "offset-plate");
  assert.equal(selected.offsetToolingId, undefined);
  assert.equal(selected.processHistory.length, 0);
});

test("received manual tooling remains independent from project history", () => {
  const h = workflowHarness();
  const original = structuredClone(h.api().orders[0]);
  const values = {
    mcNo: "TOOL-RECEIVED-01", customer: "Received Customer", description: "Carton", material: "Ivory",
    imposition: "2 UP", pic: "PIC", status: "ordered", grammage: "310 gsm", openWidth: "700", openLength: "1000",
    priority: "Medium", machine: "DC Flat", orderDate: "", receivedDate: "", supplier: "", invoiceNumber: "", price: "", remark: "",
  };
  h.api().createManualOffsetTooling(values);
  const toolingId = h.api().manualOffsetToolingRecords[0].id;
  h.states[0] = [{
    ...original, id: "offset-tooling-received-test", stage: "offset-plate", processHistory: [],
    mainData: { ...original.mainData, custName: "Received Customer", boardQua: "Ivory", imposition: "2 UP" },
    workflow: { ...original.workflow, preparationType: "offset", convertingRoute: null, currentStatus: "in_progress" },
  }];
  h.api().updateManualOffsetTooling(toolingId, { ...values, receivedDate: "2026-11-25", supplier: "Plate Supplier" });
  const current = h.api();
  assert.equal(current.manualOffsetToolingRecords[0].receivedDate, "2026-11-25");
  assert.equal(current.orders[0].stage, "offset-plate");
  assert.equal(current.orders[0].processHistory.length, 0);
});

test("new Offset projects route to Prepress automatically without changing identity or master data", () => {
  const h = workflowHarness();
  const { createEmptyProjectFormDraft } = h.load(path.resolve(__dirname, "../src/app/(workspace)/orders/components/project-form-config.ts"));
  const values = createEmptyProjectFormDraft();
  values.preparationType = "offset";
  values.mainData.component = "Offset carton";
  values.mainData.custName = "Offset Customer";
  values.mainData.pantoneCount = "2";
  values.mainData.specialColourCount = "1";
  values.mainData.emboss = "Yes";
  const masterData = structuredClone(values.mainData);
  const countBefore = h.api().orders.length;

  h.api().addProject(values);

  const created = h.api().orders[0];
  const { matchesProjectVisibility } = h.load(path.resolve(__dirname, "../src/lib/workflow/shared/active-project.ts"));
  assert.equal(h.api().orders.length, countBefore + 1);
  assert.equal(created.stage, "offset-prepress");
  assert.equal(matchesProjectVisibility(created, "active"), true);
  assert.equal(created.workflow.currentProcess, "Prepress");
  assert.equal(created.workflow.currentStatus, "waiting");
  assert.equal(created.workflow.progress, created.progress);
  assert.equal(created.no, created.mainData.mcNo);
  assert.equal(created.mainData.component, masterData.component);
  assert.equal(created.mainData.custName, masterData.custName);
  assert.equal(created.mainData.pantoneCount, masterData.pantoneCount);
  assert.equal(created.mainData.specialColourCount, masterData.specialColourCount);
  assert.equal(created.processHistory.filter((entry) => entry.process === "new_project").length, 1);
  const routing = created.processHistory.at(-1);
  assert.equal(routing.process, "Prepress");
  assert.equal(routing.user, "System");
  assert.equal(routing.remark, "");
  assert.equal(routing.changeSummary, "Automatically routed to Prepress after project creation.");
});

test("Offset Prepress edit saves its own details without bypassing the preparation plan", () => {
  const h = workflowHarness();
  const incoming = structuredClone(h.api().orders[0]);
  const mainData = { ...incoming.mainData, remark: "Master Offset remark", fgQuantity: "1000" };
  h.states[0] = [{
    ...incoming,
    id: "offset-prepress-test",
    stage: "offset-prepress",
    mainData,
    processHistory: [],
    workflow: {
      ...incoming.workflow,
      preparationType: "offset",
      convertingRoute: null,
      currentStatus: "in_progress",
      offsetHandoffRemark: "Incoming handoff",
    },
  }];
  const { offsetPreparationSnapshot } = h.load(path.resolve(__dirname, "../src/lib/workflow/workspace/offset/offset-readiness.ts"));
  const initialSnapshot = offsetPreparationSnapshot(h.api().orders[0], "prepress");
  const values = {
    noJoPnCode: "JO-01",
    idPlate: "PL-100",
    plateType: "CD102",
    fgQuantity: "900",
    proofColor: "Waiting",
    plot: "Ready",
    plate: "Ready",
    ink: "Ready",
    remark: "Waiting material",
  };

  assert.match(h.api().saveOffsetPrepress("offset-prepress-test", { ...values, proofColor: "", remark: "" }, "continue", initialSnapshot), /must be Ready/);
  assert.equal(h.api().orders[0].offsetPrepress, undefined);
  assert.equal(h.api().orders[0].processHistory.length, 0);

  assert.match(h.api().saveOffsetPrepress("offset-prepress-test", { ...values, remark: "" }, "continue", initialSnapshot), /Remark is required/);
  assert.equal(h.api().orders[0].offsetPrepress, undefined);
  assert.equal(h.api().orders[0].processHistory.length, 0);

  h.api().saveOffsetPrepress("offset-prepress-test", values, "draft", initialSnapshot);
  let saved = h.api().orders[0];
  assert.equal(saved.stage, "offset-prepress");
  assert.deepEqual({ ...saved.offsetPrepress, recordedAt: undefined, updatedBy: undefined }, { ...values, noJoPnCode: mainData.mcNo || "", recordedAt: undefined, updatedBy: undefined });
  assert.deepEqual(saved.mainData, mainData);
  assert.equal(saved.workflow.offsetHandoffRemark, "Incoming handoff");
  assert.ok(saved.processHistory.some((entry) => entry.process === "offset_prepress" && entry.remark === "Waiting material"));

  const { normalizePersistedOrder } = h.load(path.resolve(__dirname, "../src/context/workflow-provider.tsx"));
  const reloaded = normalizePersistedOrder(JSON.parse(JSON.stringify(saved)));
  assert.equal(reloaded.offsetPrepress.fgQuantity, "900");
  assert.equal(reloaded.offsetPrepress.proofColor, "Waiting");
  assert.equal(reloaded.processHistory.filter((entry) => entry.process === "offset_prepress").length, 1);

  h.api().saveOffsetPrepress("offset-prepress-test", { ...values, proofColor: "Ready", remark: "" }, "continue", offsetPreparationSnapshot(saved, "prepress"));
  saved = h.api().orders[0];
  assert.equal(saved.stage, "offset-prepress");
  assert.equal(saved.offsetPrepress.plate, "Ready");
  assert.equal(saved.offsetPrepress.proofColor, "Ready");
  assert.equal(saved.offsetPrepress.remark, "");
  assert.equal(saved.offsetPrepress.fgQuantity, "900");
  assert.equal(saved.workflow.offsetHandoffRemark, "Incoming handoff");
  assert.deepEqual(saved.mainData, mainData);
  assert.equal(saved.processHistory.filter((entry) => entry.process === "offset_prepress").length, 2);
});

test("Edit Prepress maps project master fields read-only and exposes only approved status choices", () => {
  const modalSource = fs.readFileSync(path.resolve(__dirname, "../src/app/(workspace)/offset/components/offset-prepress-modal.tsx"), "utf8");
  const detailsSource = fs.readFileSync(path.resolve(__dirname, "../src/components/workspace/offset/prepress/offset-prepress-details.tsx"), "utf8");

  for (const masterField of [
    "order.no", "order.mainData.mcNo", "order.mainData.custName", "order.mainData.component",
    "order.mainData.boardQua", "order.mainData.fgQuantity", "order.mainData.imposition",
    "order.mainData.colours", "order.mainData.varnish",
  ]) assert.match(modalSource, new RegExp(masterField.replaceAll(".", "\\.")));
  assert.match(modalSource, /const prepressStatuses: readonly Exclude<OffsetPrepressStatus, "">\[\] = \["Ready", "Waiting"\]/);
  assert.match(modalSource, /validateOffsetPrepressValues\(values, action\)/);
  assert.match(modalSource, /modal-dialog modal-dialog-wide/);
  assert.match(detailsSource, /\["FG Qty", order\.offsetPrepress\.fgQuantity\]/);
});

test("target queue Status columns use saved record status and the preceding-stage remark without badges", () => {
  const tableSource = fs.readFileSync(path.resolve(__dirname, "../src/components/shared/workflow/tables/order-table.tsx"), "utf8");
  const stageSource = fs.readFileSync(path.resolve(__dirname, "../src/components/shared/workflow/views/workflow-stage-view.tsx"), "utf8");
  assert.match(tableSource, /type QueueStatusPresentation = "tooling" \| "rubber" \| "material" \| "offset-prepress" \| "offset-material" \| "offset-tooling"/);
  assert.match(tableSource, /order\.materialRequests\.at\(-1\)\?\.status \?\? "draft"/);
  assert.match(tableSource, /offsetPreparationStatusLabel\(record.status\)/);
  assert.match(tableSource, /offsetToolingStatusLabel\(order\)/);
  assert.doesNotMatch(tableSource, /offset-varnish/);
  assert.match(tableSource, /previousStageRemark/);
  assert.match(tableSource, /prepressStatusSummary/);
  assert.match(tableSource, /prepress-status-grid/);
  assert.match(tableSource, /prepress-status-remark/);
  assert.doesNotMatch(tableSource, /Last update:/);
  assert.match(stageSource, /stage === "tooling-progress"/);
  assert.match(stageSource, /stage === "rubber-order-setting"/);
  assert.match(stageSource, /stage === "offset-material-request"/);
  assert.match(stageSource, /stage === "offset-prepress"/);
  assert.match(stageSource, /stage === "offset-plate"/);
  assert.doesNotMatch(stageSource, /\? "offset-varnish"/);
});

test("Offset retains only the relevant handoff remark for each destination stage", () => {
  const h = workflowHarness();
  const incoming = structuredClone(h.api().orders[0]);
  h.states[0] = [{
    ...incoming,
    id: "offset-handoff-test",
    stage: "order",
    mainData: { ...incoming.mainData, remark: "Master project remark" },
    processHistory: [],
    workflow: {
      ...incoming.workflow,
      preparationType: "offset",
      convertingRoute: null,
      preparationOrders: [],
      productionOrder: null,
      materialRequested: false,
      currentStatus: "new",
    },
  }];

  h.api().completeIncomingPreparation("offset-handoff-test", {
    route: "offset", offsetNextPreparation: "prepress", preparationOrders: [], productionOrder: null,
    materialRequested: false, remark: "Waiting proof color",
  });
  let project = h.api().orders[0];
  assert.equal(project.stage, "offset-prepress");
  assert.equal(project.workflow.offsetHandoffRemark, "Waiting proof color");
  assert.equal(project.mainData.remark, "Master project remark");

  const { offsetPlanSnapshot } = h.load(path.resolve(__dirname, "../src/lib/workflow/workspace/offset/offset-readiness.ts"));
  assert.equal(h.api().submitOffsetMaterialPreparation(project.id, { rows: [], remark: "Waiting material" },
    offsetPlanSnapshot(project)), "");
  project = h.api().orders[0];
  assert.equal(project.stage, "offset-material-request");
  assert.equal(project.workflow.offsetHandoffRemark, "Waiting material");
  assert.equal(project.mainData.remark, "Master project remark");
  assert.ok(project.processHistory.some((entry) =>
    entry.process === "offset_preparation_plan" && entry.remark === "Waiting material",
  ));

  h.api().advanceOrder("offset-handoff-test", {
    pic: project.pic,
    deadline: project.deadline,
    description: "",
  });
  assert.equal(h.api().orders[0], project);
});

test("standalone requirements keep their direct Material to Sample route", () => {
  const h = workflowHarness();
  h.start(["rubber"]);
  const order = h.states[0][0];
  h.states[0] = [{ ...order, id: "standalone-rubber-test", stage: "material-request", workflow: {
    ...order.workflow, materialRequested: false,
  } }];
  h.api().saveMaterialRequest("standalone-rubber-test", {
    miNumber: "MI-STANDALONE", status: "received", requestedBy: "PIC", requestDate: "2026-10-29",
    material: "Board", quantity: "1", unit: "sheet", remark: "Standalone",
  }, true);
  assert.equal(h.api().orders[0].stage, "sample-progress");
});
