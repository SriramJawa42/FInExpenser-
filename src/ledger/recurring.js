// Recurring expenses. Occurrences are computed in UTC from the rule alone, and each one gets a deterministic
// expense id (rec_<rule>_<YYYYMMDD>), so two devices generating the same bill at the same time write the same
// row instead of two copies.
const MAX_PER_RUN = 400;

function addUTC(startIso, freq, interval, k) {
  const d = new Date(startIso);
  if (freq === "daily") d.setUTCDate(d.getUTCDate() + k * interval);
  else if (freq === "weekly") d.setUTCDate(d.getUTCDate() + 7 * k * interval);
  else {
    const months = freq === "yearly" ? 12 * k * interval : k * interval;
    const day = new Date(startIso).getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(new Date(startIso).getUTCMonth() + months);
    const dim = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, dim));
  }
  return d;
}
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, "");

export function occurrencesUpTo(rule, nowIso) {
  if (!rule.active) return [];
  const now = new Date(nowIso).getTime(), end = rule.endAt ? new Date(rule.endAt).getTime() : Infinity;
  const out = [];
  for (let k = 0; k < MAX_PER_RUN; k++) {
    const d = addUTC(rule.startAt, rule.freq, Math.max(1, rule.interval || 1), k), t = d.getTime();
    if (t > now || t > end) break;
    out.push({ at: d.toISOString(), expenseId: `rec_${rule.id}_${ymd(d)}` });
  }
  return out;
}

export function nextOccurrence(rule, nowIso) {
  const now = new Date(nowIso).getTime();
  for (let k = 0; k < 5000; k++) {
    const d = addUTC(rule.startAt, rule.freq, Math.max(1, rule.interval || 1), k);
    if (rule.endAt && d.getTime() > new Date(rule.endAt).getTime()) return null;
    if (d.getTime() > now) return d.toISOString();
  }
  return null;
}
