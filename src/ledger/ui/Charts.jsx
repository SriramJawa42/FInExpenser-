import { useState } from "react";
import { COLORS } from "../../components/Donut";

const nice = (max) => { if (max <= 0) return 1; const p = 10 ** Math.floor(Math.log10(max)), f = max / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
export const color = (i) => COLORS[i % COLORS.length];

// Line or bar chart with several series. `values` are in minor units; `fmt` formats them for the axis and tooltip.
export function SeriesChart({ labels, series, kind = "bar", fmt, label, plain }) {
  const [hover, setHover] = useState(null);
  const W = 640, H = 250, L = 52, R = 10, T = 12, Bm = 30;
  const max = nice(Math.max(1, ...series.flatMap((s) => s.values)));
  const n = Math.max(1, labels.length), cw = (W - L - R) / n;
  const y = (v) => T + (H - T - Bm) * (1 - v / max), xc = (i) => L + cw * (i + 0.5);
  const every = Math.ceil(n / 8);
  const bw = Math.min(28, (cw * 0.8) / series.length);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}><line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} stroke="rgb(var(--line))" strokeWidth="1" /><text x={L - 6} y={y(max * f) + 4} textAnchor="end" className="fill-dim text-[10px]">{fmt(max * f, true)}</text></g>
        ))}
        {labels.map((l, i) => (i % every === 0 ? <text key={l} x={xc(i)} y={H - 10} textAnchor="middle" className="fill-dim text-[10px]">{plain || l.length <= 7 ? l : l.slice(5)}</text> : null))}
        {kind === "bar" && series.map((s, si) => s.values.map((v, i) => (
          <rect key={`${si}-${i}`} x={xc(i) - (bw * series.length) / 2 + si * bw} y={y(v)} width={Math.max(2, bw - 2)} height={Math.max(0, H - Bm - y(v))} rx="3" fill={s.color} opacity={hover == null || hover === i ? 1 : 0.4} />
        )))}
        {kind === "line" && series.map((s) => (
          <g key={s.name}>
            <polyline fill="none" stroke={s.color} strokeWidth={s.thick ? 3 : 2} points={s.values.map((v, i) => `${xc(i)},${y(v)}`).join(" ")} />
            {s.values.map((v, i) => <circle key={i} cx={xc(i)} cy={y(v)} r={hover === i ? 4.5 : 2.5} fill={s.color} />)}
          </g>
        ))}
        {labels.map((l, i) => <rect key={`h${i}`} x={L + cw * i} y={T} width={cw} height={H - T - Bm} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />)}
      </svg>
      <div className="min-h-[2.5rem] text-xs text-dim" aria-live="polite">
        {hover != null && labels[hover] != null ? <span><b className="text-main">{labels[hover]}</b>{series.map((s) => <span key={s.name} className="ml-3 whitespace-nowrap"><i className="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={{ background: s.color }} />{s.name} {fmt(s.values[hover])}</span>)}</span> : "Tap or hover a point for the amounts."}
      </div>
    </div>
  );
}

export function Legend({ items }) {
  return <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">{items.map((it) => <span key={it.name} className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: it.color }} />{it.name}</span>)}</div>;
}
