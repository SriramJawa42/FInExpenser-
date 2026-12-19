import { useSyncExternalStore } from "react";

// What the sync is doing right now, shown on the group page.
let s = { state: "idle", at: 0, error: "", action: "" };
const subs = new Set();
export const setStatus = (p) => { s = { ...s, error: "", action: "", ...p }; subs.forEach((f) => f()); };
export const getStatus = () => s;
const sub = (f) => { subs.add(f); return () => subs.delete(f); };
export const useSyncStatus = () => useSyncExternalStore(sub, getStatus);
export const requestSync = () => window.dispatchEvent(new Event("split:sync"));
