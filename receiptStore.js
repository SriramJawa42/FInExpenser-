// Receipt images live in IndexedDB (localStorage is too small for images).
const DB = "finexpenser-receipts", STORE = "receipts";

function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: "id" }).createIndex("userId", "userId"); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function run(mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(req ? req.result : undefined); };
    t.onerror = t.onabort = () => { db.close(); reject(t.error); };
  }));
}
export const putReceipt = (r) => run("readwrite", (s) => s.put(r));
export const deleteReceipt = (id) => run("readwrite", (s) => s.delete(id));
export const listReceipts = (userId) => run("readonly", (s) => s.index("userId").getAll(userId));
