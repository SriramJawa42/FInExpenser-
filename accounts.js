// Accounts are derived from the transactions: older entries without an account fall back to the account that matches their payment method.
const METHOD_ACCOUNT = { Cash: "acc_cash", Bank: "acc_bank", Card: "acc_card", UPI: "acc_wallet" };

export function accountOf(x, accounts) {
  const id = x.account || METHOD_ACCOUNT[x.method] || "acc_cash";
  return accounts.some((a) => a.id === id) ? id : accounts[0]?.id;
}

export function balances(data) {
  const bal = {}, flow = {};
  data.accounts.forEach((a) => { bal[a.id] = Number(a.opening) || 0; flow[a.id] = { inc: 0, exp: 0 }; });
  data.tx.forEach((x) => {
    const id = accountOf(x, data.accounts); if (!id) return;
    if (x.type === "income") { bal[id] += x.amount; flow[id].inc += x.amount; } else { bal[id] -= x.amount; flow[id].exp += x.amount; }
  });
  data.transfers.forEach((t) => { if (t.from in bal) bal[t.from] -= t.amount; if (t.to in bal) bal[t.to] += t.amount; });
  return { bal, flow, total: data.accounts.filter((a) => !a.archived).reduce((s, a) => s + bal[a.id], 0) };
}
