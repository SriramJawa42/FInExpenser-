import { useState } from "react";
import { Check, Pencil, Sparkles, X } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { useOptions } from "../options";
import { useToast } from "../components/Toast";
import { MonthNav } from "../components/ui";
import { CatIcon } from "../catStyle";
import { addMonths, bucket, sumOf, symbolOf, today } from "../utils";

const tone = (p) => (p >= 100 ? "bg-danger" : p >= 75 ? "bg-warn" : "bg-ok");
const nice = (n) => (n >= 1000 ? Math.round(n / 500) * 500 : Math.round(n / 50) * 50);

export default function Budgets() {
  const { log } = useAuth();
  const { data, update, fmt } = useData();
  const { opts } = useOptions();
  const toast = useToast();
  const [month, setMonth] = useState(today().slice(0, 7));
  const [edit, setEdit] = useState(null); // { key, val }
  const exp = data.tx.filter((x) => x.type === "expense" && x.date.slice(0, 7) === month);
  const spentBy = Object.fromEntries(bucket(exp, "category"));
  const spent = sumOf(exp), income = sumOf(data.tx.filter((x) => x.type === "income" && x.date.slice(0, 7) === month));
  const limits = data.catBudgets || {};
  const budgeted = Object.keys(limits).filter((c) => limits[c] > 0).sort((a, b) => (spentBy[b] || 0) / limits[b] - (spentBy[a] || 0) / limits[a]);
  const unbudgeted = opts.expense.filter((c) => !(limits[c] > 0));
  const totalBudget = Number(data.budget) || 0;
  const saved = Math.max(0, income - spent), target = Number(data.savingsTarget) || 0;

  const setLimit = (c, v) => { update((d) => { const cb = { ...(d.catBudgets || {}) }; if (v > 0) cb[c] = v; else delete cb[c]; return { ...d, catBudgets: cb }; }); log("budget.category", `${c}: ${v > 0 ? fmt(v) : "removed"}`); };
  const save = () => {
    const v = Math.max(0, Number(edit.val) || 0);
    if (edit.key === "total") { update((d) => ({ ...d, budget: v })); log("budget.update", fmt(v)); }
    else if (edit.key === "savings") update((d) => ({ ...d, savingsTarget: v }));
    else setLimit(edit.key, v);
    setEdit(null);
  };
  const suggest = () => {
    const months = [1, 2, 3].map((i) => addMonths(`${month}-01`, -i).slice(0, 7));
    const past = data.tx.filter((x) => x.type === "expense" && months.includes(x.date.slice(0, 7)));
    const n = months.filter((m) => past.some((x) => x.date.startsWith(m))).length;
    if (!n) return toast({ text: "Add a few months of expenses first, then I can suggest budgets.", tone: "warn" });
    const add = {}; bucket(past, "category").forEach(([c, v]) => { if (!(limits[c] > 0) && v / n > 0) add[c] = nice(v / n); });
    if (!Object.keys(add).length) return toast({ text: "Every spending category already has a budget." });
    const prev = { ...limits };
    update((d) => ({ ...d, catBudgets: { ...(d.catBudgets || {}), ...add } }));
    toast({ text: `Set ${Object.keys(add).length} budgets from your recent average`, actionLabel: "Undo", onAction: () => update((d) => ({ ...d, catBudgets: prev })) });
  };
  const editor = (key, prefix) => edit?.key === key && (
    <span className="flex items-center gap-1"><input autoFocus type="number" inputMode="decimal" min="0" aria-label="Budget amount" className="!w-28 !py-1" value={edit.val} onChange={(e) => setEdit({ key, val: e.target.value })} onKeyDown={(e) => e.key === "Enter" && save()} placeholder={prefix} />
      <button className="rounded-lg p-1 text-ok" aria-label="Save" onClick={save}><Check size={16} /></button><button className="rounded-lg p-1 text-dim" aria-label="Cancel" onClick={() => setEdit(null)}><X size={16} /></button></span>
  );

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div><div className="eyebrow">Budgets</div><h2 className="text-2xl font-extrabold">Budget planner</h2></div>
        <MonthNav month={month} setMonth={setMonth} />
      </div>

      <section className="card">
        <div className="grid grid-cols-2 gap-3 text-center">
          <div><div className="eyebrow">Total budget</div><div className="text-xl font-extrabold">{totalBudget ? fmt(totalBudget) : "Not set"}</div></div>
          <div><div className="eyebrow">Total spent</div><div className={`text-xl font-extrabold ${totalBudget && spent > totalBudget ? "text-danger" : ""}`}>{fmt(spent)}</div></div>
        </div>
        {totalBudget > 0 && <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-panel2"><div className={`h-full rounded-full ${tone((spent / totalBudget) * 100)}`} style={{ width: `${Math.min(100, (spent / totalBudget) * 100)}%` }} /></div>}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-dim">
          {edit?.key === "total" ? editor("total", symbolOf(data.currency)) : <button className="ghost" onClick={() => setEdit({ key: "total", val: String(totalBudget) })}><Pencil size={13} /> Edit total budget</button>}
          <button className="ghost" onClick={suggest}><Sparkles size={13} /> Suggest budgets from my history</button>
        </div>
      </section>

      <section className="card !p-0 overflow-hidden">
        <h3 className="border-b border-line bg-panel2/50 px-4 py-2 text-sm font-bold">Budgeted categories</h3>
        {budgeted.length === 0 && <p className="p-4 text-sm text-dim">No category budgets yet. Set one below, or tap "Suggest budgets".</p>}
        {budgeted.map((c) => {
          const lim = limits[c], sp = spentBy[c] || 0, p = (sp / lim) * 100;
          return (
            <div key={c} className="border-b border-line px-4 py-3 last:border-0">
              <div className="flex items-center gap-3">
                <CatIcon name={c} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{c}</div>
                  <div className="text-xs text-dim">Limit <b className="text-main">{fmt(lim)}</b> · Spent <b className={sp > lim ? "text-danger" : "text-ok"}>{fmt(sp)}</b> · Remaining <b className={sp > lim ? "text-danger" : "text-main"}>{fmt(Math.max(0, lim - sp))}</b></div>
                </div>
                {edit?.key === c ? editor(c) : <span className="flex"><button className="rounded-lg p-1.5 text-dim hover:text-main" aria-label={`Edit ${c} budget`} onClick={() => setEdit({ key: c, val: String(lim) })}><Pencil size={14} /></button><button className="rounded-lg p-1.5 text-dim hover:text-danger" aria-label={`Remove ${c} budget`} onClick={() => setLimit(c, 0)}><X size={14} /></button></span>}
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-panel2"><div className={`h-full rounded-full ${tone(p)}`} style={{ width: `${Math.min(100, p)}%` }} /></div>
              {sp > lim && <div className="mt-1 text-right text-xs font-semibold text-danger">Limit exceeded by {fmt(sp - lim)}</div>}
            </div>
          );
        })}
      </section>

      <section className="card !p-0 overflow-hidden">
        <h3 className="border-b border-line bg-panel2/50 px-4 py-2 text-sm font-bold">Not budgeted this month</h3>
        {unbudgeted.map((c) => (
          <div key={c} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0">
            <CatIcon name={c} size={15} /><span className="flex-1 text-sm font-semibold">{c}<span className="ml-2 text-xs font-normal text-dim">{spentBy[c] ? `spent ${fmt(spentBy[c])}` : ""}</span></span>
            {edit?.key === c ? editor(c) : <button className="ghost" onClick={() => setEdit({ key: c, val: spentBy[c] ? String(nice(spentBy[c])) : "" })}>Set budget</button>}
          </div>
        ))}
        {unbudgeted.length === 0 && <p className="p-4 text-sm text-dim">Every category has a budget.</p>}
      </section>

      <section className="card">
        <div className="flex items-center justify-between"><h3 className="font-bold">Savings goal</h3>{edit?.key === "savings" ? editor("savings") : <button className="ghost" onClick={() => setEdit({ key: "savings", val: String(target) })}><Pencil size={13} /> {target ? "Edit" : "Set goal"}</button>}</div>
        {target > 0 ? (<>
          <div className="mt-2 flex justify-between text-sm"><span className="text-dim">Saved this month (income minus spending)</span><b>{fmt(saved)} / {fmt(target)}</b></div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-panel2"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (saved / target) * 100)}%` }} /></div>
        </>) : <p className="mt-1 text-sm text-dim">Set how much you want to save each month and track it here.</p>}
      </section>
    </>
  );
}
