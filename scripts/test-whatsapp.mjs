// Split + WhatsApp: number and link handling, message text, and the group changes that store them.
import { waNumber, validPhone, waInvite, waLink, balanceText, expenseText, settledText, remindText, inviteText } from "../src/split/whatsapp.js";
import { opAddMember, opSetPhone, opSetWaLink, opSetUpi } from "../src/splitOps.js";
import { balances, suggest } from "../src/splitMath.js";

let pass = 0, fail = 0;
const t = (name, ok) => { if (ok) pass++; else { fail++; console.log("FAIL:", name); } };
const eq = (name, a, b) => t(`${name} (got ${JSON.stringify(a)})`, JSON.stringify(a) === JSON.stringify(b));

// numbers
eq("10 digits become +91", waNumber("98765 43210"), "919876543210");
eq("plus and dashes removed", waNumber("+91 98765-43210"), "919876543210");
eq("leading zero removed", waNumber("09876543210"), "919876543210");
eq("other country kept", waNumber("+1 415 555 2671"), "14155552671");
eq("empty", waNumber(null), "");
t("valid number", validPhone("9876543210") && validPhone("+44 7911 123456"));
t("short number rejected", !validPhone("12345") && !validPhone("") && !validPhone("abc"));
t("too long rejected", !validPhone("1234567890123456"));

// invite links
eq("https link", waInvite("https://chat.whatsapp.com/AbCdEfGhIjKlMn"), "https://chat.whatsapp.com/AbCdEfGhIjKlMn");
eq("link without scheme", waInvite(" chat.whatsapp.com/AbCdEfGhIjKlMn "), "https://chat.whatsapp.com/AbCdEfGhIjKlMn");
eq("tracking query dropped", waInvite("https://chat.whatsapp.com/AbCdEfGhIjKlMn?mode=r_c"), "https://chat.whatsapp.com/AbCdEfGhIjKlMn");
eq("other site rejected", waInvite("https://evil.com/chat.whatsapp.com/AbCdEfGhIjKlMn"), "");
eq("look-alike host rejected", waInvite("https://chat.whatsapp.com.evil.com/AbCdEfGhIjKlMn"), "");
eq("short code rejected", waInvite("https://chat.whatsapp.com/abc"), "");
eq("script rejected", waInvite("javascript:alert(1)"), "");

// wa.me links
eq("link with number", waLink({ phone: "98765 43210", text: "Hi there" }), "https://wa.me/919876543210?text=Hi%20there");
eq("link without number", waLink({ text: "Hi" }), "https://wa.me/?text=Hi");
eq("bad number falls back to chooser", waLink({ phone: "123", text: "Hi" }), "https://wa.me/?text=Hi");
t("new lines encoded", waLink({ text: "a\nb" }).endsWith("a%0Ab"));
t("symbols encoded", waLink({ text: "A&B=1 #x" }).endsWith("A%26B%3D1%20%23x"));

// messages
const fmt = (n) => `₹${n}`;
let g = { id: "g", name: "Goa Trip", members: ["Asha", "Ravi", "Meera"], items: [], log: [], upi: {}, phones: {}, locked: false };
const item = { id: "e1", kind: "expense", desc: "Hotel", amount: 9000, paidBy: "Ravi", split: ["Asha", "Ravi", "Meera"], date: "2026-12-01" };
g = { ...g, items: [item] };
g = opSetUpi("Ravi", "ravi@okaxis", "Asha")(g);
const net = balances(g), plan = suggest(net);
const bal = balanceText(g, net, plan, fmt);
t("balances has title", bal.startsWith("*Goa Trip* · balances"));
t("balances shows owes and gets back", bal.includes("Ravi: gets back ₹6000") && bal.includes("Asha: owes ₹3000"));
t("balances shows settle up with UPI", bal.includes("*Settle up*") && bal.includes("Asha pays Ravi ₹3000 (UPI ravi@okaxis)"));
t("settled group message", balanceText(g, { Asha: 0, Ravi: 0, Meera: 0 }, [], fmt).includes("Everyone is settled up."));
t("expense for everyone", expenseText(g, item, fmt).includes("Hotel · ₹9000") && expenseText(g, item, fmt).includes("split with everyone."));
t("expense for some", expenseText(g, { ...item, split: ["Asha", "Ravi"] }, fmt).includes("split with Asha, Ravi."));
t("settled text", settledText(g, { from: "Asha", to: "Ravi", amount: 3000 }, fmt).includes("Asha paid Ravi ₹3000"));
t("reminder with UPI", remindText(g, { from: "Asha", to: "Ravi", amount: 3000 }, fmt).includes("you owe Ravi ₹3000. UPI: ravi@okaxis"));
t("reminder without UPI", !remindText(g, { from: "Ravi", to: "Asha", amount: 5 }, fmt).includes("UPI"));
t("invite text has link", inviteText({ ...g, wa: "https://chat.whatsapp.com/AbCdEfGhIjKlMn" }).includes("https://chat.whatsapp.com/AbCdEfGhIjKlMn"));

// group changes
let a = opSetPhone("Asha", "98765 43210", "Ravi")(g);
eq("phone stored as digits", a.phones.Asha, "919876543210");
t("number not written to the log", !JSON.stringify(a.log).includes("98765"));
eq("same number changes nothing", opSetPhone("Asha", "+91 9876543210", "Ravi")(a), a);
t("bad number removes it", !("Asha" in opSetPhone("Asha", "12", "Ravi")(a).phones));
t("empty removes it", !("Asha" in opSetPhone("Asha", "", "Ravi")(a).phones));
let w = opSetWaLink("chat.whatsapp.com/AbCdEfGhIjKlMn", "Asha")(g);
eq("group link stored", w.wa, "https://chat.whatsapp.com/AbCdEfGhIjKlMn");
eq("invalid link changes nothing", opSetWaLink("https://example.com", "Asha")(g), g);
t("empty removes link", opSetWaLink("", "Asha")(w).wa === undefined);
let m = opAddMember("Kiran", "Asha", "+91 90000 11111")(g);
t("member added with number", m.members.includes("Kiran") && m.phones.Kiran === "919000011111");
t("member added without number", opAddMember("Zed", "Asha")(g).members.includes("Zed"));
let threw = false; try { opAddMember("Late", "Asha")({ ...g, locked: true }); } catch { threw = true; }
t("locked group blocks new members", threw);
t("locked group still allows saving a number", opSetPhone("Asha", "9876543210", "Asha")({ ...g, locked: true }).phones.Asha === "919876543210");

console.log(fail ? `${fail} failed, ${pass} passed.` : `All ${pass} WhatsApp checks passed.`);
process.exit(fail ? 1 : 0);
