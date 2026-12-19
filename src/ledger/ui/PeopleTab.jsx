import { useRef, useState } from "react";
import { Download, Printer, Upload, Lock, Send } from "lucide-react";
import { useToast } from "../../components/Toast";
import { downloadFile } from "../../reports";
import { buildLedgerCsv, buildMemberCsv, importLedgerCsv } from "../csv.js";
import { nextOccurrence } from "../recurring.js";
import { newId } from "../sync.js";
import { when } from "./LedgerTab";

const slug = (s) => String(s).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "group";
export const inviteLink = (view) => `${window.location.origin}${window.location.pathname}?ledgerJoin=${view.group.id}.${view.group.inviteCode}#ledger`;

export default function PeopleTab({ view, session, bal, money, onLeave }) {
  const toast = useToast();
  const [guest, setGuest] = useState("");
  const fileRef = useRef(null);
  const meId = session.me.memberId, me = view.members[meId], isAdmin = me?.role === "admin", g = view.group;
  const locked = g.locked || g.archived;
  const members = Object.values(view.members).sort((a, b) => (a.joinedAt < b.joinedAt ? -1 : 1));
  const link = inviteLink(view), code = `${g.id}.${g.inviteCode}`;
  const copy = async (text, msg) => { try { await navigator.clipboard.writeText(text); toast({ text: msg }); } catch { toast({ text: "Copy is not available here. Select the text and copy it." }); } };
  const share = async () => { try { if (navigator.share) await navigator.share({ title: `Join ${g.name}`, text: `Join "${g.name}" on SpendSense to split expenses.`, url: link }); else copy(link, "Invite link copied."); } catch { /* cancelled */ } };
  const addGuest = (ev) => { ev.preventDefault(); const n = guest.trim(); if (!n) return; if (members.some((m) => m.name.toLowerCase() === n.toLowerCase())) return toast({ tone: "warn", text: `${n} is already in the group.` }); session.dispatch("member.add", { member: { id: newId(), name: n } }); setGuest(""); };
  const setUpi = (ev) => { ev.preventDefault(); const v = new FormData(ev.target).get("upi").trim(); session.dispatch("member.update", { id: meId, patch: { upiId: v || null } }); toast({ text: v ? "UPI ID saved." : "UPI ID removed." }); };
  const rules = Object.values(view.recurring).filter((r) => r.active);

  const expCsv = () => downloadFile(`${slug(g.name)}-expenses.csv`, buildLedgerCsv(view));
  const memCsv = () => downloadFile(`${slug(g.name)}-members.csv`, buildMemberCsv(bal.rows, view.members, g.baseCurrency));
  const importCsv = async (ev) => {
    const file = ev.target.files?.[0]; ev.target.value = ""; if (!file) return;
    const r = importLedgerCsv(await file.text(), { baseCurrency: g.baseCurrency, members: view.members, existingIds: Object.keys(view.expenses) });
    r.expenses.forEach(({ expense, deleted }) => { session.dispatch("expense.upsert", { expense: { ...expense, createdBy: meId } }); if (deleted) session.dispatch("expense.delete", { id: expense.id }); });
    toast({ tone: r.errors.length ? "warn" : undefined, ms: 9000, text: `Imported ${r.expenses.length}, skipped ${r.skipped.length} already here${r.errors.length ? `. Problems: ${r.errors.slice(0, 2).join(" ")}` : ""}` });
  };

  return (
    <div className="grid gap-4">
      <div className="card !mb-0">
        <h3 className="mb-2 font-bold">Members</h3>
        <ul className="grid gap-2">{members.map((m) => (
          <li key={m.id} className="flex items-center gap-2 text-sm"><span className="flex-1 font-semibold">{m.name}{m.id === meId && " (you)"}</span>{m.role === "admin" && <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-bold text-accent">ADMIN</span>}{m.isGuest && <span className="rounded bg-panel2 px-1.5 py-0.5 text-[10px] font-bold text-dim" title="Added by name. They can claim this profile with the invite link.">GUEST</span>}{m.upiId && <span className="text-xs text-dim">{m.upiId}</span>}</li>
        ))}</ul>
        <form onSubmit={addGuest} className="mt-3 flex gap-2"><input aria-label="Add a friend by name" placeholder="Add a friend by name (they can join later)" maxLength={40} value={guest} onChange={(e) => setGuest(e.target.value)} disabled={locked} /><button className="btn" disabled={locked}>Add</button></form>
        <form onSubmit={setUpi} className="mt-3 flex items-end gap-2"><label className="lbl flex-1">My UPI ID (so friends can pay me)<input name="upi" key={me?.upiId} defaultValue={me?.upiId || ""} placeholder="name@bank" autoCapitalize="none" /></label><button className="btn">Save</button></form>
      </div>

      <div className="card !mb-0">
        <h3 className="mb-1 font-bold">Invite friends</h3>
        <p className="mb-2 text-sm text-dim">Anyone with this link can join and will see every expense. Friends you added by name can pick their own profile when they join.</p>
        <div className="break-all rounded-xl bg-panel2 p-2.5 text-xs">{link}</div>
        <div className="mt-2 flex flex-wrap gap-2"><button className="ghost" onClick={share}><Send size={15} /> Share link</button><button className="ghost" onClick={() => copy(link, "Invite link copied.")}>Copy link</button><button className="ghost" onClick={() => copy(code, "Invite code copied.")}>Copy code</button></div>
      </div>

      <div className="card !mb-0">
        <h3 className="mb-2 font-bold">Export</h3>
        <div className="flex flex-wrap gap-2">
          <button className="ghost" onClick={expCsv}><Download size={15} /> Expense ledger CSV</button>
          <button className="ghost" onClick={memCsv}><Download size={15} /> Member summary CSV</button>
          <button className="ghost" onClick={() => window.print()}><Printer size={15} /> PDF summary</button>
          <button className="ghost" disabled={locked} onClick={() => fileRef.current?.click()}><Upload size={15} /> Import ledger CSV</button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={importCsv} aria-label="Import ledger CSV" />
        </div>
        <p className="mt-2 text-xs text-dim">Each expense keeps its ID, so importing the same file again never adds duplicates. For the PDF, choose “Save as PDF” in the print window.</p>
      </div>

      {rules.length > 0 && (
        <div className="card !mb-0"><h3 className="mb-2 font-bold">Repeating expenses</h3>
          <ul className="grid gap-2">{rules.map((r) => <li key={r.id} className="flex items-center gap-2 text-sm"><div className="flex-1"><b>{r.template.title}</b><div className="text-xs text-dim">Every {r.interval > 1 ? `${r.interval} ` : ""}{r.freq === "daily" ? "day" : r.freq === "weekly" ? "week" : "month"} · next {nextOccurrence(r, new Date().toISOString()) ? when(nextOccurrence(r, new Date().toISOString())) : "none"}</div></div><button className="ghost !py-1" disabled={locked} onClick={() => session.dispatch("recurring.stop", { id: r.id })}>Stop</button></li>)}</ul></div>
      )}

      <div className="card !mb-0">
        <h3 className="mb-1 font-bold">Group safety</h3>
        {isAdmin ? (
          <div className="flex flex-wrap gap-2">
            <button className="ghost" onClick={() => session.dispatch("group.update", { patch: { locked: !g.locked } })}><Lock size={15} /> {g.locked ? "Unlock group" : "Lock group"}</button>
            <button className="ghost" onClick={() => session.dispatch("group.update", { patch: { archived: !g.archived } })}>{g.archived ? "Restore from archive" : "Archive group"}</button>
          </div>
        ) : <p className="text-sm text-dim">Only an admin can lock or archive this group.</p>}
        <p className="mt-2 text-xs text-dim">A locked group can be read and exported, but nobody can add, edit or delete expenses on any device. Use it when a trip is settled.</p>
        <button className="mt-3 text-sm text-danger underline" onClick={onLeave}>Remove this group from this device</button>
      </div>
    </div>
  );
}
