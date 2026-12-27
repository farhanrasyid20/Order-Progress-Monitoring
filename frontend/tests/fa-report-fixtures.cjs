/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");

const faFile = { id: "fa-file", name: "fa.pdf", size: 5, mimeType: "application/pdf", base64: "SGVsbG8=" };
const faValues = { iibPartCode: "A1", numberFa: "FA-1", submissionDate: "2026-11-28", submissionStatus: "Submitted", pic: "QC", returnStatus: "Not return", returnDate: null, picCustomer: "Customer PIC", notes: "Report" };

function faFileStorage() {
  const batches = new Map();
  let sequence = 0;
  const storage = {
    batches,
    fail: false,
    async saveFaFileBatch(files, commit, readOrders) {
      if (storage.fail) return "FA Report files could not be saved.";
      const id = String(++sequence);
      batches.set(id, structuredClone(files));
      const result = commit(id);
      await storage.cleanupFaFiles(readOrders);
      return result;
    },
    async loadFaFiles(report) {
      const files = batches.get(report?.fileBatchId);
      if (!files) throw new Error("File batch missing");
      return structuredClone(files);
    },
    async cleanupFaFiles(readOrders) {
      const references = new Set();
      function visit(value) {
        if (!value || typeof value !== "object") return;
        for (const [key, child] of Object.entries(value)) {
          if (key === "fileBatchId" && typeof child === "string") references.add(child);
          else visit(child);
        }
      }
      try { visit(readOrders()); } catch { return; }
      for (const id of batches.keys()) if (!references.has(id)) batches.delete(id);
    },
  };
  return storage;
}

async function finishReport(api, order, values = faValues, files = [faFile]) {
  assert.equal(await api.saveFaReport(order.id, values, files, order.updatedAt), "");
}

module.exports = { faFile, faValues, faFileStorage, finishReport };
