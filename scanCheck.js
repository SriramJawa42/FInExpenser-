// Validates what the AI reader returned. Nothing from the model is trusted as-is.
const clean = (v, max = 60) => String(v ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
export const cleanList = (a) => (Array.isArray(a) ? a : []).map((x) => clean(x, 30)).filter(Boolean).slice(0, 40);

export function extractJson(raw) {
  const s = String(raw || ""), a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

export function validateScan(j, ctx) {
  if (!j || typeof j !== "object") return null;
  if (j.is_receipt === false) return { receipt: false };
  const amount = Number(j.amount);
  if (!(amount > 0) || amount > 1e8) return null;
  const type = j.type === "income" ? "income" : "expense";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(j.date || ""));
  const date = m && +m[1] >= 2000 && +m[1] <= 2100 && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31 ? j.date : "";
  const cats = type === "income" ? ctx.incomeCats : ctx.expenseCats;
  return {
    receipt: true,
    fields: {
      type, amount: Math.round(amount * 100) / 100, date,
      category: cats.includes(j.category) ? j.category : "",
      method: ctx.methods.includes(j.method) ? j.method : "",
      note: clean(j.merchant, 60),
      confidence: ["high", "medium", "low"].includes(j.confidence) ? j.confidence : "low",
    },
    items: (Array.isArray(j.items) ? j.items : []).slice(0, 20).map((i) => ({ name: clean(i?.name, 40), amount: Math.round(Number(i?.amount) * 100) / 100 })).filter((i) => i.name && i.amount > 0 && i.amount < 1e8),
    text: String(j.text || "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g, "").slice(0, 1500),
    original: clean(j.merchant_original, 60),
    language: clean(j.language, 30),
  };
}
