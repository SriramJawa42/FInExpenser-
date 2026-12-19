import { useMemo, useState } from "react";
import { useToast } from "../../components/Toast";
import Donut from "../../components/Donut";
import { SeriesChart, Legend, color } from "./Charts";
import { budgetRows, categoryTotals, liveInRange, memberComparison, rangeBounds, timeSeries } from "../analytics.js";
import { fromMinor, toMinor } from "../money.js";

const RANGES = [["7d", "7 days"], ["30d", "30 days"], ["all", "All time"], ["custom", "Custom"]];
const compact = (cur) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export default function TrendsTab({ view, session, money }) {
  const toast = useToast();
  const [range, setRange] = useState("30d"), [custom, setCustom] = useState({ from: "", to: "" });
  const [metric, setMetric] = useState("share"), [kind, setKind] = useState("bar");
  const base = view.group.baseCurrency, meId = session.me.memberId, isAdmin = view.members[meId]?.role === "admin";
  const members = Object.values(view.members).sort((a, b) => (a.joinedAt < b.joinedAt ? -1 : 1));
  const exps = useMemo(() => liveInRange(Object.values(view.expenses), rangeBounds(range, Date.now(), custom)), [view.expenses, range, custom]);
  const ids = members.map((m) => m.id);
  const ts = useMemo(() => timeSeries(exps, ids, { metric }), [exps, metric, view.members]); // eslint-disable-line react-hooks/exhaustive-deps
  const cats = useMemo(() => categoryTotals(exps), [exps]);
  const cmp = useMemo(() => memberComparison(ids, exps), [exps, view.members]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = exps.reduce((s, e) => s + e.baseAmountMinor, 0);
  const axis = (v, isAxis) => (isAxis ? compact().format(v / 100) : money(v));
  const budgets = budgetRows(view);
  const myBudget = view.members[meId]?.budgetMinor;
  const [mb, setMb] = useState(myBudget ? fromMinor(myBudget, base) : ""), [gb, setGb] = useState(view.group.budgetMinor ? fromMinor(view.group.budgetMinor, base) : "");
  const saveMine = (ev) => { ev.preventDefault(); const v = mb.trim() ? toMinor(mb, base) : null; if (mb.trim() && !(v > 0)) return toast({ tone: "danger", text: "Enter a budget above zero." }); session.dispatch("member.update", { id: meId, patch: { budgetMinor: v } }); toast({ text: v ? "Your budget is saved." : "Your budget was removed." }); };
  const saveGroup = (ev) => { ev.preventDefault(); const v = gb.trim() ? toMinor(gb, base) : null; if (gb.trim() && !(v > 0)) return toast({ tone: "danger", text: "Enter a budget above zero." }); session.dispatch("group.update", { patch: { budgetMinor: v } }); toast({ text: "Group budget saved." }); };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Date range" className="flex rounded-xl border border-line bg-panel2 p-1">{RANGES.map(([k, l]) => <button key={k} role="tab" aria-selected={range === k} onClick={() => setRange(k)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${range === k ? "bg-accent text-app" : "text-dim"}`}>{l}</button>)}</div>
        {range === "custom" && <div className="flex items-center gap-1.5"><input type="date" aria-label="From" className="!w-36" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /><span className="text-dim">to</span><input type="date" aria-label="To" className="!w-36" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></div>}
      </div>
      {exps.length === 0 ? <p className="card text-sm text-dim">No expenses in this period.</p> : (
        <>
          <div className="card">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold">Spending over time</h3><div className="text-xs text-dim">{money(total)} across {exps.length} {exps.length === 1 ? "expense" : "expenses"}, by {ts.bucket}</div></div>
              <div className="flex gap-1.5 text-sm"><select aria-label="Measure" className="!w-auto" value={metric} onChange={(e) => setMetric(e.target.value)}><option value="share">Each person's share</option><option value="paid">What each person paid</option></select><select aria-label="Chart type" className="!w-auto" value={kind} onChange={(e) => setKind(e.target.value)}><option value="bar">Bars</option><option value="line">Lines</option></select></div></div>
            <SeriesChart kind={kind} fmt={axis} label="Group spending over time" labels={ts.labels} series={[{ name: "Group total", color: "rgb(var(--accent))", values: ts.total, thick: true }]} />
            <h4 className="mb-1 mt-3 text-sm font-semibold text-dim">By member</h4>
            <SeriesChart kind="line" fmt={axis} label="Spending by member over time" labels={ts.labels} series={members.map((m, i) => ({ name: m.name, color: color(i), values: ts.perMember[m.id] || [] }))} />
            <Legend items={members.map((m, i) => ({ name: m.name, color: color(i) }))} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="card"><h3 className="mb-2 font-bold">By category</h3>
              <Donut data={cats} center={money(total)} />
              <ul className="mt-2 grid gap-1 text-sm">{cats.map(([c, v], i) => <li key={c} className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: color(i) }} /><span className="flex-1">{c}</span><span className="text-dim">{Math.round((v * 100) / total)}%</span><b>{money(v)}</b></li>)}</ul></div>
            <div className="card"><h3 className="mb-2 font-bold">Spend vs split, per member</h3>
              <SeriesChart plain kind="bar" fmt={axis} label="Individual spend versus split amount per member" labels={members.map((m) => m.name)} series={[{ name: "Individual spend", color: "rgb(var(--accent))", values: ids.map((id) => cmp.find((r) => r.memberId === id)?.spend || 0) }, { name: "Split amount", color: "rgb(var(--accent2, 139 92 246))", values: ids.map((id) => cmp.find((r) => r.memberId === id)?.split || 0) }]} />
              <Legend items={[{ name: "Individual spend (paid)", color: "rgb(var(--accent))" }, { name: "Split amount (share)", color: "rgb(var(--accent2, 139 92 246))" }]} /></div>
          </div>
        </>
      )}
      <div className="card">
        <h3 className="mb-2 font-bold">Budgets</h3>
        {budgets.length === 0 && <p className="mb-2 text-sm text-dim">No budget set. Add one below to get an alert at 80% and 100%.</p>}
        <ul className="mb-3 grid gap-3">{budgets.map((b) => (
          <li key={b.id}><div className="flex justify-between text-sm"><span className="font-semibold">{b.name}{b.id === meId ? " (you)" : ""}</span><span className={b.level === "over" ? "text-danger" : b.level === "warn" ? "text-warn" : "text-dim"}>{b.pct}% of {money(b.budgetMinor)} used</span></div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-panel2" role="progressbar" aria-valuenow={Math.min(100, b.pct)} aria-valuemin="0" aria-valuemax="100" aria-label={`${b.name} budget`}><div className={`h-full rounded-full ${b.level === "over" ? "bg-danger" : b.level === "warn" ? "bg-warn" : "bg-ok"}`} style={{ width: `${Math.min(100, b.pct)}%` }} /></div>
            <div className="mt-0.5 text-xs text-dim">{b.leftMinor >= 0 ? `${money(b.leftMinor)} left` : `${money(-b.leftMinor)} over`} · counts your share of every expense</div></li>))}</ul>
        <div className="grid gap-3 sm:grid-cols-2">
          <form onSubmit={saveMine} className="flex items-end gap-2"><label className="lbl flex-1">My budget ({base})<input inputMode="decimal" value={mb} onChange={(e) => setMb(e.target.value)} placeholder="No limit" /></label><button className="btn">Save</button></form>
          {isAdmin && <form onSubmit={saveGroup} className="flex items-end gap-2"><label className="lbl flex-1">Group budget ({base})<input inputMode="decimal" value={gb} onChange={(e) => setGb(e.target.value)} placeholder="No limit" /></label><button className="btn">Save</button></form>}
        </div>
      </div>
    </div>
  );
}
