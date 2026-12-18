// Google sign-in (OAuth with PKCE, no secret) plus Gmail (read-only) and Drive (private app folder) calls.
// Works only inside the Android app. The client ID lives in google.config.json (see GOOGLE_SETUP.md).
import cfg from "../../google.config.json";
import { isNative } from "../native";

export const clientId = () => String(cfg.clientId || "").trim();
export const configured = () => /\.apps\.googleusercontent\.com$/.test(clientId());
const SCHEME = () => `com.googleusercontent.apps.${clientId().replace(".apps.googleusercontent.com", "")}`;
const REDIRECT = () => `${SCHEME()}:/oauth2redirect`;
const SCOPES = ["https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/drive.appdata"];
const KEY = "spendsense:google";

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } };
const save = (t) => { try { t ? localStorage.setItem(KEY, JSON.stringify(t)) : localStorage.removeItem(KEY); } catch { /* ignore */ } };
export const session = () => load();
export const isConnected = () => !!load()?.refresh;

export const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const rand = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));

export async function tokenCall(params) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId(), ...params }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error_description || j.error || "Google sign-in failed"); e.code = j.error; throw e; }
  return j;
}

// Opens Google's consent screen in the browser and returns the token response. Used by every Google feature.
export async function authorize(scopes, { offline = true, prompt = "consent" } = {}) {
  if (!isNative()) throw new Error("Google sign-in works in the Android app only.");
  if (!configured()) throw new Error("Google client ID is not set. See GOOGLE_SETUP.md.");
  const [{ Browser }, { App }] = await Promise.all([import("@capacitor/browser"), import("@capacitor/app")]);
  const verifier = rand(48), state = rand(16);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const q = { client_id: clientId(), redirect_uri: REDIRECT(), response_type: "code", scope: scopes.join(" "), code_challenge: challenge, code_challenge_method: "S256", state, prompt };
  if (offline) q.access_type = "offline";
  const url = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams(q);
  const code = await new Promise(async (resolve, reject) => {
    let handle, timer;
    const done = (fn, v) => { clearTimeout(timer); handle?.remove(); Browser.close().catch(() => {}); fn(v); };
    handle = await App.addListener("appUrlOpen", ({ url: u }) => {
      if (!u.startsWith(SCHEME())) return;
      const qs = new URL(u).searchParams;
      if (qs.get("error")) return done(reject, new Error(qs.get("error") === "access_denied" ? "Permission was not granted." : qs.get("error")));
      if (qs.get("state") !== state) return done(reject, new Error("Sign-in check failed. Try again."));
      done(resolve, qs.get("code"));
    });
    timer = setTimeout(() => done(reject, new Error("Sign-in timed out.")), 5 * 60 * 1000);
    Browser.open({ url }).catch((e) => done(reject, e));
  });
  return tokenCall({ code, code_verifier: verifier, grant_type: "authorization_code", redirect_uri: REDIRECT() });
}

// Who is this? Name and email only, nothing is stored. Used for "Continue with Google" on the sign-in screen.
export async function googleIdentity() {
  const t = await authorize(["openid", "email", "profile"], { offline: false, prompt: "select_account" });
  const r = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${t.access_token}` } });
  const p = await r.json().catch(() => ({}));
  if (!r.ok || !p.email) throw new Error("Could not read your Google account.");
  if (p.email_verified === false) throw new Error("That Google email is not verified.");
  return { email: String(p.email).toLowerCase(), name: p.name || p.given_name || String(p.email).split("@")[0] };
}

export async function signIn() {
  const t = await authorize(SCOPES);
  if (!t.refresh_token) throw new Error("Google did not return a refresh token. Remove SpendSense at myaccount.google.com/permissions and try again.");
  save({ access: t.access_token, exp: Date.now() + t.expires_in * 1000, refresh: t.refresh_token, email: "" });
  try { const p = await (await call("https://gmail.googleapis.com/gmail/v1/users/me/profile")).json(); save({ ...load(), email: p.emailAddress || "" }); } catch { /* optional */ }
  return load();
}

export function signOut() { save(null); }

async function accessToken(force) {
  const t = load();
  if (!t?.refresh) throw new Error("Not connected to Google.");
  if (!force && t.access && t.exp - Date.now() > 60000) return t.access;
  try {
    const n = await tokenCall({ grant_type: "refresh_token", refresh_token: t.refresh });
    save({ ...t, access: n.access_token, exp: Date.now() + n.expires_in * 1000 });
    return n.access_token;
  } catch (e) {
    if (e.code === "invalid_grant") { save(null); throw new Error("Google access expired. Tap Connect to sign in again."); }
    throw e;
  }
}

async function call(url, opts = {}, retry = true) {
  const r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${await accessToken(!retry)}` } });
  if (r.status === 401 && retry) return call(url, opts, false);
  if (!r.ok) throw new Error(r.status === 403 ? "Google refused access. Check that the Gmail and Drive APIs are enabled (GOOGLE_SETUP.md)." : `Google error ${r.status}`);
  return r;
}

// ---------- Gmail ----------
const decode = (s) => { try { const b = atob(s.replace(/-/g, "+").replace(/_/g, "/")); return new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0))); } catch { return ""; } };
function bodyText(part) {
  if (!part) return "";
  const parts = part.parts || [];
  if (part.mimeType === "text/plain" && part.body?.data) return decode(part.body.data);
  const plain = parts.map(bodyText).join("\n").trim();
  if (plain) return plain;
  if (part.mimeType === "text/html" && part.body?.data) {
    return decode(part.body.data).replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<(br|\/p|\/tr|\/div|\/li|\/h\d)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ");
  }
  return "";
}

const QUERY = (days) => `newer_than:${days}d -category:promotions -category:social (debited OR credited OR spent OR "payment of" OR "payment received" OR receipt OR invoice OR "order confirmed" OR "transaction" OR "you paid")`;

export async function searchEmails(days = 30, max = 60) {
  const list = await (await call(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${max}&q=${encodeURIComponent(QUERY(days))}`)).json();
  const ids = (list.messages || []).map((m) => m.id);
  const out = [];
  for (let i = 0; i < ids.length; i += 6) {
    const batch = await Promise.all(ids.slice(i, i + 6).map(async (id) => {
      try {
        const m = await (await call(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`)).json();
        const h = (n) => (m.payload?.headers || []).find((x) => x.name.toLowerCase() === n)?.value || "";
        return { id, subject: h("subject"), from: h("from"), date: new Date(Number(m.internalDate) || Date.now()), text: bodyText(m.payload) || m.snippet || "" };
      } catch { return null; }
    }));
    out.push(...batch.filter(Boolean));
  }
  return out;
}

// ---------- Drive (hidden app folder: only SpendSense can see it) ----------
const FILES = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const fileName = (uid) => `spendsense-backup-${uid}.json`;

async function findBackup(uid) {
  const q = encodeURIComponent(`name='${fileName(uid)}'`);
  const j = await (await call(`${FILES}?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)`)).json();
  return j.files?.[0] || null;
}

export async function uploadBackup(uid, json) {
  const f = await findBackup(uid);
  if (f) { await call(`${UPLOAD}/${f.id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: json }); return; }
  const b = "ssbound" + rand(8);
  const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: fileName(uid), parents: ["appDataFolder"] })}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${json}\r\n--${b}--`;
  await call(`${UPLOAD}?uploadType=multipart`, { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${b}` }, body });
}

export async function downloadBackup(uid) {
  const f = await findBackup(uid);
  if (!f) return null;
  return { at: f.modifiedTime, text: await (await call(`${FILES}/${f.id}?alt=media`)).text() };
}
