// Turns a self-test report into a readable Markdown table.
function markdown(r, title) {
  const L = [];
  L.push(`## ${title} – ${r.platform} ${r.version || ""}`, "");
  if (r.news) {
    const ok = r.news.sources.filter(s => s.ok).length;
    L.push(`**News:** ${r.news.count} stories, ${r.news.alerts} alerts, ${ok}/${r.news.sources.length} sources answered (${Math.round((r.news.ms || 0) / 1000)} s).`, "");
    L.push("| News source | Result |", "|---|---|");
    for (const s of r.news.sources) L.push(`| ${s.name} | ${s.ok ? "✅ " + s.count : "❌ " + (s.error || "")} |`);
    L.push("");
  }
  const m = r.markets || {};
  const rows = (m.bunkers && m.bunkers.rows) || [];
  L.push(`**Bunkers:** ${rows.length} ports` + (m.bunkers && m.bunkers.source ? ` from ${m.bunkers.source}` : ""), "");
  if (rows.length) {
    L.push("| Port | VLSFO | MGO | IFO380 |", "|---|---|---|---|");
    for (const p of rows) L.push(`| ${p.port} | ${["VLSFO", "MGO", "IFO380"].map(g => p.grades[g] ? p.grades[g].value : "–").join(" | ")} |`);
    L.push("");
  }
  const items = m.items || [];
  L.push(`**Prices:** ${items.filter(i => !i.missing).length}/${items.length} available`, "");
  L.push("| Group | Item | Value | Source |", "|---|---|---|---|");
  for (const i of items) L.push(`| ${i.group} | ${i.name} | ${i.missing ? "❌ n/a" : i.value + (i.stale ? " (old)" : "")} | ${i.source || ""} |`);
  L.push("", "| Price source page | Result |", "|---|---|");
  for (const s of m.sources || []) L.push(`| ${s.name} | ${s.ok ? "✅ " + s.count : "❌ " + (s.error || "")} |`);
  return L.join("\n") + "\n";
}
module.exports = { markdown };
