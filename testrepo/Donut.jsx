export const COLORS = ["#2dd4bf", "#60a5fa", "#fbbf24", "#f87171", "#a78bfa", "#f472b6", "#34d399", "#fb923c", "#38bdf8", "#c084fc", "#facc15", "#4ade80"];

export default function Donut({ data, selected, onSelect, center }) {
  const total = data.reduce((s, d) => s + d[1], 0);
  const R = 70, C = 2 * Math.PI * R;
  let off = 0;
  return (
    <svg viewBox="0 0 200 200" className="mx-auto w-56" role="img" aria-label="Spending breakdown by category">
      <g transform="rotate(-90 100 100)">
        {data.map(([l, v], i) => {
          const len = (v / total) * C;
          const el = (
            <circle key={l} cx="100" cy="100" r={R} fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth={selected === l ? 34 : 26}
              strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} opacity={selected && selected !== l ? 0.35 : 1}
              style={{ cursor: "pointer", transition: "all .15s" }} onClick={() => onSelect?.(selected === l ? null : l)}>
              <title>{l}</title>
            </circle>
          );
          off += len;
          return el;
        })}
      </g>
      {center && <text x="100" y="106" textAnchor="middle" className="fill-main text-[15px] font-bold">{center}</text>}
    </svg>
  );
}
