import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2, Undo2, Repeat, X } from "lucide-react";
import { useToast } from "../../components/Toast";
import { formatMinor } from "../money.js";

export const REASONS = {
  group_locked: "The group is locked, so this change was not saved.", deleted: "That expense was deleted by someone else. Restore it first.", not_found: "That item no longer exists.",
  forbidden: "Only an admin can do that.", not_a_member: "You are not a member of this group on this device.", unknown_member: "The expense mentions someone who is not in the group.",
};
export const reasonText = (r) => REASONS[String(r).split(":")[0]] || `The server refused the change (${r}).`;
export const when = (iso) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function LedgerTab({ view, session, money, onEdit, onAdd }) {
  const toast = useToast();
  const [q, setQ] = useState(""), [showDeleted, setShowDeleted] = useState(false);
  const locked = view.group.locked || view.group.archived;
  const meId = session.me.memberId, base = view.group.baseCurrency, nm = (id) => view.members[id]?.name || "?";
  const rows = useMemo(() => Object.values(view.expenses).filter((e) => (showDeleted || !e.isDeleted) && (!q || (e.title + e.category + (e.notes || "")).toLowerCase().includes(q.toLowerCase()))).sort((a, b) => (a.spentAt < b.spentAt ? 1 : -1)), [view.expenses, q, showDeleted]);
  const pays = Object.values(view.settlements).filter((s) => showDeleted || !s.isDeleted).sort((a, b) => (a.settledAt < b.settledAt ? 1 : -1));
  const remove = (e) => { session.dispatch("expense.delete", { id: e.id }); toast({ text: `Deleted '${e.title}'`, actionLabel: "Undo", onAction: () => session.dispatch("expense.restore", { id: e.id }) }); };
  const editors = session.getPresence();

  return (
    <div>
      {session.rejected.map((r, i) => (
        <div key={r.op.opId} role="alert" className="mb-2 flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm"><span className="flex-1">{reasonText(r.reason)} <span className="text-dim">({r.op.auditDraft?.[0]?.summary || r.op.type})</span></span><button aria-label="Dismiss" onClick={() => session.dismissRejected(i)}><X size={16} /></button></div>
      ))}
      {editors.map((p) => <div key={p.memberId} className="mb-2 flex items-center gap-2 rounded-xl bg-accent/10 px-3 py-2 text-sm"><span className="h-2 w-2 animate-pulse rounded-full bg-accent" />{p.name} is {p.editingId === "new" ? "adding an expense" : <>editing '{p.editingTitle}'</>}…</div>)}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button className="btn inline-flex items-center gap-1.5" onClick={onAdd} disabled={locked}><Plus size={16} /> Add expense</button>
        <input aria-label="Search expenses" placeholder="Search" className="!w-40 flex-1 sm:flex-none" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-1.5 text-sm text-dim"><input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} />Show deleted</label>
      </div>
      {locked && <p className="mb-3 text-sm text-warn">{view.group.archived ? "This group is archived." : "This group is locked."} Nothing can be added or changed until an admin unlocks it.</p>}
      {rows.length === 0 && <p className="card text-sm text-dim">{q ? "Nothing matches your search." : "No expenses yet. Add the first one and everyone in the group sees it straight away."}</p>}
      <ul className="grid gap-2">
        {rows.map((e) => {
          const mine = e.shares.find((s) => s.memberId === meId)?.amountMinor || 0, foreign = e.currency !== base;
          return (
            <li key={e.id} className={`rounded-2xl border border-line bg-panel p-3 ${e.isDeleted ? "opacity-60" : ""}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className={`font-semibold ${e.isDeleted ? "line-through" : ""}`}>{e.title}{e.recurringRuleId && <Repeat size={13} className="ml-1.5 inline text-dim" aria-label="Repeats" />}</div>
                  <div className="text-xs text-dim">{when(e.spentAt)} · {e.category} · paid by {e.payers.map((p) => `${nm(p.memberId)}${e.payers.length > 1 ? ` ${formatMinor(p.amountMinor, e.currency)}` : ""}`).join(", ")}</div>
                  <div className="mt-0.5 text-xs text-dim">Split {e.splitType} between {e.shares.length} · your share <b className="text-main">{money(mine)}</b>{e.version > 1 && ` · edited by ${nm(e.updatedBy)}`}</div>
                  {e.notes && <div className="mt-0.5 text-xs text-dim">“{e.notes}”</div>}
                </div>
                <div className="text-right"><div className="font-bold">{money(e.amountMinor, e.currency)}</div>{foreign && <div className="text-xs text-dim">= {money(e.baseAmountMinor)}</div>}</div>
              </div>
              <div className="mt-2 flex justify-end gap-1">
                {e.isDeleted
                  ? <button className="ghost !py-1" disabled={locked} onClick={() => session.dispatch("expense.restore", { id: e.id })}><Undo2 size={14} /> Restore</button>
                  : <><button className="ghost !py-1" disabled={locked} onClick={() => onEdit(e)} aria-label={`Edit ${e.title}`}><Pencil size={14} /> Edit</button><button className="ghost !py-1 text-danger" disabled={locked} onClick={() => remove(e)} aria-label={`Delete ${e.title}`}><Trash2 size={14} /></button></>}
              </div>
            </li>
          );
        })}
      </ul>
      {pays.length > 0 && (
        <>
          <h3 className="mb-2 mt-5 font-bold">Payments between members</h3>
          <ul className="grid gap-2">{pays.map((s) => (
            <li key={s.id} className={`flex items-center gap-3 rounded-2xl border border-line bg-panel p-3 text-sm ${s.isDeleted ? "opacity-60" : ""}`}>
              <div className="flex-1"><span className={s.isDeleted ? "line-through" : ""}><b>{nm(s.fromMemberId)}</b> paid <b>{nm(s.toMemberId)}</b></span><div className="text-xs text-dim">{when(s.settledAt)}{s.note ? ` · ${s.note}` : ""}</div></div>
              <b>{money(s.amountMinor)}</b>
              <button className="ghost !py-1" disabled={locked} aria-label={s.isDeleted ? "Restore payment" : "Remove payment"} onClick={() => session.dispatch(s.isDeleted ? "settlement.restore" : "settlement.delete", { id: s.id })}>{s.isDeleted ? <Undo2 size={14} /> : <Trash2 size={14} />}</button>
            </li>))}</ul>
        </>
      )}
    </div>
  );
}
