import { useEffect, useState } from "react";
import { Cloud, Users } from "lucide-react";
import { useAuth } from "../../auth/AuthContext";
import { useToast } from "../../components/Toast";
import { useData } from "../../useData";
import { CURRENCIES } from "../../utils";
import { backendConfig, clearBackend, getTransport, saveBackend } from "../config.js";
import { createGroup, joinGroup, newId } from "../sync.js";
import { addGroup, deviceId } from "./useLedger";

const parseInvite = (s) => {
  const t = String(s || "").trim(); let raw = t;
  try { raw = new URL(t).searchParams.get("ledgerJoin") || t; } catch { /* not a link */ }
  const i = raw.lastIndexOf("."); return i > 0 ? { groupId: raw.slice(0, i), code: raw.slice(i + 1) } : null;
};

export default function GroupList({ groups, onOpen }) {
  const { user } = useAuth(), { data } = useData(), toast = useToast();
  const transport = getTransport(), cfg = backendConfig();
  const [name, setName] = useState(""), [me, setMe] = useState(user?.name || ""), [guests, setGuests] = useState(""), [cur, setCur] = useState(data.currency || "INR");
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [invite, setInvite] = useState(() => new URLSearchParams(window.location.search).get("ledgerJoin") || "");
  const [prev, setPrev] = useState(null), [claim, setClaim] = useState(""), [newName, setNewName] = useState(user?.name || "");
  const [sb, setSb] = useState({ url: cfg.url || "", key: cfg.anonKey || "" });

  const create = async (ev) => {
    ev.preventDefault(); setErr("");
    if (!name.trim() || !me.trim()) return setErr("Enter a group name and your name.");
    setBusy(true);
    try {
      const creator = { id: newId(), name: me.trim(), deviceId: deviceId() };
      const names = [...new Set(guests.split(",").map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== me.trim().toLowerCase()))];
      const { groupId, inviteCode } = await createGroup(transport, { name: name.trim(), baseCurrency: cur, creator, guests: names });
      addGroup({ id: groupId, name: name.trim(), meId: creator.id, meName: creator.name, inviteCode, backend: transport.kind });
      setName(""); setGuests(""); onOpen(groupId);
    } catch (e) { setErr(e.message || "Could not create the group. Check your connection."); }
    setBusy(false);
  };
  const lookup = async (text = invite) => {
    setErr(""); setPrev(null);
    const p = parseInvite(text); if (!p) return setErr("That does not look like an invite link or code.");
    setBusy(true);
    try { const r = await transport.preview(p.groupId, p.code); setPrev({ ...p, ...r }); setClaim(""); }
    catch (e) { setErr(e.message || "Could not look up that invite."); }
    setBusy(false);
  };
  useEffect(() => { if (invite) lookup(invite); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const join = async () => {
    setErr(""); if (!claim && !newName.trim()) return setErr("Enter your name, or pick your profile above.");
    if (groups.some((g) => g.id === prev.groupId)) return onOpen(prev.groupId);
    setBusy(true);
    try {
      const mem = claim ? { name: prev.guests.find((g) => g.id === claim).name } : { id: newId(), name: newName.trim() };
      const { memberId } = await joinGroup(transport, { groupId: prev.groupId, inviteCode: prev.code, deviceId: deviceId(), claimMemberId: claim || null, newMember: mem });
      addGroup({ id: prev.groupId, name: prev.name, meId: memberId, meName: mem.name, inviteCode: prev.code, backend: transport.kind });
      window.history.replaceState(null, "", `${window.location.pathname}#ledger`);
      setPrev(null); setInvite(""); toast({ text: `Joined ${prev.name}` }); onOpen(prev.groupId);
    } catch (e) { setErr(e.message || "Could not join."); }
    setBusy(false);
  };
  const saveSb = (ev) => { ev.preventDefault(); if (!/^https:\/\/.+/.test(sb.url.trim()) || !sb.key.trim()) return setErr("Enter the project URL (https://…) and the anon key."); saveBackend({ url: sb.url.trim(), anonKey: sb.key.trim() }); window.location.reload(); };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="eyebrow">Split</div><h2 className="mb-1 text-2xl font-extrabold">Group Ledger</h2>
      <p className="mb-3 text-sm text-dim">Shared expenses that update live on every member's device. <a className="text-accent underline" href="#split">Looking for the older Split page?</a></p>
      <div className={`mb-4 flex items-start gap-2 rounded-xl border p-3 text-sm ${transport.kind === "local" ? "border-warn/50 bg-warn/10" : "border-ok/40 bg-ok/10"}`}><Cloud size={16} className="mt-0.5 shrink-0" /><span>{transport.kind === "local" ? "Local mode: tabs of this browser stay in sync, but other phones cannot see these groups. Connect a sync server below to share across devices." : "Connected to your sync server. Groups are shared live across devices."}</span></div>
      {err && <p role="alert" className="mb-3 text-sm text-danger">{err}</p>}
      <div className="mb-4 grid gap-2">
        {groups.map((g) => <button key={g.id} onClick={() => onOpen(g.id)} className="flex items-center gap-3 rounded-2xl border border-line bg-panel p-3 text-left hover:bg-panel2"><Users size={20} className="text-indigo-400" /><div className="flex-1"><div className="font-bold">{g.name}</div><div className="text-xs text-dim">You are {g.meName}</div></div></button>)}
        {groups.length === 0 && <p className="text-sm text-dim">No groups yet. Create one or join with an invite.</p>}
      </div>
      <form onSubmit={create} className="card grid gap-2"><h3 className="font-bold">New group</h3>
        <div className="grid gap-2 sm:grid-cols-2"><label className="lbl">Group name<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Goa trip" /></label><label className="lbl">Your name<input value={me} maxLength={40} onChange={(e) => setMe(e.target.value)} /></label></div>
        <label className="lbl">Friends (by name, separated by commas). They can install later and claim their profile.<input value={guests} onChange={(e) => setGuests(e.target.value)} placeholder="Asha, Ravi, Meera" /></label>
        <label className="lbl">Group currency<select value={cur} onChange={(e) => setCur(e.target.value)}>{CURRENCIES.map((c) => <option key={c[0]} value={c[0]}>{c[0]} · {c[2]}</option>)}</select></label>
        <button className="btn" disabled={busy}>{busy ? "Working…" : "Create group"}</button></form>
      <div className="card grid gap-2"><h3 className="font-bold">Join with an invite</h3>
        <div className="flex gap-2"><input aria-label="Invite link or code" value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="Paste the invite link or code" /><button className="btn" onClick={() => lookup()} disabled={busy}>Look up</button></div>
        {prev && (
          <div className="rounded-xl border border-line p-3"><div className="mb-2 font-semibold">Join “{prev.name}”</div>
            {prev.guests.length > 0 && <fieldset className="mb-2"><legend className="mb-1 text-xs text-dim">Is one of these you? Pick it to take over that profile and its history.</legend>
              {prev.guests.map((g) => <label key={g.id} className="flex items-center gap-2 py-0.5 text-sm"><input type="radio" name="claim" checked={claim === g.id} onChange={() => setClaim(g.id)} />{g.name}</label>)}
              <label className="flex items-center gap-2 py-0.5 text-sm"><input type="radio" name="claim" checked={claim === ""} onChange={() => setClaim("")} />None of these, I'm new</label></fieldset>}
            {!claim && <label className="lbl mb-2">Your name<input value={newName} maxLength={40} onChange={(e) => setNewName(e.target.value)} /></label>}
            <button className="btn" onClick={join} disabled={busy}>Join group</button></div>)}
      </div>
      <details className="card"><summary className="cursor-pointer font-bold">Sync across devices {cfg.kind === "supabase" && "(connected)"}</summary>
        <p className="mb-2 mt-2 text-sm text-dim">Create a free Supabase project, run <code>supabase/schema.sql</code> in its SQL editor, enable Anonymous sign-ins, then paste the project URL and anon key here. Every friend uses the same values.</p>
        <form onSubmit={saveSb} className="grid gap-2"><label className="lbl">Project URL<input value={sb.url} onChange={(e) => setSb({ ...sb, url: e.target.value })} placeholder="https://abcd.supabase.co" autoCapitalize="none" /></label><label className="lbl">Anon (public) key<input value={sb.key} onChange={(e) => setSb({ ...sb, key: e.target.value })} autoCapitalize="none" /></label>
          <div className="flex gap-2"><button className="btn">Save and reload</button>{cfg.kind === "supabase" && <button type="button" className="ghost" onClick={() => { clearBackend(); window.location.reload(); }}>Back to local mode</button>}</div></form>
        <p className="mt-2 text-xs text-dim">Groups made in local mode stay on this browser; groups on the server stay on the server.</p></details>
    </div>
  );
}
