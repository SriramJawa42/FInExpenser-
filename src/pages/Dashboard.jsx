import { useMemo, useState } from "react";
import { Calculator, ChevronLeft, ChevronRight, Check, ListTodo, Pencil, Plus, ScanLine, Search, Sparkles, BarChart3, Users } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { useOptions } from "../options";
import { useToast } from "../components/Toast";
import AddModal from "../components/AddModal";
import QuickAdd from "../components/QuickAdd";
import SplitCard from "../components/SplitCard";
import TxList from "../components/TxList";
import Modal from "../components/Modal";
import { TOOLS } from "../components/Layout";
import AdvisorIdeas from "../advisor/AdvisorIdeas";
import { CatIcon } from "../catStyle";
import { balances } from "../accounts";
import { addDays, addMonths, bucket, lastOfMonth, nextDue, parseISO, startOfWeek, sumOf, today } from "../utils";

const MODES = [["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["custom", "Custom"]];

function Gauge({ pct, tone }) {
  const R = 54, C = 2 * Math.PI * R;
  return (
    <svg viewBox="0 0 140 140" className="h-36 w-36 shrink-0" role="img" aria-label={`${Math.round(pct)} percent of budget used`}>
      <circle cx="70" cy="70" r={R} fill="none" strokeWidth="13" style={{ stroke: "rgb(var(--panel2))" }} />
      <circle cx="70" cy="70" r={R} fill="none" strokeWidth="13" strokeLinecap="round" transform="rotate(-90 70 70)" strokeDasharray={`${(C * Math.min(100, pct)) / 100} ${C}`} style={{ stroke: `rgb(var(--${tone}))`, transition: "stroke-dasharray .6s" }} />
      <text x="70" y="70" textAnchor="middle" className="fill-main text-[24px] font-extrabold">{Math.round(pct)}%</text>
      <text x="70" y="88" textAnchor="middle" className="fill-dim text-[10px]">of budget</text>
    </svg>
  );
}

export default function Dashboard() {
  const { user, log } = useAuth();
  const { data, update, fmt } = useData();
  const { opts } = useOptions();
  const toast = useToast();
  const [mode, setMode] = useState("daily");
  const [date, setDate] = useState(today());
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [q, setQ] = useState("");
  const [modal, setModal] = useState(null); // null | "new" | tx | { prefill }
  const [calcs, setCalcs] = useState(false);
  const [editBudget, setEditBudget] = useState(false);
  const [budgetVal, setBudgetVal] = useState("");

  const t0 = today(), now = new Date(), month = t0.slice(0, 7);
  const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), dayNo = now.getDate(), daysLeft = dim - dayNo + 1;
  const [rs, re] = useMemo(() => {
    if (mode === "daily") return [date, date];
    if (mode === "weekly") { const s = startOfWeek(date); return [s, addDays(s, 6)]; }
    if (mode === "monthly") return [`${date.slice(0, 7)}-01`, lastOfMonth(date.slice(0, 7))];
    return [from, to];
  }, [mode, date, from, to]);

  const expenses = data.tx.filter((x) => x.type === "expense");
  const monthExp = expenses.filter((x) => x.date.slice(0, 7) === month);
  const monthSpent = sumOf(monthExp);
  const monthIncome = sumOf(data.tx.filter((x) => x.type === "income" && x.date.slice(0, 7) === month));
  const todayRows = expenses.filter((x) => x.date === t0);
  const budget = Number(data.budget) || 0;
  const pct = budget > 0 ? (monthSpent / budget) * 100 : 0, left = budget - monthSpent;
  const tone = pct >= 100 ? "danger" : pct >= 80 ? "warn" : "accent";
  const projected = (monthSpent / dayNo) * dim, allowance = left > 0 ? left / daysLeft : 0;
  const week = Array.from({ length: 7 }, (_, i) => { const d = addDays(t0, i - 6); return { d, v: sumOf(expenses.filter((x) => x.date === d)) }; });
  const wmax = Math.max(1, ...week.map((w) => w.v));
  const spentBy = Object.fromEntries(bucket(monthExp, "category"));
  const tiles = [...new Set([...bucket(monthExp, "category").map((c) => c[0]), ...opts.expense])].slice(0, 8);
  const limits = data.catBudgets || {};
  const watch = Object.keys(limits).filter((c) => limits[c] > 0).map((c) => ({ c, p: ((spentBy[c] || 0) / limits[c]) * 100 })).sort((a, b) => b.p - a.p).slice(0, 3);
  const upcoming = data.rec.filter((r) => r.active !== false).map((r) => ({ r, next: nextDue(r) })).filter((x) => x.next).sort((a, b) => a.next.localeCompare(b.next)).slice(0, 3);
  const total = balances(data).total;
  const hour = now.getHours(), greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const due = data.tasks.filter((t) => !t.done && t.due && t.due <= t0).length;

  const rows = data.tx.filter((x) => x.date >= rs && x.date <= re && (!q || `${x.category} ${x.note} ${x.method}`.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => b.date.localeCompare(a.date));
  const rangeTotal = sumOf(rows.filter((x) => x.type === "expense"));
  const step = (dir) => setDate((d) => (mode === "daily" ? addDays(d, dir) : mode === "weekly" ? addDays(d, 7 * dir) : addMonths(d, dir)));

  const saveBudget = () => {
    const v = Number(budgetVal);
    if (v >= 0) { update((d) => ({ ...d, budget: v })); log("budget.update", `Monthly budget set to ${fmt(v)}`); toast({ text: `Monthly budget set to ${fmt(v)}` }); }
    setEditBudget(false);
  };
  const remove = (x) => {
    log("tx.delete", `${x.type} ${x.category} ${fmt(x.amount)} on ${x.date}`);
    update((d) => ({ ...d, tx: d.tx.filter((i) => i.id !== x.id) }));
    toast({ text: `Deleted ${x.category} ${fmt(x.amount)}`, actionLabel: "Undo", onAction: () => { update((d) => ({ ...d, tx: [...d.tx, x] })); log("tx.restore", `${x.category} ${fmt(x.amount)}`); } });
  };
  const go = (h) => () => { window.location.hash = h; };
  const actions = [["Scan receipt", ScanLine, go("scan")], ["Insights", BarChart3, go("insights")], ["Calculators", Calculator, () => setCalcs(true)], ["Tasks", ListTodo, go("tasks")], ["Split bills", Users, go("split")]];
  const modalProps = modal === "new" ? {} : modal?.prefill ? { prefill: modal.prefill } : { tx: modal };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-dim">{parseISO(t0).toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" })}</p>
          <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl">{greet}, <span className="brand-text">{user.name.split(" ")[0]}</span></h2>
        </div>
        <a href="#accounts" className="rounded-3xl border border-line bg-panel px-4 py-2 text-right shadow-lg"><div className="eyebrow">All accounts</div><div className={`text-lg font-extrabold ${total < 0 ? "text-danger" : ""}`}>{fmt(total)}</div></a>
      </div>

      <QuickAdd onParsed={(p) => setModal({ prefill: p })} />

      <div className="no-print mb-4 grid grid-cols-5 gap-2" role="group" aria-label="Quick actions">
        {[["Ask AI", Sparkles, () => window.dispatchEvent(new CustomEvent("advisor:open")), "from-violet-500 to-indigo-500"], ...actions.slice(0, 4).map((x, i) => [...x, ["from-rose-500 to-orange-400", "from-sky-500 to-cyan-400", "from-amber-500 to-yellow-400", "from-emerald-500 to-teal-400"][i]])].map(([label, Icon, fn, grad]) => (
          <button key={label} onClick={fn} className="tile"><span className={`grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br ${grad} text-white shadow-lg`}><Icon size={18} /></span><span className="leading-tight">{label}</span></button>
        ))}
      </div>

      {data.tx.length === 0 && (
        <section className="card border-accent/40 bg-gradient-to-br from-accent/10 to-transparent">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-accent/20 text-accent"><Sparkles size={20} /></span>
              <div><div className="font-bold">Welcome! Let's add your first expense.</div><div className="text-sm text-dim">Type it above, scan a receipt, or load sample data to explore.</div></div></div>
            <div className="flex flex-wrap gap-2"><button className="btn" onClick={() => setModal("new")}>Add expense</button><a className="ghost" href="#scan">Scan receipt</a><a className="ghost" href="#settings">Load sample data</a></div>
          </div>
        </section>
      )}
      {due > 0 && <a href="#tasks" className="mb-4 block rounded-2xl border border-warn/40 bg-warn/10 px-4 py-2.5 text-sm text-warn">Reminder: {due} task{due > 1 ? "s are" : " is"} due today or overdue. Open To-Do</a>}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card !mb-0 lg:col-span-2" style={{ backgroundImage: "linear-gradient(135deg, rgb(var(--accent) / .12), transparent 60%)" }}>
          <div className="flex flex-wrap items-center gap-5">
            <Gauge pct={pct} tone={tone} />
            <div className="min-w-[200px] flex-1">
              <div className="eyebrow">Spent this month</div>
              <div className="text-4xl font-extrabold tracking-tight">{fmt(monthSpent)}</div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-dim">Budget</span>
                {editBudget
                  ? <span className="flex items-center gap-1"><input autoFocus type="number" inputMode="decimal" min="0" className="!w-28 !py-1" value={budgetVal} onChange={(e) => setBudgetVal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && saveBudget()} aria-label="Monthly budget" /><button className="rounded-lg p-1 text-ok" aria-label="Save budget" onClick={saveBudget}><Check size={16} /></button></span>
                  : <span className="flex items-center gap-1 font-semibold">{budget ? fmt(budget) : "Not set"}<button className="rounded-lg p-1 text-dim hover:text-main" aria-label="Edit budget" onClick={() => { setBudgetVal(String(budget)); setEditBudget(true); }}><Pencil size={13} /></button></span>}
                {budget > 0 && monthSpent > 0 && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${projected > budget ? "bg-danger/15 text-danger" : "bg-ok/15 text-ok"}`}>{projected > budget ? "Over pace" : "On track"}</span>}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-xl bg-panel2/70 p-2.5"><div className="text-xs text-dim">{left >= 0 ? "Left" : "Over by"}</div><div className={`font-bold ${left < 0 ? "text-danger" : ""}`}>{budget ? fmt(Math.abs(left)) : "–"}</div></div>
                <div className="rounded-xl bg-panel2/70 p-2.5"><div className="text-xs text-dim">Safe to spend / day</div><div className="font-bold">{budget && left > 0 ? fmt(allowance) : "–"}</div></div>
              </div>
              {budget > 0 && monthSpent > 0 && <p className="mt-2 text-xs text-dim">At this pace you'll spend about {fmt(projected)} by month end.</p>}
            </div>
          </div>
        </section>
        <div className="grid gap-4">
          <section className="card !mb-0"><div className="eyebrow">Today</div><div className="text-3xl font-extrabold">{fmt(sumOf(todayRows))}</div><div className="text-sm text-dim">{todayRows.length} transaction{todayRows.length === 1 ? "" : "s"}</div></section>
          <section className="card !mb-0 grid grid-cols-2 gap-3">
            <div><div className="eyebrow">Income</div><div className="text-lg font-bold text-ok">{fmt(monthIncome)}</div></div>
            <div><div className="eyebrow">Saved</div><div className={`text-lg font-bold ${monthIncome - monthSpent < 0 ? "text-danger" : ""}`}>{monthIncome ? fmt(monthIncome - monthSpent) : "–"}</div></div>
          </section>
        </div>
      </div>

      <SplitCard />

      <section className="card mt-4">
        <div className="mb-3 flex items-center justify-between"><h3 className="font-bold">Spending by category</h3><span className="text-xs text-dim">Tap a category to add an expense</span></div>
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-8">
          {tiles.map((c) => (
            <button key={c} onClick={() => setModal({ prefill: { category: c, type: "expense" } })} className="flex flex-col items-center gap-1.5 rounded-2xl p-2 text-center hover:bg-panel2" aria-label={`Add ${c} expense`}>
              <CatIcon name={c} size={20} /><span className="w-full truncate text-xs font-semibold">{c}</span><span className={`text-xs ${spentBy[c] ? "font-bold" : "text-dim"}`}>{fmt(spentBy[c] || 0)}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="mt-4"><AdvisorIdeas /></div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card !mb-0">
          <div className="mb-2 flex items-center justify-between"><h3 className="font-bold">Last 7 days</h3><span className="text-sm text-dim">{fmt(sumOf(week.map((w) => ({ amount: w.v }))))}</span></div>
          <div className="flex h-28 items-end gap-2">
            {week.map((w) => (
              <button key={w.d} onClick={() => { setMode("daily"); setDate(w.d); }} className="group flex h-full flex-1 flex-col justify-end text-center" title={`${w.d}: ${fmt(w.v)}`}>
                <span className={`block rounded-t-lg transition ${w.d === t0 ? "bg-accent" : "bg-accent/45 group-hover:bg-accent/80"}`} style={{ height: `${(w.v / wmax) * 100}%`, minHeight: w.v ? 4 : 2 }} />
                <span className={`mt-1 text-[10px] ${w.d === t0 ? "font-bold text-accent" : "text-dim"}`}>{parseISO(w.d).toLocaleDateString("en-US", { weekday: "narrow" })}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="card !mb-0">
          <div className="mb-2 flex items-center justify-between"><h3 className="font-bold">Budget watch</h3><a href="#budgets" className="text-sm text-accent">Budgets</a></div>
          {watch.length === 0 ? <p className="py-4 text-sm text-dim">Set category budgets to see which ones are close to their limit. <a href="#budgets" className="text-accent">Set budgets</a></p>
            : watch.map(({ c, p }) => (<div key={c} className="my-2.5"><div className="mb-1 flex justify-between text-sm"><span className="font-semibold">{c}</span><span className={p >= 100 ? "font-bold text-danger" : "text-dim"}>{Math.round(p)}%{p >= 100 ? " exceeded" : ""}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-panel2"><div className={`h-full rounded-full ${p >= 100 ? "bg-danger" : p >= 75 ? "bg-warn" : "bg-ok"}`} style={{ width: `${Math.min(100, p)}%` }} /></div></div>))}
          {upcoming.length > 0 && <div className="mt-3 border-t border-line pt-2"><div className="mb-1 flex justify-between text-xs"><span className="eyebrow">Coming up</span><a href="#scheduled" className="text-accent">Scheduled</a></div>{upcoming.map(({ r, next }) => <div key={r.id} className="flex justify-between py-0.5 text-sm"><span>{r.category} <span className="text-xs text-dim">{parseISO(next).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span></span><b>{fmt(r.amount)}</b></div>)}</div>}
        </section>
      </div>

      <section className="card mt-4">
        <div className="flex flex-wrap items-center gap-3">
          <div role="tablist" className="flex rounded-xl border border-line bg-panel2 p-1">{MODES.map(([k, l]) => <button key={k} role="tab" aria-selected={mode === k} className={`pill ${mode === k ? "pill-on" : ""}`} onClick={() => setMode(k)}>{l}</button>)}</div>
          {mode !== "custom" ? (
            <div className="flex items-center gap-1.5"><button className="ghost !p-2" aria-label="Previous" onClick={() => step(-1)}><ChevronLeft size={16} /></button><input type="date" aria-label="Date" className="!w-auto" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /><button className="ghost !p-2" aria-label="Next" onClick={() => step(1)}><ChevronRight size={16} /></button></div>
          ) : (
            <div className="flex items-center gap-1.5"><input type="date" aria-label="From" className="!w-auto" value={from} onChange={(e) => setFrom(e.target.value)} /><span className="text-dim">to</span><input type="date" aria-label="To" className="!w-auto" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          )}
          <label className="relative ml-auto min-w-[200px] flex-1 md:max-w-sm"><Search size={16} className="absolute left-3 top-2.5 text-dim" /><input type="search" placeholder="Search expenses…" aria-label="Search expenses" className="!rounded-full !pl-9" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        </div>
        <div className="my-3 flex items-center justify-between rounded-2xl bg-panel2 px-4 py-3"><span className="text-sm"><span className="eyebrow mr-2">Range total:</span><b className="text-lg">{fmt(rangeTotal)}</b></span><span className="text-sm font-semibold">{rows.length} item{rows.length === 1 ? "" : "s"}</span></div>
        <TxList rows={rows} fmt={fmt} onEdit={setModal} onDelete={remove} empty="Nothing here for this period. Tap + to add an expense, or pick another date." />
      </section>

      {modal && <AddModal {...modalProps} onClose={() => setModal(null)} />}
      {calcs && (
        <Modal title="Calculators" onClose={() => setCalcs(false)}>
          {TOOLS.filter((t) => ["tax", "sip", "loan", "savings"].includes(t[0])).map(([key, title, sub, Icon, color]) => (
            <a key={key} href={`#${key}`} onClick={() => setCalcs(false)} className="flex items-center gap-3 rounded-xl p-2.5 hover:bg-panel2"><Icon size={20} className={color} /><span><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-dim">{sub}</span></span></a>
          ))}
        </Modal>
      )}
    </>
  );
}
