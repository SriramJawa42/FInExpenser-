// Shared maths for the Split page and the dashboard Split card.
export const r2 = (n) => Math.round(n * 100) / 100;

// Net balance per member: positive = gets back, negative = owes. Settlements are included.
export function balances(g) {
  const net = Object.fromEntries(g.members.map((m) => [m, 0]));
  g.items.forEach((i) => {
    if (i.kind === "settle") { net[i.from] = (net[i.from] || 0) + i.amount; net[i.to] = (net[i.to] || 0) - i.amount; return; }
    net[i.paidBy] = (net[i.paidBy] || 0) + i.amount;
    const share = i.amount / i.split.length;
    i.split.forEach((m) => { net[m] = (net[m] || 0) - share; });
  });
  return net;
}

export function suggest(net) {
  const cr = [], db = [];
  Object.entries(net).forEach(([n, v]) => { const r = r2(v); if (r > 0.009) cr.push([n, r]); else if (r < -0.009) db.push([n, -r]); });
  cr.sort((a, b) => b[1] - a[1]); db.sort((a, b) => b[1] - a[1]);
  const out = []; let i = 0, j = 0;
  while (i < db.length && j < cr.length) {
    const a = Math.min(db[i][1], cr[j][1]);
    out.push({ from: db[i][0], to: cr[j][0], amount: r2(a) });
    db[i][1] -= a; cr[j][1] -= a;
    if (db[i][1] < 0.01) i++;
    if (cr[j][1] < 0.01) j++;
  }
  return out;
}

export const expenses = (g) => g.items.filter((i) => i.kind !== "settle");
export const totalSpend = (g) => r2(expenses(g).reduce((s, i) => s + i.amount, 0));

// Per member: spent = their share of every expense they were part of, paid = cash they put in, pct = spent / group total.
export function memberStats(g) {
  const total = totalSpend(g), net = balances(g);
  return g.members.map((m) => {
    let spent = 0, paid = 0, count = 0;
    expenses(g).forEach((i) => {
      if (i.split.includes(m)) { spent += i.amount / i.split.length; count++; }
      if (i.paidBy === m) paid += i.amount;
    });
    return { name: m, spent: r2(spent), paid: r2(paid), count, net: r2(net[m] || 0), pct: total > 0 ? spent / total * 100 : 0 };
  });
}

// Entries that involve one member (they paid, were in the split, or are part of a settlement), with their own share.
export function itemsFor(g, m) {
  return g.items.filter((i) => (i.kind === "settle" ? i.from === m || i.to === m : i.paidBy === m || i.split.includes(m)))
    .map((i) => (i.kind === "settle" ? i : { ...i, myShare: i.split.includes(m) ? r2(i.amount / i.split.length) : 0, iPaid: i.paidBy === m }));
}

// Which group member is the signed-in person? "You", or the first name of their display name.
export function me(g, user) {
  if (g.me && g.members.includes(g.me)) return g.me; // the member this phone picked
  const first = String(user?.name || "").split(" ")[0].toLowerCase();
  return g.members.find((m) => m.toLowerCase() === "you") || g.members.find((m) => m.toLowerCase() === first) || null;
}
