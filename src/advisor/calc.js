import { newRegime, oldRegime } from "./taxEstimate.js";
import { math } from "./math.js";
// On-device calculator for the advisor. Understands plain sentences ("EMI for 5 lakh at 9% for 3 years",
// "SIP 5000 monthly 12% 10 years", "18% GST on 5000", "split 2400 among 3", "12*4+300") and returns a result card.
// Pure maths, no network. Numbers like 5 lakh, 2 crore and 50k are understood.

const MULT = { k: 1e3, thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7, cr: 1e7, million: 1e6, mn: 1e6, billion: 1e9, bn: 1e9 };
const MULT_RE = "k|thousand|lakhs?|lacs?|crores?|cr|million|mn|billion|bn";
const NUM_RE = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(${MULT_RE})?\\b`, "gi");
const num = (s, m) => parseFloat(String(s).replace(/,/g, "")) * (m ? MULT[m.toLowerCase()] : 1);
const r2 = (n) => Math.round(n * 100) / 100;
const plain = (n) => Number(n.toFixed(6)).toLocaleString("en-IN", { maximumFractionDigits: 6 });

// Pulls the rate, tenure and plain amounts out of a sentence.
function grab(q) {
  let t = ` ${q.replace(/[₹$€£]|\brs\.?\b|\binr\b|\brupees?\b/gi, " ")} `;
  const out = { rate: null, years: null, months: null, amounts: [], counts: [] };
  t = t.replace(/(-?\d+(?:\.\d+)?)\s*(?:%|percent|per\s*cent|pa\b|p\.a\.?)/i, (_, n) => { out.rate = parseFloat(n); return " "; });
  t = t.replace(/(\d+(?:\.\d+)?)\s*[- ]?\s*(?:years?|yrs?|yr|y)\b/i, (_, n) => { out.years = parseFloat(n); return " "; });
  t = t.replace(/(\d+(?:\.\d+)?)\s*[- ]?\s*(?:months?|mos?|mths?)\b/i, (_, n) => { out.months = parseFloat(n); return " "; });
  for (const m of t.matchAll(NUM_RE)) out.amounts.push(num(m[1], m[2]));
  return out;
}
const tenureMonths = (g) => (g.years != null ? g.years * 12 : g.months != null ? g.months : null) ;

const card = (title, rows, note) => ({ title, rows, note: note || "" });

function emi(P, annual, n, fmt) {
  const r = annual / 1200;
  const e = r === 0 ? P / n : (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
  const total = e * n;
  return card("Loan EMI", [["Monthly EMI", fmt(e)], ["Total interest", fmt(total - P)], ["Total payment", fmt(total)], ["Loan", `${fmt(P)} at ${annual}% for ${n % 12 === 0 ? `${n / 12} yr` : `${n} mo`}`]], "Tip: paying even one extra EMI a year can cut the tenure noticeably.");
}
function sip(P, annual, years, fmt) {
  const i = annual / 1200, n = years * 12;
  const fv = i === 0 ? P * n : P * ((Math.pow(1 + i, n) - 1) / i) * (1 + i);
  const inv = P * n;
  return card("SIP growth", [["You invest", fmt(inv)], ["Estimated gains", fmt(fv - inv)], ["Value after " + years + " yr", fmt(fv)], ["Assumed return", `${annual}% a year`]], "Returns are an assumption, not a promise. Market investments can lose value.");
}
function lump(P, annual, years, per, fmt, label) {
  const fv = P * Math.pow(1 + annual / 100 / per, per * years);
  return card(label, [["Invested", fmt(P)], ["Interest earned", fmt(fv - P)], ["Maturity value", fmt(fv)], ["Rate", `${annual}% for ${years} yr, compounded ${per === 4 ? "quarterly" : "yearly"}`]]);
}
function goal(G, months, annual, fmt) {
  if (!annual) return card("Savings goal", [["Goal", fmt(G)], ["Time", `${months} months`], ["Save every month", fmt(G / months)], ["Save every week", fmt(G / (months * 4.345))]]);
  const i = annual / 1200, p = (G * i) / ((Math.pow(1 + i, months) - 1) * (1 + i));
  return card("Savings goal", [["Goal", fmt(G)], ["Time", `${months} months at ${annual}%`], ["Invest every month", fmt(p)], ["You put in", fmt(p * months)], ["Growth does the rest", fmt(G - p * months)]]);
}

// ---------- main entry ----------
export function calculate(question, fmt, ans) {
  const q = String(question || "").trim();
  const low = q.toLowerCase();
  const step = low.match(/(?:step[ -]?up|increase(?: each year)?(?: by)?)\s*(\d+(?:\.\d+)?)\s*%/);
  const extra = low.match(/(?:extra(?: payment)?|prepay)\s+(?:₹|rs\.?\s*)?([\d,]+(?:\.\d+)?)\s*(k|lakhs?|crores?)?/);
  const cleanLow = low.replace(step?.[0] || /$^/, " ").replace(extra?.[0] || /$^/, " ");
  const g = grab(cleanLow.replace(/50\s*[\/\-:]\s*30\s*[\/\-:]\s*20/, " "));
  const [A, B] = [g.amounts[0], g.amounts[1]];
  const months = tenureMonths(g);
  if ((g.rate != null && (g.rate <= -100 || g.rate > 1000) || months != null && (months <= 0 || months > 1200) || g.amounts.some(n=>!Number.isFinite(n)||n>1e15)) && /\b(emi|loan|mortgage|sip|deposit|fd|rd|interest|inflation|cagr|goal)\b/.test(low)) return card("Calculation", [["Result","Use a valid amount, a rate above -100% up to 1000%, and a positive tenure of at most 100 years."]]);
  if (/\b(emi|loan|mortgage|fd|rd|deposit)\b/.test(low) && g.rate < 0) return card("Calculation",[["Result","Enter a non-negative interest rate."]]);

  // Match the existing tax page's labelled-year estimate; never imply current-law verification.
  if (/\bincome tax\b/.test(low) && /\b(annual|yearly|per year|salary|gross income)\b/.test(low) && !/\b(monthly|per month|a month)\b/.test(low)) {
    // Capture the annual amount rather than numbers in FY / AY labels or section names.
    const cleanTax=low.replace(/\b(?:fy|ay)\s*\d{4}[-–]\d{2,4}/g," ").replace(/\b(?:80c|80d)\b/g," ");
    const gross=grab(cleanTax).amounts[0];
    if(gross>0 && gross<=5e6){
      const salaried=/\bsalary|salaried\b/.test(low);
      const ded=low.match(/deductions?\s+(?:of\s+)?(?:₹|rs\.?\s*)?([\d,]+(?:\.\d+)?)\s*(lakhs?|k|crores?)?/);
      const deductions=ded?num(ded[1],ded[2]):0, nw=newRegime(gross,salaried), od=oldRegime(gross,deductions,salaried);
      const inr=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(n);
      return card("Income tax estimate · FY 2025-26", [["Annual gross",inr(gross)],["New regime estimate",inr(nw.total)],["Old regime estimate",inr(od.total)],["Old regime deductions assumed",inr(deductions)]],`Uses SpendSense's AY 2026-27 formula for a resident individual under 60 with ordinary income; ${salaried?"salary standard deduction applied":"no salary standard deduction assumed"}. Surcharge and special-rate income excluded. Verify current applicable rules before filing.`);
    }
  }
  // split a bill
  let m = low.match(/(?:split|divide|share)\s+(?:a\s+|the\s+)?(?:bill\s+(?:of\s+)?)?(?:₹|rs\.?\s*)?([\d,.]+\s*(?:k|lakh|lakhs|crore)?)\s*(?:among|between|by|with|ways|amongst)?\s*(\d+)\s*(?:people|persons|friends|ways|members)?/i);
  if (m && (/\b(among|between|by|with|ways|amongst|people|persons|friends|members)\b/.test(low))) {
    const total = num(m[1].replace(/[a-z\s]+$/i, ""), (m[1].match(MULT_RE) || [])[0]), n = parseInt(m[2], 10);
    if (total > 0 && n > 0) return card("Split equally", [["Total", fmt(total)], ["People", String(n)], ["Each pays", fmt(total / n)]]);
  }
  // 50/30/20
  if (/50\s*[/\-:]\s*30\s*[/\-:]\s*20|needs.*wants.*savings/.test(low) && A) return card("50/30/20 plan", [["Needs (50%)", fmt(A * 0.5)], ["Wants (30%)", fmt(A * 0.3)], ["Savings & debt (20%)", fmt(A * 0.2)]], "A starting point. Adjust it to your life.");
  // GST / tax on an amount
  if (/\b(gst|vat|sales tax)\b/.test(low) && g.rate != null && A) {
    const r = g.rate / 100;
    if (/\b(remove|exclud\w*|without|before|inclusive|included|including)\b/.test(low) && !/\b(add|plus|with)\b/.test(low)) { const base = A / (1 + r); return card("Price without tax", [["Price with tax", fmt(A)], ["Tax portion", fmt(A - base)], ["Price before tax", fmt(base)]]); }
    return card("Price with tax", [["Price", fmt(A)], [`Tax ${g.rate}%`, fmt(A * r)], ["Total to pay", fmt(A * (1 + r))]]);
  }
  // discount
  if (/\b(discount|off|sale)\b/.test(low) && g.rate != null && g.rate >= 0 && g.rate <= 100 && A) return card("After discount", [["Original price", fmt(A)], [`Discount ${g.rate}%`, fmt(A * g.rate / 100)], ["You pay", fmt(A * (1 - g.rate / 100))]]);
  // percentages
  m = low.match(/(\d+(?:\.\d+)?)\s*(?:%|percent|per\s*cent)\s*of\s*(?:₹|rs\.?\s*)?([\d,]+(?:\.\d+)?)\s*(k|lakhs?|lacs?|crores?|cr)?/);
  if (m) { const a = parseFloat(m[1]), b = num(m[2], m[3]); return card("Percentage", [[`${a}% of ${plain(b)}`, plain(b * a / 100)]]); }
  m = low.match(/(?:what\s*(?:percent|%)|what\s*percentage)\s*(?:is|of)?\s*([\d,.]+)\s*(?:of|in|out of)\s*([\d,.]+)/) || low.match(/([\d,.]+)\s*(?:is|as)\s*what\s*(?:percent|%|percentage)\s*of\s*([\d,.]+)/);
  if (m) { const a = num(m[1]), b = num(m[2]); if (b) return card("Percentage", [[`${plain(a)} is`, `${plain(a / b * 100)}% of ${plain(b)}`]]); }
  m = low.match(/(increase|decrease|reduce|raise|cut)\s*([\d,.]+)\s*(k|lakhs?|crores?)?\s*by\s*(\d+(?:\.\d+)?)\s*(?:%|percent)/);
  if (m) { const base = num(m[2], m[3]), p = parseFloat(m[4]), up = /increase|raise/.test(m[1]); return card(up ? "After increase" : "After decrease", [["Start", plain(base)], [`${up ? "+" : "−"}${p}%`, plain(base * p / 100)], ["Result", plain(up ? base * (1 + p / 100) : base * (1 - p / 100))]]); }

  const be=low.match(/break[- ]?even.*?fixed(?: costs?)?\s*(?:of|=|:)?\s*([\d,.]+)\s*(k|lakhs?|crores?)?.*?(?:variable costs?|variable)\s*(?:of|=|:)?\s*([\d,.]+).*?(?:price|selling)\s*(?:of|=|:)?\s*([\d,.]+)/);
  if(be){const fixed=num(be[1],be[2]),variable=num(be[3]),price=num(be[4]);return card("Break-even",[["Contribution per unit",fmt(price-variable)],["Break-even units",price>variable?plain(Math.ceil(fixed/(price-variable))):"No finite break-even"]]);}
  const fx=low.match(/(?:convert\s+)?([\d,.]+)\s*([a-z]{3})\s+(?:to|in)\s+([a-z]{3})\s+(?:at|rate)\s+([\d.]+)/);
  if(fx){const amount=num(fx[1]),rate=Number(fx[4]);if(rate>0)return card("Currency conversion",[[`${plain(amount)} ${fx[2].toUpperCase()}`,`${plain(amount*rate)} ${fx[3].toUpperCase()}`]],"Uses the supplied target units per source unit; no live rate or fees.");}
  // Extra finance tools. Explicit assumptions, no live market quotations.
  if (/\b(cagr|annualized return|annualised return)\b/.test(low) && A > 0 && B >= 0 && months > 0)
    return card("CAGR", [["Starting value", fmt(A)], ["Ending value", fmt(B)], ["Years", plain(months/12)], ["Annualized return", plain(((B/A)**(12/months)-1)*100)+"%"]]);
  if (/\b(roi|return on investment)\b/.test(low) && A > 0 && B >= 0)
    return card("Return on investment", [["Initial cost",fmt(A)],["Final value",fmt(B)],["Gain / loss",fmt(B-A)],["ROI",plain((B-A)/A*100)+"%"]], "Assumes initial cost followed by final value, before fees and tax.");
  if (/\b(inflation|purchasing power)\b/.test(low) && A > 0 && months > 0 && g.rate != null)
    return card("Inflation estimate", [["Today's amount", fmt(A)], ["Equivalent future cost",fmt(A*(1+g.rate/100)**(months/12))],["Future amount in today's money",fmt(A/(1+g.rate/100)**(months/12))]],"Assumes constant annual inflation.");
  if (/\b(profit|loss|margin|markup)\b/.test(low) && A > 0 && B >= 0 && /\b(cost|bought|buy|purchase)\b.*\b(sell|selling|sold|revenue)\b/.test(low))
    return card("Profit and margin", [["Cost",fmt(A)],["Revenue",fmt(B)],["Profit / loss",fmt(B-A)],["Margin",B?plain((B-A)/B*100)+"%":"Undefined"],["Markup",plain((B-A)/A*100)+"%"]]);
  if (/\b(?:rd|recurring deposit)\b/.test(low) && A > 0 && months > 0 && months <= 1200) {
    const rate = g.rate ?? 7, n = Math.round(months), invested = A*n;
    let fv = 0; for(let k=1;k<=n;k++)fv += A*(1+rate/400)**(4*(n-k+1)/12);
    return withAssumption(card("Recurring deposit", [["Total deposited",fmt(invested)],["Interest earned",fmt(fv-invested)],["Maturity value",fmt(fv)],["Annual rate",rate+"%"]],"Maturity is an estimate."),g.rate==null);
  }
  if (/\b(emi|loan|mortgage)\b/.test(low) && A > 0 && g.rate != null && months > 0 && months <= 1200 && extra) {
    const n=Math.max(1,Math.round(months)), r=g.rate/1200, em=r===0?A/n:A*r*(1+r)**n/((1+r)**n-1), add=num(extra[1],extra[2]);
    let bal=A, ix=0, paid=0; while(bal>0.005&&paid<1200){const interest=bal*r;ix+=interest;bal-=Math.min(bal,em+add-interest);paid++;}
    return card("Loan prepayment estimate", [["Monthly EMI",fmt(em)],["Extra per month",fmt(add)],["New tenure",paid+" months"],["Interest saved",fmt(Math.max(0,em*n-A-ix))],["Total payable",fmt(A+ix)]],"Assumes fixed interest and no prepayment penalties.");
  }
  // loans
  if (/\b(emi|loan|mortgage)\b/.test(low) && A > 0 && g.rate != null && months > 0 && months <= 1200) return emi(A, g.rate, Math.max(1,Math.round(months)), fmt);
  // goal: how much to save/invest each month to reach X
  if (/\b(save|saving|reach|target|goal|need|build|accumulate|get|have|make)\b/.test(low) && A && months && /\b(in|within|by|over|for)\b/.test(low) && !/\b(sip|emi|loan)\b.*\b(grow|worth)\b/.test(low) && /\b(reach|target|goal|need|to (?:get|have|make|build|save)|save|saving)\b/.test(low) && !/\bmonthly\b.*\b(sip)\b/.test(low)) {
    return goal(A, Math.max(1, Math.round(months)), g.rate || 0, fmt);
  }
  // SIP with annual step-up
  if (/\bsip\b/.test(low) && A > 0 && months > 0 && months <= 1200 && step) {
    const rate=g.rate??12, n=Math.round(months);let bal=0,inv=0,deposit=A;
    for(let m=0;m<n;m++){if(m&&m%12===0)deposit*=1+Number(step[1])/100;inv+=deposit;bal=(bal+deposit)*(1+rate/1200);}
    if(!Number.isFinite(bal))return card("SIP estimate",[["Result","Amount outside supported range."]]);
    return withAssumption(card("Step-up SIP",[["Total invested",fmt(inv)],["Estimated gains",fmt(bal-inv)],["Estimated value",fmt(bal)],["Annual step-up",step[1]+"%"],["Assumed return",rate+"%"]],"Returns are hypothetical."),g.rate==null);
  }
  // SIP
  if (/\b(sip|systematic|monthly invest\w*|invest\w*\s+(?:monthly|every month|per month|a month|each month))\b/.test(low) && A && (g.years || g.months)) {
    return withAssumption(sip(A, g.rate ?? 12, g.years ?? g.months / 12, fmt), g.rate == null);
  }
  // simple interest
  if (/\bsimple interest\b/.test(low) && A && g.rate != null && (g.years || g.months)) {
    const y = g.years ?? g.months / 12, si = A * g.rate * y / 100;
    return card("Simple interest", [["Principal", fmt(A)], ["Interest", fmt(si)], ["Total", fmt(A + si)]]);
  }
  // compound / FD / lump sum
  if (/\b(fd|fixed deposit|compound\w*|lump\s?sum|maturity|invest\w*|deposit|grow)\b/.test(low) && A && (g.years || g.months)) {
    const y = g.years ?? g.months / 12, fd = /\b(fd|fixed deposit|deposit)\b/.test(low);
    return withAssumption(lump(A, g.rate ?? (fd ? 7 : 12), y, fd ? 4 : 1, fmt, fd ? "Fixed deposit" : "Lump-sum growth"), g.rate == null);
  }
  const ar = math(q, ans);
  if (ar) return ar;
  return null;
}
function withAssumption(c, assumed) { return assumed ? { ...c, note: `No rate given, so I assumed one. Say a rate, like "at 10%". ${c.note || ""}`.trim() } : c; }

// Plain text of a card, for speaking and for the guardrail check.
export const cardText = (c) => `${c.title}. ${c.rows.map(([a, b]) => `${a}: ${b}`).join(". ")}.${c.note ? " " + c.note : ""}`;
