import { useEffect, useState } from "react";
import { Fingerprint } from "lucide-react";
import { bioAvailable } from "../auth/biometric";
import { useAuth } from "../auth/AuthContext";
import { configured, googleIdentity } from "../gmail/google";
import { isNative } from "../native";

export default function Login() {
  const { login, loginGoogle, loginBiometric, bioAny, register, notice, clearNotice, users } = useAuth();
  const [mode, setMode] = useState("login");
  const [f, setF] = useState({ username: "", name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const [bio, setBio] = useState(false);
  useEffect(() => { if (bioAny()) bioAvailable().then(setBio); }, [bioAny]);
  const useFinger = async () => {
    setBusy(true); setError(""); clearNotice();
    const r = await loginBiometric();
    if (!r.ok && r.error !== "cancelled") setError(r.error);
    setBusy(false);
  };
  // Offer the fingerprint straight away when the login screen opens.
  useEffect(() => { if (bio) useFinger(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [bio]);
  const googleOk = isNative() && configured();
  const useGoogle = async () => {
    setBusy(true); setError(""); clearNotice();
    try { const r = await loginGoogle(await googleIdentity()); if (!r.ok) setError(r.error); }
    catch (e) { setError(e?.message || "Google sign-in failed."); }
    setBusy(false);
  };
  const defaultAdmin = users.some((u) => u.username === "admin" && u.mustChange);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(""); clearNotice();
    let r = mode === "register" ? await register(f) : { ok: true };
    if (r.ok) r = await login(f.username, f.password);
    if (!r.ok) setError(r.error);
    setBusy(false);
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4">
      <h1 className="mb-1 bg-gradient-to-r from-emerald-400 to-teal-300 bg-clip-text text-3xl font-extrabold tracking-tight text-transparent">SpendSense</h1>
      <p className="mb-5 text-dim">{mode === "login" ? "Sign in to your account." : "Create a user account."}</p>
      {notice && <p role="status" className="mb-3 rounded-xl bg-warn/10 p-3 text-sm text-warn">{notice}</p>}
      <form onSubmit={submit} className="card grid gap-3">
        <label className="lbl">Username<input autoComplete="username" required value={f.username} onChange={set("username")} /></label>
        {mode === "register" && (<>
          <label className="lbl">Display name<input required value={f.name} onChange={set("name")} /></label>
          <label className="lbl">Email (optional)<input type="email" value={f.email} onChange={set("email")} /></label>
        </>)}
        <label className="lbl">Password<span className="relative block"><input type={show ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} required value={f.password} onChange={set("password")} className="!pr-16" /><button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-accent" aria-label={show ? "Hide password" : "Show password"}>{show ? "Hide" : "Show"}</button></span></label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <button className="btn" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account and sign in"}</button>
        {googleOk && mode === "login" && <button type="button" className="ghost justify-center !rounded-xl !py-3 font-semibold" disabled={busy} onClick={useGoogle}><span className="grid h-5 w-5 place-items-center rounded-full bg-white text-xs font-black text-blue-600">G</span> Continue with Google</button>}
        {bio && mode === "login" && <button type="button" className="ghost justify-center !rounded-xl !py-3 font-semibold" disabled={busy} onClick={useFinger}><Fingerprint size={18} /> Sign in with fingerprint</button>}
        <button type="button" className="text-sm text-accent hover:underline" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
          {mode === "login" ? "New here? Create an account" : "Already have an account? Sign in"}
        </button>
      </form>
      {defaultAdmin && mode === "login" && <p className="text-sm text-dim">First run: sign in as <b>admin</b> with password <b>Admin@123</b>. You'll be asked to change it.</p>}
    </main>
  );
}
