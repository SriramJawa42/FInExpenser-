// On-device advisor: turns the person's own numbers into improvement ideas. No network, nothing leaves the phone.
import { addDays, bucket, sumOf, today } from "../utils";

const DISCRETIONARY = ["Food", "Shopping", "Entertainment", "Travel", "Subscription", "Miscellaneous"];
const nice = (n) => (n >= 1000 ? Math.round(n / 500) * 500 : Math.round(n / 50) * 50);
const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);

export function buildStats(data) {
  const t0 = today(), month = t0.slice(0, 7), now = new Date();
  const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), day = now.getDate();
  const exp = data.tx.filter((x) => x.type === "expense"), inc = data.tx.filter((x) => x.type === "income");
  const inM = (x, k) => x.date.slice(0, 7) === k;
  const monthExp = exp.filter((x) => inM(x, month));
  const spent = sumOf(monthExp), income = sumOf(inc.filter((x) => inM(x, month)));
  const prev = [1, 2, 3].map((i) => { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
  const ps = prev.map((k) => sumOf(exp.filter((x) => inM(x, k)))).filter((v) => v > 0);
  const pi = prev.map((k) => sumOf(inc.filter((x) => inM(x, k)))).filter((v) => v > 0);
  return {
    currency: data.currency, tx: data.tx.length, spent, income, budget: Number(data.budget) || 0, day, dim, daysLeft: dim - day + 1,
    projected: day ? (spent / day) * dim : 0, avg3Spend: avg(ps), avg3Income: avg(pi),
    cats: bucket(monthExp, "category").map(([name, amount]) => ({ name, amount, sharePct: spent ? (amount / spent) * 100 : 0 })),
    subs: sumOf(monthExp.filter((x) => x.category === "Subscription")), emi: sumOf(monthExp.filter((x) => x.category === "EMI")),
    recurring: data.rec.length,
    last7: sumOf(exp.filter((x) => x.date > addDays(t0, -7) && x.date <= t0)),
    weeklyUsual: sumOf(exp.filter((x) => x.date > addDays(t0, -35) && x.date <= addDays(t0, -7))) / 4,
    savingsRatePct: income > 0 ? ((income - spent) / income) * 100 : null,
  };
}

// Totals only. No notes, merchants or individual transactions.
export const summaryForServer = (s) => ({
  currency: s.currency, monthSpent: Math.round(s.spent), monthIncome: Math.round(s.income), budget: Math.round(s.budget),
  dayOfMonth: s.day, daysInMonth: s.dim, avg3mSpend: Math.round(s.avg3Spend), avg3mIncome: Math.round(s.avg3Income),
  savingsRatePct: s.savingsRatePct == null ? null : Math.round(s.savingsRatePct), subscriptions: Math.round(s.subs), emi: Math.round(s.emi),
  recurringRules: s.recurring, topCategories: s.cats.slice(0, 6).map((c) => ({ name: c.name, amount: Math.round(c.amount), sharePct: Math.round(c.sharePct) })),
});

export function ideas(s, fmt) {
  const out = [], push = (id, tone, title, detail) => out.push({ id, tone, title, detail });
  if (s.tx === 0) {
    push("start", "info", "Start with one week of tracking", "Add every expense for 7 days, even small ones. Scanning receipts makes it quick, and patterns show up fast.");
    push("rule", "info", "Set a simple budget", "Try 50% for needs, 30% for wants and 20% for savings and debt, then adjust to your life.");
    return out;
  }
  if (s.budget <= 0 && s.avg3Spend > 0) push("nobudget", "warn", "Set a monthly budget", `Your last 3 months averaged ${fmt(s.avg3Spend)}. A budget near ${fmt(nice(s.avg3Spend * 0.95))} nudges you to spend a little less.`);
  else if (s.budget > 0 && s.spent > 0) {
    if (s.projected > s.budget * 1.02) {
      const target = s.cats.find((c) => DISCRETIONARY.includes(c.name));
      push("pace", "warn", `On pace to overspend by ${fmt(s.projected - s.budget)}`, `Keep to about ${fmt(Math.max(0, (s.budget - s.spent) / s.daysLeft))} a day for the rest of the month${target ? `. Start with ${target.name} (${fmt(target.amount)} so far)` : ""}.`);
    } else push("onpace", "ok", "You're on track this month", `Projected spend is ${fmt(s.projected)} against a budget of ${fmt(s.budget)}. Move the unspent ${fmt(Math.max(0, s.budget - s.projected))} to savings on the last day so it doesn't get spent.`);
  }
  const top = s.cats[0];
  if (top && s.spent > 0 && top.sharePct >= 35) push("topcat", "info", `${top.name} is ${Math.round(top.sharePct)}% of your spending`, `Trimming it by 10% would free ${fmt(top.amount * 0.1)} a month. Find the single biggest item in that category first.`);
  if (s.subs > 0) push("subs", "info", `Subscriptions cost ${fmt(s.subs)} this month`, "List every plan, cancel what you haven't used in 30 days, and choose annual billing only for the ones you are sure about.");
  if (s.savingsRatePct !== null) {
    const r = Math.round(s.savingsRatePct);
    if (s.savingsRatePct < 10) push("rate", "warn", `Savings rate is ${r}%`, `Aim for 20%. Pay yourself first: move ${fmt(s.income * 0.1)} (10% of income) to savings on payday, before spending.`);
    else if (s.savingsRatePct < 20) push("rate", "info", `Savings rate is ${r}%`, `You're close to the common 20% target. A few more points means about ${fmt(s.income * 0.05)} extra each month.`);
    else push("rate", "ok", `Great savings rate: ${r}%`, `Put it to work with an automatic monthly SIP or recurring deposit of about ${fmt(s.income * 0.1)}. The SIP calculator shows how it grows.`);
  }
  if (s.avg3Spend > 0) push("ef", "info", "Build an emergency fund", `A common target is 6 months of spending, about ${fmt(s.avg3Spend * 6)}. Start with 1 month (${fmt(s.avg3Spend)}) in an easy-access account.`);
  if (s.emi > 0 && s.income > 0 && s.emi / s.income > 0.4) push("emi", "warn", `EMIs take ${Math.round((s.emi / s.income) * 100)}% of income`, "Lenders suggest staying under 40%. Prepay the highest-interest loan first and avoid new borrowing until the share falls.");
  else if (s.emi > 0) push("emi2", "info", "Prepay your costliest loan", "Extra payments go straight to principal. The Loan & EMI tool shows the interest you would save.");
  if (s.weeklyUsual > 0 && s.last7 > s.weeklyUsual * 1.5) push("spike", "warn", "This week is running high", `You spent ${fmt(s.last7)} in 7 days, about ${Math.round((s.last7 / s.weeklyUsual - 1) * 100)}% above your usual week. Check for one-off purchases.`);
  if (s.recurring === 0 && (s.emi > 0 || s.subs > 0)) push("rec", "info", "Automate your fixed bills", "Add them as monthly repeats in Settings so they are never missed and your month-end forecast stays accurate.");
  const order = { warn: 0, ok: 1, info: 2 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}

const bullets = (a) => a.map((x) => `• ${x}`).join("\n");
const pick = (all, ids) => all.filter((i) => ids.includes(i.id)).map((i) => `${i.title}: ${i.detail}`);

export function answer(q, s, fmt) {
  const all = ideas(s, fmt), t = q.toLowerCase();
  if (/(which|what|best).{0,25}(stock|share|fund|crypto|coin|scheme).{0,25}(buy|invest|pick)|guaranteed|sure.?shot|double my money/.test(t))
    return `I can't recommend specific stocks, funds or coins, and nobody can guarantee returns. Here is how to decide:\n${bullets(["Build an emergency fund first, then invest money you won't need for 5+ years.", "Match the investment to the goal's time horizon: short goals suit deposits, long goals can take market risk.", "Prefer low-cost, diversified options and invest through a regular SIP.", "For product-specific advice, speak to a SEBI-registered investment adviser."])}`;
  if (/invest|sip|mutual|fund|equity|stock|gold|return/.test(t))
    return `Ideas for starting to invest:\n${bullets(["Cover 3 to 6 months of expenses in an emergency fund first.", s.income > 0 ? `Start a monthly SIP of about ${fmt(nice(s.income * 0.1))} (10% of income) and raise it a little each year.` : "Start small with a monthly SIP and raise it as income grows.", "Spread across a few diversified options instead of one bet.", "Use the SIP & Mutual Funds tool to see how time and step-ups change the outcome.", "Check fees: small differences compound over years."])}`;
  if (/tax|80c|80d|deduct|regime|itr|gst/.test(t))
    return `Tax awareness ideas:\n${bullets(["Compare the old and new regime every year in the Income Tax & GST tool. The better one depends on your deductions.", "Common old-regime deductions: 80C (EPF, PPF, ELSS, life insurance premium, tuition), 80D (health insurance), and home loan interest.", "Keep proofs and receipts in one place. Scanning receipts here helps.", "Don't buy a product only to save tax; make sure it fits a real goal.", "Confirm current rules at the Income Tax Department website or with a tax professional."])}`;
  if (/loan|emi|debt|credit card|repay|prepay|borrow/.test(t))
    return `Ideas to clear debt faster:\n${bullets([...pick(all, ["emi", "emi2"]), "List every debt with its interest rate. Pay minimums on all, then put extra money on the highest-rate one (avalanche).", "Credit card balances usually cost the most, so clear those first.", "Prepaying a loan beats investing when the loan rate is higher than what you can safely earn.", "Try the Loan & EMI tool with an extra monthly payment to see the interest saved."])}`;
  if (/emergency/.test(t))
    return `Emergency fund ideas:\n${bullets([s.avg3Spend > 0 ? `Target about ${fmt(s.avg3Spend * 6)} (6 months of your average spending).` : "Target 6 months of essential expenses.", "Build it in steps: first 1 month, then 3, then 6.", "Keep it in a savings account, liquid fund or short deposit you can reach in a day.", "Automate a fixed transfer on payday."])}`;
  if (/insur/.test(t))
    return `Insurance basics:\n${bullets(["Health cover comes first: a single hospital bill can erase years of savings.", "If others depend on your income, a pure term plan gives the most cover for the cost.", "Avoid mixing insurance and investment in one product.", "Compare claim settlement ratios and exclusions, not just premiums."])}`;
  if (/retire|pension|nps/.test(t))
    return `Retirement ideas:\n${bullets(["Start early: time matters more than the amount.", "Aim to invest 10 to 15% of income for the long term and raise it with every pay rise.", "Use EPF, PPF or NPS for the stable part and diversified equity SIPs for growth.", "Review once a year and don't withdraw early."])}`;
  if (/\bfd\b|\brd\b|deposit/.test(t))
    return `FD or RD:\n${bullets(["Fixed deposit: you have a lump sum and want a fixed return for a set time.", "Recurring deposit: you save monthly and want a disciplined habit with a fixed rate.", "Check the bank's insurance cover limit and spread large sums across banks.", "Use the Savings, FD & RD tool to compare maturity values."])}`;
  if (/budget/.test(t))
    return `Budgeting ideas:\n${bullets([...pick(all, ["nobudget", "pace", "onpace"]), "A simple split is 50% needs, 30% wants, 20% savings and debt.", "Give every expense category a limit and review it weekly.", "Pay fixed bills and savings first, then spend what is left."].slice(0, 5))}`;
  if (/reduc|cut|lower|less|overspend|control|too much|expens|spend/.test(t))
    return `Ways to spend less:\n${bullets([...pick(all, ["pace", "topcat", "subs", "spike"]), "Wait 24 hours before any non-essential purchase above a set amount.", "Plan meals and a grocery list to cut food and takeaway costs.", "Compare prices for your three biggest recurring bills once a year."].slice(0, 6))}`;
  if (/save|saving|savings/.test(t))
    return `Ideas to save more:\n${bullets([...pick(all, ["rate", "ef"]), "Automate savings on payday so you only spend what remains.", "Raise your savings by 1% each quarter, and add any pay rise straight to savings.", "Track small daily spends. They add up faster than expected."].slice(0, 5))}`;
  if (/income|earn|salary|side/.test(t))
    return `Ideas to raise income:\n${bullets(["Negotiate pay with evidence of results, and review it every year.", "Build one skill employers or clients pay extra for.", "Try a small side income using skills you already have.", "Send every extra rupee to savings or debt, not lifestyle."])}`;
  const top = all.slice(0, 4).map((i) => `${i.title}: ${i.detail}`);
  return top.length ? `Based on your numbers, here are my top ideas:\n${bullets(top)}` : "Add a few expenses first, and I'll suggest ways to improve your budget and savings.";
}

// Instant answers for the four preset buttons. Fixed questions, so they skip the free-text guardrail.
export function quick(kind, s, fmt) {
  if (s.tx === 0) return "Add a few expenses first, and I'll be able to work this out for you.";
  if (kind === "daily") return `Your average daily expense this month is ${fmt(s.day ? s.spent / s.day : 0)} (day ${s.day} of ${s.dim}).`;
  if (kind === "predict") {
    const p = fmt(s.projected);
    return s.budget > 0 ? `If you continue at this rate, your total expense may reach ${p} by month end. Your budget is ${fmt(s.budget)}, so you'd be ${s.projected > s.budget ? `${fmt(s.projected - s.budget)} over` : `${fmt(s.budget - s.projected)} under`}.`
      : `If you continue at this rate, your total expense may reach ${p} by month end. Set a monthly budget to see how that compares.`;
  }
  if (kind === "alert") {
    if (!(s.budget > 0)) return "You haven't set a monthly budget yet. Set one in Budgets and I'll tell you how close you are.";
    const p = (s.spent / s.budget) * 100, pct = `${p.toFixed(p < 10 ? 1 : 0)}%`;
    return `${pct} of your monthly budget is used.\n${p < 60 ? "Your spending is under control." : p < 90 ? "Keep an eye on it. You're past the halfway mark." : p <= 100 ? "You're close to your limit. Hold back on non-essentials." : `You've gone over your budget by ${fmt(s.spent - s.budget)}.`}`;
  }
  const target = s.income > 0 ? s.income * 0.2 : s.avg3Spend * 0.1, saved = Math.max(0, s.income - s.spent);
  return target > 0 ? `A good target this month is ${fmt(nice(target))}${s.income > 0 ? " (20% of your income)" : ""}.\n${s.income > 0 ? `So far you've saved ${fmt(saved)}. ${saved >= target ? "Great job, you've hit it." : `${fmt(target - saved)} to go.`}` : "Add your income to track progress toward it."}` : "Add some income and expenses, and I'll suggest a saving target.";
}
