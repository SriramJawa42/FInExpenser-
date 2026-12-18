import { useMemo, useState } from "react";
import { Pause, Pencil, Play, Plus, Search, Trash2 } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { useOptions } from "../options";
import { useToast } from "../components/Toast";
import { CatIcon } from "../catStyle";
import { addDays, applyRecurring, FREQS, nextDue, parseISO, symbolOf, today, uid } from "../utils";

const FREQ_LABEL = Object.fromEntries(FREQS.map(([k, l]) => [k, l]));
const startOf = (r) => r.startDate || `${r.start}-${String(r.day || 1).padStart(2, "0")}`;
const blank = () => ({ id: null, type: "expense", amount: "", category: "", method: "", freq: "monthly", startDate: today(), note: "", active: true });
const when = (d) => parseISO(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

export default function Scheduled() {
  const { log } = useAuth();
  const { data, update, fmt } = useData();
  const { opts } = useOptions();
  const toast = useToast();
  const [f, setF] = useState(null);
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const t0 = today();
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const withCur = (list, v) => (v && !list.includes(v) ? [v, ...list] : list);

  const groups = useMemo(() => {
    const items = data.rec.map((r) => ({ r, next: r.active === false ? null : nextDue(r) }))
      .filter(({ r }) => !q || `${r.category} ${r.note} ${r.method}`.toLowerCase().includes(q.toLowerCase()));
    const g = { Today: [], Tomorrow: [], "This week": [], Later: [], Paused: [] };
    items.forEach((i) => {
      if (!i.next) g.Paused.push(i);
      else if (i.next === t0) g.Today.push(i);
      else if (i.next === addDays(t0, 1)) g.Tomorrow.push(i);
      else if (i.next <= addDays(t0, 7)) g["This week"].push(i);
      else g.Later.push(i);
    });
    Object.values(g).forEach((l) => l.sort((a, b) => (a.next || "9").localeCompare(b.next || "9")));
    return g;
  }, [data.rec, q, t0]);

  const save = (e) => {
    e.preventDefault();
    const amount = parseFloat(f.amount);
    if (!(amount > 0)) return setErr("Enter an amount greater than zero.");
    if (!f.category || !f.method) return setErr("Choose a category and payment method.");
    const { day, start, ...rest } = f;
    const rule = { ...rest, amount, note: f.note.trim(), id: f.id || uid() };
    update((d) => applyRecurring({ ...d, rec: f.id ? d.rec.map((r) => (r.id === f.id ? rule : r)) : [...d.rec, rule] }));
    log(f.id ? "scheduled.edit" : "scheduled.add", `${rule.type} ${rule.category} ${fmt(amount)} ${rule.freq}`);
    setF(null); setErr("");
  };
  const toggle = (r) => { update((d) => applyRecurring({ ...d, rec: d.rec.map((x) => (x.id === r.id ? { ...x, active: x.active === false } : x)) })); log("scheduled.toggle", `${r.category}: ${r.active === false ? "resumed" : "paused"}`); };
  const del = (r) => {
    update((d) => ({ ...d, rec: d.rec.filter((x) => x.id !== r.id) })); log("scheduled.delete", r.category);
    toast({ text: `Deleted schedule: ${r.category}`, actionLabel: "Undo", onAction: () => update((d) => ({ ...d, rec: [...d.rec, r] })) });
  };
  const edit = (r) => { setF({ ...blank(), ...r, amount: String(r.amount), startDate: startOf(r), freq: r.freq || "monthly" }); setErr(""); };
  const cats = f ? (f.type === "income" ? opts.income : opts.expense) : [];

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div><div className="eyebrow">Scheduled</div><h2 className="text-2xl font-extrabold">Repeating transactions</h2><p className="text-sm text-dim">Rent, salary, subscriptions and EMIs are added automatically when they become due.</p></div>
        <button className="btn inline-flex items-center gap-1.5" onClick={() => { setF({ ...blank(), category: opts.expense[0] || "", method: opts.methods[0] || "" }); setErr(""); }}><Plus size={16} /> New schedule</button>
      </div>

      {f && (
        <form onSubmit={save} className="card grid gap-3 sm:grid-cols-2">
          <label className="lbl">Type<select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, category: (e.target.value === "income" ? opts.income : opts.expense)[0] || "" })}><option value="expense">Expense</option><option value="income">Income</option></select></label>
          <label className="lbl">Amount ({symbolOf(data.currency)})<input type="number" inputMode="decimal" min="0.01" step="0.01" required value={f.amount} onChange={set("amount")} /></label>
          <label className="lbl">Category<select value={f.category} onChange={set("category")}>{withCur(cats, f.category).map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="lbl">Payment method<select value={f.method} onChange={set("method")}>{withCur(opts.methods, f.method).map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="lbl">Repeats<select value={f.freq} onChange={set("freq")}>{FREQS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="lbl">Starts on<input type="date" required value={f.startDate} onChange={set("startDate")} /></label>
          <label className="lbl sm:col-span-2">Note<input maxLength={60} value={f.note} onChange={set("note")} placeholder="Optional" /></label>
          {err && <p role="alert" className="text-sm text-danger sm:col-span-2">{err}</p>}
          <div className="flex gap-2 sm:col-span-2"><button className="btn">{f.id ? "Save schedule" : "Add schedule"}</button><button type="button" className="ghost" onClick={() => setF(null)}>Cancel</button></div>
        </form>
      )}

      <label className="relative mb-3 block"><Search size={16} className="absolute left-3 top-2.5 text-dim" /><input type="search" placeholder="Search schedules" aria-label="Search schedules" className="!rounded-full !pl-9" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {data.rec.length === 0 && !f && <p className="card text-center text-dim">No schedules yet. Add one, or choose "Repeat" when adding a transaction.</p>}
      {Object.entries(groups).map(([title, list]) => list.length > 0 && (
        <section key={title} className="card !p-0 overflow-hidden">
          <h3 className="border-b border-line bg-panel2/50 px-4 py-2 text-sm font-bold">{title}</h3>
          {list.map(({ r, next }) => (
            <div key={r.id} className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 last:border-0">
              <CatIcon name={r.category} />
              <div className={`min-w-0 flex-1 ${r.active === false ? "opacity-50" : ""}`}>
                <div className="font-semibold">{r.category} <span className={r.type === "income" ? "text-ok" : "text-danger"}>{r.type === "income" ? "+" : "-"}{fmt(r.amount)}</span></div>
                <div className="truncate text-xs text-dim">{FREQ_LABEL[r.freq || "monthly"]} · {r.method}{r.note ? ` · ${r.note}` : ""}{next ? ` · next ${when(next)}` : ""}</div>
              </div>
              <div className="flex gap-1">
                <button className="ghost !px-2" aria-label="Edit" onClick={() => edit(r)}><Pencil size={13} /></button>
                <button className="ghost !px-2" aria-label={r.active === false ? "Resume" : "Pause"} onClick={() => toggle(r)}>{r.active === false ? <Play size={13} /> : <Pause size={13} />}</button>
                <button className="ghost !px-2 text-danger" aria-label="Delete" onClick={() => del(r)}><Trash2 size={13} /></button>
              </div>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
