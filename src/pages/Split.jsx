import { useEffect, useRef, useState } from "react";
import { ConnectDialog, InviteBox } from "../sync/ShareControls";
import { attachGroup, forgetToken, loadToken, randomHex, refreshGroup, rememberToken, requestGroup } from "../sync/groupClient";
import Modal from "../components/Modal";
import GroupList, { Avatar } from "../split/GroupList";
import { ArrowLeft, Plus, Lock, Trash2, Unlock } from "lucide-react";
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
  const [gid, setGid] = useState(null);
  const [tab, setTab] = useState("History");
  const [form, setForm] = useState(false);
  const [err, setErr] = useState("");
  const [who, setWho] = useState("all");    // member filter for summary and history
  const [editing, setEditing] = useState(null);
  const g = data.groups.find((x) => x.id === gid) || null;
  const [connect, setConnect] = useState("");
  const [status, setStatus] = useState({});
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const draftConnection = useRef({});
  useEffect(() => {
    const handler = e => setStatus(v => ({...v, [e.detail.id]: e.detail.error}));
    window.addEventListener("split:status", handler);
    return () => window.removeEventListener("split:status", handler);
  }, []);
  const by = g ? me(g, user) || user.name.split(" ")[0] : "";

  const patch = (fn) => update((d) => ({ ...d, groups: d.groups.map((x) => (x.id === gid ? fn(x) : x)) }));
  // One path for every change. It is checked first, so a locked group shows its message instead of changing anything.
  const run = async (op, action) => {
    if (!g || pending.current) return false;
    setErr("");
    if (!g.cloud) {
      try { op(g); } catch (e) { setErr(e.message); return false; }
      patch(x => { try { return { ...x, ...op(x) }; } catch { return x; } });
      return true;
    }
    pending.current = true; setBusy(true);
    try {
      const request = { type: "mutate", id: g.cloud.id, token: loadToken(user.id, g.cloud.id), revision: g.cloud.revision, action };
      let result;
      try { result = await requestGroup(request); }
      catch (e) {
        if (e.status !== 409 || action.type !== "add") throw e;
        const latest = await refreshGroup(user.id, g, update);
        result = await requestGroup({ ...request, revision: latest.revision });
      }
      attachGroup(update, g.id, g.cloud.id, result);
      setStatus(v => ({...v, [g.id]: ""}));
      return true;
    } catch (e) {
      setErr(e.message);
      if (e.status === 409) {
        try { await refreshGroup(user.id, g, update); } catch {}
      }
      return false;
    } finally { pending.current = false; setBusy(false); }
  };
  const publish = async (member) => {
    const key = "publish:" + g.id;
    const d = draftConnection.current[key] ||= { id: randomHex(16), token: randomHex(32) };
    const result = await requestGroup({ type: "create", ...d, group: g, me: member });
    rememberToken(user.id, d.id, d.token);
    attachGroup(update, g.id, d.id, result);
    delete draftConnection.current[key];
    setStatus(v => ({...v,[g.id]:""}));
  };
  const join = async (raw) => {
    const match = raw.match(/\b([a-f0-9]{32})\.([a-f0-9]{64})\b/i);
    if (!match) throw new Error("Paste a valid SpendSense invitation code.");
    const [, id, invite] = match.map(x => x.toLowerCase());
    const key = "join:" + id;
    const token = draftConnection.current[key] ||= randomHex(32);
    const result = await requestGroup({ type: "join", id, invite, token });
    rememberToken(user.id, id, token);
    const existing = data.groups.find(x => x.cloud?.id === id);
    const localId = existing?.id || id;
    attachGroup(update, localId, id, result);
    delete draftConnection.current[key];
    setStatus(v => ({...v,[localId]:""}));
    pickGroup(localId);
  };
  const inviteFriend = async (member) => {
    const result = await requestGroup({ type: "invite", id: g.cloud.id, token: loadToken(user.id, g.cloud.id), member });
    attachGroup(update, g.id, g.cloud.id, result);
    return result.invite;
  };

  const pickGroup = (id) => { if (pending.current) return; setGid(id); setTab("History"); setForm(false); setWho("all"); setEditing(null); setErr(""); };
  const createGroup = (details) => {
    const grp = { id: uid(), ...details, items: [], log: [], upi: {}, phones: {}, locked: false };
    update((d) => ({ ...d, groups: [grp, ...d.groups] }));
    log("group.create", grp.name);
    pickGroup(grp.id);
  };
  const delGroup = () => { if (!window.confirm(g.cloud ? `Remove ${g.name} from this device? Other members keep the shared group. ${g.cloud.admin ? "As creator, you will permanently lose the ability to manage invitations on this device." : "Ask the creator for a new invitation to rejoin."}` : `Delete ${g.name} and all its entries from this device?`)) return; if (g.cloud) forgetToken(user.id, g.cloud.id); update((d) => ({ ...d, groups: d.groups.filter((x) => x.id !== gid) })); log("group.delete", g.name); setGid(null); };

  // ---- WhatsApp ----
  const send = (text, phone) => openWhatsApp(waLink({ phone, text }));
  const toGroup = (text) => ({ actionLabel: "Tell the group", onAction: () => send(text) });

  const saveExpense = async (item) => {
    const isEdit = !!editing;
    const ok = await run(isEdit ? opEditItem(item, by, `edited ${item.desc} (${plain(item.amount)})`) : opAddItem(item, by, `added ${item.desc} ${plain(item.amount)}`), {type: isEdit ? "edit" : "add", item, expectedVer: editing?.ver || 1});
    if (ok) {
      setForm(false); setTab("History"); setWho("all");
      log(isEdit ? "group.expense_edit" : "group.expense", `${g.name}: ${item.desc} ${fmt(item.amount)}`); setEditing(null);
      if (!isEdit) toast({ text: `Added ${item.desc}.`, ms: 9000, ...toGroup(expenseText(g, item, plain)) });
    }
  };
  const label = (i) => (i.kind === "settle" ? `${i.from} paid ${i.to} ${plain(i.amount)}` : `${i.desc} ${plain(i.amount)}`);
  const removeItem = async (i) => {
    if (!(await run(opDeleteItem(i.id, by, `deleted ${label(i)}`), {type:"delete", id:i.id}))) return;
    if (editing?.id === i.id) setEditing(null);
    toast({ text: `Deleted ${i.kind === "settle" ? "settlement" : i.desc}.`, ...(g.cloud ? {} : { actionLabel: "Undo", onAction: () => run(opRestoreItem(i.id, by, `restored ${label(i)}`)) }) });
  };
  const restoreItem = (i) => run(opRestoreItem(i.id, by, `restored ${label(i)}`), {type:"restore", id:i.id});
  const settle = async (s) => {
    const item = { id: randomHex(16), kind: "settle", ...s, date: today() };
    if (await run(opSettle(item, by, `recorded ${s.from} paid ${s.to} ${plain(s.amount)}`), {type:"settle",item}))
      toast({ text: `Recorded: ${s.from} paid ${s.to}.`, ms: 9000, ...toGroup(settledText(g, s, plain)) });
  };
  const toggleLock = () => run(opSetLocked(!g.locked, by), {type:"lock", value:!g.locked});
  const addMember = (name, phone) => run(opAddMember(name, by, phone || undefined), {type:"member",name,phone});
  const setPhone = (m, v) => run(opSetPhone(m, v, by), {type:"phone",member:m,value:v});
  const saveWaLink = (v) => run(opSetWaLink(v, by), {type:"whatsapp",value:v});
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

  const close = () => { if (pending.current) return; setForm(false); setEditing(null); };
  return (
    <div className="grid gap-5 md:grid-cols-[280px_minmax(0,1fr)] lg:grid-cols-[320px_minmax(0,1fr)]">
      <GroupList userName={user.name.trim().slice(0,40) || "You"} onJoin={() => setConnect("join")} onServer={() => setConnect("server")} groups={data.groups} gid={g?.id} pick={pickGroup} create={createGroup} fmt={fmt}/>
      {connect && <ConnectDialog mode={connect} g={g} defaultMember={g && me(g,user)} close={() => setConnect("")} submit={connect === "join" ? join : publish}/>}
      {g ? <section key={gid} className="min-w-0">
        <header className="mb-4 flex items-center gap-3">
          <button className="md:hidden" aria-label="Back to groups" onClick={() => pickGroup(null)}><ArrowLeft/></button>
          <Avatar name={g.name}/>
          <button className="min-w-0 flex-1 text-left" onClick={() => setTab("Group info")}>
            <h2 className="truncate text-lg font-bold">{g.name}</h2>
            <span className="block truncate text-xs text-dim">{g.members.length} members · {g.members.join(", ")}</span>
          </button>
          <div className="text-right"><div className="eyebrow">Total</div><b>{fmt(total)}</b></div>
        </header>
        <div className="mb-4 flex justify-between rounded-2xl bg-panel p-1">
          {["History", "Summary", "Settle up", "Group info"].map(t =>
            <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}
              className="flex-1 rounded-xl py-3 text-xs font-semibold text-dim aria-pressed:bg-panel2 aria-pressed:text-accent">{t}</button>)}
        </div>
        {err && <p role="alert" className="mb-3 text-sm text-danger">{err}</p>}
        {g.cloud && <div className="mb-3 flex flex-wrap items-center justify-between gap-1 rounded-xl border border-line p-2 text-xs">
          <span className={status[g.id] ? "text-warn" : "text-ok"}>{status[g.id] ? "Sync paused · " + status[g.id] : status[g.id] === "" ? "● Shared group · Live sync" : "Shared group · Checking connection…"}</span>
          <button className="ghost" disabled={busy} onClick={async () => { try { await refreshGroup(user.id,g,update); setStatus(v => ({...v,[g.id]:""})); } catch(e) {setStatus(v=>({...v,[g.id]:e.message}));} }}>Refresh</button>
        </div>}
        {busy && <p role="status" className="text-xs text-dim">Saving to the group…</p>}
        {g.locked && <p className="mb-3 text-sm text-warn"><Lock className="inline" size={14}/> Expenses locked. Unlock in Group info. You can still settle up.</p>}
        <fieldset disabled={busy} className="min-w-0">
        {tab === "Group info" && <>
          {!g.cloud && <section className="card"><h4 className="font-semibold">Live sync</h4><p className="my-2 text-sm text-dim">Connect this group so friends can join and share expenses automatically.</p><button className="btn" onClick={() => setConnect("publish")}>Enable live sync</button></section>}
          {g.cloud?.admin && <InviteBox g={g} invite={inviteFriend}/>}
          {g.cloud && !g.cloud.admin && <p className="mb-3 text-sm text-dim">Ask the group creator to invite more friends.</p>}
          <MembersCard g={g} meName={by} locked={!!g.locked} onPhone={setPhone} onInvite={invite} onAdd={addMember} />
          <WhatsAppCard g={g} onSaveLink={saveWaLink} onOpenChat={() => openWhatsApp(g.wa)} onBalances={whatsappBalances} onInvite={() => send(inviteText(g))} />
          <div className="flex justify-between">
            <button className="ghost" onClick={toggleLock} aria-pressed={!!g.locked}>{g.locked ? <><Unlock size={14}/> Unlock</> : <><Lock size={14}/> Lock</>}</button>
            <button className="ghost text-danger" onClick={delGroup}><Trash2 size={14}/> {g.cloud ? "Remove from this device" : "Delete group"}</button>
          </div>
        </>}
        {tab === "Settle up" && <SettleCard g={g} net={net} plan={plan} fmt={fmt} onPaid={settle} onUpi={(m, v) => run(opSetUpi(m, v, by), {type:"upi",member:m,value:v})} onShare={shareSummary} onWhatsApp={whatsappBalances} onRemind={remind} onCsv={exportCsv} />}
        {tab === "Summary" && <SummaryCard g={g} total={total} stats={stats} sel={sel} who={who} setWho={setWho} count={expenses(g).length} fmt={fmt} />}
        {(tab === "History" || tab === "Summary") && <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {!g.locked && <button className="btn flex items-center gap-1" onClick={() => setForm(true)}><Plus size={16}/> Add expense</button>}
            <button className="ghost" onClick={whatsappBalances}>Send balances</button>
            {g.wa && <button className="ghost" onClick={() => openWhatsApp(g.wa)}>Open group chat</button>}
            {sel && <button className="ghost" onClick={() => setWho("all")}>Clear filter</button>}
          </div>
          <History me={me(g,user)} g={g} rows={rows} deleted={deletedItems(g)} sel={sel} fmt={fmt} locked={!!g.locked} onEdit={(i) => { setEditing(i); setForm(true); }} onDelete={removeItem} onRestore={restoreItem} />
          <ActivityLog log={g.log} />
        </>}
        </fieldset>
        {form && <Modal wide title={editing ? "Edit expense" : "New expense"} onClose={close}>
          {err && <p role="alert" className="mb-2 text-sm text-danger">{err}</p>}
          <fieldset disabled={busy}><ExpenseForm g={g} fmt={fmt} initial={editing} onSubmit={saveExpense} onCancel={close}/></fieldset>
        </Modal>}
      </section> : <div className="hidden min-h-72 place-items-center rounded-3xl border border-line bg-panel p-8 text-center md:grid">
        <div><h3 className="mb-2 text-xl font-bold">Split bills together</h3>
        <p className="text-sm text-dim">Select or create a group to track expenses and settle up.</p></div>
      </div>}
    </div>
  );
}
