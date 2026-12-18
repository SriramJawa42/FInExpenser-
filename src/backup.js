// Automatic local backup: one rolling copy per user, refreshed at most every 6 hours.
const key = (uid) => `finexpenser:autobackup:${uid}`;

export function runAutoBackup(uid, data) {
  try {
    const prev = JSON.parse(localStorage.getItem(key(uid)) || "null");
    if (prev && Date.now() - new Date(prev.at).getTime() < 6 * 3600 * 1000) return false;
    localStorage.setItem(key(uid), JSON.stringify({ at: new Date().toISOString(), data }));
    return true;
  } catch { return false; }
}
export function readAutoBackup(uid) {
  try { return JSON.parse(localStorage.getItem(key(uid)) || "null"); } catch { return null; }
}
