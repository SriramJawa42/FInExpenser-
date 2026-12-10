import { uid } from "../utils";

export const KEYS = {
  users: "finexpenser:users",
  audit: "finexpenser:audit",
  session: "finexpenser:session",
  data: (id) => `finexpenser:data:${id}`,
};

function read(store, key, fallback) {
  try { const r = store.getItem(key); return r ? JSON.parse(r) : fallback; } catch { return fallback; }
}
function write(store, key, value) {
  try { store.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}

export const getUsers = () => read(localStorage, KEYS.users, []);
export const saveUsers = (u) => write(localStorage, KEYS.users, u);

export const getAudit = () => read(localStorage, KEYS.audit, []);
export function addAudit(entry) {
  const list = getAudit();
  list.unshift({ id: uid(), at: new Date().toISOString(), ...entry });
  write(localStorage, KEYS.audit, list.slice(0, 1000));
}

export const getSession = () => read(sessionStorage, KEYS.session, null);
export const saveSession = (s) => { if (s) write(sessionStorage, KEYS.session, s); else sessionStorage.removeItem(KEYS.session); };
