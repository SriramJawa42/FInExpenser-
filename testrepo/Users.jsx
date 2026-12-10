import { useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { ROLES } from "../auth/permissions";

const blank = { id: null, username: "", name: "", email: "", role: "user", active: true, password: "", mustChange: true };

export default function Users() {
  const { user, users, createUser, updateUser, resetPassword, deleteUser } = useAuth();
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState({ ok: true, text: "" });
  const [confirmDel, setConfirmDel] = useState(null);
  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const say = (r, text) => setMsg({ ok: r.ok, text: r.ok ? text : r.error });

  const submit = async (e) => {
    e.preventDefault();
    if (!form.id) {
      const r = await createUser(form);
      say(r, `User ${form.username} created. They must change the password at first sign-in.`);
      if (r.ok) setForm(null);
      return;
    }
    let r = updateUser(form.id, { name: form.name.trim(), email: form.email.trim(), role: form.role, active: form.active });
    if (r.ok && form.password) r = await resetPassword(form.id, form.password, form.mustChange);
    say(r, "Changes saved.");
    if (r.ok) setForm(null);
  };

  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-lg font-bold">Users and roles</h3>
        <button className="btn" onClick={() => { setForm(blank); setMsg({ ok: true, text: "" }); }}>Add user</button>
      </div>
      {msg.text && <p role="status" className={`mb-3 text-sm ${msg.ok ? "text-ok" : "text-danger"}`}>{msg.text}</p>}
      {form && (
        <form onSubmit={submit} className="card grid gap-3 md:grid-cols-2">
          <h4 className="font-semibold md:col-span-2">{form.id ? `Edit ${form.username}` : "New user"}</h4>
          <label className="lbl">Username<input required disabled={!!form.id} value={form.username} onChange={set("username")} /></label>
          <label className="lbl">Display name<input required value={form.name} onChange={set("name")} /></label>
          <label className="lbl">Email<input type="email" value={form.email} onChange={set("email")} /></label>
          <label className="lbl">Role<select value={form.role} onChange={set("role")}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></label>
          <label className="lbl">{form.id ? "New password (leave blank to keep)" : "Temporary password"}<input type="password" autoComplete="new-password" required={!form.id} value={form.password} onChange={set("password")} /></label>
          <div className="grid content-end gap-2 text-sm">
            {form.id && <label className="flex items-center gap-2"><input type="checkbox" checked={form.active} onChange={set("active")} /> Account active</label>}
            {form.id && form.password && <label className="flex items-center gap-2"><input type="checkbox" checked={form.mustChange} onChange={set("mustChange")} /> Require password change at next sign-in</label>}
          </div>
          <div className="flex gap-2 md:col-span-2"><button className="btn" type="submit">{form.id ? "Save changes" : "Create user"}</button><button className="ghost" type="button" onClick={() => setForm(null)}>Cancel</button></div>
        </form>
      )}
      <section className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-dim"><tr><th className="py-1">Name</th><th>Username</th><th>Role</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t border-line">
                <td className="py-2">{u.name}{u.id === user.id ? " (you)" : ""}</td><td>{u.username}</td><td className="capitalize">{u.role}</td>
                <td className={u.active ? "text-ok" : "text-danger"}>{u.active ? "Active" : "Disabled"}</td>
                <td className="text-dim">{u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "Never"}</td>
                <td className="whitespace-nowrap text-right">
                  <button className="px-2 hover:text-accent" onClick={() => { setForm({ ...u, password: "", mustChange: true }); setMsg({ ok: true, text: "" }); }}>Edit</button>
                  {u.id !== user.id && (confirmDel === u.id
                    ? <button className="px-2 text-danger" onClick={() => { say(deleteUser(u.id), `${u.username} deleted.`); setConfirmDel(null); }}>Confirm delete</button>
                    : <button className="px-2 text-dim hover:text-danger" onClick={() => { setConfirmDel(u.id); setTimeout(() => setConfirmDel(null), 4000); }}>Delete</button>)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="text-sm text-dim">Admins manage users and the dropdown options (categories and payment methods), see all users in Insights and read the full activity log. Users see only their own data.</p>
    </>
  );
}
