import { useEffect, useState } from "react";
import { Fingerprint, Lock } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { bioAvailable, bioEnabledFor, bioVerify } from "../auth/biometric";
import { hashPassword, newSalt } from "../auth/crypto";

const KEY = "finexpenser:lock";
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } };
export const lockEnabled = () => !!read();
export async function setPin(pin) { const salt = newSalt(); localStorage.setItem(KEY, JSON.stringify({ salt, hash: await hashPassword(pin, salt) })); }
export const clearPin = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } };
export async function verifyPin(pin) { const v = read(); return !v || (await hashPassword(pin, v.salt)) === v.hash; }

export function LockScreen({ onUnlock, onForgot }) {
  const [pin, setPin2] = useState("");
  const [err, setErr] = useState("");
  const [tries, setTries] = useState(0);
  const [wait, setWait] = useState(0);
  const { user } = useAuth();
  const [bio, setBio] = useState(false);
  const finger = async () => { const r = await bioVerify(user.id, "Unlock SpendSense"); if (r.ok) onUnlock(); else if (r.error !== "cancelled") setErr(r.error); };
  useEffect(() => { if (user && bioEnabledFor(user.id)) bioAvailable().then((ok) => { setBio(ok); if (ok) finger(); }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  useEffect(() => { if (wait <= 0) return undefined; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);

  const submit = async (e) => {
    e.preventDefault();
    if (wait > 0) return;
    if (await verifyPin(pin)) return onUnlock();
    const n = tries + 1; setTries(n); setPin2("");
    if (n >= 5) { setWait(30); setTries(0); setErr("Too many wrong PINs. Wait 30 seconds."); } else setErr("Wrong PIN.");
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="App locked" className="fixed inset-0 z-[100] grid place-items-center bg-app p-6">
      <form onSubmit={submit} className="grid w-full max-w-xs gap-4 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-accent/15 text-accent"><Lock size={26} /></span>
        <div><h1 className="text-xl font-extrabold">SpendSense is locked</h1><p className="text-sm text-dim">{bio ? "Use your fingerprint or enter your PIN." : "Enter your PIN to continue."}</p></div>
        <input type="password" inputMode="numeric" autoComplete="off" autoFocus maxLength={6} value={pin} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))} aria-label="PIN" className="!text-center !text-2xl !tracking-[.5em]" disabled={wait > 0} />
        {err && <p role="alert" className="text-sm text-danger">{wait > 0 ? `Wait ${wait}s. ` : ""}{err}</p>}
        <button className="btn" disabled={pin.length < 4 || wait > 0}>Unlock</button>
        {bio && <button type="button" className="ghost justify-center" onClick={finger}><Fingerprint size={18} /> Use fingerprint</button>}
        <button type="button" className="text-sm text-dim hover:text-main" onClick={onForgot}>Forgot PIN? Sign out and remove the lock</button>
      </form>
    </div>
  );
}
