import { isNative } from "../native";

const CFG = "finexpenser:advisor-config";
const BLOCKS = "finexpenser:advisor-blocks";
const LOCK = "finexpenser:advisor-lock";
export const defaultConfig = { enabled: true, url: "", code: "", share: false, scanAI: false };

export function getConfig() {
  try { return { ...defaultConfig, ...JSON.parse(localStorage.getItem(CFG) || "{}") }; } catch { return { ...defaultConfig }; }
}
export function saveConfig(c) { try { localStorage.setItem(CFG, JSON.stringify(c)); } catch { /* ignore */ } }

// Five blocked requests within ten minutes pauses the advisor for five minutes (stops people probing the rules).
export function registerBlock() {
  const now = Date.now();
  let list = [];
  try { list = JSON.parse(sessionStorage.getItem(BLOCKS) || "[]").filter((t) => now - t < 600000); } catch { list = []; }
  list.push(now);
  try { sessionStorage.setItem(BLOCKS, JSON.stringify(list)); } catch { /* ignore */ }
  if (list.length >= 5) { try { localStorage.setItem(LOCK, String(now + 300000)); sessionStorage.removeItem(BLOCKS); } catch { /* ignore */ } }
}
export function lockedFor() {
  try { return Math.max(0, Number(localStorage.getItem(LOCK) || 0) - Date.now()); } catch { return 0; }
}

export function advisorBase(cfg) {
  const explicit=(cfg.url||"").trim();
  if(explicit)return explicit.replace(/\/+$/,"");
  if(!isNative())return "";
  try{return (localStorage.getItem("spendsense:split-server")||import.meta.env.VITE_SPLIT_SERVER_URL||"").trim().replace(/\/+$/,"");}catch{return "";}
}
export async function askServer({ question, page, summary, previousQuestion }, cfg) {
  const base = advisorBase(cfg);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 55000);
  try {
    const r = await fetch(`${base}/api/advisor`, {
      method: "POST", signal: ctrl.signal,
      headers: { "content-type": "application/json", ...(cfg.code ? { "x-advisor-code": cfg.code } : {}) },
      body: JSON.stringify({ question, page, summary, previousQuestion }),
    });
    const j = await r.json().catch(() => null);
    return j || { ok: false, error: "bad_response" };
  } catch { return { ok: false, error: "network" }; }
  finally { clearTimeout(timer); }
}

// The app can call the server when it is hosted with the server (website) or when a server address is set (APK).
export const serverPossible = (cfg) => cfg.enabled && (!!advisorBase(cfg) || !isNative());

// Sends one receipt photo to the server's AI reader (only when the person has switched AI reading on).
export async function askScan(payload, cfg) {
  const base = (cfg.url || "").trim().replace(/\/+$/, "");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000);
  try {
    const r = await fetch(`${base}/api/scan`, {
      method: "POST", signal: ctrl.signal,
      headers: { "content-type": "application/json", ...(cfg.code ? { "x-advisor-code": cfg.code } : {}) },
      body: JSON.stringify(payload),
    });
    return (await r.json().catch(() => null)) || { ok: false, error: "bad_response" };
  } catch { return { ok: false, error: "network" }; }
  finally { clearTimeout(timer); }
}
