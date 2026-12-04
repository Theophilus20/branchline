const opening = new Promise((resolve, reject) => {
  const r = indexedDB.open("branchline-workspace", 1);
  r.onupgradeneeded = () => {
    for (const name of ["runs", "secrets", "draft"])
      r.result.createObjectStore(name);
  };
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
async function access(name, mode, fn) {
  const db = await opening;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const req = fn(tx.objectStore(name));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () =>
      reject(tx.error || Error("Storage transaction aborted."));
  });
}
export const get = (name, key) => access(name, "readonly", (s) => s.get(key));
export const put = (name, key, value) =>
  access(name, "readwrite", (s) => s.put(value, key));
export const remove = (name, key) =>
  access(name, "readwrite", (s) => s.delete(key));
export const listRuns = async () =>
  (await access("runs", "readonly", (s) => s.getAll())).sort(
    (a, b) => b.created - a.created,
  );
export const canClearQuote = (run) =>
  !run.kind && run.phase === "Simulated" && !run.approvalHash &&
  !run.quoteId && !run.messageHash && !run.evidence;
export async function saveEvent(run, phase, message, data = {}) {
  const updated = {
    ...run,
    ...data,
    phase,
    events: [...run.events, { at: Date.now(), phase, message }],
  };
  await put("runs", run.id, updated);
  return updated;
}
export function exclusive(fn) {
  if (!navigator.locks)
    throw Error(
      "This browser cannot safely lock concurrent wallet operations. Use a current browser.",
    );
  return navigator.locks.request(
    "branchline-wallet-execution",
    { ifAvailable: true },
    (lock) => {
      if (!lock) throw Error("Another tab is processing this workspace.");
      return fn();
    },
  );
}
