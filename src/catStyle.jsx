import { Banknote, Briefcase, Building2, Clapperboard, Coins, Fuel, Gift, GraduationCap, HeartPulse, Landmark, Lightbulb, Plane, Repeat, Shapes, ShieldCheck, ShoppingBag, ShoppingBasket, Tag, TrendingUp, Utensils } from "lucide-react";

const MAP = {
  Food: [Utensils, "#f87171"], Grocery: [ShoppingBasket, "#60a5fa"], Fuel: [Fuel, "#fbbf24"], Travel: [Plane, "#2dd4bf"], Medical: [HeartPulse, "#34d399"],
  Education: [GraduationCap, "#a78bfa"], EMI: [Landmark, "#fb923c"], Entertainment: [Clapperboard, "#f472b6"], Insurance: [ShieldCheck, "#38bdf8"],
  Investment: [TrendingUp, "#4ade80"], Miscellaneous: [Shapes, "#94a3b8"], Rent: [Building2, "#c084fc"], Shopping: [ShoppingBag, "#fb7185"],
  Subscription: [Repeat, "#818cf8"], Utilities: [Lightbulb, "#facc15"], Salary: [Briefcase, "#34d399"], Freelance: [Coins, "#2dd4bf"], Gift: [Gift, "#f472b6"], Interest: [Banknote, "#fbbf24"],
};
const PALETTE = ["#60a5fa", "#34d399", "#fbbf24", "#f87171", "#a78bfa", "#f472b6", "#2dd4bf", "#fb923c"];

export function catStyle(name) {
  const m = MAP[name];
  if (m) return { Icon: m[0], color: m[1] };
  let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { Icon: Tag, color: PALETTE[h % PALETTE.length] };
}

export function CatIcon({ name, size = 18 }) {
  const { Icon, color } = catStyle(name);
  return <span className="grid shrink-0 place-items-center rounded-full" style={{ width: size * 2, height: size * 2, background: `${color}26`, color }} aria-hidden="true"><Icon size={size} /></span>;
}
