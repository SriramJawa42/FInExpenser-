import { ExternalLink } from "lucide-react";
import { TOOLS } from "../components/Layout";

const GUIDES = [
  ["Build an emergency fund", "Aim for three to six months of essential expenses in an easily accessible account before taking on market risk."],
  ["Use the 50/30/20 rule as a start", "Roughly 50% of income on needs, 30% on wants and 20% on savings and debt repayment. Adjust to your situation."],
  ["Pay down expensive debt first", "Clear credit card and personal loan balances before investing for modest returns. Avalanche (highest rate first) saves the most interest."],
  ["Invest regularly, for the long term", "A monthly SIP spreads your entry price over time. Match the investment to the goal's time horizon and diversify."],
  ["Compare both tax regimes every year", "The new regime is the default. The old regime can win if you have large deductions such as home loan interest, HRA and 80C."],
  ["Insure before you invest", "Adequate term life and health cover protect your savings from a single large event."],
];
const LINKS = [
  ["Income Tax Department", "https://www.incometax.gov.in"],
  ["GST Portal", "https://www.gst.gov.in"],
  ["Reserve Bank of India", "https://www.rbi.org.in"],
  ["SEBI Investor Website", "https://investor.sebi.gov.in"],
  ["AMFI (Mutual Funds)", "https://www.amfiindia.com"],
];

export default function Hub() {
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4"><div className="eyebrow">Hub</div><h2 className="text-2xl font-extrabold">Financial Hub</h2><p className="text-sm text-dim">All tools, guides and resources in one place. General education, not financial advice.</p></div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TOOLS.filter((t) => t[0] !== "hub").map(([key, title, sub, Icon, color]) => (
          <a key={key} href={`#${key}`} className="rounded-2xl border border-line bg-panel p-4 hover:bg-panel2"><Icon size={22} className={color} /><div className="mt-2 font-bold">{title}</div><div className="text-xs text-dim">{sub}</div></a>
        ))}
      </div>
      <h3 className="mb-2 font-bold">Money guides</h3>
      <div className="mb-4 grid gap-3 md:grid-cols-2">{GUIDES.map(([t, d]) => <div key={t} className="rounded-2xl border border-line bg-panel p-4"><div className="font-semibold">{t}</div><p className="mt-1 text-sm text-dim">{d}</p></div>)}</div>
      <h3 className="mb-2 font-bold">Official resources</h3>
      <div className="flex flex-wrap gap-2">{LINKS.map(([t, u]) => <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="ghost">{t} <ExternalLink size={13} /></a>)}</div>
    </div>
  );
}
