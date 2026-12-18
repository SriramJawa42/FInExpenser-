// Self-contained "Gmail & Drive" panel. Mounted from index.html so the frozen v7 modules stay untouched.
import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Mail, X } from "lucide-react";
import { getSession } from "../auth/store";
import { getData, updateData } from "../dataStore";
import { isNative } from "../native";
import { uid as newId } from "../utils";
import { configured, isConnected, searchEmails, session, signIn, signOut, uploadBackup, downloadBackup } from "./google";
import { emailToTx } from "./emailParse";

const LS = { auto: "spendsense:gmail:auto", last: "spendsense:gmail:lastBackup" };
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
const backupJson = (id) => JSON.stringify({ app: "finexpenser", version: 7, exportedAt: new Date().toISOString(), data: getData(id) });

function mergeBackup(id, text) {
  const j = JSON.parse(text), src = j.data || j;
  if (!Array.isArray(src.tx)) throw new Error("shape");
  let added = 0;
  updateData(id, (d) => {
    const have = new Set(d.tx.map((x) => x.id));
    const tx = src.tx.filter((x) => x && x.id && !have.has(x.id) && ["income", "expense"].includes(x.type) && x.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(x.date || ""));
    added = tx.length;
    const merge = (a, b) => { const ids = new Set(a.map((x) => x.id)); return [...a, ...(Array.isArray(b) ? b.filter((x) => x && x.id && !ids.has(x.id)) : [])]; };
    return { ...d, tx: [...d.tx, ...tx], rec: merge(d.rec, src.rec), tasks: merge(d.tasks, src.tasks), groups: merge(d.groups, src.groups), accounts: merge(d.accounts, src.accounts), transfers: merge(d.transfers, src.transfers) };
  });
  return added;
}

function Panel({ uid, onClose }) {
  const [connected, setConnected] = useState(isConnected());
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState({ text: "", bad: false });
  const [found, setFound] = useState(null);
  const [pick, setPick] = useState({});
  const [auto, setAuto] = useState(lsGet(LS.auto) === "1");
  const say = (text, bad = false) => setMsg({ text, bad });
  const run = async (label, fn) => { setBusy(label); say(""); try { await fn(); } catch (e) { say(e.message || "Something went wrong.", true); setConnected(isConnected()); } setBusy(""); };

  const connect = () => run("connect", async () => { await signIn(); setConnected(true); say("Connected."); });
  const disconnect = () => { signOut(); setConnected(false); setFound(null); say("Disconnected from Google."); };

  const scan = () => run("scan", async () => {
    const mails = await searchEmails(30, 60);
    const have = new Set(getData(uid).tx.map((x) => x.gmailId).filter(Boolean));
    const list = mails.filter((m) => !have.has(m.id)).map((m) => emailToTx(m)).filter(Boolean);
    setFound(list); setPick(Object.fromEntries(list.map((x) => [x.gmailId, x.sure])));
    say(list.length ? `${list.length} possible transactions found. Untick any that are wrong.` : "No new transactions found in the last 30 days.");
  });
  const importPicked = () => {
    const chosen = found.filter((x) => pick[x.gmailId]);
    updateData(uid, (d) => {
      const have = new Set(d.tx.map((x) => x.gmailId).filter(Boolean));
      return { ...d, tx: [...d.tx, ...chosen.filter((x) => !have.has(x.gmailId)).map((x) => ({ ...x.tx, id: newId(), gmailId: x.gmailId }))] };
    });
    setFound(null); say(`${chosen.length} transactions added. Review them under Records.`);
  };

  const backup = () => run("backup", async () => { await uploadBackup(uid, backupJson(uid)); lsSet(LS.last, String(Date.now())); say("Backed up to your Google Drive (private app folder)."); });
  const restore = () => run("restore", async () => {
    const r = await downloadBackup(uid);
    if (!r) return say("No Drive backup found yet.", true);
    const n = mergeBackup(uid, r.text);
    say(`Restored from ${new Date(r.at).toLocaleString()}: ${n} new transactions added.`);
  });
  const toggleAuto = (on) => { setAuto(on); lsSet(LS.auto, on ? "1" : "0"); };

  const email = session()?.email;
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50" onClick={onClose}>
      <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl border border-line bg-panel p-4 pb-8" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Gmail and Drive sync">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">Gmail &amp; Drive</h2>
          <button className="ghost" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        {!configured() ? (
          <p className="text-sm text-dim">Google is not set up yet. Add your client ID to <b>google.config.json</b> and rebuild the app. Steps are in GOOGLE_SETUP.md.</p>
        ) : !connected ? (
          <>
            <p className="mb-3 text-sm text-dim">Connect your Google account to import bank and receipt emails as expenses and to back up your data to Google Drive. SpendSense only reads email, never sends or deletes.</p>
            <button className="btn" disabled={!!busy} onClick={connect}>{busy === "connect" ? "Waiting for Google…" : "Connect Google"}</button>
          </>
        ) : (
          <>
            <p className="mb-3 text-sm text-dim">Connected{email ? ` as ${email}` : ""}. <button className="underline" onClick={disconnect}>Disconnect</button></p>
            <h3 className="mb-1 font-semibold">Import from Gmail</h3>
            <p className="mb-2 text-xs text-dim">Looks at the last 30 days of bank alerts and receipts, and shows them for you to confirm.</p>
            <button className="btn" disabled={!!busy} onClick={scan}>{busy === "scan" ? "Reading emails…" : "Scan Gmail"}</button>
            {found && found.length > 0 && (
              <div className="mt-3">
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {found.map((x) => (
                    <li key={x.gmailId} className="flex items-start gap-3 p-3">
                      <input type="checkbox" checked={!!pick[x.gmailId]} onChange={(e) => setPick((p) => ({ ...p, [x.gmailId]: e.target.checked }))} aria-label={`Import ${x.merchant || x.subject}`} />
                      <div className="min-w-0 flex-1 text-sm">
                        <div className="truncate font-medium">{x.merchant || x.subject}</div>
                        <div className="text-xs text-dim">{x.tx.date} · {x.tx.category} · {x.tx.method}{x.sure ? "" : " · check amount"}</div>
                      </div>
                      <div className={`text-sm font-semibold ${x.tx.type === "income" ? "text-ok" : ""}`}>{x.tx.type === "income" ? "+" : "−"}{x.tx.amount}</div>
                    </li>
                  ))}
                </ul>
                <button className="btn mt-3" onClick={importPicked} disabled={!Object.values(pick).some(Boolean)}>Import selected</button>
              </div>
            )}
            <h3 className="mb-1 mt-6 font-semibold">Backup to Google Drive</h3>
            <p className="mb-2 text-xs text-dim">Stored in a hidden app folder that only SpendSense can open. Last backup: {lsGet(LS.last) ? new Date(Number(lsGet(LS.last))).toLocaleString() : "never"}.</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn" disabled={!!busy} onClick={backup}>{busy === "backup" ? "Backing up…" : "Back up now"}</button>
              <button className="ghost" disabled={!!busy} onClick={restore}>{busy === "restore" ? "Restoring…" : "Restore from Drive"}</button>
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={auto} onChange={(e) => toggleAuto(e.target.checked)} /> Back up automatically once a day</label>
          </>
        )}
        {msg.text && <p role="status" className={`mt-4 text-sm ${msg.bad ? "text-danger" : "text-ok"}`}>{msg.text}</p>}
      </div>
    </div>
  );
}

function GmailSync() {
  const [uid, setUid] = useState(null);
  const [open, setOpen] = useState(false);
  const read = useCallback(() => setUid(getSession()?.uid || null), []);
  useEffect(() => { read(); const t = setInterval(read, 1500); return () => clearInterval(t); }, [read]);
  // Daily automatic backup, only when switched on and connected.
  useEffect(() => {
    if (!uid || lsGet(LS.auto) !== "1" || !isConnected()) return;
    if (Date.now() - Number(lsGet(LS.last) || 0) < 20 * 3600 * 1000) return;
    uploadBackup(uid, backupJson(uid)).then(() => lsSet(LS.last, String(Date.now()))).catch(() => {});
  }, [uid]);
  if (!uid) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Gmail and Drive sync" className="fixed bottom-24 left-3 z-40 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-panel text-accent" style={{ boxShadow: "var(--shadow)" }}><Mail size={20} /></button>
      {open && <Panel uid={uid} onClose={() => setOpen(false)} />}
    </>
  );
}

if (isNative()) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  createRoot(el).render(<GmailSync />);
}
