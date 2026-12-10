import { Pencil, Trash2 } from "lucide-react";

export default function TxList({ rows, fmt, onEdit, onDelete, empty = "No expenses found." }) {
  if (!rows.length) return <p className="rounded-2xl border border-dashed border-line p-6 text-center text-dim">{empty}</p>;
  return (
    <div>
      {rows.map((x) => (
        <div key={x.id} className="flex items-center justify-between gap-3 border-b border-line py-2.5 last:border-0">
          <div className="min-w-0">
            <div className="font-semibold">{x.category}{x.rid ? <span className="ml-2 text-xs font-normal text-dim">monthly</span> : null}</div>
            <div className="truncate text-sm text-dim">{x.date} · {x.method}{x.note ? ` · ${x.note}` : ""}</div>
          </div>
          <div className="flex items-center gap-1">
            <span className={`font-bold ${x.type === "income" ? "text-ok" : ""}`}>{x.type === "income" ? "+" : ""}{fmt(x.amount)}</span>
            {onEdit && <button className="rounded-lg p-1.5 text-dim hover:bg-panel2 hover:text-main" aria-label="Edit" onClick={() => onEdit(x)}><Pencil size={15} /></button>}
            {onDelete && <button className="rounded-lg p-1.5 text-dim hover:bg-panel2 hover:text-danger" aria-label="Delete" onClick={() => onDelete(x)}><Trash2 size={15} /></button>}
          </div>
        </div>
      ))}
    </div>
  );
}
