import { useState } from "react";
import { Check, Mail } from "lucide-react";

const okMail = (v) => /^\S+@\S+\.\S+$/.test(String(v || "").trim());

// Everyone in the group, with the Google account each person signs in with. Once a member has an email, the group is
// shared with them and appears on their phone by itself, so they can add their own spending.
export default function MembersCard({ g, locked, busy, canShare, onEmail, onInvite, onAdd, onShareGroup }) {
  const [nm, setNm] = useState(""), [em, setEm] = useState("");
  const invited = new Set((g.sharedWith || []).map((e) => e.toLowerCase()));
  const submit = (ev) => { ev.preventDefault(); const n = nm.trim(); if (!n || g.members.includes(n)) return; if (em.trim() && !okMail(em)) return; onAdd(n, em.trim()); setNm(""); setEm(""); };
  return (
    <section className="card">
      <h4 className="mb-1 font-semibold">Members</h4>
      <p className="mb-3 text-xs text-dim">{canShare ? "Add each person's Google email. Their phone gets this group by itself, and whatever anyone adds shows up for everyone." : "Add members by name."}</p>
      <div className="grid gap-2">
        {g.members.map((m) => {
          const e = (g.emails || {})[m] || "";
          return (
            <div key={m} className="grid gap-1">
              <div className="flex items-center justify-between text-sm"><span className="font-semibold">{m}{g.me === m && <span className="ml-1.5 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-bold text-accent">YOU</span>}</span>
                {canShare && e && g.shared && (invited.has(e.toLowerCase()) || g.owner?.toLowerCase() === e.toLowerCase() ? <span className="flex items-center gap-1 text-xs text-ok"><Check size={13} /> Has access</span> : <button className="ghost !py-1" disabled={busy || !okMail(e)} onClick={() => onInvite(m, e)}><Mail size={13} /> Invite</button>)}
              </div>
              {canShare && <EmailInput key={e} label={`${m} Google email`} value={e} disabled={busy} onSave={(v) => onEmail(m, v)} />}
            </div>
          );
        })}
      </div>
      <form onSubmit={submit} className="mt-3 grid gap-1.5 border-t border-line pt-3">
        <div className="grid grid-cols-2 gap-1.5"><input aria-label="New member name" placeholder="Name" value={nm} maxLength={24} disabled={locked} onChange={(ev) => setNm(ev.target.value)} />{canShare && <input aria-label="New member Google email" type="email" placeholder="Google email (optional)" value={em} disabled={locked} onChange={(ev) => setEm(ev.target.value)} />}</div>
        <button className="ghost justify-center" disabled={locked || !nm.trim()}>Add member</button>
      </form>
      {canShare && !g.shared && <button className="btn mt-3 w-full" disabled={busy} onClick={onShareGroup}>{busy ? "Sharing…" : "Share group with these members"}</button>}
    </section>
  );
}

function EmailInput({ label, value, onSave, disabled }) {
  const [v, setV] = useState(value);
  const bad = v.trim() && !okMail(v);
  return <input aria-label={label} type="email" placeholder="Google email" value={v} disabled={disabled} onChange={(e) => setV(e.target.value)} onBlur={() => { if (!bad && v.trim().toLowerCase() !== value) onSave(v.trim()); }} className={`!py-1 text-sm ${bad ? "!border-danger" : ""}`} />;
}
