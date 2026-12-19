// Shared Split groups through Google Drive. The owner's Drive holds one small JSON file per group,
// shared with each friend's Google account. Friends sign in with Google and the app keeps the copies in step.
import { authorize, tokenCall, clientId, configured } from "../gmail/google";
import { isNative } from "../native";

const KEY = "spendsense:google:split";
const SCOPE = "https://www.googleapis.com/auth/drive";
const PREFIX = "SpendSense split - ";
const FILES = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } };
const save = (t) => { try { t ? localStorage.setItem(KEY, JSON.stringify(t)) : localStorage.removeItem(KEY); } catch { /* ignore */ } };

export const driveSupported = () => isNative() && configured();
export const driveLinked = () => !!load()?.refresh;
export const driveEmail = () => load()?.email || "";
export const driveDisconnect = () => save(null);

export async function driveConnect() {
  const t = await authorize([SCOPE, "openid", "email"]);
  if (!t.refresh_token) throw new Error("Google did not return a refresh token. Remove SpendSense at myaccount.google.com/permissions and try again.");
  save({ access: t.access_token, exp: Date.now() + t.expires_in * 1000, refresh: t.refresh_token, email: "" });
  try {
    const p = await (await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${t.access_token}` } })).json();
    save({ ...load(), email: String(p.email || "").toLowerCase() });
  } catch { /* optional */ }
  return load();
}

async function accessToken(force) {
  const t = load();
  if (!t?.refresh) throw new Error("Connect your Google account first.");
  if (!force && t.access && t.exp - Date.now() > 60000) return t.access;
  try {
    const n = await tokenCall({ grant_type: "refresh_token", refresh_token: t.refresh });
    save({ ...t, access: n.access_token, exp: Date.now() + n.expires_in * 1000 });
    return n.access_token;
  } catch (e) {
    if (e.code === "invalid_grant") { save(null); throw new Error("Google access expired. Tap Connect Google to sign in again."); }
    throw e;
  }
}

async function call(url, opts = {}, retry = true) {
  let r;
  try { r = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${await accessToken(!retry)}` } }); }
  catch (e) { if (e?.message?.startsWith("Google") || e?.message?.startsWith("Connect")) throw e; throw new Error("No internet connection."); }
  if (r.status === 401 && retry) return call(url, opts, false);
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    const msg = j?.error?.message || "";
    const err = new Error(r.status === 404 ? "That group is no longer available. Ask the owner to share it again."
      : r.status === 403 ? "Google refused access. Make sure you allowed Drive access, and that the Google Drive API is enabled (GOOGLE_SETUP.md)."
      : r.status === 400 && /email|invalid/i.test(msg) ? "That email is not a Google account." : `Google error ${r.status}`);
    err.status = r.status; throw err;
  }
  return r;
}

const clean = (d) => ({
  v: 2, name: String(d.name || ""), members: Array.isArray(d.members) ? d.members : [], items: Array.isArray(d.items) ? d.items : [],
  locked: !!d.locked, log: Array.isArray(d.log) ? d.log.slice(-200) : [],
  upi: d.upi && typeof d.upi === "object" && !Array.isArray(d.upi) ? d.upi : {}, emails: d.emails && typeof d.emails === "object" && !Array.isArray(d.emails) ? d.emails : {},
});

export async function createGroupFile(g) {
  const b = "ssb" + Math.random().toString(36).slice(2);
  const base = Date.now() - g.items.length;
  const doc = clean({ ...g, items: g.items.map((it, i) => ({ ...it, ts: it.ts || base + i })) });
  const meta = { name: `${PREFIX}${g.name}`, mimeType: "application/json" };
  const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(doc)}\r\n--${b}--`;
  const r = await call(`${UPLOAD}?uploadType=multipart&fields=id`, { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${b}` }, body });
  return (await r.json()).id;
}

export async function shareFile(id, email) {
  const e = String(email || "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(e)) throw new Error("Enter your friend's Google email address.");
  await call(`${FILES}/${id}/permissions?sendNotificationEmail=false&fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "user", role: "writer", emailAddress: e }) });
  return e;
}

// Groups other people shared with this Google account.
export async function listSharedWithMe() {
  const q = encodeURIComponent("sharedWithMe and trashed = false and name contains 'SpendSense'");
  const j = await (await call(`${FILES}?q=${q}&pageSize=30&fields=files(id,name,modifiedTime,owners(emailAddress,displayName))`)).json();
  return (j.files || []).filter((f) => f.name?.startsWith(PREFIX)).map((f) => ({ id: f.id, name: f.name.slice(PREFIX.length), owner: f.owners?.[0]?.displayName || f.owners?.[0]?.emailAddress || "" }));
}

export const fileVersion = async (id) => (await (await call(`${FILES}/${id}?fields=version,trashed`)).json());
export async function readGroup(id) { return clean(await (await call(`${FILES}/${id}?alt=media`)).json()); }
async function writeGroup(id, doc) { await call(`${UPLOAD}/${id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(clean(doc)) }); }

// Read the newest copy, apply one change, write it back, then read again to make sure the change survived.
// If another phone saved at the same instant and overwrote it, the change is applied again (the changes are safe to repeat).
export async function changeGroup(id, fn, sid) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const doc = await readGroup(id);
    const out = fn(doc);
    if (out === doc) return doc; // nothing to change, or already applied
    await writeGroup(id, out);
    if (!sid) return clean(out);
    const back = await readGroup(id);
    if ((back.log || []).some((l) => l.op === sid)) return back;
  }
  throw new Error("Could not save because others are editing at the same time. Try again.");
}
