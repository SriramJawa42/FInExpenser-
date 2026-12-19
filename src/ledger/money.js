// Integer minor-unit money. Every amount in the ledger is an integer count of the smallest unit
// (paise, cents, yen). Floats are only used for display. Exchange rates are decimal STRINGS and are
// applied with BigInt arithmetic, so conversion is exact and identical on every device.

const EXP = { JPY: 0, KRW: 0, VND: 0, CLP: 0, ISK: 0, BHD: 3, KWD: 3, OMR: 3, JOD: 3, TND: 3 };
export const exponent = (cur) => (cur in EXP ? EXP[cur] : 2);
const pow10 = (n) => 10n ** BigInt(n);

export class MoneyError extends Error {
  constructor(code, msg) { super(msg || code); this.code = code; }
}

// "1,234.5" -> 123450 (INR). Extra decimals are rounded half up. Returns null for text that is not a number.
export function toMinor(input, cur) {
  if (typeof input === "number") { if (!Number.isFinite(input)) return null; input = String(input); }
  const s = String(input ?? "").replace(/[,\s_]/g, "");
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (m[2] === "" && (m[3] ?? "") === "")) return null;
  const e = exponent(cur);
  const whole = m[2] || "0", frac = m[3] || "";
  let digits = BigInt(whole + frac.slice(0, e).padEnd(e, "0"));
  if (frac.length > e && Number(frac[e]) >= 5) digits += 1n;
  const out = Number(m[1] === "-" ? -digits : digits);
  return Number.isSafeInteger(out) ? out : null;
}

// 123450 -> "1234.50". Plain decimal text for CSV, inputs and UPI links (no grouping, no symbol).
export function fromMinor(minor, cur) {
  const e = exponent(cur), neg = minor < 0, a = BigInt(Math.abs(minor));
  const s = a.toString().padStart(e + 1, "0");
  const t = e ? `${s.slice(0, -e)}.${s.slice(-e)}` : s;
  return neg ? `-${t}` : t;
}

const fmtCache = new Map();
export function formatMinor(minor, cur = "INR") {
  const key = cur;
  if (!fmtCache.has(key)) {
    try { fmtCache.set(key, new Intl.NumberFormat(cur === "INR" ? "en-IN" : "en-US", { style: "currency", currency: cur, minimumFractionDigits: exponent(cur), maximumFractionDigits: exponent(cur) })); }
    catch { fmtCache.set(key, { format: (n) => `${cur} ${n.toFixed(exponent(cur))}` }); }
  }
  return fmtCache.get(key).format(minor / 10 ** exponent(cur));
}

// Parse a decimal rate string ("83.2145") into an exact fraction.
export function parseRate(rate) {
  const s = String(rate ?? "").trim();
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new MoneyError("BAD_RATE", `Exchange rate "${s}" is not a positive decimal number`);
  const frac = m[2] || "";
  const num = BigInt(m[1] + frac);
  if (num === 0n) throw new MoneyError("BAD_RATE", "Exchange rate must be above zero");
  return { num, den: pow10(frac.length) };
}

// Convert minor units of `from` into minor units of `to`. `rate` = major units of `to` per 1 major unit of `from`.
// Rounds half up, exactly.
export function convertMinor(amountMinor, from, to, rate) {
  if (from === to) return amountMinor;
  const { num, den } = parseRate(rate);
  const a = BigInt(amountMinor);
  const top = a * num * pow10(exponent(to)), bottom = den * pow10(exponent(from));
  return Number((top * 2n + bottom) / (bottom * 2n));
}
