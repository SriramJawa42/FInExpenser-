import { useState } from "react";
import { addDays, monthLabel, parseISO } from "../utils";

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Daily spending as a line (monthly buckets when the range is long), with a weekday table.
export default function ExpenseFlow({ rows, from, to, fmt }) {
  const [sel, setSel] = useState(null);
  const real = rows.length ? [rows.reduce((m, x) => (x.date < m ? x.date : m), rows[0].date), rows.reduce((m, x) => (x.date > m ? x.date : m), rows[0].date)] : [from, to];
  const start = from > "1000" ? from : real[0], end = to < "9000" ? to : real[1];
  const span = Math.round((parseISO(end) - parseISO(start)) / 864e5) + 1;
  const monthly = span > 92;
  const sums = {}; rows.forEach((x) => { const k = monthly ? x.date.slice(0, 7) : x.date; sums[k] = (sums[k] || 0) + x.amount; });
  const keys = [];
  if (monthly) { for (let d = `${start.slice(0, 7)}-01`; d.slice(0, 7) <= end.slice(0, 7) && keys.length < 60; d = addDays(d, 32).slice(0, 7) + "-01") keys.push(d.slice(0, 7)); }
  else for (let i = 0; i < span; i++) keys.push(addDays(start, i));
  const vals = keys.map((k) => sums[k] || 0), max = Math.max(1, ...vals);
  const W = 480, H = 150, px = (i) => 24 + (keys.length > 1 ? (i / (keys.length - 1)) * (W - 48) : (W - 48) / 2), py = (v) => 12 + (1 - v / max) * (H - 36);
  const line = vals.map((v, i) => `${i ? "L" : "M"}${px(i).toFixed(1)} ${py(v).toFixed(1)}`).join(" ");
  const area = `${line} L${px(vals.length - 1).toFixed(1)} ${H - 24} L${px(0).toFixed(1)} ${H - 24} Z`;
  const wd = Array(7).fill(0); rows.forEach((x) => { wd[parseISO(x.date).getDay()] += x.amount; });
  const label = (k) => (monthly ? monthLabel(k) : parseISO(k).toLocaleDateString("en-US", { month: "short", day: "numeric" }));
  if (!rows.length) return null;
  return (
    <section className="card">
      <div className="mb-2 flex items-center justify-between"><h3 className="font-bold">Expense flow</h3><span className="text-sm text-dim">{sel != null ? `${label(keys[sel])}: ${fmt(vals[sel])}` : `Peak ${fmt(max)}`}</span></div>
      <div className="overflow-x-auto"><svg viewBox={`0 0 ${W} ${H}`} className="min-w-[420px]" role="img" aria-label="Daily spending trend">
        <path d={area} style={{ fill: "rgb(var(--accent) / .15)" }} /><path d={line} fill="none" strokeWidth="2.5" strokeLinejoin="round" style={{ stroke: "rgb(var(--accent))" }} />
        {vals.map((v, i) => (keys.length <= 40 || i % 3 === 0) && <circle key={keys[i]} cx={px(i)} cy={py(v)} r={sel === i ? 6 : 3.5} onClick={() => setSel(sel === i ? null : i)} style={{ fill: "rgb(var(--panel))", stroke: "rgb(var(--accent))", strokeWidth: 2, cursor: "pointer" }}><title>{`${label(keys[i])}: ${fmt(v)}`}</title></circle>)}
        <text x="24" y={H - 6} className="fill-dim text-[10px]">{label(keys[0])}</text><text x={W - 24} y={H - 6} textAnchor="end" className="fill-dim text-[10px]">{label(keys[keys.length - 1])}</text>
      </svg></div>
      <div className="mt-3 grid grid-cols-7 divide-x divide-line rounded-xl border border-line text-center text-xs">
        {WEEK.map((d, i) => <div key={d} className="py-2"><div className="font-semibold text-dim">{d}</div><div className="mt-0.5 font-bold text-danger">{fmt(wd[i])}</div></div>)}
      </div>
    </section>
  );
}
