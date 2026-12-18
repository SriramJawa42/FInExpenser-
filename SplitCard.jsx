import { ChevronRight, Plus, Users } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { balances, expenses, me, totalSpend } from "../splitMath";

// Dashboard summary of shared groups: total spend, your balance, and a shortcut into Split.
export default function SplitCard() {
  const { user } = useAuth();
  const { data, fmt } = useData();
  const groups = data.groups || [];
  const all = groups.reduce((s, g) => s + totalSpend(g), 0);
  return (
    <section className="card mt-4" aria-label="Split bills">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-bold"><span className="grid h-8 w-8 place-items-center rounded-lg bg-panel2 text-indigo-400"><Users size={16} /></span>Split</h3>
        <a href="#split" className="flex items-center gap-0.5 text-xs font-semibold text-accent">Open <ChevronRight size={14} /></a>
      </div>
      {groups.length === 0 ? (
        <a href="#split" className="btn inline-flex items-center gap-1.5"><Plus size={15} /> Create a group to split bills</a>
      ) : (
        <>
          <div className="mb-2 flex items-baseline justify-between"><span className="eyebrow">Total shared spend</span><b className="text-xl font-extrabold">{fmt(all)}</b></div>
          <div className="grid gap-1.5">
            {groups.slice(0, 3).map((g) => {
              const m = me(g, user), n = m ? balances(g)[m] : 0;
              return (
                <a key={g.id} href="#split" className="flex items-center justify-between gap-2 rounded-xl bg-panel2/60 px-3 py-2 text-sm hover:bg-panel2">
                  <span className="min-w-0"><span className="block truncate font-semibold">{g.name}</span><span className="block text-xs text-dim">{g.members.length} members · {expenses(g).length} expenses</span></span>
                  <span className="shrink-0 text-right"><b>{fmt(totalSpend(g))}</b>{m && <span className={`block text-xs font-semibold ${n > 0.009 ? "text-ok" : n < -0.009 ? "text-danger" : "text-dim"}`}>{n > 0.009 ? `you get ${fmt(n)}` : n < -0.009 ? `you owe ${fmt(-n)}` : "settled"}</span>}</span>
                </a>
              );
            })}
          </div>
          {groups.length > 3 && <a href="#split" className="mt-2 block text-center text-xs font-semibold text-accent">+{groups.length - 3} more groups</a>}
        </>
      )}
    </section>
  );
}
