import { Pencil, RotateCcw, Trash2 } from "lucide-react";
import { MODE_LABEL } from "../splitMath";

const when = (t) => (t ? new Date(t).toLocaleString("en-US", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

// Entries (newest first), with edit, delete and restore. Deleted entries stay recoverable until the group is removed.
export default function History({ me, g, rows, deleted, sel, fmt, locked, onEdit, onDelete, onRestore }) {
  return (
    <section className="card">
      <h4 className="mb-2 font-semibold">History{sel ? ` · ${sel.name}` : ""}</h4>
      {rows.length === 0 && <p className="text-sm text-dim">{sel ? `No entries for ${sel.name} yet.` : "No expenses yet."}</p>}
      {[...rows].sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.ts || 0) - (a.ts || 0)).map((i) => (
        <div key={i.id} className={`my-3 flex w-fit max-w-full flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2 text-sm ${(i.from || i.paidBy) === me ? "ml-auto rounded-tr-sm bg-accent/15" : "rounded-tl-sm bg-panel2"}`}>
          <span className="min-w-0 max-w-full">
            <span className="block text-xs font-bold text-accent">{i.from || i.paidBy}</span>
            <span className="block break-words font-semibold">{i.kind === "settle" ? `${i.from} paid ${i.to}` : i.desc}</span>
            <span className="block text-xs text-dim">
              {i.kind === "settle" ? "Settlement" : `${i.cat || "Other"} · ${i.mode && i.mode !== "equal" ? MODE_LABEL[i.mode] : `split ${i.split.length}`}`} · {i.date}
              {i.ver > 1 && i.by ? ` · edited by ${i.by}` : ""}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-0.5">
            <span className="text-right"><b>{fmt(i.amount)}</b>{sel && i.kind !== "settle" && <span className="block text-xs text-dim">{sel.name}: {fmt(i.myShare)}{i.iPaid ? " · paid" : ""}</span>}</span>
            {i.kind !== "settle" && <button className="rounded-lg p-1.5 text-dim hover:text-accent disabled:opacity-30" aria-label={`Edit ${i.desc}`} disabled={locked} onClick={() => onEdit(i)}><Pencil size={14} /></button>}
            <button className="rounded-lg p-1.5 text-dim hover:text-danger disabled:opacity-30" aria-label={`Delete ${i.kind === "settle" ? "settlement" : i.desc}`} disabled={locked && i.kind !== "settle"} onClick={() => onDelete(i)}><Trash2 size={14} /></button>
          </span>
        </div>
      ))}
      {deleted.length > 0 && (
        <details className="mt-3 border-t border-line pt-2">
          <summary className="cursor-pointer text-sm font-semibold text-dim">Deleted ({deleted.length})</summary>
          {deleted.map((i) => (
            <div key={i.id} className="flex items-center justify-between gap-2 py-1.5 text-sm opacity-80">
              <span className="min-w-0 truncate line-through">{i.kind === "settle" ? `${i.from} paid ${i.to}` : i.desc} · {fmt(i.amount)}</span>
              <button className="ghost !py-1" onClick={() => onRestore(i)}><RotateCcw size={13} /> Restore</button>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

export function ActivityLog({ log }) {
  const list = [...(log || [])].reverse();
  return (
    <details className="card">
      <summary className="cursor-pointer font-semibold">Activity ({list.length})</summary>
      <div className="mt-2 grid gap-1.5">
        {list.length === 0 && <p className="text-sm text-dim">Changes to this group will show here, with who made them.</p>}
        {list.slice(0, 60).map((l) => <div key={l.id} className="text-sm"><span className="text-xs text-dim">{when(l.at)} · </span><b>{l.by}</b> {l.text}</div>)}
      </div>
    </details>
  );
}
