import { useEffect, useRef } from "react";
import { driveLinked, driveSupported, fileVersion, readGroup } from "./driveShare";

// Keeps every shared group on this phone in step with the Google Drive copy while the app is open.
export function useGroupSync(data, update) {
  const upd = useRef(update); upd.current = update;
  const ids = (data.groups || []).filter((g) => g.shared).map((g) => g.shared).sort().join(",");
  useEffect(() => {
    if (!ids || !driveSupported() || !driveLinked()) return;
    const seen = new Map(); let dead = false, busy = false;
    const apply = (id, doc) => upd.current((d) => {
      const cur = d.groups.find((g) => g.shared === id);
      if (!cur || (cur.name === doc.name && JSON.stringify(cur.members) === JSON.stringify(doc.members) && JSON.stringify(cur.items) === JSON.stringify(doc.items))) return d;
      return { ...d, groups: d.groups.map((g) => (g.shared === id ? { ...g, name: doc.name || g.name, members: doc.members, items: doc.items } : g)) };
    });
    const tick = async () => {
      if (busy || dead || document.hidden) return;
      busy = true;
      try {
        for (const id of ids.split(",")) {
          const m = await fileVersion(id);
          if (m.trashed || seen.get(id) === m.version) continue;
          const doc = await readGroup(id);
          seen.set(id, m.version); apply(id, doc);
        }
      } catch { /* offline or access expired: the local copy stays usable, try again next round */ } finally { busy = false; }
    };
    tick();
    const iv = setInterval(tick, 15000);
    document.addEventListener("visibilitychange", tick);
    return () => { dead = true; clearInterval(iv); document.removeEventListener("visibilitychange", tick); };
  }, [ids]);
}
