import { useEffect, useState } from "react";
import { BarChart3, Compass, FileText, Landmark, LayoutGrid, ListTodo, Menu, Moon, PiggyBank, Plus, ScanLine, Settings, Sun, TrendingUp, Users } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { useData } from "../useData";
import { applyRecurring } from "../utils";
import AddModal from "./AddModal";
import Modal from "./Modal";

export const TOOLS = [
  ["scan", "Scan Receipts", "Read amount, date & category from an image", ScanLine, "text-rose-400"],
  ["tasks", "To-Do & Reminders", "Custom lists, grocery & financial tasks", ListTodo, "text-teal-400"],
  ["split", "Split Bills & Groups", "Shared expenses & settlement manager", Users, "text-indigo-400"],
  ["tax", "Income Tax & GST", "AY 2026-27 slabs & GST calculator", FileText, "text-emerald-400"],
  ["sip", "SIP & Mutual Funds", "Systematic investment & compounding growth", TrendingUp, "text-sky-400"],
  ["loan", "Loan & EMI", "Home, car & personal loan amortization", Landmark, "text-amber-400"],
  ["savings", "Savings, FD & RD", "Fixed & recurring deposit interest growth", PiggyBank, "text-rose-400"],
  ["hub", "Financial Hub", "All tools, guides & financial resources", Compass, "text-purple-400"],
];

export default function Layout({ page, children }) {
  const { user } = useAuth();
  const { update } = useData();
  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem("finexpenser:theme") || "dark");

  useEffect(() => { update((d) => applyRecurring(d)); }, [update]);
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0f172a" : "#f1f5f9");
    try { localStorage.setItem("finexpenser:theme", theme); } catch { /* ignore */ }
  }, [theme]);

  const nav = [["dashboard", "Dashboard", LayoutGrid], ["insights", "Insights", BarChart3], ["scan", "Scan", ScanLine], ["settings", "Settings", Settings]];
  const toolPage = TOOLS.some((t) => t[0] === page && t[0] !== "scan");
  const tab = (key, label, Icon) => (
    <a key={key} href={`#${key}`} aria-current={page === key ? "page" : undefined} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${page === key ? "text-accent" : "text-dim"}`}><Icon size={21} />{label}</a>
  );

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only z-50 rounded-lg bg-accent px-3 py-2 font-semibold text-app focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      <header className="no-print sticky top-0 z-40 border-b border-line/70 bg-app/80 backdrop-blur-xl" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
          <a href="#dashboard" className="flex items-center gap-2.5" aria-label="FinExpenser home">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 text-app shadow-lg shadow-teal-500/20"><TrendingUp size={19} strokeWidth={2.6} /></span>
            <span className="text-lg font-extrabold tracking-tight">Fin<span className="text-accent">Expenser</span></span>
          </a>
          <nav aria-label="Main" className="hidden items-center gap-1 rounded-full border border-line bg-panel/70 p-1 md:flex">
            {nav.map(([key, label, Icon]) => (
              <a key={key} href={`#${key}`} aria-current={page === key ? "page" : undefined}
                className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold transition ${page === key ? "bg-accent text-app shadow" : "text-dim hover:bg-panel2 hover:text-main"}`}><Icon size={15} /> {label}</a>
            ))}
            <button className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold transition ${toolPage ? "bg-accent/20 text-accent" : "text-dim hover:bg-panel2 hover:text-main"}`} aria-label="Quick tools" onClick={() => setMore(true)}><LayoutGrid size={15} /> Tools</button>
          </nav>
          <div className="flex items-center gap-2 text-sm">
            <button className="btn hidden items-center gap-1.5 md:inline-flex" onClick={() => setAdding(true)}><Plus size={16} /> Add</button>
            <span className="hidden text-dim lg:inline">Hi, <b className="text-main">{user.name}</b></span>
            <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-accent/40 to-accent/10 font-bold text-accent ring-1 ring-accent/30" aria-hidden="true">{user.name[0]?.toUpperCase()}</span>
            <button className="rounded-xl p-2 text-dim hover:bg-panel2 hover:text-main" aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}</button>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-6xl px-4 pb-32 pt-6 md:pb-16"><div key={page} className="page-enter">{children}</div></main>

      <nav aria-label="Mobile" className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-panel/95 backdrop-blur-xl md:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="mx-auto grid max-w-md grid-cols-5 items-center">
          {tab("dashboard", "Home", LayoutGrid)}
          {tab("insights", "Insights", BarChart3)}
          <button onClick={() => setAdding(true)} aria-label="Add transaction" className="mx-auto -mt-6 grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 text-app shadow-xl shadow-teal-500/30 ring-4 ring-app"><Plus size={28} strokeWidth={2.8} /></button>
          {tab("scan", "Scan", ScanLine)}
          <button className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${toolPage || page === "settings" ? "text-accent" : "text-dim"}`} onClick={() => setMore(true)}><Menu size={21} />More</button>
        </div>
      </nav>

      {adding && <AddModal onClose={() => setAdding(false)} />}
      {more && (
        <Modal title="More" onClose={() => setMore(false)}>
          <a href="#settings" onClick={() => setMore(false)} className="flex items-center gap-3 rounded-xl p-2.5 transition hover:bg-panel2">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-panel2"><Settings size={19} className="text-dim" /></span>
            <span><span className="block text-sm font-semibold">Settings</span><span className="block text-xs text-dim">Budget, currency, categories, backup</span></span>
          </a>
          {TOOLS.map(([key, title, sub, Icon, color]) => (
            <a key={key} href={`#${key}`} onClick={() => setMore(false)} className="flex items-center gap-3 rounded-xl p-2.5 transition hover:bg-panel2">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-panel2"><Icon size={19} className={color} /></span>
              <span><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-dim">{sub}</span></span>
            </a>
          ))}
        </Modal>
      )}
    </div>
  );
}
