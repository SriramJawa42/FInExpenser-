import { useState } from "react";
import { Lock, Trash2, Unlock } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/Toast";
import { useData } from "../useData";
import { downloadFile } from "../reports";
import { makeFmt, today, uid } from "../utils";
import { balances, deletedItems, expenses, expensesCsv, itemsFor, live, memberStats, me, suggest, summaryCsv, totalSpend } from "../splitMath";
import { opAddItem, opAddMember, opDeleteItem, opEditItem, opRestoreItem, opSetLocked, opSetPhone, opSetUpi, opSetWaLink, opSettle } from "../splitOps";
import ExpenseForm from "../split/ExpenseForm";
import SettleCard from "../split/SettleCard";
import SummaryCard from "../split/SummaryCard";
import History, { ActivityLog } from "../split/History";
import MembersCard from "../split/MembersCard";
import WhatsAppCard from "../split/WhatsAppCard";
import { balanceText, expenseText, inviteText, openWhatsApp, remindText, settledText, waLink } from "../split/whatsapp";

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "group";

export default function Split() {
  const { log, user } = useAuth();
  const toast = useToast();
  const { data, update, fmt } = useData();
  const plain = makeFmt(data.currency); // never masked, so the activity log stays readable
  const [gid, setGid] = useState(data.groups[0]?.id || null);
  const [ng, setNg] = useState({ name: "", members: "" });
  const [err, setErr] = useState("");
  const [who, setWho] = useState("all");    // member filter for summary and history
  const [editing, setEditing] = useState(null);
  const g = data.groups.find((x) => x.id === gid) || null;
  const by = g ? me(g, user) || user.name.split(" ")[0] : "";

  const patch = (fn) => update((d) => ({ ...d, groups: d.groups.map((x) => (x.id === gid ? fn(x) : x)) }));
  // One path for every change. It is checked first, so a locked group shows its message instead of changing anything.
  const run = (op) => {
    if (!g) return false;
    setErr("");
    try { op(g); } catch (e) { setErr(e.message); return false; }
    patch((x) => { try { return { ...x, ...op(x) }; } catch { return x; } });
    return true;
  };

  const pickGroup = (id) => { setGid(id); setWho("all"); setEditing(null); setErr(""); };
  const createGroup = (ev) => {
    ev.preventDefault();
    const members = [...new Set(ng.members.split(",").map((s) => s.trim()).filter(Boolean))];
    if (!ng.name.trim() || members.length < 2) return setErr("Enter a group name and at least two members, separated by commas.");
    const grp = { id: uid(), name: ng.name.trim(), members, items: [], log: [], upi: {}, phones: {}, locked: false };
    update((d) => ({ ...d, groups: [...d.groups, grp] })); log("group.create", grp.name); pickGroup(grp.id); setNg({ name: "", members: "" });
  };
  const delGroup = () => { update((d) => ({ ...d, groups: d.groups.filter((x) => x.id !== gid) })); log("group.delete", g.name); setGid(null); };

  // ---- WhatsApp ----
  const send = (text, phone) => openWhatsApp(waLink({ phone, text }));
  const toGroup = (text) => ({ actionLabel: "Tell the group", onAction: () => send(text) });

  const saveExpense = (item) => {
    const isEdit = !!editing;
    const ok = run(isEdit ? opEditItem(item, by, `edited ${item.desc} (${plain(item.amount)})`) : opAddItem(item, by, `added ${item.desc} ${plain(item.amount)}`));
    if (ok) {
      log(isEdit ? "group.expense_edit" : "group.expense", `${g.name}: ${item.desc} ${fmt(item.amount)}`); setEditing(null);
      if (!isEdit) toast({ text: `Added ${item.desc}.`, ms: 9000, ...toGroup(expenseText(g, item, plain)) });
    }
  };
  const label = (i) => (i.kind === "settle" ? `${i.from} paid ${i.to} ${plain(i.amount)}` : `${i.desc} ${plain(i.amount)}`);
  const removeItem = (i) => {
    if (!run(opDeleteItem(i.id, by, `deleted ${label(i)}`))) return;
    if (editing?.id === i.id) setEditing(null);
    toast({ text: `Deleted ${i.kind === "settle" ? "settlement" : i.desc}.`, actionLabel: "Undo", onAction: () => run(opRestoreItem(i.id, by, `restored ${label(i)}`)) });
  };
  const restoreItem = (i) => run(opRestoreItem(i.id, by, `restored ${label(i)}`));
  const settle = (s) => {
    if (run(opSettle({ id: uid(), kind: "settle", ...s, date: today() }, by, `recorded ${s.from} paid ${s.to} ${plain(s.amount)}`)))
      toast({ text: `Recorded: ${s.from} paid ${s.to}.`, ms: 9000, ...toGroup(settledText(g, s, plain)) });
  };
  const toggleLock = () => run(opSetLocked(!g.locked, by));
  const addMember = (name, phone) => run(opAddMember(name, by, phone || undefined));
  const setPhone = (m, v) => run(opSetPhone(m, v, by));
  const saveWaLink = (v) => run(opSetWaLink(v, by));
  const remind = (s) => send(remindText(g, s, plain), (g.phones || {})[s.from]);
  const invite = (m) => send(inviteText(g), (g.phones || {})[m]);

  const net = g ? balances(g) : {};
  const total = g ? totalSpend(g) : 0;
  const stats = g ? memberStats(g) : [];
  const sel = who !== "all" && g?.members.includes(who) ? stats.find((x) => x.name === who) : null;
  const rows = g ? (sel ? itemsFor(g, sel.name) : live(g)) : [];
  const plan = g ? suggest(net) : [];
  const exportCsv = (kind) => { downloadFile(`${slug(g.name)}-${kind}.csv`, kind === "summary" ? summaryCsv(g) : expensesCsv(g)); log("group.export", `${g.name} ${kind}`); };
  const shareSummary = async () => {
    const text = [`${g.name}: balances`, ...g.members.map((m) => `${m}: ${net[m] > 0.009 ? `gets back ${fmt(net[m])}` : net[m] < -0.009 ? `owes ${fmt(-net[m])}` : "settled"}`),
      ...(plan.length ? ["", "Settle up:", ...plan.map((s) => `${s.from} pays ${s.to} ${fmt(s.amount)}${(g.upi || {})[s.to] ? ` (UPI ${g.upi[s.to]})` : ""}`)] : [])].join("\n");
    try { if (navigator.share) await navigator.share({ title: g.name, text }); else { await navigator.clipboard.writeText(text); toast({ text: "Summary copied. Paste it into your group chat." }); } } catch { /* cancelled */ }
  };
  const whatsappBalances = () => send(balanceText(g, net, plan, plain));

  return (
    <div className="grid gap-4 md:grid-cols-[260px_1fr]">
      <div>
        <div className="eyebrow mb-1">Split</div><h2 className="mb-3 text-2xl font-extrabold">Groups</h2>
        <div className="mb-3 grid gap-1.5">
          {data.groups.map((x) => <button key={x.id} onClick={() => pickGroup(x.id)} className={`rounded-2xl border px-3 py-2 text-left text-sm font-semibold ${gid === x.id ? "border-accent bg-panel2" : "border-line bg-panel hover:bg-panel2"}`}>{x.locked && <Lock size={12} className="mr-1 inline text-warn" />}{x.name}<span className="block text-xs font-normal text-dim">{x.members.length} members · {fmt(totalSpend(x))}</span></button>)}
          {data.groups.length === 0 && <p className="text-sm text-dim">No groups yet.</p>}
        </div>
        <details className="mb-3" open={data.groups.length === 0}><summary className="ghost cursor-pointer !rounded-2xl">+ New group</summary>
        <form onSubmit={createGroup} className="card mt-2 grid gap-2">
          <h3 className="font-semibold">New group</h3>
          <input aria-label="Group name" placeholder="Group name" value={ng.name} maxLength={40} onChange={(ev) => setNg({ ...ng, name: ev.target.value })} />
          <input aria-label="Members" placeholder="Members: You, Asha, Ravi" value={ng.members} onChange={(ev) => setNg({ ...ng, members: ev.target.value })} />
          <button className="btn">Create group</button>
        </form></details>
        {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}
      </div>

      {g ? (
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xl font-bold">{g.name}</h3>
            <div className="flex gap-1.5">
              <button className="ghost" onClick={toggleLock} aria-pressed={!!g.locked}>{g.locked ? <><Unlock size={14} /> Unlock</> : <><Lock size={14} /> Lock</>}</button>
              <button className="ghost text-danger" onClick={delGroup}><Trash2 size={14} /> Delete</button>
            </div>
          </div>
          {g.locked && <p role="status" className="card flex items-center gap-2 border-warn/40 bg-warn/10 text-sm text-warn"><Lock size={15} /> This group is locked. Nobody can add, edit or delete expenses until it is unlocked. You can still settle up.</p>}

          <WhatsAppCard g={g} onSaveLink={saveWaLink} onOpenChat={() => openWhatsApp(g.wa)} onBalances={whatsappBalances} onInvite={() => send(inviteText(g))} />

          <SummaryCard g={g} total={total} stats={stats} sel={sel} who={who} setWho={setWho} count={expenses(g).length} fmt={fmt} />
          <SettleCard g={g} net={net} plan={plan} fmt={fmt} onPaid={settle} onUpi={(m, v) => run(opSetUpi(m, v, by))} onShare={shareSummary} onWhatsApp={whatsappBalances} onRemind={remind} onCsv={exportCsv} />
          {(!g.locked || editing) && <ExpenseForm key={editing?.id || "new"} g={g} fmt={fmt} initial={editing} onSubmit={saveExpense} onCancel={editing ? () => setEditing(null) : null} />}
          <History g={g} rows={rows} deleted={deletedItems(g)} sel={sel} fmt={fmt} locked={!!g.locked} onEdit={(i) => { setEditing(i); window.scrollTo({ top: 0, behavior: "smooth" }); }} onDelete={removeItem} onRestore={restoreItem} />
          <MembersCard g={g} meName={by} locked={!!g.locked} onPhone={setPhone} onInvite={invite} onAdd={addMember} />
          <ActivityLog log={g.log} />
        </div>
      ) : <p className="text-dim">Create or select a group to start splitting bills.</p>}
    </div>
  );
}
