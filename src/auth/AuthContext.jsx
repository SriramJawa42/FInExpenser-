import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { hashPassword, newSalt, passwordIssue } from "./crypto";
import { addAudit, getSession, getUsers, saveSession, saveUsers } from "./store";
import { dropData } from "../dataStore";
import { can as canRole } from "./permissions";
import { uid } from "../utils";
import { bioAnyEnrolled, bioDisable, bioEnable, bioEnabledFor, bioLastUser, bioRemember, bioVerify } from "./biometric";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

const IDLE_MS = 30 * 60 * 1000;
const MAX_FAILS = 5;
const LOCK_MS = 5 * 60 * 1000;
const USERNAME_RE = /^[a-z0-9_.]{3,20}$/;

async function makeUser({ username, name, email, role, password, mustChange }) {
  const salt = newSalt();
  return {
    id: uid(), username: username.toLowerCase(), name, email: email || "", role, active: true,
    salt, hash: await hashPassword(password, salt), createdAt: new Date().toISOString(),
    lastLogin: null, failed: 0, lockedUntil: 0, mustChange: !!mustChange,
  };
}

let seeding = null; // guards against React StrictMode running the seed twice

export function AuthProvider({ children }) {
  const [users, setUsers] = useState(getUsers);
  const [sessionId, setSessionId] = useState(() => getSession()?.uid || null);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const usersRef = useRef(users);
  usersRef.current = users;

  const commit = useCallback((next) => { usersRef.current = next; setUsers(next); saveUsers(next); }, []);

  const user = users.find((u) => u.id === sessionId && u.active) || null;
  const userRef = useRef(user);
  userRef.current = user;

  useEffect(() => {
    seeding ||= (async () => {
      if (getUsers().length === 0) {
        commit([await makeUser({ username: "admin", name: "Administrator", role: "admin", password: "Admin@123", mustChange: true })]);
        addAudit({ username: "system", action: "seed", detail: "Default admin account created", ok: true });
      }
    })();
    seeding.then(() => setReady(true));
  }, [commit]);

  const log = useCallback((action, detail = "") => {
    const u = userRef.current;
    addAudit({ userId: u?.id, username: u?.username || "anonymous", action, detail, ok: true });
  }, []);

  const logout = useCallback((reason) => {
    const u = userRef.current;
    if (u) addAudit({ userId: u.id, username: u.username, action: "logout", detail: reason || "Signed out", ok: true });
    saveSession(null);
    setSessionId(null);
    if (reason) setNotice("You were signed out because the session was idle for 30 minutes.");
  }, []);

  // Idle timeout
  useEffect(() => {
    if (!user) return undefined;
    let last = Date.now();
    const bump = () => { last = Date.now(); };
    const events = ["click", "keydown", "mousemove", "touchstart"];
    events.forEach((e) => window.addEventListener(e, bump));
    const timer = setInterval(() => { if (Date.now() - last > IDLE_MS) logout("Session expired (idle)"); }, 30000);
    return () => { events.forEach((e) => window.removeEventListener(e, bump)); clearInterval(timer); };
  }, [user?.id, logout]);

  // ---- Authentication ----
  const login = async (username, password) => {
    setNotice("");
    const name = username.trim().toLowerCase();
    const u = usersRef.current.find((x) => x.username === name);
    if (!u) {
      addAudit({ username: name || "(blank)", action: "login", detail: "Unknown user", ok: false });
      return { ok: false, error: "Invalid username or password." };
    }
    if (!u.active) {
      addAudit({ userId: u.id, username: u.username, action: "login", detail: "Account disabled", ok: false });
      return { ok: false, error: "This account is disabled. Contact an administrator." };
    }
    if (u.lockedUntil > Date.now()) {
      return { ok: false, error: `Too many attempts. Try again in ${Math.ceil((u.lockedUntil - Date.now()) / 60000)} min.` };
    }
    if ((await hashPassword(password, u.salt)) !== u.hash) {
      const failed = u.failed + 1;
      const lock = failed >= MAX_FAILS;
      commit(usersRef.current.map((x) => (x.id === u.id ? { ...x, failed: lock ? 0 : failed, lockedUntil: lock ? Date.now() + LOCK_MS : 0 } : x)));
      addAudit({ userId: u.id, username: u.username, action: "login", detail: lock ? "Failed; account locked for 5 minutes" : `Failed attempt ${failed} of ${MAX_FAILS}`, ok: false });
      return { ok: false, error: lock ? "Too many attempts. Account locked for 5 minutes." : "Invalid username or password." };
    }
    commit(usersRef.current.map((x) => (x.id === u.id ? { ...x, failed: 0, lockedUntil: 0, lastLogin: new Date().toISOString() } : x)));
    saveSession({ uid: u.id, at: Date.now() });
    setSessionId(u.id);
    bioRemember(u.id);
    addAudit({ userId: u.id, username: u.username, action: "login", detail: "Signed in", ok: true });
    return { ok: true };
  };

  // Fingerprint sign-in for the account enrolled on this device (the password still works as a fallback).
  const loginBiometric = async () => {
    setNotice("");
    const id = bioLastUser();
    const u = id && usersRef.current.find((x) => x.id === id);
    if (!u || !u.active) return { ok: false, error: "Sign in with your password once, then turn on fingerprint in Settings." };
    if (u.lockedUntil > Date.now()) return { ok: false, error: `Too many attempts. Try again in ${Math.ceil((u.lockedUntil - Date.now()) / 60000)} min.` };
    const v = await bioVerify(u.id, "Sign in to SpendSense");
    if (!v.ok) return v;
    commit(usersRef.current.map((x) => (x.id === u.id ? { ...x, failed: 0, lockedUntil: 0, lastLogin: new Date().toISOString() } : x)));
    saveSession({ uid: u.id, at: Date.now() });
    setSessionId(u.id);
    addAudit({ userId: u.id, username: u.username, action: "login", detail: "Signed in with fingerprint", ok: true });
    return { ok: true };
  };
  // Continue with Google: the Google email decides which local account opens. A first-time Google email gets a new account.
  const loginGoogle = async (g) => {
    setNotice("");
    let u = usersRef.current.find((x) => x.googleEmail === g.email);
    if (u && !u.active) return { ok: false, error: "This account is disabled. Contact an administrator." };
    if (!u) {
      let base = g.email.split("@")[0].toLowerCase().replace(/[^a-z0-9_.]/g, "").slice(0, 16);
      if (base.length < 3) base = (base + "user").slice(0, 16);
      let uname = base, n = 1;
      while (usersRef.current.some((x) => x.username === uname)) uname = base + ++n;
      const rnd = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(36)).join("") + "Aa1!";
      u = { ...(await makeUser({ username: uname, name: g.name, email: g.email, role: "user", password: rnd })), googleEmail: g.email };
      commit([...usersRef.current, u]);
      addAudit({ userId: u.id, username: u.username, action: "register", detail: "Created with Google sign-in", ok: true });
    }
    commit(usersRef.current.map((x) => (x.id === u.id ? { ...x, failed: 0, lockedUntil: 0, lastLogin: new Date().toISOString() } : x)));
    saveSession({ uid: u.id, at: Date.now() });
    setSessionId(u.id);
    bioRemember(u.id);
    addAudit({ userId: u.id, username: u.username, action: "login", detail: "Signed in with Google", ok: true });
    return { ok: true };
  };
  const linkGoogle = (g) => {
    const other = usersRef.current.find((x) => x.googleEmail === g.email && x.id !== userRef.current.id);
    if (other) return { ok: false, error: "That Google account is already linked to another user." };
    commit(usersRef.current.map((x) => (x.id === userRef.current.id ? { ...x, googleEmail: g.email } : x)));
    log("security.google_link", `Google sign-in linked: ${g.email}`);
    return { ok: true };
  };
  const unlinkGoogle = () => { commit(usersRef.current.map((x) => (x.id === userRef.current.id ? { ...x, googleEmail: "" } : x))); log("security.google_unlink", "Google sign-in removed"); };
  const enableFingerprint = async () => { const r = await bioEnable(userRef.current); if (r.ok) log("security.fingerprint_on", "Fingerprint sign-in enabled"); return r; };
  const disableFingerprint = () => { bioDisable(userRef.current.id); log("security.fingerprint_off", "Fingerprint sign-in removed"); };

  const validateNew = async ({ username, name, password }) => {
    const uname = username.trim().toLowerCase();
    if (!USERNAME_RE.test(uname)) return "Username must be 3–20 characters: letters, numbers, dot or underscore.";
    if (!name.trim()) return "Enter a display name.";
    const issue = passwordIssue(password);
    if (issue) return issue;
    if (usersRef.current.some((x) => x.username === uname)) return "That username is taken.";
    return "";
  };

  const register = async (f) => {
    const error = await validateNew(f);
    if (error) return { ok: false, error };
    const u = await makeUser({ ...f, name: f.name.trim(), email: f.email.trim(), role: "user" });
    commit([...usersRef.current, u]);
    addAudit({ userId: u.id, username: u.username, action: "register", detail: "Self-registered as user", ok: true });
    return { ok: true };
  };

  // ---- Authorization-guarded user management (admin) ----
  const guard = () => canRole(userRef.current?.role, "users:manage");
  const adminsLeft = (list) => list.filter((u) => u.role === "admin" && u.active).length;

  const createUser = async (f) => {
    if (!guard()) return { ok: false, error: "You don't have permission to do this." };
    const error = await validateNew(f);
    if (error) return { ok: false, error };
    const u = await makeUser({ ...f, name: f.name.trim(), email: (f.email || "").trim(), mustChange: true });
    commit([...usersRef.current, u]);
    log("user.create", `${u.username} (${u.role})`);
    return { ok: true };
  };

  const updateUser = (id, patch) => {
    if (!guard()) return { ok: false, error: "You don't have permission to do this." };
    const next = usersRef.current.map((u) => (u.id === id ? { ...u, ...patch } : u));
    if (adminsLeft(next) < 1) return { ok: false, error: "At least one active admin is required." };
    commit(next);
    const t = next.find((u) => u.id === id);
    log("user.update", `${t.username}: ${Object.keys(patch).map((k) => `${k}=${patch[k]}`).join(", ")}`);
    return { ok: true };
  };

  const resetPassword = async (id, password, mustChange = true) => {
    if (!guard()) return { ok: false, error: "You don't have permission to do this." };
    const issue = passwordIssue(password);
    if (issue) return { ok: false, error: issue };
    const salt = newSalt();
    const hash = await hashPassword(password, salt);
    commit(usersRef.current.map((u) => (u.id === id ? { ...u, salt, hash, mustChange, failed: 0, lockedUntil: 0 } : u)));
    log("user.password_reset", usersRef.current.find((u) => u.id === id)?.username || id);
    return { ok: true };
  };

  const deleteUser = (id) => {
    if (!guard()) return { ok: false, error: "You don't have permission to do this." };
    if (id === userRef.current.id) return { ok: false, error: "You can't delete your own account." };
    const target = usersRef.current.find((u) => u.id === id);
    const next = usersRef.current.filter((u) => u.id !== id);
    if (adminsLeft(next) < 1) return { ok: false, error: "At least one active admin is required." };
    commit(next);
    dropData(id);
    log("user.delete", `${target?.username} and their data`);
    return { ok: true };
  };

  // ---- Self-service ----
  const updateProfile = ({ name, email }) => {
    const u = userRef.current;
    if (!name.trim()) return { ok: false, error: "Enter a display name." };
    commit(usersRef.current.map((x) => (x.id === u.id ? { ...x, name: name.trim(), email: email.trim() } : x)));
    log("profile.update", "Name or email changed");
    return { ok: true };
  };

  const changePassword = async (oldPw, newPw) => {
    const u = userRef.current;
    if ((await hashPassword(oldPw, u.salt)) !== u.hash) return { ok: false, error: "Current password is incorrect." };
    const issue = passwordIssue(newPw);
    if (issue) return { ok: false, error: issue };
    if (newPw === oldPw) return { ok: false, error: "Choose a different password." };
    const salt = newSalt();
    const hash = await hashPassword(newPw, salt);
    commit(usersRef.current.map((x) => (x.id === u.id ? { ...x, salt, hash, mustChange: false } : x)));
    log("password.change", "Own password changed");
    return { ok: true };
  };

  const value = {
    ready, user, users, notice, clearNotice: () => setNotice(""),
    login, loginGoogle, linkGoogle, unlinkGoogle, loginBiometric, enableFingerprint, disableFingerprint, bioEnabled: (id) => bioEnabledFor(id), bioAny: bioAnyEnrolled, register, logout, log, createUser, updateUser, resetPassword, deleteUser, updateProfile, changePassword,
    can: (perm) => canRole(user?.role, perm),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
