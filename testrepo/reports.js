const q = (s) => { s = String(s ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const line = (...cells) => cells.map(q).join(",");

export function downloadFile(name, text, type = "text/csv;charset=utf-8") {
  const blob = new Blob([type.startsWith("text/csv") ? "\ufeff" + text : text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildStatementCSV({ who, label, rows, cats, total, currency }) {
  return [
    line("FinExpenser statement"), line("Account", who), line("Period", label), line("Currency", currency),
    line("Generated", new Date().toLocaleString()), "",
    line("Total spent", total), "",
    line("Category", "Amount", "Share %"),
    ...cats.map(([c, v]) => line(c, v, total ? ((v / total) * 100).toFixed(1) : "0")), "",
    line("Date", "Type", "Category", "Amount", "Method", "Note"),
    ...[...rows].sort((a, b) => a.date.localeCompare(b.date)).map((x) => line(x.date, x.type, x.category, x.amount, x.method, x.note)),
  ].join("\n");
}
