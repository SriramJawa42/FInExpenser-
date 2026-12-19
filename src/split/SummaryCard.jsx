import { categoryTotals } from "../splitMath";

// Total spend, per-person bars, a person filter and a category breakdown.
export default function SummaryCard({ g, total, stats, sel, who, setWho, count, fmt }) {
  const cats = categoryTotals(g);
  return (
    <section className="card">
      <div className="mb-3 flex items-end justify-between gap-2">
        <div><div className="eyebrow">Total group spend</div><div className="text-3xl font-extrabold">{fmt(total)}</div></div>
        <div className="text-right text-xs text-dim">{count} expense{count === 1 ? "" : "s"}<br />{g.members.length} members</div>
      </div>
      <div className="no-print mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by member">
        <button className={`pill ${who === "all" ? "pill-on" : ""}`} aria-pressed={who === "all"} onClick={() => setWho("all")}>Everyone</button>
        {g.members.map((m) => <button key={m} className={`pill ${who === m ? "pill-on" : ""}`} aria-pressed={who === m} onClick={() => setWho(m)}>{m}</button>)}
      </div>
      {sel ? (
        <div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-panel2 p-2"><div className="eyebrow">{sel.name}'s spend</div><div className="text-lg font-extrabold">{fmt(sel.spent)}</div></div>
            <div className="rounded-xl bg-panel2 p-2"><div className="eyebrow">Of total</div><div className="text-lg font-extrabold">{sel.pct.toFixed(1)}%</div></div>
            <div className="rounded-xl bg-panel2 p-2"><div className="eyebrow">Paid</div><div className="text-lg font-extrabold">{fmt(sel.paid)}</div></div>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-panel2"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, sel.pct)}%` }} /></div>
          <p className="mt-2 text-sm text-dim">{fmt(sel.spent)} of {fmt(total)} total. {sel.net > 0.009 ? `${sel.name} gets back ${fmt(sel.net)}.` : sel.net < -0.009 ? `${sel.name} owes ${fmt(-sel.net)}.` : `${sel.name} is settled.`}</p>
        </div>
      ) : (
        <div className="grid gap-2.5">
          {stats.map((x) => (
            <button key={x.name} type="button" onClick={() => setWho(x.name)} className="block w-full text-left" aria-label={`Show ${x.name}'s spend`}>
              <div className="flex items-baseline justify-between text-sm"><span className="font-semibold">{x.name}</span><span><b>{fmt(x.spent)}</b> <span className="text-xs text-dim">· {x.pct.toFixed(0)}% · paid {fmt(x.paid)}</span></span></div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-panel2"><div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-teal-400" style={{ width: `${Math.min(100, x.pct)}%` }} /></div>
            </button>
          ))}
          {total === 0 && <p className="text-sm text-dim">Add a shared expense to see who spent what.</p>}
        </div>
      )}
      {!sel && cats.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3" aria-label="By category">
          {cats.map((c) => <span key={c.name} className="rounded-full bg-panel2 px-2.5 py-1 text-xs"><b>{c.name}</b> {fmt(c.amount)} · {Math.round(c.pct)}%</span>)}
        </div>
      )}
    </section>
  );
}
