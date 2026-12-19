import { isNative } from "../native";
import { getConfig } from "../advisor/service";

const URL_KEY = "spendsense:split-server";
const secretKey = (uid, id) => `spendsense:split-token:${uid}:${id}`;
export const randomHex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, "0")).join("");
export const loadToken = (uid, id) => { try { return localStorage.getItem(secretKey(uid,id)); } catch { return null; } };
export const rememberToken = (uid, id, token) => { localStorage.setItem(secretKey(uid,id), token); };
export const forgetToken = (uid, id) => { try { localStorage.removeItem(secretKey(uid,id)); } catch {} };
export function serverUrl() {
  try { return (localStorage.getItem(URL_KEY) || import.meta.env.VITE_SPLIT_SERVER_URL || (isNative() ? getConfig().url : "") || "").trim().replace(/\/+$/, ""); }
  catch { return ""; }
}
export function setServerUrl(value) {
  const v = value.trim().replace(/\/+$/, "");
  if (v) {
    const u = new URL(v);
    if ((u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost","127.0.0.1"].includes(u.hostname))) || u.username || u.password || u.pathname !== "/" || u.search || u.hash) throw new Error("Enter the HTTPS address of your SpendSense server, without a path.");
  }
  localStorage.setItem(URL_KEY,v);
}
export async function requestGroup(body) {
  const base = serverUrl();
  if (isNative() && !base) throw new Error("Set the shared server address in Split first.");
  let r, j;
  try {
    r = await fetch(`${base}/api/groups`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    j = await r.json();
  } catch { throw new Error("Could not reach the shared server. Check your internet connection and server address."); }
  if (!r.ok || !j.ok) { const e = new Error(j.error || "Shared server unavailable."); e.status = r.status; throw e; }
  return j;
}
export function attachGroup(update, localId, remoteId, result) {
  const next = { ...result.group, id: localId, me: result.me, cloud: { id: remoteId, revision: result.revision, admin: result.admin } };
  update(d => {
    const old = d.groups.find(g => g.id === localId);
    if (old?.cloud?.id === remoteId && old.cloud.revision > result.revision) return d;
    // Polls must never recreate a group which was removed while the request was in flight.
    if (!old && localId !== remoteId) return d;
    return { ...d, groups: old ? d.groups.map(g => g.id === localId ? next : g) : [...d.groups, next] };
  });
}
export async function refreshGroup(uid, g, update, { insert = false } = {}) {
  const token = loadToken(uid, g.cloud.id);
  if (!token) throw new Error("Missing group access. Ask the creator for a new invitation.");
  const result = await requestGroup({ type: "read", id: g.cloud.id, token });
  update(d => {
    const current = d.groups.find(v => v.id === g.id && v.cloud?.id === g.cloud.id);
    if (!current && !insert || current && current.cloud.revision >= result.revision) return d;
    return { ...d, groups: d.groups.map(v => v.id === g.id ? { ...result.group, id: g.id, me: result.me, cloud: { id: g.cloud.id, revision: result.revision, admin: result.admin } } : v) };
  });
  return result;
}
