import { useState } from "react";
import { ChevronLeft, Cloud, Lock } from "lucide-react";
import { useToast } from "../../components/Toast";
import { useData } from "../../useData";
import { formatMinor } from "../money.js";
import { useBudgetAlerts, useRecurringRunner, useSession } from "./useLedger";
import LedgerTab from "./LedgerTab";
import BalancesTab, { useBalances } from "./BalancesTab";
import TrendsTab from "./TrendsTab";
import ActivityTab from "./ActivityTab";
import PeopleTab from "./PeopleTab";
import ExpenseForm from "./ExpenseForm";
import PrintSummary from "./PrintSummary";

const TABS = [["ledger", "Ledger"], ["balances", "Balances"], ["trends", "Trends"], ["activity", "Activity"], ["people", "People"]];

function Body({ meta, view, session, onBack, onLeave }) {
  const toast = useToast();
  const { data } = useData();
  const [tab, setTab] = useState("ledger"), [form, setForm] = useState(null);
  const bal = useBalances(view);
  const base = view.group.baseCurrency;
  const money = (m, cur = base) => (data.privacy ? "••••" : formatMinor(m, cur));
  useRecurringRunner(session, view);
  useBudgetAlerts(view, meta.meId, toast);
  const pending = session.pendingCount();
  const status = !session.online ? `Offline${pending ? ` · ${pending} waiting to sync` : ""}` : pending ? `Syncing ${pending}…` : "Live";
  const me = view.members[meta.meId];

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print">
        <button className="mb-2 inline-flex items-center gap-1 text-sm text-dim" onClick={onBack}><ChevronLeft size={16} /> All groups</button>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="text-2xl font-extrabold">{view.group.name}</h2>
          <span role="status" className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${session.online ? (pending ? "border-warn text-warn" : "border-ok text-ok") : "border-danger text-danger"}`}><Cloud size={12} /> {status}</span>
          {(view.group.locked || view.group.archived) && <span className="inline-flex items-center gap-1 rounded-full border border-warn px-2.5 py-0.5 text-xs font-semibold text-warn"><Lock size={12} /> {view.group.archived ? "Archived" : "Locked"}</span>}
        </div>
        <p className="mb-3 text-xs text-dim">You are {me?.name || meta.meName} · {Object.keys(view.members).length} members · amounts in {base}{!session.online && " · your changes are saved on this device and will sync when you are back online"}</p>
        <div role="tablist" className="mb-4 flex overflow-x-auto rounded-xl border border-line bg-panel2 p-1">
          {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold ${tab === k ? "bg-accent text-app" : "text-dim"}`}>{l}</button>)}
        </div>
        {tab === "ledger" && <LedgerTab view={view} session={session} money={money} onAdd={() => setForm({})} onEdit={(e) => setForm({ e })} />}
        {tab === "balances" && <BalancesTab view={view} session={session} bal={bal} money={money} />}
        {tab === "trends" && <TrendsTab view={view} session={session} money={money} />}
        {tab === "activity" && <ActivityTab view={view} />}
        {tab === "people" && <PeopleTab view={view} session={session} bal={bal} money={money} onLeave={onLeave} />}
        {form && <ExpenseForm view={view} session={session} expense={form.e} fmt={money} onClose={() => setForm(null)} />}
      </div>
      <PrintSummary view={view} bal={bal} />
    </div>
  );
}

export default function GroupView({ meta, onBack, onLeave }) {
  const toast = useToast();
  const { session, view } = useSession(meta, { toast });
  if (!session || !view?.group) return (
    <div className="mx-auto max-w-3xl"><button className="mb-2 inline-flex items-center gap-1 text-sm text-dim" onClick={onBack}><ChevronLeft size={16} /> All groups</button>
      <p className="card text-sm text-dim">{session && session.ready && !session.online ? "Waiting for a connection to load this group for the first time…" : "Loading group…"}</p></div>
  );
  return <Body meta={meta} view={view} session={session} onBack={onBack} onLeave={onLeave} />;
}
