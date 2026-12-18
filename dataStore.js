import { useCallback, useSyncExternalStore } from "react";
import { KEYS } from "./auth/store";

const DEFAULT = () => ({
  tx: [], rec: [], budget: 20000, currency: "INR",
  tasks: [], taskLists: ["To-Do", "Grocery", "Financial"], groups: [],
  accounts: [
    { id: "acc_cash", name: "Cash", type: "cash", opening: 0 },
    { id: "acc_bank", name: "Bank", type: "bank", opening: 0 },
    { id: "acc_card", name: "Card", type: "card", opening: 0 },
    { id: "acc_wallet", name: "UPI / Wallet", type: "wallet", opening: 0 },
  ],
  transfers: [], catBudgets: {}, savingsTarget: 0, privacy: false, autoBackup: false, reminder: { on: false, time: "20:00" }, merchantMap: {},
});
const cache = new Map();
const listeners = new Set();

function load(id) {
  try { const r = localStorage.getItem(KEYS.data(id)); return { ...DEFAULT(), ...(r ? JSON.parse(r) : {}) }; } catch { return DEFAULT(); }
}
export const getData = (id) => { if (!cache.has(id)) cache.set(id, load(id)); return cache.get(id); };
export function updateData(id, fn) {
  const next = fn(getData(id));
  cache.set(id, next);
  try { localStorage.setItem(KEYS.data(id), JSON.stringify(next)); } catch { /* storage unavailable */ }
  listeners.forEach((l) => l());
}
export function dropData(id) {
  cache.delete(id);
  try { localStorage.removeItem(KEYS.data(id)); } catch { /* ignore */ }
  listeners.forEach((l) => l());
}
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

export function useUserData(id) {
  const data = useSyncExternalStore(subscribe, () => getData(id));
  const update = useCallback((fn) => updateData(id, fn), [id]);
  return [data, update];
}
