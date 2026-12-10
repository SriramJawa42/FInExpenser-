import { useMemo, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { getAudit } from "../auth/store";
import { downloadFile, line } from "../reports";
import { today } from "../utils";

export default function Audit() {
  const { user, users, can, log } = useAuth();
  const all = can("audit:all");
  const [entries, setEntries] = useState(getAudit);
  const [who, setWho] = useState("");
  const [q, setQ] = useState("");
  const rows = useMemo(() => entries
    .filter((e) => (all ? !who || e.username === who : e.userId === user.id))
    .filter((e) => !q || `${e.action} ${e.detail}`.toLowerCase().includes(q.toLowerCase())), [entries, who, q, all, user.id]);

  const exportCsv = () => {
    downloadFile(`finexpenser-activity-${today()}.csv`, [line("Time", "User", "Action", "Detail", "Result"), ...rows.map((e) => line(e.at, e.username, e.action, e.detail, e.ok ? "OK" : "Failed"))].join("\n"));
    log("report.download", `Activity log CSV (${rows.length} rows)`);
    setEntries(getAudit());
  };

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold">{all ? "Activity log (all users)" : "My activity"}</h3>
        <div className="flex flex-wrap gap-2">
          {all && <select aria-label="Filter by user" className="!w-auto" value={who} onChange={(e) => setWho(e.target.value)}><option value="">All users</option>{[...new Set([...users.map((u) => u.username), "system"])].map((n) => <option key={n}>{n}</option>)}</select>}
          <input type="search" placeholder="Search" aria-label="Search activity" className="!w-auto" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="ghost" onClick={() => setEntries(getAudit())}>Refresh</button>
          <button className="ghost" onClick={exportCsv}>Download CSV</button>
        </div>
      </div>
      <section className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-dim"><tr><th className="py-1">Time</th><th>User</th><th>Action</th><th>Detail</th><th>Result</th></tr></thead>
          <tbody>
            {rows.slice(0, 200).map((e) => (
              <tr key={e.id} className="border-t border-line align-top">
                <td className="whitespace-nowrap py-2 text-dim">{new Date(e.at).toLocaleString()}</td><td>{e.username}</td><td>{e.action}</td><td>{e.detail}</td>
                <td className={e.ok ? "text-ok" : "text-danger"}>{e.ok ? "OK" : "Failed"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="py-3 text-dim">No activity matches.</p>}
        {rows.length > 200 && <p className="pt-3 text-sm text-dim">Showing the latest 200 of {rows.length}. Download the CSV for all of them.</p>}
      </section>
    </>
  );
}
