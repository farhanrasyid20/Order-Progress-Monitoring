/* Phase 10 manual browser export. Paste this complete file into DevTools Console on each COTS origin. */
(async () => {
  const keys = ["cots-workflow-orders-v1", "cots-offset-manual-tooling-v1", "cots-users-v1", "cots-board-types-v1", "order-progress-monitoring:manfJoin1-options"];
  const read = () => {
    const local = Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)]));
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key && key.startsWith("cots:notification-read:")) local[key] = localStorage.getItem(key);
    }
    local["cots:demo-session"] = localStorage.getItem("cots:demo-session");
    return { local, session: { "cots:demo-session": sessionStorage.getItem("cots:demo-session") } };
  };
  const first = read();
  const sessionIssues = await new Promise((resolve) => {
    const timer = setTimeout(() => { window.removeEventListener("cots:legacy-export-issues-result", receive); resolve(null); }, 1000);
    function receive(event) { clearTimeout(timer); window.removeEventListener("cots:legacy-export-issues-result", receive); resolve(event.detail); }
    window.addEventListener("cots:legacy-export-issues-result", receive, { once: true });
    window.dispatchEvent(new Event("cots:legacy-export-issues"));
  });
  if (typeof indexedDB.databases !== "function") throw new Error("Browser does not support read-only IndexedDB discovery. Use a current Chromium browser for this export.");
  const databases = await indexedDB.databases();
  let batches = [];
  if (databases.some((item) => item.name === "cots-fa-report-files")) {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("cots-fa-report-files");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = () => { request.transaction.abort(); reject(new Error("Unexpected IndexedDB upgrade; no data was changed.")); };
    });
    try {
      if (!database.objectStoreNames.contains("reports")) throw new Error("FA reports object store is missing.");
      batches = await new Promise((resolve, reject) => {
        const transaction = database.transaction("reports", "readonly");
        const cursor = transaction.objectStore("reports").openCursor();
        const rows = [];
        cursor.onsuccess = () => {
          if (!cursor.result) return;
          rows.push({ key: cursor.result.key, value: cursor.result.value });
          cursor.result.continue();
        };
        cursor.onerror = () => reject(cursor.error);
        transaction.onerror = () => reject(transaction.error);
        transaction.oncomplete = () => resolve(rows);
      });
    } finally { database.close(); }
  }
  const second = read();
  if (JSON.stringify(first) !== JSON.stringify(second)) throw new Error("Browser storage changed during export. Retry after closing other COTS tabs.");
  const backup = {
    format: "cots-legacy-backup-v1", origin: location.origin, capturedAt: new Date().toISOString(),
    localStorage: first.local, sessionStorage: first.session,
    indexedDb: { database: "cots-fa-report-files", store: "reports", batches },
    sessionIssues,
  };
  const body = JSON.stringify(backup);
  const bytes = new TextEncoder().encode(body);
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `cots-legacy-${location.host.replace(/[^a-z0-9.-]/gi, "_")}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  console.info("COTS legacy backup downloaded. SHA-256:", sha256, "FA batches:", batches.length, "Session issues:", sessionIssues?.length ?? "unavailable", "Origin:", location.origin);
})().catch((error) => console.error("COTS export failed; no source data was deleted.", error));
