import { useState } from "react";
import { Download, MessageCircle, Share2 } from "lucide-react";
import { upiLink, validVpa } from "../splitMath";

// Who owes whom, the fewest payments to settle, UPI pay links, WhatsApp reminders and per-person UPI IDs.
export default function SettleCard({ g, net, plan, fmt, onPaid, onUpi, onShare, onWhatsApp, onRemind, onCsv }) {
  const [amts, setAmts] = useState({});
  const [edit, setEdit] = useState(false);
  const upi = g.upi || {};
  return (
    <section className="card">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">Balances</h4>
        <div className="no-print flex flex-wrap gap-1.5"><button className="ghost" onClick={onWhatsApp}><MessageCircle size={14} /> WhatsApp</button><button className="ghost" onClick={onShare}><Share2 size={14} /> Share</button><button className="ghost" onClick={() => onCsv("expenses")}><Download size={14} /> Expenses</button><button className="ghost" onClick={() => onCsv("summary")}><Download size={14} /> Summary</button></div>
      </div>
      <div className="grid gap-1.5">
        {g.members.map((m) => <div key={m} className="flex justify-between text-sm"><span>{m}</span><b className={net[m] > 0.009 ? "text-ok" : net[m] < -0.009 ? "text-danger" : "text-dim"}>{net[m] > 0.009 ? `gets back ${fmt(net[m])}` : net[m] < -0.009 ? `owes ${fmt(-net[m])}` : "settled"}</b></div>)}
      </div>
      {plan.length === 0 ? <p className="mt-3 border-t border-line pt-3 text-sm text-ok">Everyone is settled up.</p> : (
        <div className="mt-3 border-t border-line pt-3">
          <h4 className="mb-2 text-sm font-semibold">Settle up · {plan.length} payment{plan.length > 1 ? "s" : ""}</h4>
          {plan.map((s, i) => {
            const key = `${s.from}>${s.to}`, val = amts[key] ?? String(s.amount), pay = Math.min(s.amount, Math.max(0, parseFloat(val) || 0));
            const vpa = upi[s.to];
            return (
              <div key={key} className="grid gap-1.5 border-b border-line py-2 last:border-0">
                <div className="text-sm"><b>{s.from}</b> pays <b>{s.to}</b> <span className="font-bold">{fmt(s.amount)}</span></div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input aria-label={`Amount ${s.from} pays ${s.to}`} type="number" inputMode="decimal" min="0" step="0.01" max={s.amount} value={val} onChange={(e) => setAmts({ ...amts, [key]: e.target.value })} className="!w-28 !py-1 text-right" />
                  {vpa && validVpa(vpa) && pay > 0 && <a className="btn !py-1.5 text-center" href={upiLink({ vpa, name: s.to, amount: pay, note: `${g.name} settle up` })}>Pay via UPI</a>}
                  <button className="ghost" disabled={!(pay > 0)} onClick={() => { onPaid({ from: s.from, to: s.to, amount: Math.round(pay * 100) / 100 }); setAmts({ ...amts, [key]: undefined }); }}>Mark paid</button>
                  <button className="ghost" onClick={() => onRemind(s)}><MessageCircle size={14} /> Remind</button>
                </div>
                {!vpa && <button className="justify-self-start text-xs font-bold text-accent" onClick={() => setEdit(true)}>Add {s.to}'s UPI ID for one-tap payment</button>}
              </div>
            );
          })}
          <p className="mt-1 text-xs text-dim">Change the amount to record a part payment. UPI opens your payment app; tap Mark paid after you pay. Remind opens WhatsApp with a message for the person who owes.</p>
        </div>
      )}
      <details open={edit} onToggle={(e) => setEdit(e.currentTarget.open)} className="mt-3 border-t border-line pt-2">
        <summary className="cursor-pointer text-sm font-semibold text-dim">UPI IDs</summary>
        <div className="mt-2 grid gap-1.5">
          {g.members.map((m) => <UpiRow key={m} name={m} value={upi[m] || ""} onSave={(v) => onUpi(m, v)} />)}
        </div>
      </details>
    </section>
  );
}

function UpiRow({ name, value, onSave }) {
  const [v, setV] = useState(value);
  const bad = v.trim() && !validVpa(v);
  return (
    <label className="flex items-center gap-2 text-sm"><span className="w-20 shrink-0 truncate text-dim">{name}</span>
      <input aria-label={`${name} UPI ID`} placeholder="name@bank" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { if (!bad && v.trim() !== value) onSave(v.trim()); }} className={`!py-1 ${bad ? "!border-danger" : ""}`} />
    </label>
  );
}
