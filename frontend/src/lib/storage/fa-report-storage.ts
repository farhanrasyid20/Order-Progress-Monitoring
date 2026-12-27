import type { FaAttachmentInput, FaReportRecord } from "@/types/order";
import { faAttachmentMetadata, validateFaAttachment } from "../workflow/finish-closing/fa-report/fa-report";

const storeName = "reports";
const lockStoreName = "write-lock";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("cots-fa-report-files", 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(storeName)) request.result.createObjectStore(storeName);
      if (!request.result.objectStoreNames.contains(lockStoreName)) request.result.createObjectStore(lockStoreName);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("File storage is blocked by another tab."));
  });
}

/** Serialize staging, metadata commits, and cleanup across tabs, including HTTP origins. */
async function withFaFileLock<T>(action: (checkLock: () => void) => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request("cots-fa-report-files", () => action(() => {}));
  }
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = database.transaction(lockStoreName, "readwrite");
      const store = tx.objectStore(lockStoreName);
      let active = true;
      let finished = false;
      let result: T;
      const checkLock = () => { if (!active) throw new Error("FA Report storage lock was interrupted."); };
      // Keep this separate lock transaction alive while the reports store commits its batch.
      const keepAlive = () => {
        const request = store.get("lock");
        request.onsuccess = () => { if (!finished) keepAlive(); };
      };
      tx.oncomplete = () => { active = false; resolve(result); };
      tx.onabort = () => { active = false; reject(tx.error ?? new Error("FA Report storage lock was interrupted.")); };
      store.get("lock").onsuccess = () => {
        keepAlive();
        action(checkLock).then((value) => { result = value; finished = true; }, (error) => {
          finished = true;
          reject(error);
          if (active) tx.abort();
        });
      };
    });
  } finally { database.close(); }
}

async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = database.transaction(storeName, mode);
      const request = action(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? request.error ?? new Error("File storage transaction failed."));
      tx.onerror = () => reject(tx.error ?? request.error);
    });
  } finally { database.close(); }
}

/** A batch is immutable until its workflow metadata has been successfully committed. */
async function storeFaFiles(files: readonly FaAttachmentInput[]) {
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, "0")).join("");
  await transaction("readwrite", (store) => store.add(files, id));
  return id;
}

/** Include all nested history and revision snapshots as well as the latest report. */
export function referencedFaFileBatches(data: unknown): Set<string> {
  const references = new Set<string>();
  const visit = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (key === "fileBatchId" && typeof child === "string") references.add(child);
      else if (typeof child === "object") visit(child);
    }
  };
  visit(data);
  return references;
}

async function sweepFaFiles(readOrders: () => unknown, checkLock: () => void) {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      const keys = store.getAllKeys();
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("FA Report cleanup failed."));
      keys.onsuccess = () => {
        try {
          checkLock();
          // Read the authoritative project data after acquiring the lock and enumerating keys.
          // Unreadable storage must never be treated as an empty set of references.
          const orders = readOrders();
          if (!Array.isArray(orders)) throw new Error("Saved project references are unavailable.");
          const references = referencedFaFileBatches(orders);
          for (const key of keys.result) if (typeof key === "string" && !references.has(key)) store.delete(key);
        } catch { tx.abort(); }
      };
    });
  } finally { database.close(); }
}

export async function cleanupFaFiles(readOrders: () => unknown) {
  await withFaFileLock((checkLock) => sweepFaFiles(readOrders, checkLock));
}

/** Commit metadata only after the complete immutable file batch is durable. */
export async function saveFaFileBatch(files: readonly FaAttachmentInput[], commit: (batchId: string) => string, readOrders: () => unknown) {
  return withFaFileLock(async (checkLock) => {
    let error: string;
    try {
      const batchId = await storeFaFiles(files);
      checkLock();
      error = commit(batchId);
    } catch { error = "FA Report files could not be saved. Your previous files and workflow are unchanged."; }
    // Collect both replaced and failed/uncommitted batches, preserving every persisted reference.
    try { await sweepFaFiles(readOrders, checkLock); } catch { /* Retry cleanup on the next successful open or save. */ }
    return error;
  });
}

export async function loadFaFiles(report: FaReportRecord | undefined): Promise<FaAttachmentInput[]> {
  if (!report) return [];
  const files: unknown = report.fileBatchId
    ? await transaction("readonly", (store) => store.get(report.fileBatchId!))
    : report.attachment ? [{ ...report.attachment, id: "legacy-fa-file" }] : [];
  if (!Array.isArray(files) || files.some((item) => validateFaAttachment(item)) ||
      JSON.stringify(faAttachmentMetadata(files)) !== JSON.stringify(report.attachments)) {
    throw new Error("Saved FA Report files could not be loaded. Please try again.");
  }
  return files;
}
