import { useState } from "react";
import { useAuth } from "../auth/AuthContext";

export default function Profile() {
  const { user, updateProfile, changePassword } = useAuth();
  const [p, setP] = useState({ name: user.name, email: user.email });
  const [pw, setPw] = useState({ old: "", next: "", again: "" });
  const [m1, setM1] = useState(null);
  const [m2, setM2] = useState(null);
  const note = (m) => m && <p role="status" className={`text-sm ${m.ok ? "text-ok" : "text-danger"}`}>{m.text}</p>;

  const saveProfile = (e) => { e.preventDefault(); const r = updateProfile(p); setM1({ ok: r.ok, text: r.ok ? "Details saved." : r.error }); };
  const savePw = async (e) => {
    e.preventDefault();
    if (pw.next !== pw.again) return setM2({ ok: false, text: "The new passwords don't match." });
    const r = await changePassword(pw.old, pw.next);
    setM2({ ok: r.ok, text: r.ok ? "Password changed." : r.error });
    if (r.ok) setPw({ old: "", next: "", again: "" });
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <form onSubmit={saveProfile} className="grid content-start gap-3">
        <h4 className="font-semibold">Details</h4>
        <label className="lbl">Login username<input disabled value={user.username} /></label>
        <label className="lbl">Role<input disabled value={user.role} /></label>
        <label className="lbl">Display name<input required value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></label>
        <label className="lbl">Email<input type="email" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} /></label>
        {note(m1)}<button className="btn">Save details</button>
      </form>
      <form onSubmit={savePw} className="grid content-start gap-3">
        <h4 className="font-semibold">Change password</h4>
        <label className="lbl">Current password<input type="password" autoComplete="current-password" required value={pw.old} onChange={(e) => setPw({ ...pw, old: e.target.value })} /></label>
        <label className="lbl">New password<input type="password" autoComplete="new-password" required value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></label>
        <label className="lbl">Repeat new password<input type="password" autoComplete="new-password" required value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} /></label>
        {note(m2)}<button className="btn">Change password</button>
      </form>
    </div>
  );
}
