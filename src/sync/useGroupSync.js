import { useEffect, useRef } from "react";
import { driveEmail, driveLinked, driveSupported, listSharedWithMe, readGroup } from "./driveShare";
import { isAuth, isNet, syncGroup } from "./engine";
import { me } from "../splitMath";
import { uid } from "../utils";
import { matchMe } from "./merge";

const LEFT = "spendsense:split-left";
export const leftIds = () => { try { return JSON.parse(localStorage.getItem(LEFT) || "[]"); } catch { return []; } };
export const rememberLeft = (id) => { try { localStorage.setItem(LEFT, JSON.stringify([...new Set([...leftIds(), id])])); } catch { /* ignore */ } };
import { setStatus } from "./status";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/Toast";

const EVERY = 8000;

// Keeps every shared group on this phone in step with its Google Drive copy while the app is open:
// sends queued changes first, then pulls what other people changed, and tells you what they did.
export function useGroupSync(data, update) {
  const { user } = useAuth();
  const toast = useToast();
  const ref = useRef({}); ref.current = { data, update, user, toast };

  useEffect(() => {
    if (!driveSupported()) return;
    const list = () => ref.current.data.groups.filter((g) => g.shared).map((g) => g.shared);
    const seen = new Map(), docs = new Map(), primed = new Set();
    let dead = false, busy = false, again = false, lastFind = 0;
    const group = (id) => ref.current.data.groups.find((x) => x.shared === id);
    const myName = (g) => me(g, ref.current.user) || ref.current.user.name.split(" ")[0];

    const ctxFor = (id) => ({
      get: () => group(id),
      patch: (fn) => ref.current.update((d) => ({ ...d, groups: d.groups.map((x) => (x.shared === id ? fn(x) : x)) })),
      get myEmail() { return driveEmail(); },
      get myName() { const g = group(id); return g ? myName(g) : ""; },
      seen, docs, primed,
      onDropped: (text) => ref.current.toast({ text, tone: "warn" }),
    });
    const syncOne = async (id, force) => {
      const g0 = group(id);
      const { fresh } = await syncGroup(id, ctxFor(id), { force });
      if (fresh.length && g0) ref.current.toast({ text: `${g0.name}: ${fresh.slice(-2).map((l) => `${l.by} ${l.text}`).join(" · ")}${fresh.length > 2 ? ` (+${fresh.length - 2} more)` : ""}` });
    };

    // Groups friends shared with this Google account join this phone by themselves, with "I am" already set.
    const discover = async () => {
      const have = new Set([...list(), ...leftIds()]);
      for (const f of await listSharedWithMe()) {
        if (have.has(f.id)) continue;
        const doc = await readGroup(f.id);
        const grp = { id: uid(), name: doc.name || f.name, members: doc.members, items: doc.items, locked: doc.locked, log: doc.log, upi: doc.upi, emails: doc.emails, shared: f.id, sharedWith: [], owner: f.owner, me: matchMe(doc.emails, driveEmail()) };
        ref.current.update((d) => (d.groups.some((x) => x.shared === f.id) ? d : { ...d, groups: [...d.groups, grp] }));
        primed.add(f.id); have.add(f.id);
        ref.current.toast({ text: `Joined "${grp.name}" shared by ${f.owner || "a friend"}.${grp.me ? ` You are ${grp.me}.` : " Open Split and pick your name under “I am”."}` });
      }
    };

    const tick = async (force) => {
      if (dead) return;
      if (busy) { if (force) again = true; return; }
      if (document.hidden && !force) return;
      busy = true;
      try {
        if (!driveLinked()) { setStatus({ state: "error", error: "Connect your Google account to keep this group in sync.", action: "connect" }); return; }
        if (navigator.onLine === false) { setStatus({ state: "offline" }); return; }
        setStatus({ state: "syncing" });
        if (force || Date.now() - lastFind > 60000) { lastFind = Date.now(); await discover(); }
        for (const id of list()) await syncOne(id, force);
        setStatus({ state: "ok", at: Date.now() });
      } catch (e) {
        setStatus(isNet(e) ? { state: "offline" } : { state: "error", error: e.message, action: isAuth(e) ? "connect" : "" });
      } finally {
        busy = false;
        if (again && !dead) { again = false; setTimeout(() => tick(true), 0); }
      }
    };

    const onVis = () => { if (!document.hidden) tick(true); };
    const onSync = () => tick(true);
    tick(true);
    const iv = setInterval(() => tick(false), EVERY);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onSync);
    window.addEventListener("split:sync", onSync);
    return () => { dead = true; clearInterval(iv); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("online", onSync); window.removeEventListener("split:sync", onSync); };
  }, []);
}
