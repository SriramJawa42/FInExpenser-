import { Cloud, CloudOff, RefreshCw } from "lucide-react";
import { driveConnect } from "../sync/driveShare";
import { requestSync, useSyncStatus } from "../sync/status";

const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 10 ? "just now" : s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); };

// Shows whether this phone is up to date with the group, and lets you retry or reconnect.
export default function SyncBar({ g }) {
  const st = useSyncStatus();
  const pending = (g.outbox || []).length;
  const bad = st.state === "error", off = st.state === "offline";
  const reconnect = async () => { try { await driveConnect(); } catch { /* shown by status on retry */ } requestSync(); };
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className={`flex items-center gap-1.5 font-semibold ${bad ? "text-danger" : off ? "text-warn" : "text-ok"}`}>
          {off || bad ? <CloudOff size={15} /> : <Cloud size={15} />}
          {st.state === "syncing" ? "Syncing…" : bad ? "Sync problem" : off ? "Offline" : st.at ? `Up to date · ${ago(st.at)}` : "Shared with Google"}
        </span>
        <button className="ghost !py-1" onClick={requestSync} disabled={st.state === "syncing"}><RefreshCw size={13} className={st.state === "syncing" ? "animate-spin" : ""} /> Sync now</button>
      </div>
      {pending > 0 && <p className="text-xs text-warn">{pending} change{pending > 1 ? "s" : ""} waiting to send{off ? ". They will go as soon as you are online." : "."}</p>}
      {bad && <p role="alert" className="text-xs text-danger">{st.error}{st.action === "connect" && <> <button className="font-bold underline" onClick={reconnect}>Connect Google</button></>}</p>}
    </div>
  );
}
