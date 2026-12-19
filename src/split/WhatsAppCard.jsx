import { useState } from "react";
import { ExternalLink, MessageCircle, Send, Users } from "lucide-react";
import { waInvite } from "./whatsapp";

// Ties a Split group to its WhatsApp group. WhatsApp cannot be posted to by an app, so each button opens WhatsApp with the
// message ready and you tap Send. Paste the group's invite link once to get a one-tap way back into the chat.
export default function WhatsAppCard({ g, onSaveLink, onOpenChat, onBalances, onInvite }) {
  const [v, setV] = useState(""), [bad, setBad] = useState(false);
  const save = (ev) => { ev.preventDefault(); if (!waInvite(v)) return setBad(true); setBad(false); onSaveLink(v); setV(""); };
  return (
    <section className="card">
      <div className="mb-2 flex items-center gap-2"><MessageCircle size={16} className="text-ok" /><h4 className="font-semibold">WhatsApp group</h4></div>
      <div className="flex flex-wrap gap-1.5">
        {g.wa && <button className="btn" onClick={onOpenChat}><ExternalLink size={14} /> Open group chat</button>}
        <button className={g.wa ? "ghost" : "btn"} onClick={onBalances}><Send size={14} /> Send balances</button>
        {g.wa && <button className="ghost" onClick={onInvite}><Users size={14} /> Invite friends</button>}
      </div>
      <p className="mt-2 text-xs text-dim">WhatsApp opens with the message ready. Pick your group chat and tap Send.</p>
      {g.wa ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-xs text-dim">
          <span className="truncate">Linked: {g.wa.replace("https://", "")}</span>
          <button className="font-bold text-danger" onClick={() => onSaveLink("")}>Remove link</button>
        </div>
      ) : (
        <form onSubmit={save} className="mt-2 grid gap-1.5 border-t border-line pt-2">
          <label className="text-xs font-semibold text-dim" htmlFor="wa-link">Link your WhatsApp group (optional)</label>
          <div className="flex gap-1.5">
            <input id="wa-link" aria-label="WhatsApp group invite link" placeholder="https://chat.whatsapp.com/…" value={v} onChange={(e) => { setV(e.target.value); setBad(false); }} className={bad ? "!border-danger" : ""} />
            <button className="ghost shrink-0" disabled={!v.trim()}>Save</button>
          </div>
          {bad ? <p role="alert" className="text-xs text-danger">That is not a WhatsApp group link. It starts with chat.whatsapp.com.</p>
            : <p className="text-xs text-dim">In WhatsApp: open the group, tap its name, then Invite via link and Copy link.</p>}
        </form>
      )}
    </section>
  );
}
