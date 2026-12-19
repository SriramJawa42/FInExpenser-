import { when } from "./LedgerTab";
const ICON = { "expense.create": "＋", "expense.update": "✎", "expense.delete": "🗑", "expense.restore": "↺", "settlement.add": "₹", nudge: "🔔" };
export default function ActivityTab({ view }) {
  const rows = [...view.audit].sort((a, b) => b.at - a.at);
  return (
    <div>
      <p className="mb-3 text-sm text-dim">Every change, who made it and when. This history cannot be edited or deleted. Times are shown in your time zone.</p>
      {rows.length === 0 && <p className="card text-sm text-dim">Nothing has happened yet.</p>}
      <ol className="grid gap-1.5">
        {rows.map((a) => (
          <li key={a.id} className="flex gap-3 rounded-xl border border-line bg-panel px-3 py-2 text-sm">
            <span aria-hidden="true" className="w-5 text-center text-dim">{ICON[a.action] || "•"}</span>
            <div className="min-w-0 flex-1"><div>{a.summary}</div><div className="text-xs text-dim">{when(new Date(a.at).toISOString())}</div>
              {a.conflict && <div className="mt-0.5 text-xs text-warn">This replaced a newer change by {a.conflict.overwroteName}. Their version is still in this history.</div>}</div>
          </li>
        ))}
      </ol>
    </div>
  );
}
