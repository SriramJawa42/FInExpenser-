import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/Toast";
import { useData } from "../useData";
import { today, uid } from "../utils";

function balances(g) {
  const net = Object.fromEntries(g.members.map((m) => [m, 0]));
  g.items.forEach((i) => {
    if (i.kind === "settle") { net[i.from] = (net[i.from] || 0) + i.amount; net[i.to] = (net[i.to] || 0) - i.amount; return; }
    net[i.paidBy] = (net[i.paidBy] || 0) + i.amount;
    const share = i.amount / i.split.length;
    i.split.forEach((m) => { net[m] = (net[m] || 0) - share; });
  });
  return net;
}
function suggest(net) {
  const cr = [], db = [];
  Object.entries(net).forEach(([n, v]) => { const r = Math.round(v * 100) / 100; if (r > 0.009) cr.push([n, r]); else if (r < -0.009) db.push([n, -r]); });
  cr.sort((a, b) => b[1] - a[1]); db.sort((a, b) => b[1] - a[1]);
  const out = []; let i = 0, j = 0;
  while (i < db.length && j < cr.length) {
    const a = Math.min(db[i][1], cr[j][1]);
    out.push({ from: db[i][0], to: cr[j][0], amount: Math.round(a * 100) / 100 });
    db[i][1] -= a; cr[j][1] -= a;
    if (db[i][1] < 0.01) i++;
    if (cr[j][1] < 0.01) j++;
  }
  return out;
}

export default function Split() {
  const { log } = useAuth();
  const toast = useToast();
  const { data, update, fmt } = useData();
  const [gid, setGid] = useState(data.groups[0]?.id || null);
  const [ng, setNg] = useState({ name: "", members: "" });
  const [err, setErr] = useState("");
  const g = data.groups.find((x) => x.id === gid) || null;
  const [e, setE] = useState({ desc: "", amount: "", paidBy: "", split: null });
  const [nm, setNm] = useState("");

  const patch = (fn) => update((d) => ({ ...d, groups: d.groups.map((x) => (x.id === gid ? fn(x) : x)) }));
  const createGroup = (ev) => {
    ev.preventDefault();
    const members = [...new Set(ng.members.split(",").map((s) => s.trim()).filter(Boolean))];
    if (!ng.name.trim() || members.length < 2) return setErr("Enter a group name and at least two members, separated by commas.");
    const grp = { id: uid(), name: ng.name.trim(), members, items: [] };
    update((d) => ({ ...d, groups: [...d.groups, grp] })); log("group.create", grp.name); setGid(grp.id); setNg({ name: "", members: "" }); setErr("");
  };
  const delGroup = () => { update((d) => ({ ...d, groups: d.groups.filter((x) => x.id !== gid) })); log("group.delete", g.name); setGid(null); };
  const addExpense = (ev) => {
    ev.preventDefault();
    const amount = parseFloat(e.amount), split = e.split || g.members, paidBy = e.paidBy || g.members[0];
    if (!e.desc.trim() || !(amount > 0) || split.length === 0) return setErr("Enter a description, an amount and at least one person to split with.");
    patch((x) => ({ ...x, items: [...x.items, { id: uid(), kind: "expense", desc: e.desc.trim(), amount, paidBy, split, date: today() }] }));
    log("group.expense", `${g.name}: ${e.desc.trim()} ${fmt(amount)}`); setE({ desc: "", amount: "", paidBy: "", split: null }); setErr("");
  };
  const settle = (s) => patch((x) => ({ ...x, items: [...x.items, { id: uid(), kind: "settle", ...s, date: today() }] }));
  const addMember = (ev) => { ev.preventDefault(); const n = nm.trim(); if (!n || g.members.includes(n)) return; patch((x) => ({ ...x, members: [...x.members, n] })); setNm(""); };

  const net = g ? balances(g) : {};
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
          {data.groups.map((x) => <button key={x.id} onClick={() => setGid(x.id)} className={`rounded-xl border px-3 py-2 text-left text-sm font-semibold ${gid === x.id ? "border-accent bg-panel2" : "border-line bg-panel hover:bg-panel2"}`}>{x.name}<span className="block text-xs font-normal text-dim">{x.members.length} members</span></button>)}
          {data.groups.length === 0 && <p className="text-sm text-dim">No groups yet.</p>}
        </div>
        <form onSubmit={createGroup} className="card grid gap-2">
          <h3 className="font-semibold">New group</h3>
          <input aria-label="Group name" placeholder="Group name" value={ng.name} maxLength={40} onChange={(ev) => setNg({ ...ng, name: ev.target.value })} />
          <input aria-label="Members" placeholder="Members: You, Asha, Ravi" value={ng.members} onChange={(ev) => setNg({ ...ng, members: ev.target.value })} />
          <button className="btn">Create group</button>
        </form>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      </div>

      {g ? (
        <div>
          <div className="mb-3 flex items-center justify-between"><h3 className="text-xl font-bold">{g.name}</h3><button className="ghost text-danger" onClick={delGroup}><Trash2 size={14} /> Delete group</button></div>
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
            <div className="mb-2 flex items-center justify-between"><h4 className="font-semibold">History</h4>
              <form onSubmit={addMember} className="flex gap-1"><input aria-label="New member" placeholder="Add member" value={nm} maxLength={24} onChange={(ev) => setNm(ev.target.value)} className="!w-32 !py-1" /><button className="ghost">Add</button></form></div>
            {g.items.length === 0 && <p className="text-sm text-dim">No expenses yet.</p>}
            {[...g.items].reverse().map((i) => (
              <div key={i.id} className="flex items-center justify-between border-b border-line py-2 text-sm last:border-0">
                <span>{i.kind === "settle" ? `${i.from} paid ${i.to}` : `${i.desc} · paid by ${i.paidBy} · split ${i.split.length}`}<span className="block text-xs text-dim">{i.date}</span></span>
                <span className="flex items-center gap-1"><b>{fmt(i.amount)}</b><button className="rounded-lg p-1.5 text-dim hover:text-danger" aria-label="Delete entry" onClick={() => patch((x) => ({ ...x, items: x.items.filter((y) => y.id !== i.id) }))}><Trash2 size={14} /></button></span>
              </div>
            ))}
          </section>
        </div>
      ) : <p className="text-dim">Create or select a group to start splitting bills.</p>}
    </div>
  );
}
