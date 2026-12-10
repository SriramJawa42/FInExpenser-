import { useState } from "react";
import Modal from "./Modal";
import OptionAdmin from "./OptionAdmin";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { useOptions } from "../options";
import { applyRecurring, symbolOf, today, uid } from "../utils";

export default function AddModal({ tx, onClose }) {
  const { log, can } = useAuth();
  const { data, update, fmt } = useData();
  const { opts } = useOptions();
  const [f, setF] = useState(() => (tx ? { ...tx, amount: String(tx.amount) } : { type: "expense", amount: "", category: opts.expense[0] || "", method: opts.methods[0] || "", date: today(), note: "" }));
  const [repeat, setRepeat] = useState(false);
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const pick = (k) => (v) => setF((p) => ({ ...p, [k]: v }));

  const kind = f.type === "income" ? "income" : "expense";
  const withCurrent = (list, v) => (v && !list.includes(v) ? [v, ...list] : list);
  const cats = withCurrent(opts[kind], f.category);
  const methods = withCurrent(opts.methods, f.method);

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
    const t = { type: f.type, amount, category: f.category, method: f.method, date: f.date, note: f.note.trim() };
    log(tx ? "tx.edit" : repeat ? "tx.add_monthly" : "tx.add", `${t.type} ${t.category} ${fmt(amount)} on ${t.date}`);
    update((d) => {
      if (tx) return { ...d, tx: d.tx.map((x) => (x.id === tx.id ? { ...x, ...t } : x)) };
      if (repeat) {
        const rule = { id: uid(), ...t, day: +t.date.slice(8, 10), start: t.date.slice(0, 7), active: true };
        delete rule.date;
        const next = applyRecurring({ ...d, rec: [...d.rec, rule] });
        return t.date > today() ? { ...next, tx: [...next.tx, { ...t, id: uid() }] } : next;
      }
      return { ...d, tx: [...d.tx, { ...t, id: uid() }] };
    });
    onClose();
  };
  return (
    <Modal title={tx ? "Edit transaction" : "Add transaction"} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="lbl">Type<select value={f.type} onChange={changeType}><option value="expense">Expense</option><option value="income">Income</option></select></label>
          <label className="lbl">Amount ({symbolOf(data.currency)})<input type="number" min="0.01" step="0.01" autoFocus required value={f.amount} onChange={set("amount")} /></label>
        </div>
        <div>
          <label className="lbl">Category
            <select value={f.category} onChange={set("category")}><option value="">Select…</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
          </label>
          <OptionAdmin kind={kind} value={f.category} onPick={pick("category")} />
        </div>
        <div>
          <label className="lbl">Payment method
            <select value={f.method} onChange={set("method")}><option value="">Select…</option>{methods.map((c) => <option key={c}>{c}</option>)}</select>
          </label>
          <OptionAdmin kind="methods" value={f.method} onPick={pick("method")} />
        </div>
        <label className="lbl">Date<input type="date" required value={f.date} onChange={set("date")} /></label>
        <label className="lbl">Note<input type="text" maxLength={60} placeholder="Optional" value={f.note} onChange={set("note")} /></label>
        {!tx && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} /> Repeat every month</label>}
        {!can("options:manage") && <p className="text-xs text-dim">Need a category or payment method that isn't listed? Ask an admin to add it.</p>}
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <div className="flex gap-2">
          <button className="btn" type="submit">{tx ? "Save changes" : "Add transaction"}</button>
          <button className="ghost" type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
