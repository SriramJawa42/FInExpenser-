import { createContext, useContext, useState } from "react";
import { useAuth } from "./auth/AuthContext";
import { getData, updateData } from "./dataStore";

const KEY = "finexpenser:options";
export const DEFAULTS = {
  expense: ["Education", "EMI", "Entertainment", "Food", "Fuel", "Grocery", "Insurance", "Investment", "Medical", "Miscellaneous", "Rent", "Shopping", "Subscription", "Travel", "Utilities"],
  income: ["Salary", "Freelance", "Gift", "Interest", "Other"],
  methods: ["UPI", "Card", "Cash", "Bank"],
};
export const KIND_LABEL = { expense: "category", income: "income category", methods: "payment method" };

const Ctx = createContext(null);
export const useOptions = () => useContext(Ctx);

export function OptionsProvider({ children }) {
  const { users, can, log } = useAuth();
  const [opts, setOpts] = useState(() => {
    try { const r = JSON.parse(localStorage.getItem(KEY)); return r && r.expense ? { ...DEFAULTS, ...r } : DEFAULTS; } catch { return DEFAULTS; }
  });
  const persist = (n) => { setOpts(n); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* ignore */ } };

  const field = (kind) => (kind === "methods" ? "method" : "category");
  const match = (kind, name) => (x) => x[field(kind)] === name && (kind === "methods" || x.type === (kind === "income" ? "income" : "expense"));
  const usage = (kind, name) => users.reduce((n, u) => { const d = getData(u.id); return n + d.tx.filter(match(kind, name)).length + d.rec.filter(match(kind, name)).length; }, 0);
  const rewrite = (kind, from, to) => users.forEach((u) => updateData(u.id, (d) => {
    const m = match(kind, from);
    const map = (x) => (m(x) ? { ...x, [field(kind)]: to } : x);
    return { ...d, tx: d.tx.map(map), rec: d.rec.map(map) };
  }));

  const deny = () => (can("options:manage") ? null : "Only an admin can change these options.");
  const clean = (kind, raw, except) => {
    const name = raw.trim();
    if (!name) return { error: "Enter a name." };
    if (name.length > 30) return { error: "Keep the name under 30 characters." };
    if (opts[kind].some((o) => o.toLowerCase() === name.toLowerCase() && o !== except)) return { error: `"${name}" already exists.` };
    return { name };
  };

  const addOption = (kind, raw) => {
    const d = deny(); if (d) return { ok: false, error: d };
    const c = clean(kind, raw); if (c.error) return { ok: false, error: c.error };
    persist({ ...opts, [kind]: [...opts[kind], c.name].sort((a, b) => a.localeCompare(b)) });
    log("option.add", `${KIND_LABEL[kind]}: ${c.name}`);
    return { ok: true };
  };
  const removeOption = (kind, name) => {
    const d = deny(); if (d) return { ok: false, error: d };
    if (!name) return { ok: false, error: "Select an option to remove." };
    if (opts[kind].length <= 1) return { ok: false, error: "At least one option must remain." };
    const n = usage(kind, name);
    if (n > 0) return { ok: false, error: `"${name}" is used by ${n} record${n > 1 ? "s" : ""}. Merge it into another option instead.` };
    persist({ ...opts, [kind]: opts[kind].filter((o) => o !== name) });
    log("option.remove", `${KIND_LABEL[kind]}: ${name}`);
    return { ok: true };
  };
  const renameOption = (kind, from, raw) => {
    const d = deny(); if (d) return { ok: false, error: d };
    const c = clean(kind, raw, from); if (c.error) return { ok: false, error: c.error };
    persist({ ...opts, [kind]: opts[kind].map((o) => (o === from ? c.name : o)).sort((a, b) => a.localeCompare(b)) });
    rewrite(kind, from, c.name);
    log("option.rename", `${KIND_LABEL[kind]}: ${from} to ${c.name}`);
    return { ok: true };
  };
  const mergeOption = (kind, from, to) => {
    const d = deny(); if (d) return { ok: false, error: d };
    if (!to || from === to) return { ok: false, error: "Choose a different option to merge into." };
    rewrite(kind, from, to);
    persist({ ...opts, [kind]: opts[kind].filter((o) => o !== from) });
    log("option.merge", `${KIND_LABEL[kind]}: ${from} into ${to}`);
    return { ok: true };
  };
  const isDefault = (kind, name) => DEFAULTS[kind].includes(name);

  return <Ctx.Provider value={{ opts, usage, addOption, removeOption, renameOption, mergeOption, isDefault }}>{children}</Ctx.Provider>;
}
