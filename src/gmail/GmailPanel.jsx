// "Gmail" panel. Opened from Settings > Integrations.
import { useState } from "react";
import { Mail, X } from "lucide-react";
import { getData, updateData } from "../dataStore";
import { uid as newId } from "../utils";
import { configured, isConnected, searchEmails, session, signIn, signOut } from "./google";
import { emailToTx } from "./emailParse";

export function GmailPanel({ uid, onClose }) {
  const [connected, setConnected] = useState(isConnected());
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState({ text: "", bad: false });
  const [found, setFound] = useState(null);
  const [pick, setPick] = useState({});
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


  const email = session()?.email;
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/50" onClick={onClose}>
      <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl border border-line bg-panel p-4 pb-8" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Gmail import">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">Gmail import</h2>
          <button className="ghost" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        {!configured() ? (
          <p className="text-sm text-dim">Google is not set up yet. Add your client ID to <b>google.config.json</b> and rebuild the app. Steps are in GOOGLE_SETUP.md.</p>
        ) : !connected ? (
          <>
            <p className="mb-3 text-sm text-dim">Connect your Google account to import bank and receipt emails as expenses. SpendSense only reads email, never sends or deletes.</p>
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
          </>
        )}
        {msg.text && <p role="status" className={`mt-4 text-sm ${msg.bad ? "text-danger" : "text-ok"}`}>{msg.text}</p>}
      </div>
    </div>
  );
}

