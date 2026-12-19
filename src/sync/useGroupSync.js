import { useEffect, useRef } from "react";
import { refreshGroup } from "./groupClient";

// Refresh while the app is visible, including the dashboard. Never modify personal records.
export function useGroupSync(uid, data, update, page) {
  const ref = useRef(data); ref.current = data;
  useEffect(() => {
    let running = false, stopped = false;
    const refresh = async () => {
      if (running || stopped || document.hidden) return;
      running = true;
      try {
        const groups = ref.current.groups.filter(g => g.cloud);
        await Promise.allSettled(groups.map(async g => {
          try {
            await refreshGroup(uid, g, fn => { if (!stopped) update(fn); });
            if (!stopped) window.dispatchEvent(new CustomEvent("split:status", { detail: { id: g.id, error: "" } }));
          } catch (e) {
            if (!stopped) window.dispatchEvent(new CustomEvent("split:status", { detail: { id: g.id, error: e.message } }));
          }
        }));
      } finally { running = false; }
    };
    refresh();
    const timer = setInterval(refresh, page === "split" ? 5000 : 30000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { stopped = true; clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener("online", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [uid, update, page]);
}
