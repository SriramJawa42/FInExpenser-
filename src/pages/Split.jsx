import { useState } from "react";
import { Cloud, Lock, Trash2, Unlock } from "lucide-react";
import { changeGroup, createGroupFile, driveConnect, driveEmail, driveLinked, driveSupported, listSharedWithMe, readGroup, shareFile } from "../sync/driveShare";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/Toast";
import { useData } from "../useData";
import { downloadFile } from "../reports";
import { makeFmt, today, uid } from "../utils";
import { balances, deletedItems, expenses, expensesCsv, itemsFor, live, memberStats, me, suggest, summaryCsv, totalSpend } from "../splitMath";
import { opAddItem, opAddMember, opDeleteItem, opEditItem, opRestoreItem, opSetLocked, opSetUpi, opSettle } from "../splitOps";
import ExpenseForm from "../split/ExpenseForm";
import SettleCard from "../split/SettleCard";
import SummaryCard from "../split/SummaryCard";
import History, { ActivityLog } from "../split/History";

const FIELDS = ["name", "members", "items", "locked", "log", "upi"];
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "group";

export default function Split() {
  const { log, user } = useAuth();
  const toast = useToast();
  const { data, update, fmt } = useData();
  const plain = makeFmt(data.currency); // never masked, so the activity log stays readable
  const [gid, setGid] = useState(data.groups[0]?.id || null);
  const [ng, setNg] = useState({ name: "", members: "" });
  const [err, setErr] = useState("");
  const [nm, setNm] = useState("");
  const [busy, setBusy] = useState(false);
  const [mail, setMail] = useState("");
  const [found, setFound] = useState(null); // groups other people shared with me
  const [who, setWho] = useState("all");    // member filter for summary and history
  const [editing, setEditing] = useState(null);
  const g = data.groups.find((x) => x.id === gid) || null;
  const by = g ? me(g, user) || user.name.split(" ")[0] : "";

  const patch = (fn) => update((d) => ({ ...d, groups: d.groups.map((x) => (x.id === gid ? fn(x) : x)) }));
  const fail = (e) => { setErr(e?.message || "Could not sync. Check your internet."); setBusy(false); };
  const applyDoc = (id, doc) => update((d) => ({ ...d, groups: d.groups.map((x) => (x.shared === id ? { ...x, ...Object.fromEntries(FIELDS.map((k) => [k, doc[k] ?? x[k]])) } : x)) }));
  // One path for every change. Shared group: change the newest Drive copy, then show what came back. Private group: change this phone.
  const run = async (op) => {
    if (!g) return false;
    setErr("");
    if (g.shared) { setBusy(true); try { applyDoc(g.shared, await changeGroup(g.shared, op)); } catch (e) { fail(e); return false; } setBusy(false); return true; }
    try { const next = op(g); patch((x) => ({ ...x, ...next })); return true; } catch (e) { setErr(e.message); return false; }
  };

  const pickGroup = (id) => { setGid(id); setWho("all"); setEditing(null); setErr(""); };
  const createGroup = (ev) => {
    ev.preventDefault();
    const members = [...new Set(ng.members.split(",").map((s) => s.trim()).filter(Boolean))];
    if (!ng.name.trim() || members.length < 2) return setErr("Enter a group name and at least two members, separated by commas.");
    const grp = { id: uid(), name: ng.name.trim(), members, items: [], log: [], upi: {}, locked: false };
    update((d) => ({ ...d, groups: [...d.groups, grp] })); log("group.create", grp.name); pickGroup(grp.id); setNg({ name: "", members: "" });
  };
  const delGroup = () => { update((d) => ({ ...d, groups: d.groups.filter((x) => x.id !== gid) })); log("group.delete", g.name); setGid(null); };

  const saveExpense = async (item) => {
    const isEdit = !!editing;
    const ok = await run(isEdit ? opEditItem(item, by, `edited ${item.desc} (${plain(item.amount)})`) : opAddItem(item, by, `added ${item.desc} ${plain(item.amount)}`));
    if (ok) { log(isEdit ? "group.expense_edit" : "group.expense", `${g.name}: ${item.desc} ${fmt(item.amount)}`); setEditing(null); }
  };
  const label = (i) => (i.kind === "settle" ? `${i.from} paid ${i.to} ${plain(i.amount)}` : `${i.desc} ${plain(i.amount)}`);
  const removeItem = async (i) => {
    if (!(await run(opDeleteItem(i.id, by, `deleted ${label(i)}`)))) return;
    if (editing?.id === i.id) setEditing(null);
    toast({ text: `Deleted ${i.kind === "settle" ? "settlement" : i.desc}.`, actionLabel: "Undo", onAction: () => run(opRestoreItem(i.id, by, `restored ${label(i)}`)) });
  };
  const restoreItem = (i) => run(opRestoreItem(i.id, by, `restored ${label(i)}`));
  const settle = (s) => run(opSettle({ id: uid(), kind: "settle", ...s, date: today() }, by, `recorded ${s.from} paid ${s.to} ${plain(s.amount)}`));
  const addMember = (ev) => { ev.preventDefault(); const n = nm.trim(); if (!n || g.members.includes(n)) return; run(opAddMember(n, by)); setNm(""); };
  const toggleLock = () => run(opSetLocked(!g.locked, by));

  // ---- sharing through Google Drive ----
  const doShare = async (ev) => {
    ev.preventDefault(); setBusy(true); setErr("");
    try {
      if (!driveLinked()) await driveConnect();
      const id = await createGroupFile(g), em = await shareFile(id, mail);
      patch((x) => ({ ...x, shared: id, sharedWith: [em], owner: driveEmail() })); log("group.share", `${g.name} with ${em}`); setMail("");
    } catch (e) { return fail(e); }
    setBusy(false);
  };
  const addFriend = async (ev) => {
    ev.preventDefault(); setBusy(true); setErr("");
    try { const em = await shareFile(g.shared, mail); patch((x) => ({ ...x, sharedWith: [...new Set([...(x.sharedWith || []), em])] })); setMail(""); } catch (e) { return fail(e); }
    setBusy(false);
  };
  const findShared = async () => {
    setBusy(true); setErr("");
    try {
      if (!driveLinked()) await driveConnect();
      const have = new Set(data.groups.map((x) => x.shared).filter(Boolean));
      setFound((await listSharedWithMe()).filter((f) => !have.has(f.id)));
    } catch (e) { return fail(e); }
    setBusy(false);
  };
  const joinFound = async (f) => {
    setBusy(true); setErr("");
    try {
      const doc = await readGroup(f.id);
      const grp = { id: uid(), name: doc.name || f.name, members: doc.members, items: doc.items, locked: doc.locked, log: doc.log, upi: doc.upi, shared: f.id, sharedWith: [], owner: f.owner };
      update((d) => ({ ...d, groups: [...d.groups, grp] })); log("group.join", grp.name); pickGroup(grp.id); setFound(null);
    } catch (e) { return fail(e); }
    setBusy(false);
  };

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

  return (
    <div className="grid gap-4 md:grid-cols-[260px_1fr]">
      <div>
        <div className="eyebrow mb-1">Split</div><h2 className="mb-3 text-2xl font-extrabold">Groups</h2>
        <div className="mb-3 grid gap-1.5">
          {data.groups.map((x) => <button key={x.id} onClick={() => pickGroup(x.id)} className={`rounded-2xl border px-3 py-2 text-left text-sm font-semibold ${gid === x.id ? "border-accent bg-panel2" : "border-line bg-panel hover:bg-panel2"}`}>{x.locked && <Lock size={12} className="mr-1 inline text-warn" />}{x.name}<span className="block text-xs font-normal text-dim">{x.members.length} members{x.shared ? " · shared" : ""} · {fmt(totalSpend(x))}</span></button>)}
          {data.groups.length === 0 && <p className="text-sm text-dim">No groups yet.</p>}
        </div>
        <details className="mb-3" open={data.groups.length === 0}><summary className="ghost cursor-pointer !rounded-2xl">+ New group</summary>
        <form onSubmit={createGroup} className="card mt-2 grid gap-2">
          <h3 className="font-semibold">New group</h3>
          <input aria-label="Group name" placeholder="Group name" value={ng.name} maxLength={40} onChange={(ev) => setNg({ ...ng, name: ev.target.value })} />
          <input aria-label="Members" placeholder="Members: You, Asha, Ravi" value={ng.members} onChange={(ev) => setNg({ ...ng, members: ev.target.value })} />
          <button className="btn">Create group</button>
        </form></details>
        {driveSupported() && (
          <details className="mb-3"><summary className="ghost cursor-pointer !rounded-2xl">Friend shared a group?</summary><div className="card mt-2 grid gap-2">
            <button className="btn" onClick={findShared} disabled={busy}>{busy && !found ? "Looking…" : "Find groups shared with me"}</button>
            {found && found.length === 0 && <p className="text-sm text-dim">Nothing new yet. Ask your friend to share the group with your Google email.</p>}
            {found?.map((f) => <button key={f.id} className="ghost justify-between" onClick={() => joinFound(f)} disabled={busy}><span className="truncate">{f.name}</span><span className="text-xs text-dim">{f.owner}</span></button>)}
          </div></details>
        )}
        {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}
      </div>

      {g ? (
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xl font-bold">{g.name}</h3>
            <div className="flex gap-1.5">
              <button className="ghost" onClick={toggleLock} disabled={busy} aria-pressed={!!g.locked}>{g.locked ? <><Unlock size={14} /> Unlock</> : <><Lock size={14} /> Lock</>}</button>
              <button className="ghost text-danger" onClick={delGroup}><Trash2 size={14} /> {g.shared ? "Leave" : "Delete"}</button>
            </div>
          </div>
          {g.locked && <p role="status" className="card flex items-center gap-2 border-warn/40 bg-warn/10 text-sm text-warn"><Lock size={15} /> This group is locked. Nobody can add, edit or delete expenses until it is unlocked. You can still settle up.</p>}

          <section className="card">
            {g.shared ? (
              <div className="grid gap-2">
                <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-sm font-semibold text-ok"><Cloud size={15} /> Shared with Google · {busy ? "saving…" : "syncing"}</span></div>
                <p className="text-xs text-dim">{g.owner ? `Owner: ${g.owner}. ` : ""}{(g.sharedWith || []).length ? `Shared with ${g.sharedWith.join(", ")}.` : ""}</p>
                {driveSupported() && <form onSubmit={addFriend} className="flex gap-1.5"><input aria-label="Friend's Google email" type="email" placeholder="Add friend's Google email" value={mail} onChange={(ev) => setMail(ev.target.value)} /><button className="ghost" disabled={busy || !mail.trim()}>Add</button></form>}
                <label className="lbl">I am<select value={g.me || ""} onChange={(ev) => patch((x) => ({ ...x, me: ev.target.value || null }))}><option value="">Pick your name</option>{g.members.map((m) => <option key={m}>{m}</option>)}</select></label>
              </div>
            ) : driveSupported() ? (
              <form onSubmit={doShare} className="grid gap-2">
                <p className="text-sm text-dim">Split this group with a friend. Everyone sees new expenses within seconds. Uses your Google Drive.</p>
                <div className="flex gap-1.5"><input aria-label="Friend's Google email" type="email" required placeholder="Friend's Google email" value={mail} onChange={(ev) => setMail(ev.target.value)} /><button className="btn shrink-0" disabled={busy}>{busy ? "Sharing…" : "Share"}</button></div>
              </form>
            ) : <p className="text-sm text-dim">Sharing a group with friends works in the Android app.</p>}
          </section>

          <SummaryCard g={g} total={total} stats={stats} sel={sel} who={who} setWho={setWho} count={expenses(g).length} fmt={fmt} />
          <SettleCard g={g} net={net} plan={plan} fmt={fmt} onPaid={settle} onUpi={(m, v) => run(opSetUpi(m, v, by))} onShare={shareSummary} onCsv={exportCsv} />
          {(!g.locked || editing) && <ExpenseForm key={editing?.id || "new"} g={g} fmt={fmt} initial={editing} onSubmit={saveExpense} onCancel={editing ? () => setEditing(null) : null} />}
          <History g={g} rows={rows} deleted={deletedItems(g)} sel={sel} fmt={fmt} locked={!!g.locked} onEdit={(i) => { setEditing(i); window.scrollTo({ top: 0, behavior: "smooth" }); }} onDelete={removeItem} onRestore={restoreItem} />
          <form onSubmit={addMember} className="card flex gap-2"><input aria-label="New member" placeholder="Add a member" value={nm} maxLength={24} disabled={!!g.locked} onChange={(ev) => setNm(ev.target.value)} /><button className="ghost" disabled={!!g.locked}>Add member</button></form>
          <ActivityLog log={g.log} />
        </div>
      ) : <p className="text-dim">Create or select a group to start splitting bills.</p>}
    </div>
  );
}
