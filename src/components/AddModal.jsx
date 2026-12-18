import { useMemo, useState } from "react";
import Modal from "./Modal";
import OptionAdmin from "./OptionAdmin";
import { useToast } from "./Toast";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { useOptions } from "../options";
import { addDays, applyRecurring, FREQS, symbolOf, today, uid } from "../utils";

export default function AddModal({ tx, prefill, onClose }) {
  const { log, can } = useAuth();
  const { data, update, fmt } = useData();
  const { opts } = useOptions();
  const toast = useToast();
  const blank = () => ({ type: "expense", amount: "", category: opts.expense[0] || "", method: opts.methods[0] || "", account: "", date: today(), note: "" });
  const [f, setF] = useState(() => {
    if (tx) return { account: "", ...tx, amount: String(tx.amount) };
    const p = prefill || {};
    return { ...blank(), ...p, amount: p.amount > 0 ? String(p.amount) : "", category: p.category || ((p.type === "income" ? opts.income : opts.expense)[0] || ""), method: p.method || opts.methods[0] || "" };
  });
  const [freq, setFreq] = useState("");
  const [another, setAnother] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const pick = (k) => (v) => setF((p) => ({ ...p, [k]: v }));

  const kind = f.type === "income" ? "income" : "expense";
  const withCurrent = (list, v) => (v && !list.includes(v) ? [v, ...list] : list);
  const cats = withCurrent(opts[kind], f.category);
  const methods = withCurrent(opts.methods, f.method);
  const accounts = data.accounts.filter((a) => !a.archived || a.id === f.account);

  const recent = useMemo(() => {
    const count = {};
    data.tx.filter((x) => x.type === f.type).slice(-80).forEach((x) => { count[x.category] = (count[x.category] || 0) + 1; });
    return Object.entries(count).sort((a, b) => b[1] - a[1]).map((e) => e[0]).filter((c) => opts[kind].includes(c)).slice(0, 5);
  }, [data.tx, f.type, opts, kind]);
  const notes = useMemo(() => [...new Set(data.tx.slice(-60).map((x) => x.note).filter(Boolean))].slice(-8), [data.tx]);

  const changeType = (e) => {
    const type = e.target.value;
    setF((p) => ({ ...p, type, category: opts[type === "income" ? "income" : "expense"][0] || "" }));
  };

  const submit = (e) => {
    e.preventDefault();
    const amount = parseFloat(f.amount);
    if (!(amount > 0)) return setErr("Enter an amount greater than zero.");
    if (!f.category) return setErr("Choose a category.");
    if (!f.method) return setErr("Choose a payment method.");
    const t = { type: f.type, amount, category: f.category, method: f.method, date: f.date, note: f.note.trim(), ...(f.account ? { account: f.account } : {}) };
    log(tx ? "tx.edit" : freq ? "tx.add_scheduled" : "tx.add", `${t.type} ${t.category} ${fmt(amount)} on ${t.date}`);
    update((d) => {
      if (tx) return { ...d, tx: d.tx.map((x) => { if (x.id !== tx.id) return x; const { account, ...rest } = { ...x, ...t }; return f.account ? { ...rest, account: f.account } : rest; }) };
      if (freq) {
        const { date, ...rest } = t;
        const rule = { id: uid(), ...rest, freq, startDate: date, active: true };
        const next = applyRecurring({ ...d, rec: [...d.rec, rule] });
        return date > today() ? next : next;
      }
      return { ...d, tx: [...d.tx, { ...t, id: uid() }] };
    });
    toast({ text: `${tx ? "Updated" : freq ? "Scheduled" : "Added"}: ${t.category} ${fmt(amount)}` });
    if (another && !tx && !freq) { setF((p) => ({ ...p, amount: "", note: "" })); setErr(""); return; }
    onClose();
  };

  const chip = (on) => `rounded-full border px-3 py-1 text-xs font-semibold ${on ? "border-accent bg-accent/15 text-accent" : "border-line text-dim hover:text-main"}`;
  return (
    <Modal title={tx ? "Edit transaction" : "Add transaction"} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="lbl">Type<select value={f.type} onChange={changeType}><option value="expense">Expense</option><option value="income">Income</option></select></label>
          <label className="lbl">Amount ({symbolOf(data.currency)})<input type="number" inputMode="decimal" min="0.01" step="0.01" autoFocus required value={f.amount} onChange={set("amount")} className="!text-lg !font-bold" /></label>
        </div>
        <div>
          <label className="lbl">Category<select value={f.category} onChange={set("category")}><option value="">Select…</option>{cats.map((c) => <option key={c}>{c}</option>)}</select></label>
          {recent.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Frequently used categories">{recent.map((c) => <button key={c} type="button" onClick={() => setF((p) => ({ ...p, category: c }))} className={chip(f.category === c)}>{c}</button>)}</div>}
          <OptionAdmin kind={kind} value={f.category} onPick={pick("category")} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="lbl">Payment method<select value={f.method} onChange={set("method")}><option value="">Select…</option>{methods.map((c) => <option key={c}>{c}</option>)}</select></label>
            <OptionAdmin kind="methods" value={f.method} onPick={pick("method")} />
          </div>
          <label className="lbl">Account<select value={f.account} onChange={set("account")}><option value="">Auto (by method)</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        </div>
        <div>
          <label className="lbl">Date<input type="date" required value={f.date} onChange={set("date")} /></label>
          <div className="mt-1.5 flex gap-1.5">{[["Today", today()], ["Yesterday", addDays(today(), -1)]].map(([l, d]) => <button key={l} type="button" onClick={() => setF((p) => ({ ...p, date: d }))} className={chip(f.date === d)}>{l}</button>)}</div>
        </div>
        <label className="lbl">Note<input type="text" list="recent-notes" maxLength={60} placeholder="Optional" value={f.note} onChange={set("note")} /></label>
        <datalist id="recent-notes">{notes.map((n) => <option key={n} value={n} />)}</datalist>
        {!tx && (
          <div className="grid gap-2 text-sm">
            <label className="lbl">Repeat<select value={freq} onChange={(e) => setFreq(e.target.value)}><option value="">Does not repeat</option>{FREQS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            {!freq && <label className="flex items-center gap-2"><input type="checkbox" checked={another} onChange={(e) => setAnother(e.target.checked)} /> Add another after saving</label>}
          </div>
        )}
        {!can("options:manage") && <p className="text-xs text-dim">Need a category or payment method that isn't listed? Ask an admin to add it.</p>}
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <div className="flex gap-2"><button className="btn" type="submit">{tx ? "Save changes" : freq ? "Schedule" : "Add transaction"}</button><button className="ghost" type="button" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}
