// Chooses the backend. With no configuration the ledger runs in Local mode (several tabs of this browser stay in
// sync, nothing leaves the device). Add a Supabase project URL and anon key to sync across phones: either at build
// time (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) or on the Group Ledger screen under "Sync across devices".
import { browserKV, LocalTransport } from "./transports/local.js";
import { SupabaseTransport } from "./transports/supabase.js";

const KEY = "ledger:v1:backend";
export function backendConfig() {
  const saved = browserKV().get(KEY);
  if (saved?.url && saved?.anonKey) return { kind: "supabase", url: saved.url, anonKey: saved.anonKey };
  let env = {};
  try { env = import.meta.env || {}; } catch { /* not built by Vite */ }
  if (env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY) return { kind: "supabase", url: env.VITE_SUPABASE_URL, anonKey: env.VITE_SUPABASE_ANON_KEY };
  return { kind: "local" };
}
export const saveBackend = (cfg) => browserKV().set(KEY, cfg);
export const clearBackend = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } };

let cached;
export function getTransport() {
  if (cached) return cached;
  const kv = browserKV(), c = backendConfig();
  cached = c.kind === "supabase" ? new SupabaseTransport({ url: c.url, anonKey: c.anonKey, kv }) : new LocalTransport({ kv });
  cached.kind = c.kind;
  return cached;
}
