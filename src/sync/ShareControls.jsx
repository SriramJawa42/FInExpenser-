import { useState } from "react";
import Modal from "../components/Modal";
import { serverUrl, setServerUrl } from "./groupClient";
import { waLink, openWhatsApp } from "../split/whatsapp";

export function ConnectDialog({ mode, g, defaultMember, close, submit }) {
  const [url, setUrl] = useState(serverUrl());
  const [code, setCode] = useState("");
  const [member, setMember] = useState(defaultMember || g?.members[0]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function go(e) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      setServerUrl(url);
      if (mode === "server") return close();
      await submit(mode === "join" ? code : member);
      close();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <Modal title={mode === "join" ? "Join shared group" : mode === "server" ? "Shared server" : "Enable live sync"} onClose={() => !busy && close()}>
    <form className="grid gap-3" onSubmit={go}>
      <label className="lbl">Server address<input type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://your-spendsense.vercel.app"/></label>
      <p className="text-xs text-dim">Everyone must use the same deployed SpendSense server. Leave blank to use this website or the app's configured server.</p>
      {mode === "join" && <label className="lbl">Invitation code<textarea required value={code} onChange={e => setCode(e.target.value)} placeholder="Paste the private invitation from your friend"/></label>}
      {mode === "publish" && <>
        <label className="lbl">Your identity in the group<select value={member} onChange={e => setMember(e.target.value)}>{g.members.map(m => <option key={m}>{m}</option>)}</select></label>
        <p className="text-sm text-dim">This uploads this group's expenses, member names, phone numbers, UPI IDs and activity to your shared server. Invited members can view and edit group entries. Existing member labels, including “You”, will be shared exactly as shown. Your personal records stay on your device.</p>
      </>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? "Connecting…" : mode === "join" ? "Join group" : mode === "server" ? "Save server" : "Enable live sync"}</button>
    </form>
  </Modal>;
}
export function InviteBox({ g, invite }) {
  const [member,setMember] = useState("");
  const [code,setCode] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function make() {
    setBusy(true); setError(""); setCode("");
    try { setCode(await invite(member)); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <section className="card grid gap-2">
    <h4 className="font-semibold">Invite to SpendSense</h4>
    <p className="text-xs text-dim">Generate a private, single-use code for each member. It expires in seven days. A new join for the same member replaces their previous device access.</p>
    <select aria-label="Invite member" value={member} onChange={e => {setMember(e.target.value);setCode("");}}><option value="">Select member</option>{g.members.filter(m => m !== g.me).map(m => <option key={m}>{m}</option>)}</select>
    <button className="btn" disabled={!member || busy} onClick={make}>{busy ? "Generating…" : "Generate invitation"}</button>
    {code && <><textarea aria-label="Invitation code" readOnly value={code} onFocus={e => e.target.select()}/>
      <button className="ghost" onClick={() => openWhatsApp(waLink({phone:g.phones?.[member],text:`Join ${g.name} in SpendSense. Open Split → Join group and paste this private code.\n${code}\nServer: ${serverUrl() || window.location.origin}`}))}>Share via WhatsApp</button>
    </>}
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
  </section>;
}
