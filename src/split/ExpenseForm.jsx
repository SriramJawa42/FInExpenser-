import { useState } from "react";
import { CATS, SPLIT_MODES, allocate, r2, shareMap, validateAlloc } from "../splitMath";
import { today, uid } from "../utils";

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const UNIT = { exact: "₹", percent: "%", shares: "×" };

// Add or edit a shared expense: who paid, who shared it, and how (equally, exact amounts, percent or shares).
export default function ExpenseForm({ g, fmt, initial, onSubmit, onCancel }) {
  const [f, setF] = useState(() => ({
    desc: initial?.desc || "", amount: initial ? String(initial.amount) : "", paidBy: initial?.paidBy || g.me || g.members[0],
    date: initial?.date || today(), cat: initial?.cat || "Food", mode: initial?.mode || "equal", split: initial?.split || g.members,
    alloc: Object.fromEntries(Object.entries(initial?.alloc || {}).map(([k, v]) => [k, String(v)])), touched: !!initial?.alloc,
  }));
  const [newId] = useState(uid);
  const [err, setErr] = useState("");
  const amount = num(f.amount);
  const set = (p) => setF((x) => ({ ...x, ...p }));

  // Suggested numbers for a mode: even amounts, even percents or one share each.
  const fill = (mode, split, amt) => {
    if (mode === "exact") return Object.fromEntries(Object.entries(allocate(Math.round(amt * 100), split)).map(([k, v]) => [k, amt > 0 ? String(v) : ""]));
    if (mode === "percent") return Object.fromEntries(Object.entries(allocate(10000, split)).map(([k, v]) => [k, String(v)]));
    if (mode === "shares") return Object.fromEntries(split.map((n) => [n, "1"]));
    return {};
  };
  const setMode = (mode) => set({ mode, alloc: fill(mode, f.split, amount), touched: false });
  const toggle = (m) => { const split = f.split.includes(m) ? f.split.filter((s) => s !== m) : [...f.split, m]; set({ split, alloc: fill(f.mode, split, amount), touched: false }); };
  const setAmount = (v) => setF((x) => ({ ...x, amount: v, alloc: x.mode === "exact" && !x.touched ? fill("exact", x.split, num(v)) : x.alloc }));
  const setAlloc = (m, v) => set({ alloc: { ...f.alloc, [m]: v }, touched: true });

  const numeric = Object.fromEntries(f.split.map((n) => [n, num(f.alloc[n])]));
  const check = validateAlloc({ mode: f.mode, amount, split: f.split, alloc: numeric });
  const preview = amount > 0 && f.split.length ? shareMap({ amount, split: f.split, mode: f.mode, alloc: numeric }) : {};

  const submit = (ev) => {
    ev.preventDefault();
    if (!f.desc.trim()) return setErr("Say what the expense was for.");
    if (!check.ok) return setErr(check.error);
    const item = { id: initial?.id || newId, kind: "expense", desc: f.desc.trim(), amount: r2(amount), paidBy: f.paidBy, split: f.split, mode: f.mode, date: f.date || today(), cat: f.cat };
    if (f.mode !== "equal") item.alloc = numeric;
    setErr(""); onSubmit(item);
  };

  return (
    <form onSubmit={submit} className="card grid gap-3" aria-label={initial ? "Edit expense" : "Add expense"}>
      <h4 className="font-semibold">{initial ? "Edit expense" : "Add shared expense"}</h4>
      <div className="grid grid-cols-2 gap-2">
        <input aria-label="Description" placeholder="What for?" value={f.desc} maxLength={60} onChange={(e) => set({ desc: e.target.value })} />
        <input aria-label="Amount" type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="Amount" value={f.amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Category">
        {CATS.map((c) => <button key={c} type="button" aria-pressed={f.cat === c} onClick={() => set({ cat: c })} className={`pill !px-2.5 !py-1 text-xs ${f.cat === c ? "pill-on !text-accent" : "border border-line"}`}>{c}</button>)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="lbl">Paid by<select value={f.paidBy} onChange={(e) => set({ paidBy: e.target.value })}>{g.members.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label className="lbl">Date<input type="date" value={f.date} max={today()} onChange={(e) => set({ date: e.target.value })} /></label>
      </div>
      <div>
        <div className="mb-1.5 text-sm text-dim">Split</div>
        <div className="grid grid-cols-4 gap-1 rounded-2xl bg-panel2 p-1" role="tablist" aria-label="Split type">
          {SPLIT_MODES.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={f.mode === k} onClick={() => setMode(k)} className={`rounded-xl py-1.5 text-xs font-bold ${f.mode === k ? "bg-accent text-app shadow" : "text-dim"}`}>{l}</button>)}
        </div>
      </div>
      <div className="grid gap-1.5">
        {g.members.map((m) => {
          const on = f.split.includes(m);
          return (
            <div key={m} className="flex items-center gap-2 text-sm">
              <label className="flex min-w-0 flex-1 items-center gap-2"><input type="checkbox" checked={on} onChange={() => toggle(m)} /><span className="truncate">{m}</span></label>
              {on && f.mode !== "equal" && <span className="flex items-center gap-1"><input aria-label={`${m} ${f.mode}`} type="number" inputMode="decimal" min="0" step="any" value={f.alloc[m] ?? ""} onChange={(e) => setAlloc(m, e.target.value)} className="!w-24 !py-1 text-right" /><span className="w-4 text-xs text-dim">{UNIT[f.mode]}</span></span>}
              {on && amount > 0 && <span className="w-20 text-right text-xs text-dim">{fmt(preview[m] || 0)}</span>}
            </div>
          );
        })}
      </div>
      {f.mode !== "equal" && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className={check.ok ? "text-ok" : "text-warn"} role="status">{check.ok ? "Adds up" : check.error}</span>
          <button type="button" className="font-bold text-accent" onClick={() => set({ alloc: fill(f.mode, f.split, amount), touched: false })}>Split evenly</button>
        </div>
      )}
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <div className="flex gap-2"><button className="btn">{initial ? "Save changes" : "Add expense"}</button>{onCancel && <button type="button" className="ghost" onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}
