import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Printer } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { getData } from "../dataStore";
import { useData } from "../useData";
import Donut, { COLORS } from "../components/Donut";
import TxList from "../components/TxList";
import AdvisorIdeas from "../advisor/AdvisorIdeas";
import ExpenseFlow from "../components/ExpenseFlow";
import { accountOf } from "../accounts";
import { buildStatementCSV, downloadFile } from "../reports";
import { isNative } from "../native";
import { addMonths, bucket, isoDate, lastOfMonth, monthLabel, parseISO, sumOf, today } from "../utils";

const MODES = [["month", "Month"], ["year", "Year (Macro)"], ["custom", "Custom Range"]];
const WEEK = ["S", "M", "T", "W", "T", "F", "S"];

export default function Insights() {
  const { user, users, can, log } = useAuth();
  const { data, fmt } = useData();
  const [mode, setMode] = useState("month");
  const [month, setMonth] = useState(today().slice(0, 7));
  const [year, setYear] = useState(new Date().getFullYear());
  const [from, setFrom] = useState(`${today().slice(0, 7)}-01`);
  const [to, setTo] = useState(today());
  const [scope, setScope] = useState("me");
  const [sel, setSel] = useState(null);
  const [day, setDay] = useState(null);
  const [acc, setAcc] = useState("");
  const canAll = can("dashboard:all");
  const canOwn = !canAll || scope === "me";

  const source = useMemo(() => {
    if (!canAll || scope === "me") return data.tx;
    const list = scope === "all" ? users : users.filter((u) => u.id === scope);
    return list.flatMap((u) => getData(u.id).tx);
  }, [canAll, scope, data.tx, users]);

  const [rs, re] = mode === "month" ? [`${month}-01`, lastOfMonth(month)] : mode === "year" ? [`${year}-01-01`, `${year}-12-31`] : [from, to];
  const label = mode === "month" ? monthLabel(month) : mode === "year" ? String(year) : `${from} to ${to}`;
  const inRange = source.filter((x) => x.date >= rs && x.date <= re && (!acc || !canOwn || accountOf(x, data.accounts) === acc));
  const rows = inRange.filter((x) => x.type === "expense");
  const total = sumOf(rows);
  const cats = bucket(rows, "category");
  const byDay = useMemo(() => { const o = {}; rows.forEach((x) => { o[x.date] = (o[x.date] || 0) + x.amount; }); return o; }, [rows]);
  const scopeLabel = !canAll || scope === "me" ? user.name : scope === "all" ? "All users" : users.find((u) => u.id === scope)?.name;

  const prevTotal = mode === "month" ? sumOf(source.filter((x) => x.type === "expense" && x.date.slice(0, 7) === addMonths(`${month}-01`, -1).slice(0, 7))) : 0;
  const delta = prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : null;
  const shown = sel ? rows.filter((x) => x.category === sel) : day ? rows.filter((x) => x.date === day) : null;
  const reset = () => { setSel(null); setDay(null); };

  const exportCsv = () => {
    downloadFile(`spendsense-statement-${label.replace(/\s+/g, "-")}.csv`, buildStatementCSV({ who: scopeLabel, label, rows: inRange, cats, total, currency: data.currency }));
    log("report.download", `Statement CSV · ${scopeLabel} · ${label}`);
  };
  const exportPdf = () => { log("report.download", `Statement PDF · ${scopeLabel} · ${label}`); window.print(); };

  // calendar cells (6 weeks, Sunday first)
  const cells = useMemo(() => {
    if (mode !== "month") return [];
    const first = parseISO(`${month}-01`);
    const start = new Date(first); start.setDate(1 - first.getDay());
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return { iso: isoDate(d), n: d.getDate(), in: isoDate(d).slice(0, 7) === month }; });
  }, [mode, month]);

  const yearMonths = Array.from({ length: 12 }, (_, i) => { const k = `${year}-${String(i + 1).padStart(2, "0")}`; return [k, sumOf(rows.filter((x) => x.date.slice(0, 7) === k))]; });
  const ymax = Math.max(1, ...yearMonths.map((m) => m[1]));

  return (
    <>
      <div className="print-only mb-3"><h1 className="text-xl font-bold">SpendSense statement</h1><p>{scopeLabel} · {label} · {new Date().toLocaleString()}</p></div>

      <section className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><div className="eyebrow">Insights</div><h2 className="text-3xl font-extrabold">{label}</h2></div>
          <div role="tablist" className="no-print flex rounded-xl border border-line bg-panel2 p-1">
            {MODES.map(([k, l]) => <button key={k} role="tab" aria-selected={mode === k} className={`pill ${mode === k ? "pill-on" : ""}`} onClick={() => { setMode(k); reset(); }}>{l}</button>)}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
          <div className="no-print flex items-center gap-1.5">
            {mode === "month" && (<>
              <button className="ghost !p-2" aria-label="Previous month" onClick={() => { setMonth(addMonths(`${month}-01`, -1).slice(0, 7)); reset(); }}><ChevronLeft size={16} /></button>
              <input type="month" aria-label="Month" className="!w-auto" value={month} onChange={(e) => { e.target.value && setMonth(e.target.value); reset(); }} />
              <button className="ghost !p-2" aria-label="Next month" onClick={() => { setMonth(addMonths(`${month}-01`, 1).slice(0, 7)); reset(); }}><ChevronRight size={16} /></button>
            </>)}
            {mode === "year" && (<>
              <button className="ghost !p-2" aria-label="Previous year" onClick={() => setYear(year - 1)}><ChevronLeft size={16} /></button>
              <span className="px-3 font-semibold">{year}</span>
              <button className="ghost !p-2" aria-label="Next year" onClick={() => setYear(year + 1)}><ChevronRight size={16} /></button>
            </>)}
            {mode === "custom" && (<>
              <input type="date" aria-label="From" className="!w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
              <span className="text-dim">to</span>
              <input type="date" aria-label="To" className="!w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
            </>)}
            <select aria-label="Account" className="!ml-2 !w-auto" value={acc} onChange={(e) => { setAcc(e.target.value); reset(); }} disabled={!canOwn}><option value="">All accounts</option>{data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            {canAll && (
              <select aria-label="Whose data" className="!ml-2 !w-auto" value={scope} onChange={(e) => { setScope(e.target.value); reset(); }}>
                <option value="me">My data</option><option value="all">All users</option>
                {users.filter((u) => u.id !== user.id).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold">Total for Period: <b className="text-base">{fmt(total)}</b> ({rows.length} transaction{rows.length === 1 ? "" : "s"})</span>
            {delta !== null && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${delta > 0 ? "bg-danger/15 text-danger" : "bg-ok/15 text-ok"}`}>{delta > 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(0)}% vs last month</span>}
            <span className="no-print flex gap-1.5">
              <button className="ghost" onClick={exportCsv}><Download size={15} /> Export Statement</button>
              {!isNative() && <button className="ghost" onClick={exportPdf} aria-label="Save as PDF"><Printer size={15} /> PDF</button>}
            </span>
          </div>
        </div>
      </section>

      <div className="mb-4"><AdvisorIdeas /></div>
      <ExpenseFlow rows={rows} from={rs} to={re} fmt={fmt} />

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          {mode === "month" && (
            <section className="card">
              <h3 className="mb-3 text-center text-lg font-bold">{monthLabel(month)}</h3>
              <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-dim">{WEEK.map((d, i) => <div key={i}>{d}</div>)}</div>
              <div className="mt-1.5 grid grid-cols-7 gap-1.5">
                {cells.map((c) => (
                  <button key={c.iso} disabled={!c.in} onClick={() => { setSel(null); setDay(day === c.iso ? null : c.iso); }}
                    className={`min-h-[58px] rounded-xl border p-1.5 text-left text-sm font-semibold ${c.in ? "border-line bg-panel2 hover:border-accent" : "border-transparent bg-panel2/40 text-dim/50"} ${c.iso === today() ? "ring-1 ring-accent" : ""} ${day === c.iso ? "border-accent" : ""}`}>
                    {c.n}
                    {c.in && byDay[c.iso] ? <span className="mt-0.5 block text-[11px] font-semibold text-accent">{fmt(byDay[c.iso])}</span> : null}
                  </button>
                ))}
              </div>
            </section>
          )}
          {mode === "year" && (
            <section className="card">
              <h3 className="mb-3 font-bold">Spending by month</h3>
              <div className="flex h-40 items-end gap-1.5">
                {yearMonths.map(([k, v]) => (
                  <button key={k} className="group flex h-full flex-1 flex-col justify-end text-center" onClick={() => { setMonth(k); setMode("month"); reset(); }} title={`${monthLabel(k)}: ${fmt(v)}`}>
                    <span className="block rounded-t-md bg-accent/80 group-hover:bg-accent" style={{ height: `${(v / ymax) * 100}%`, minHeight: v ? 3 : 0 }} />
                    <span className="mt-1 text-[10px] text-dim">{parseISO(`${k}-01`).toLocaleDateString("en-US", { month: "short" })}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-dim">Select a month to open its calendar.</p>
            </section>
          )}
          {mode === "custom" && <section className="card"><h3 className="mb-2 font-bold">Transactions in range</h3><TxList rows={[...rows].sort((a, b) => b.date.localeCompare(a.date))} fmt={fmt} empty="No expenses in this range." /></section>}
        </div>

        <div>
          <section className="card">
            <div className="eyebrow">Breakdown</div>
            <h3 className="mb-3 text-xl font-bold">{sel || "Tap or hover a slice"}</h3>
            {cats.length ? <Donut data={cats} selected={sel} onSelect={(c) => { setSel(c); setDay(null); }} center={fmt(total)} /> : <p className="py-10 text-center text-dim">No spending in this period.</p>}
            <div className="mt-4 rounded-2xl border border-line p-3">
              <div className="font-semibold">{sel ? `${sel}` : day ? day : "Select a category"}</div>
              {shown ? <TxList rows={shown} fmt={fmt} empty="No transactions." /> : <p className="text-sm text-dim">Select any category slice to see its transactions here.</p>}
            </div>
          </section>
          <section className="card">
            <div className="flex items-end justify-between"><div><div className="eyebrow">Category summary</div><h3 className="text-xl font-bold">All Category Spends</h3></div><b>Total: {fmt(total)}</b></div>
            <div className="mt-3 grid gap-2">
              {cats.map(([c, v], i) => (
                <button key={c} className="rounded-2xl border border-line p-3 text-left hover:border-accent" onClick={() => { setSel(sel === c ? null : c); setDay(null); }}>
                  <div className="flex items-center justify-between"><span className="font-semibold">{c} <span className="ml-1 rounded-md bg-panel2 px-1.5 py-0.5 text-xs">{total ? Math.round((v / total) * 100) : 0}%</span></span><b>{fmt(v)}</b></div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-panel2"><div className="h-full rounded-full" style={{ width: `${(v / total) * 100}%`, background: COLORS[i % COLORS.length] }} /></div>
                </button>
              ))}
              {!cats.length && <p className="text-dim">Nothing to summarise yet.</p>}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
