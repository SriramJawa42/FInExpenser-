import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { validPhone, waNumber } from "./whatsapp";

// Everyone in the group, with an optional WhatsApp number. With a number, payment reminders and invites open that
// person's own chat instead of asking you to pick one.
export default function MembersCard({ g, meName, locked, onPhone, onInvite, onAdd }) {
  const [nm, setNm] = useState(""), [ph, setPh] = useState("");
  const phones = g.phones || {};
  const badNew = ph.trim() && !validPhone(ph);
  const submit = (ev) => { ev.preventDefault(); const n = nm.trim(); if (!n || g.members.includes(n) || badNew) return; onAdd(n, ph.trim()); setNm(""); setPh(""); };
  return (
    <section className="card">
      <h4 className="mb-1 font-semibold">Members</h4>
      <p className="mb-3 text-xs text-dim">Add each person's WhatsApp number to message them directly. A 10-digit number is taken as India (+91); for any other country start with the country code.</p>
      <div className="grid gap-2">
        {g.members.map((m) => {
          const p = phones[m] || "";
          return (
            <div key={m} className="grid gap-1">
              <div className="flex items-center justify-between text-sm"><span className="font-semibold">{m}{meName === m && <span className="ml-1.5 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold text-accent">YOU</span>}</span>
                {g.wa && p && meName !== m && <button className="ghost !py-1" onClick={() => onInvite(m)}><MessageCircle size={13} /> Invite</button>}
              </div>
              <PhoneInput key={p} label={`${m} WhatsApp number`} value={p} onSave={(v) => onPhone(m, v)} />
            </div>
          );
        })}
      </div>
      <form onSubmit={submit} className="mt-3 grid gap-1.5 border-t border-line pt-3">
        <div className="grid grid-cols-2 gap-1.5">
          <input aria-label="New member name" placeholder="Name" value={nm} maxLength={24} disabled={locked} onChange={(ev) => setNm(ev.target.value)} />
          <input aria-label="New member WhatsApp number" type="tel" inputMode="tel" placeholder="WhatsApp number (optional)" value={ph} disabled={locked} onChange={(ev) => setPh(ev.target.value)} className={badNew ? "!border-danger" : ""} />
        </div>
        <button className="ghost justify-center" disabled={locked || !nm.trim() || !!badNew}>Add member</button>
      </form>
    </section>
  );
}

function PhoneInput({ label, value, onSave }) {
  const [v, setV] = useState(value ? `+${value}` : "");
  const bad = v.trim() && !validPhone(v);
  return <input aria-label={label} type="tel" inputMode="tel" placeholder="WhatsApp number" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { if (!bad && waNumber(v) !== value) onSave(v.trim()); }} className={`!py-1 text-sm ${bad ? "!border-danger" : ""}`} />;
}
