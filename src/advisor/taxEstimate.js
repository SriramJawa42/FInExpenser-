// The existing SpendSense FY 2025-26 (AY 2026-27) resident-individual estimate.
const NEW_SLABS = [[400000, 0], [800000, 0.05], [1200000, 0.1], [1600000, 0.15], [2000000, 0.2], [2400000, 0.25], [Infinity, 0.3]];
const OLD_SLABS = [[250000, 0], [500000, 0.05], [1000000, 0.2], [Infinity, 0.3]];
function slabTax(ti, slabs) { let prev = 0, t = 0; for (const [lim, r] of slabs) { if (ti > prev) t += (Math.min(ti, lim) - prev) * r; prev = lim; if (ti <= lim) break; } return t; }
export function newRegime(gross, salaried) {
  const sd = salaried ? 75000 : 0, ti = Math.max(0, gross - sd);
  let tax = slabTax(ti, NEW_SLABS);
  tax = ti <= 1200000 ? Math.max(0, tax - 60000) : Math.min(tax, ti - 1200000); // 87A rebate and marginal relief
  return { sd, ti, tax, cess: tax * 0.04, total: tax * 1.04 };
}
export function oldRegime(gross, ded, salaried) {
  const sd = salaried ? 50000 : 0, ti = Math.max(0, gross - sd - ded);
  let tax = slabTax(ti, OLD_SLABS);
  if (ti <= 500000) tax = Math.max(0, tax - 12500);
  return { sd, ti, tax, cess: tax * 0.04, total: tax * 1.04 };
}

