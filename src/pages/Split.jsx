import { useState } from "react";
import { Cloud, Trash2 } from "lucide-react";
import { changeGroup, createGroupFile, driveConnect, driveEmail, driveLinked, driveSupported, listSharedWithMe, opAddItem, opAddMember, opRemoveItem, readGroup, shareFile } from "../sync/driveShare";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/Toast";
import { useData } from "../useData";
import { today, uid } from "../utils";
import { balances, itemsFor, memberStats, me, suggest, totalSpend } from "../splitMath";

export default function Split() {
  const { log, user } = useAuth();
  const toast = useToast();
  const { data, update, fmt } = useData();
  const [gid, setGid] = useState(data.groups[0]?.id || null);
  const [ng, setNg] = useState({ name: "", members: "" });
  const [err, setErr] = useState("");
  const g = data.groups.find((x) => x.id === gid) || null;
  const [e, setE] = useState({ desc: "", amount: "", paidBy: "", split: null });
  const [nm, setNm] = useState("");
  const [busy, setBusy] = useState(false);
  const [mail, setMail] = useState("");
  const [found, setFound] = useState(null); // groups other people shared with me
  const [who, setWho] = useState("all"); // member filter for spend summary and history

  const patch = (fn) => update((d) => ({ ...d, groups: d.groups.map((x) => (x.id === gid ? fn(x) : x)) }));
  const createGroup = (ev) => {
    ev.preventDefault();
    const members = [...new Set(ng.members.split(",").map((s) => s.trim()).filter(Boolean))];
    if (!ng.name.trim() || members.length < 2) return setErr("Enter a group name and at least two members, separated by commas.");
    const grp = { id: uid(), name: ng.name.trim(), members, items: [] };
    update((d) => ({ ...d, groups: [...d.groups, grp] })); log("group.create", grp.name); pickGroup(grp.id); setNg({ name: "", members: "" }); setErr("");
  };
  const fail = (e) => { setErr(e?.message || "Could not sync. Check your internet."); setBusy(false); };
  const applyDoc = (id, doc) => update((d) => ({ ...d, groups: d.groups.map((x) => (x.shared === id ? { ...x, name: doc.name || x.name, members: doc.members, items: doc.items } : x)) }));
  // Shared group: change the Drive copy, then show what came back. Private group: change this phone only.
  const remote = async (fn) => { setBusy(true); setErr(""); try { applyDoc(g.shared, await changeGroup(g.shared, fn)); } catch (e) { return fail(e); } setBusy(false); };
  const addItem = (item) => { const it = { ...item, ts: Date.now() }; if (g.shared) remote(opAddItem(it)); else patch((x) => ({ ...x, items: [...x.items, it] })); };
  const dropItem = (id) => { if (g.shared) remote(opRemoveItem(id)); else patch((x) => ({ ...x, items: x.items.filter((y) => y.id !== id) })); };
  const doShare = async (ev) => {
    ev.preventDefault(); setBusy(true); setErr("");
    try {
      if (!driveLinked()) await driveConnect();
      const email = await (async () => { const id = await createGroupFile(g); const em = await shareFile(id, mail); patch((x) => ({ ...x, shared: id, sharedWith: [em], owner: driveEmail() })); return em; })();
      log("group.share", `${g.name} with ${email}`); setMail("");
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
      const grp = { id: uid(), name: doc.name || f.name, members: doc.members, items: doc.items, shared: f.id, sharedWith: [], owner: f.owner };
      update((d) => ({ ...d, groups: [...d.groups, grp] })); log("group.join", grp.name); pickGroup(grp.id); setFound(null);
    } catch (e) { return fail(e); }
    setBusy(false);
  };
  const pickGroup = (id) => { setGid(id); setWho("all"); };
  const delGroup = () => { update((d) => ({ ...d, groups: d.groups.filter((x) => x.id !== gid) })); log("group.delete", g.name); setGid(null); };
  const addExpense = (ev) => {
    ev.preventDefault();
    const amount = parseFloat(e.amount), split = e.split || g.members, paidBy = e.paidBy || g.members[0];
    if (!e.desc.trim() || !(amount > 0) || split.length === 0) return setErr("Enter a description, an amount and at least one person to split with.");
    addItem({ id: uid(), kind: "expense", desc: e.desc.trim(), amount, paidBy, split, date: today() });
    log("group.expense", `${g.name}: ${e.desc.trim()} ${fmt(amount)}`); setE({ desc: "", amount: "", paidBy: "", split: null }); setErr("");
  };
  const settle = (s) => addItem({ id: uid(), kind: "settle", ...s, date: today() });
  const addMember = (ev) => { ev.preventDefault(); const n = nm.trim(); if (!n || g.members.includes(n)) return; if (g.shared) remote(opAddMember(n)); else patch((x) => ({ ...x, members: [...x.members, n] })); setNm(""); };

  const net = g ? balances(g) : {};
  const total = g ? totalSpend(g) : 0;
  const stats = g ? memberStats(g) : [];
  const sel = who !== "all" && g?.members.includes(who) ? stats.find((x) => x.name === who) : null;
  const rows = g ? (sel ? itemsFor(g, sel.name) : g.items) : [];
  const mine = g ? me(g, user) : null;
  const plan = g ? suggest(net) : [];
  const split = e.split || (g ? g.members : []);
  const shareSummary = async () => {
    const text = [`${g.name}: balances`, ...g.members.map((m) => `${m}: ${net[m] > 0.009 ? `gets back ${fmt(net[m])}` : net[m] < -0.009 ? `owes ${fmt(-net[m])}` : "settled"}`), ...(plan.length ? ["", "Settle up:", ...plan.map((s) => `${s.from} pays ${s.to} ${fmt(s.amount)}`)] : [])].join("\n");
    try { if (navigator.share) await navigator.share({ title: g.name, text }); else { await navigator.clipboard.writeText(text); toast({ text: "Summary copied. Paste it into your group chat." }); } } catch { /* cancelled */ }
  };

  return (
    <div className="grid gap-4 md:grid-cols-[260px_1fr]">
      <div>
        <div className="eyebrow mb-1">Split</div><h2 className="mb-3 text-2xl font-extrabold">Groups</h2>
        <div className="mb-3 grid gap-1.5">
          {data.groups.map((x) => <button key={x.id} onClick={() => pickGroup(x.id)} className={`rounded-xl border px-3 py-2 text-left text-sm font-semibold ${gid === x.id ? "border-accent bg-panel2" : "border-line bg-panel hover:bg-panel2"}`}>{x.name}<span className="block text-xs font-normal text-dim">{x.members.length} members</span></button>)}
          {data.groups.length === 0 && <p className="text-sm text-dim">No groups yet.</p>}
        </div>
        <form onSubmit={createGroup} className="card grid gap-2">
          <h3 className="font-semibold">New group</h3>
          <input aria-label="Group name" placeholder="Group name" value={ng.name} maxLength={40} onChange={(ev) => setNg({ ...ng, name: ev.target.value })} />
          <input aria-label="Members" placeholder="Members: You, Asha, Ravi" value={ng.members} onChange={(ev) => setNg({ ...ng, members: ev.target.value })} />
          <button className="btn">Create group</button>
        </form>
        {driveSupported() && (
          <div className="card mt-3 grid gap-2">
            <h3 className="font-semibold">Friend shared a group?</h3>
            <button className="btn" onClick={findShared} disabled={busy}>{busy && !found ? "Looking…" : "Find groups shared with me"}</button>
            {found && found.length === 0 && <p className="text-sm text-dim">Nothing new yet. Ask your friend to share the group with your Google email.</p>}
            {found?.map((f) => <button key={f.id} className="ghost justify-between" onClick={() => joinFound(f)} disabled={busy}><span className="truncate">{f.name}</span><span className="text-xs text-dim">{f.owner}</span></button>)}
          </div>
        )}
        {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}
      </div>

      {g ? (
        <div>
          <div className="mb-3 flex items-center justify-between"><h3 className="text-xl font-bold">{g.name}</h3><button className="ghost text-danger" onClick={delGroup}><Trash2 size={14} /> {g.shared ? "Leave group" : "Delete group"}</button></div>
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
          <section className="card">
            <div className="mb-3 flex items-end justify-between gap-2">
              <div><div className="eyebrow">Total group spend</div><div className="text-3xl font-extrabold">{fmt(total)}</div></div>
              <div className="text-right text-xs text-dim">{g.items.filter((i) => i.kind !== "settle").length} expenses<br />{g.members.length} members</div>
            </div>
            <div className="no-print mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by member">
              <button className={`pill ${who === "all" ? "pill-on" : ""}`} aria-pressed={who === "all"} onClick={() => setWho("all")}>Everyone</button>
              {g.members.map((m) => <button key={m} className={`pill ${who === m ? "pill-on" : ""}`} aria-pressed={who === m} onClick={() => setWho(m)}>{m}</button>)}
            </div>
            {sel ? (
              <div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-panel2 p-2"><div className="eyebrow">{sel.name}'s spend</div><div className="text-lg font-extrabold">{fmt(sel.spent)}</div></div>
                  <div className="rounded-xl bg-panel2 p-2"><div className="eyebrow">Of total</div><div className="text-lg font-extrabold">{sel.pct.toFixed(1)}%</div></div>
                  <div className="rounded-xl bg-panel2 p-2"><div className="eyebrow">Paid</div><div className="text-lg font-extrabold">{fmt(sel.paid)}</div></div>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-panel2"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, sel.pct)}%` }} /></div>
                <p className="mt-2 text-sm text-dim">{fmt(sel.spent)} of {fmt(total)} total. {sel.net > 0.009 ? `${sel.name} gets back ${fmt(sel.net)}.` : sel.net < -0.009 ? `${sel.name} owes ${fmt(-sel.net)}.` : `${sel.name} is settled.`}</p>
              </div>
            ) : (
              <div className="grid gap-2.5">
                {stats.map((x) => (
                  <button key={x.name} type="button" onClick={() => setWho(x.name)} className="block w-full text-left" aria-label={`Show ${x.name}'s spend`}>
                    <div className="flex items-baseline justify-between text-sm"><span className="font-semibold">{x.name}</span><span><b>{fmt(x.spent)}</b> <span className="text-xs text-dim">· {x.pct.toFixed(0)}% · paid {fmt(x.paid)}</span></span></div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-panel2"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, x.pct)}%` }} /></div>
                  </button>
                ))}
                {total === 0 && <p className="text-sm text-dim">Add a shared expense to see who spent what.</p>}
              </div>
            )}
          </section>
          <section className="card">
            <div className="mb-2 flex items-center justify-between"><h4 className="font-semibold">Balances</h4><button className="ghost" onClick={shareSummary}>Share summary</button></div>
            <div className="grid gap-1.5">{g.members.map((m) => <div key={m} className="flex justify-between text-sm"><span>{m}</span><b className={net[m] > 0.009 ? "text-ok" : net[m] < -0.009 ? "text-danger" : "text-dim"}>{net[m] > 0.009 ? `gets back ${fmt(net[m])}` : net[m] < -0.009 ? `owes ${fmt(-net[m])}` : "settled"}</b></div>)}</div>
            {plan.length > 0 && <div className="mt-3 border-t border-line pt-3"><h4 className="mb-2 text-sm font-semibold">Suggested settle-up</h4>{plan.map((s, i) => <div key={i} className="flex items-center justify-between gap-2 py-1 text-sm"><span>{s.from} pays {s.to} <b>{fmt(s.amount)}</b></span><button className="ghost" onClick={() => settle(s)}>Record payment</button></div>)}</div>}
          </section>
          <form onSubmit={addExpense} className="card grid gap-2">
            <h4 className="font-semibold">Add shared expense</h4>
            <div className="grid grid-cols-2 gap-2">
              <input aria-label="Description" placeholder="What for?" value={e.desc} maxLength={60} onChange={(ev) => setE({ ...e, desc: ev.target.value })} />
              <input aria-label="Amount" type="number" min="0.01" step="0.01" placeholder="Amount" value={e.amount} onChange={(ev) => setE({ ...e, amount: ev.target.value })} />
            </div>
            <label className="lbl">Paid by<select value={e.paidBy || g.members[0]} onChange={(ev) => setE({ ...e, paidBy: ev.target.value })}>{g.members.map((m) => <option key={m}>{m}</option>)}</select></label>
            <fieldset className="flex flex-wrap gap-3 text-sm"><legend className="mb-1 text-dim">Split equally between</legend>
              {g.members.map((m) => <label key={m} className="flex items-center gap-1.5"><input type="checkbox" checked={split.includes(m)} onChange={() => setE({ ...e, split: split.includes(m) ? split.filter((s) => s !== m) : [...split, m] })} />{m}</label>)}
            </fieldset>
            <button className="btn justify-self-start">Add expense</button>
          </form>
          <section className="card">
            <div className="mb-2 flex items-center justify-between"><h4 className="font-semibold">History{sel ? ` · ${sel.name}` : ""}</h4>
              <form onSubmit={addMember} className="flex gap-1"><input aria-label="New member" placeholder="Add member" value={nm} maxLength={24} onChange={(ev) => setNm(ev.target.value)} className="!w-32 !py-1" /><button className="ghost">Add</button></form></div>
            {rows.length === 0 && <p className="text-sm text-dim">{sel ? `No entries for ${sel.name} yet.` : "No expenses yet."}</p>}
            {[...rows].reverse().map((i) => (
              <div key={i.id} className="flex items-center justify-between border-b border-line py-2 text-sm last:border-0">
                <span>{i.kind === "settle" ? `${i.from} paid ${i.to}` : `${i.desc} · paid by ${i.paidBy} · split ${i.split.length}`}<span className="block text-xs text-dim">{i.date}</span></span>
                <span className="flex items-center gap-1"><span className="text-right"><b>{fmt(i.amount)}</b>{sel && i.kind !== "settle" && <span className="block text-xs text-dim">{sel.name}: {fmt(i.myShare)}{i.iPaid ? " · paid" : ""}</span>}</span><button className="rounded-lg p-1.5 text-dim hover:text-danger" aria-label="Delete entry" onClick={() => dropItem(i.id)}><Trash2 size={14} /></button></span>
              </div>
            ))}
          </section>
        </div>
      ) : <p className="text-dim">Create or select a group to start splitting bills.</p>}
    </div>
  );
}
