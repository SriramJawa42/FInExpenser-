// WhatsApp for Split groups. WhatsApp has no public way for an app to read or post in a group chat, so SpendSense opens
// WhatsApp with the message already written and you tap Send. Nothing leaves the phone until you do, and no account
// or sign-in is needed. Pure functions only, so they are easy to test.

// A WhatsApp number as digits with the country code, no plus sign: 919876543210.
// A 10-digit number is taken as Indian (+91). For any other country type the country code first.
export function waNumber(v) {
  let d = String(v ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (d.length === 10) d = "91" + d;
  return d;
}
export const validPhone = (v) => { const d = waNumber(v); return d.length >= 11 && d.length <= 15; };

// A group invite link as WhatsApp shows it: Group info > Invite via link.
export function waInvite(v) {
  const m = String(v ?? "").trim().match(/^(?:https?:\/\/)?chat\.whatsapp\.com\/([A-Za-z0-9]{10,40})\/?(?:\?.*)?$/i);
  return m ? `https://chat.whatsapp.com/${m[1]}` : "";
}

// Opens WhatsApp with the text typed in. With a number it opens that person's chat; without one, WhatsApp asks which chat.
export const waLink = ({ phone, text }) => {
  const n = waNumber(phone), q = `?text=${encodeURIComponent(text || "")}`;
  return `https://wa.me/${validPhone(n) ? n : ""}${q}`;
};
export function openWhatsApp(url) {
  try { if (window.open(url, "_blank", "noopener,noreferrer")) return; } catch { /* fall through */ }
  window.location.href = url;
}

// ---------- messages ----------
const owes = (net, m, fmt) => (net[m] > 0.009 ? `gets back ${fmt(net[m])}` : net[m] < -0.009 ? `owes ${fmt(-net[m])}` : "settled");

export const balanceText = (g, net, plan, fmt) => [
  `*${g.name}* · balances`,
  ...g.members.map((m) => `${m}: ${owes(net, m, fmt)}`),
  ...(plan.length ? ["", "*Settle up*", ...plan.map((s) => `${s.from} pays ${s.to} ${fmt(s.amount)}${(g.upi || {})[s.to] ? ` (UPI ${g.upi[s.to]})` : ""}`)] : ["", "Everyone is settled up."]),
].join("\n");

export const expenseText = (g, item, fmt) => {
  const who = (item.split || []).length === g.members.length ? "everyone" : (item.split || []).join(", ");
  return `*${g.name}*\n${item.desc} · ${fmt(item.amount)}\nPaid by ${item.paidBy}, split with ${who}.`;
};

export const settledText = (g, s, fmt) => `*${g.name}*\n${s.from} paid ${s.to} ${fmt(s.amount)}. Thank you!`;

export const remindText = (g, s, fmt) =>
  `Hi ${s.from}, a gentle reminder from *${g.name}*: you owe ${s.to} ${fmt(s.amount)}.${(g.upi || {})[s.to] ? ` UPI: ${g.upi[s.to]}` : ""}`;

export const inviteText = (g) => `Join our *${g.name}* group on WhatsApp so we can keep track of shared expenses: ${g.wa}`;
