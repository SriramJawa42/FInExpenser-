// Answers questions about the person's own numbers ("how much did I spend on food this month?"). On-device, nothing is sent anywhere.
import { addDays, bucket, parseISO, startOfWeek, sumOf, today } from "../utils";

const ym = (d) => d.slice(0, 7);
function lastMonthKey() { const n = new Date(); const d = new Date(n.getFullYear(), n.getMonth() - 1, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; }

// The period named in the question: { label, test(date) }.
function period(low) {
  const t = today();
  let m;
  if (/\btoday\b/.test(low)) return { label: "today", test: (d) => d === t };
  if (/\byesterday\b/.test(low)) { const y = addDays(t, -1); return { label: "yesterday", test: (d) => d === y }; }
  if ((m = low.match(/\b(?:last|past)\s+(\d{1,3})\s+days?\b/))) { const from = addDays(t, -Number(m[1]) + 1); return { label: `the last ${m[1]} days`, test: (d) => d >= from && d <= t }; }
  if (/\blast week\b/.test(low)) { const s = addDays(startOfWeek(t), -7), e = addDays(s, 6); return { label: "last week", test: (d) => d >= s && d <= e }; }
  if (/\b(this week|week so far)\b/.test(low)) { const s = startOfWeek(t); return { label: "this week", test: (d) => d >= s && d <= t }; }
  if (/\blast month\b/.test(low)) { const k = lastMonthKey(); return { label: "last month", test: (d) => ym(d) === k }; }
  if (/\b(this year|year so far)\b/.test(low)) return { label: "this year", test: (d) => d.slice(0, 4) === t.slice(0, 4) };
  return { label: "this month", test: (d) => ym(d) === ym(t) };
}

export function askData(question, data, fmt) {
  const low = String(question || "").toLowerCase();
  if (/\b(how (?:can|should|do) i|tips|ideas|advice|recommend|should i|how to)\b/.test(low)) return null;
  // Empty records should produce a truthful zero for recognised questions.
  const per = period(low);
  const income = /\b(earn\w*|income|salary|received|credited)\b/.test(low) && !/\bspen[dt]\b/.test(low);
  const rows = data.tx.filter((x) => per.test(x.date));
  const exp = rows.filter((x) => x.type === "expense"), inc = rows.filter((x) => x.type === "income");
  const cats = [...new Set(data.tx.map((x) => x.category).filter(Boolean))];
  const cat = cats.find((c) => new RegExp(`\\b${c.toLowerCase().replace(/[^a-z0-9 ]/g, "")}s?\\b`).test(low));
  const asksSum = /\b(how much|total|what.{0,12}(spent|spend|expens)|did i (spend|pay|earn)|my (spending|expenses?|income))\b/.test(low);
  const money = (n) => fmt(n);

  // a named place or word ("on swiggy")
  const kw = (low.match(/\b(?:on|at|for|to)\s+([a-z][a-z0-9 &'-]{2,24}?)(?:\s+(?:this|last|today|yesterday|in|during|so far)\b|[?.!]*$)/) || [])[1];
  const byNote = !cat && kw ? exp.filter((x) => (x.note || "").toLowerCase().includes(kw.trim())) : [];

  if (/\b(biggest|largest|highest|top)\b.{0,12}\b(expense|spend|purchase|transaction|payment)s?\b/.test(low) && exp.length) {
    const top = [...exp].sort((a, b) => b.amount - a.amount)[0];
    return `Your biggest expense ${per.label} was ${money(top.amount)} on ${top.category}${top.note ? ` (${top.note})` : ""}, ${parseISO(top.date).toLocaleDateString("en-US", { day: "numeric", month: "short" })}.`;
  }
  if (/\b(top|biggest|largest|most|highest|main)\b.{0,14}\b(categor\w*|spending|spend)\b|\bwhere (?:is|does|did) (?:most|my money)|\bwhere.{0,10}money go/.test(low) && exp.length) {
    const b = bucket(exp, "category").slice(0, 3), tot = sumOf(exp);
    return `${per.label[0].toUpperCase() + per.label.slice(1)} you spent ${money(tot)}. Top categories: ${b.map(([n, a]) => `${n} ${money(a)} (${Math.round(a / tot * 100)}%)`).join(", ")}.`;
  }
  if (/\b(average|avg|per day|daily|a day)\b/.test(low) && /\b(spen[dt]|expens)/.test(low)) {
    const now=new Date(), t=today(), last=new Date(now.getFullYear(),now.getMonth(),0);
    let days=now.getDate();
    if(per.label==="today"||per.label==="yesterday")days=1;
    else if(per.label==="this week")days=Math.round((parseISO(t)-parseISO(startOfWeek(t)))/86400000)+1;
    else if(per.label==="last week")days=7;
    else if(per.label==="last month")days=last.getDate();
    else if(per.label==="this year")days=Math.round((Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())-Date.UTC(now.getFullYear(),0,1))/86400000)+1;
    else if(per.label.startsWith("the last"))days=Math.max(1,Number(per.label.match(/\d+/)?.[0])||1);
    const tot=sumOf(cat?exp.filter(x=>x.category===cat):exp);
    return `Average daily expense ${per.label}: ${money(tot/days)} (${money(tot)} over ${days} day(s)).`;
  }
  if (/\b(how many)\b.{0,20}\b(transactions?|expenses?|payments?|entries)\b/.test(low)) return `You have ${rows.length} transaction${rows.length === 1 ? "" : "s"} ${per.label}: ${exp.length} expense${exp.length === 1 ? "" : "s"} and ${inc.length} income.`;
  if (/\b(budget)\b.{0,16}\b(left|remaining|remain)\b|\b(left|remaining)\b.{0,14}\bbudget\b|\bhow much (?:can|could) i (?:still )?spend\b/.test(low)) {
    const b = Number(data.budget) || 0;
    if (!b) return "You haven't set a monthly budget yet. Set one on the Home screen and I can track what's left.";
    const spent = sumOf(data.tx.filter((x) => x.type === "expense" && ym(x.date) === ym(today())));
    const now = new Date(), left = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
    return b - spent >= 0 ? `You have ${money(b - spent)} left of your ${money(b)} budget, which is about ${money((b - spent) / left)} a day for the next ${left} days.` : `You're over your ${money(b)} budget by ${money(spent - b)} this month.`;
  }
  if (/\b(compare|vs|versus|than last month|more than|less than|difference)\b/.test(low) && /\b(last month|this month|month)\b/.test(low)) {
    const t = today(), k = lastMonthKey();
    const cur = sumOf(data.tx.filter((x) => x.type === "expense" && ym(x.date) === ym(t) && (!cat || x.category === cat)));
    const prev = sumOf(data.tx.filter((x) => x.type === "expense" && ym(x.date) === k && (!cat || x.category === cat)));
    if (!prev) return `You spent ${money(cur)}${cat ? ` on ${cat}` : ""} this month. There's nothing recorded for last month to compare.`;
    const d = cur - prev;
    return `${cat ? cat + ": " : ""}${money(cur)} this month vs ${money(prev)} last month. That's ${money(Math.abs(d))} ${d > 0 ? "more" : "less"} (${Math.abs(Math.round(d / prev * 100))}%).`;
  }
  if (/\b(saved|savings?|net|left over)\b/.test(low) && /\b(how much|did i|have i|my)\b/.test(low) && !/\b(how (?:can|do|should)|tips?|ideas?)\b/.test(low)) {
    const i = sumOf(inc), e = sumOf(exp);
    return i ? `${per.label[0].toUpperCase() + per.label.slice(1)}: income ${money(i)}, spending ${money(e)}, so ${i - e >= 0 ? "saved" : "overspent by"} ${money(Math.abs(i - e))}.` : `${per.label[0].toUpperCase() + per.label.slice(1)} you spent ${money(e)}. No income is recorded for that period.`;
  }
  if (asksSum || cat || byNote.length) {
    if(income){const selected=cat?inc.filter(x=>x.category===cat):inc;return `Your income${cat?" from "+cat:""} ${per.label} is ${money(sumOf(selected))} across ${selected.length} entr${selected.length===1?"y":"ies"}.`;}
    const namedMerchant = kw && !/^(?:this|last|today|yesterday|the|a|my|all|month|week|year|money|expenses|spending)\b/.test(kw.trim());
    const method=[...new Set(data.tx.map(x=>x.method).filter(Boolean))].find(m=>new RegExp("\\b"+m.replace(/[^a-z0-9 ]/gi,"")+"\\b","i").test(low));
    const pick = cat ? exp.filter((x) => x.category === cat) : method ? exp.filter(x=>x.method===method) : namedMerchant ? byNote : exp;
    if (!asksSum && !cat && !byNote.length) return null;
    const what = cat ? ` on ${cat}` : method ? ` via ${method}` : namedMerchant ? ` on ${kw.trim()}` : "";
    return pick.length ? `You spent ${money(sumOf(pick))}${what} ${per.label}, across ${pick.length} transaction${pick.length === 1 ? "" : "s"}.` : `No spending${what} recorded ${per.label}.`;
  }
  return null;
}
