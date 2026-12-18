import { useMemo, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { useOptions } from "../options";
import { useToast } from "../components/Toast";
import { MonthNav, SwipeRow } from "../components/ui";
import AddModal from "../components/AddModal";
import { CatIcon } from "../catStyle";
import { accountOf } from "../accounts";
import { parseISO, sumOf, today } from "../utils";

const dayTitle = (d) => { const x = parseISO(d); return `${x.toLocaleDateString("en-US", { month: "short" })} ${String(x.getDate()).padStart(2, "0")}, ${x.toLocaleDateString("en-US", { weekday: "long" })}`; };

export default function Records() {
  const { log } = useAuth();
  const { data, update, fmt } = useData();
  const { opts } = useOptions();
  const toast = useToast();
  const [month, setMonth] = useState(today().slice(0, 7));
  const [q, setQ] = useState("");
  const [type, setType] = useState("all");
  const [acc, setAcc] = useState("");
  const [cat, setCat] = useState("");
  const [filters, setFilters] = useState(false);
  const [modal, setModal] = useState(null);
  const accName = (x) => data.accounts.find((a) => a.id === accountOf(x, data.accounts))?.name || "";

  const rows = useMemo(() => data.tx
    .filter((x) => x.date.slice(0, 7) === month && (type === "all" || x.type === type) && (!acc || accountOf(x, data.accounts) === acc) && (!cat || x.category === cat)
      && (!q || `${x.category} ${x.note} ${x.method} ${accName(x)}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.date.localeCompare(a.date)), [data.tx, data.accounts, month, type, acc, cat, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const exp = sumOf(rows.filter((x) => x.type === "expense")), inc = sumOf(rows.filter((x) => x.type === "income"));
  const groups = []; rows.forEach((x) => { const g = groups[groups.length - 1]; if (g && g.d === x.date) g.rows.push(x); else groups.push({ d: x.date, rows: [x] }); });
  const allCats = [...new Set([...opts.expense, ...opts.income])];
  const active = (type !== "all" ? 1 : 0) + (acc ? 1 : 0) + (cat ? 1 : 0);

  const remove = (x) => {
    log("tx.delete", `${x.type} ${x.category} ${fmt(x.amount)} on ${x.date}`);
    update((d) => ({ ...d, tx: d.tx.filter((i) => i.id !== x.id) }));
    toast({ text: `Deleted ${x.category} ${fmt(x.amount)}`, actionLabel: "Undo", onAction: () => update((d) => ({ ...d, tx: [...d.tx, x] })) });
  };

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div><div className="eyebrow">Records</div><h2 className="text-2xl font-extrabold">Money manager</h2></div>
        <MonthNav month={month} setMonth={setMonth} />
      </div>
      <section className="card !p-0">
        <div className="grid grid-cols-3 divide-x divide-line text-center">
          <div className="p-3"><div className="eyebrow">Expense</div><div className="font-extrabold text-danger">{fmt(exp)}</div></div>
          <div className="p-3"><div className="eyebrow">Income</div><div className="font-extrabold text-ok">{fmt(inc)}</div></div>
          <div className="p-3"><div className="eyebrow">Total</div><div className="font-extrabold">{fmt(inc - exp)}</div></div>
        </div>
      </section>
      <div className="mb-3 flex items-center gap-2">
        <label className="relative flex-1"><Search size={16} className="absolute left-3 top-2.5 text-dim" /><input type="search" placeholder="Search records" aria-label="Search records" className="!rounded-full !pl-9" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <button className={`ghost !rounded-full ${active ? "border-accent text-accent" : ""}`} onClick={() => setFilters(!filters)} aria-expanded={filters}><SlidersHorizontal size={15} /> Filter{active ? ` (${active})` : ""}</button>
      </div>
      {filters && (
        <div className="card grid gap-3 sm:grid-cols-3">
          <label className="lbl">Type<select value={type} onChange={(e) => setType(e.target.value)}><option value="all">All</option><option value="expense">Expenses</option><option value="income">Income</option></select></label>
          <label className="lbl">Account<select value={acc} onChange={(e) => setAcc(e.target.value)}><option value="">All accounts</option>{data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label className="lbl">Category<select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option>{allCats.map((c) => <option key={c}>{c}</option>)}</select></label>
        </div>
      )}
      {groups.length === 0 && <p className="card text-center text-dim">No records for this month. Tap + to add one.</p>}
      {groups.map((g) => (
        <section key={g.d} className="card !p-0 overflow-hidden">
          <div className="flex items-center justify-between border-b border-line bg-panel2/50 px-4 py-2 text-sm font-semibold"><span>{dayTitle(g.d)}</span><span className="text-dim">{fmt(sumOf(g.rows.filter((x) => x.type === "expense")))}</span></div>
          {g.rows.map((x) => (
            <SwipeRow key={x.id} onDelete={() => remove(x)}>
              <button className="flex w-full items-center gap-3 border-b border-line px-4 py-3 text-left last:border-0" onClick={() => setModal(x)}>
                <CatIcon name={x.category} />
                <span className="min-w-0 flex-1"><span className="block font-semibold">{x.category}{x.rid ? <span className="ml-2 text-xs font-normal text-dim">scheduled</span> : null}</span>
                  <span className="block truncate text-sm text-dim">{accName(x)}{x.note ? ` · ${x.note}` : ""}</span></span>
                <span className={`font-bold ${x.type === "income" ? "text-ok" : "text-danger"}`}>{x.type === "income" ? "+" : "-"}{fmt(x.amount)}</span>
              </button>
            </SwipeRow>
          ))}
        </section>
      ))}
      <p className="text-center text-xs text-dim">Tap a record to edit it. Swipe left or right to delete.</p>
      {modal && <AddModal tx={modal} onClose={() => setModal(null)} />}
    </>
  );
}
