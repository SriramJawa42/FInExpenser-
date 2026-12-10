import { useMemo, useState } from "react";
import { BarChart3, Calculator, ChevronLeft, ChevronRight, Check, ListTodo, Pencil, PlusCircle, Search, Users } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import AddModal from "../components/AddModal";
import TxList from "../components/TxList";
import Modal from "../components/Modal";
import { TOOLS } from "../components/Layout";
import { addDays, addMonths, lastOfMonth, parseISO, startOfWeek, sumOf, symbolOf, today } from "../utils";

const MODES = [["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["custom", "Custom"]];

export default function Dashboard() {
  const { log } = useAuth();
  const { data, update, fmt } = useData();
  const [mode, setMode] = useState("daily");
  const [date, setDate] = useState(today());
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [q, setQ] = useState("");
  const [modal, setModal] = useState(null); // null | "new" | tx
  const [calcs, setCalcs] = useState(false);
  const [editBudget, setEditBudget] = useState(false);
  const [budgetVal, setBudgetVal] = useState("");

  const [rs, re] = useMemo(() => {
    if (mode === "daily") return [date, date];
    if (mode === "weekly") { const s = startOfWeek(date); return [s, addDays(s, 6)]; }
    if (mode === "monthly") return [`${date.slice(0, 7)}-01`, lastOfMonth(date.slice(0, 7))];
    return [from, to];
  }, [mode, date, from, to]);

  const expenses = data.tx.filter((x) => x.type === "expense");
  const month = today().slice(0, 7);
  const monthSpent = sumOf(expenses.filter((x) => x.date.slice(0, 7) === month));
  const todayRows = expenses.filter((x) => x.date === today());
  const budget = Number(data.budget) || 0;
  const pct = budget > 0 ? Math.min(100, (monthSpent / budget) * 100) : 0;
  const left = budget - monthSpent;

  const rows = data.tx
    .filter((x) => x.date >= rs && x.date <= re && (!q || `${x.category} ${x.note} ${x.method}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.date.localeCompare(a.date));
  const rangeTotal = sumOf(rows.filter((x) => x.type === "expense"));

  const step = (dir) => setDate((d) => (mode === "daily" ? addDays(d, dir) : mode === "weekly" ? addDays(d, 7 * dir) : addMonths(d, dir)));
  const today0 = today();
  const due = data.tasks.filter((t) => !t.done && t.due && t.due <= today0).length;

  const saveBudget = () => {
    const v = Number(budgetVal);
    if (v >= 0) { update((d) => ({ ...d, budget: v })); log("budget.update", `Monthly budget set to ${fmt(v)}`); }
    setEditBudget(false);
  };
  const remove = (x) => {
    log("tx.delete", `${x.type} ${x.category} ${fmt(x.amount)} on ${x.date}`);
    update((d) => ({ ...d, tx: d.tx.filter((i) => i.id !== x.id) }));
  };

  const tiles = [
    ["Add", PlusCircle, "text-teal-300 bg-teal-400/15", () => setModal("new")],
    ["Insights", BarChart3, "text-amber-300 bg-amber-400/15", () => { window.location.hash = "insights"; }],
    ["Calcs", Calculator, "text-blue-300 bg-blue-400/15", () => setCalcs(true)],
    ["Tasks", ListTodo, "text-purple-300 bg-purple-400/15", () => { window.location.hash = "tasks"; }],
    ["Split", Users, "text-emerald-300 bg-emerald-400/15", () => { window.location.hash = "split"; }],
  ];

  return (
    <>
      <div className="mb-4 grid grid-cols-5 gap-3">
        {tiles.map(([label, Icon, tone, fn]) => (
          <button key={label} onClick={fn} className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-panel py-4 text-sm font-semibold hover:bg-panel2">
            <span className={`grid h-12 w-12 place-items-center rounded-xl ${tone}`}><Icon size={22} /></span>{label}
          </button>
        ))}
      </div>

      {due > 0 && (
        <a href="#tasks" className="mb-4 block rounded-2xl border border-warn/40 bg-warn/10 px-4 py-2.5 text-sm text-warn">
          Reminder: {due} task{due > 1 ? "s are" : " is"} due today or overdue. Open To-Do
        </a>
      )}

      <section className="card grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl bg-app p-5">
          <div className="eyebrow">This month</div>
          <div className="mt-1 text-4xl font-extrabold">{fmt(monthSpent)}</div>
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="flex items-center gap-2 font-semibold">
              Monthly Budget
              {editBudget
                ? <span className="flex items-center gap-1"><input autoFocus type="number" min="0" className="!w-28 !py-1" value={budgetVal} onChange={(e) => setBudgetVal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && saveBudget()} aria-label="Monthly budget" /><button className="rounded-lg p-1 text-ok" aria-label="Save budget" onClick={saveBudget}><Check size={16} /></button></span>
                : <button className="rounded-lg p-1 text-dim hover:text-main" aria-label="Edit budget" onClick={() => { setBudgetVal(String(budget)); setEditBudget(true); }}><Pencil size={14} /></button>}
            </span>
            <span className={left < 0 ? "font-semibold text-danger" : "font-semibold"}>{budget ? (left >= 0 ? `${fmt(left)} left` : `${fmt(-left)} over`) : "No budget set"}</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-panel2"><div className={`h-full rounded-full ${pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warn" : "bg-accent"}`} style={{ width: `${pct}%` }} /></div>
        </div>
        <div className="rounded-2xl bg-panel2 p-5">
          <div className="eyebrow">Today's spending</div>
          <div className="mt-1 text-4xl font-extrabold">{fmt(sumOf(todayRows))}</div>
          <div className="mt-4 rounded-xl bg-panel p-3"><div className="eyebrow">Transactions</div><div className="font-bold">{todayRows.length} today</div></div>
        </div>
      </section>

      <section className="card">
        <div className="flex flex-wrap items-center gap-3">
          <div role="tablist" className="flex rounded-xl border border-line bg-panel2 p-1">
            {MODES.map(([k, l]) => <button key={k} role="tab" aria-selected={mode === k} className={`pill ${mode === k ? "pill-on" : ""}`} onClick={() => setMode(k)}>{l}</button>)}
          </div>
          {mode !== "custom" ? (
            <div className="flex items-center gap-1.5">
              <button className="ghost !p-2" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft size={16} /></button>
              <input type="date" aria-label="Date" className="!w-auto" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
              <button className="ghost !p-2" aria-label="Next" onClick={() => step(1)}><ChevronRight size={16} /></button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <input type="date" aria-label="From" className="!w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
              <span className="text-dim">to</span>
              <input type="date" aria-label="To" className="!w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          )}
          <label className="relative ml-auto min-w-[200px] flex-1 md:max-w-sm">
            <Search size={16} className="absolute left-3 top-2.5 text-dim" />
            <input type="search" placeholder="Search expenses…" aria-label="Search expenses" className="!rounded-full !pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
        <div className="my-3 flex items-center justify-between rounded-2xl bg-panel2 px-4 py-3">
          <span className="text-sm"><span className="eyebrow mr-2">Range total:</span><b className="text-lg">{fmt(rangeTotal)}</b></span>
          <span className="text-sm font-semibold">{rows.length} item{rows.length === 1 ? "" : "s"}</span>
        </div>
        <TxList rows={rows} fmt={fmt} onEdit={setModal} onDelete={remove} empty="No expenses match your search yet. Add one using the quick add button." />
      </section>

      {modal && <AddModal tx={modal === "new" ? null : modal} onClose={() => setModal(null)} />}
      {calcs && (
        <Modal title="Calculators" onClose={() => setCalcs(false)}>
          {TOOLS.filter((t) => ["tax", "sip", "loan", "savings"].includes(t[0])).map(([key, title, sub, Icon, color]) => (
            <a key={key} href={`#${key}`} onClick={() => setCalcs(false)} className="flex items-center gap-3 rounded-xl p-2.5 hover:bg-panel2">
              <Icon size={20} className={color} /><span><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-dim">{sub}</span></span>
            </a>
          ))}
        </Modal>
      )}
    </>
  );
}
