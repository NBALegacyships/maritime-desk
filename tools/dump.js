// Prints the tables and keyword context of selected raw pages into the log,
// so the price readers can be checked against the real page layout.
// Usage: node tools/dump.js selftest-out/raw
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const dir = process.argv[2];
const PICK = /hellenicshippingnews_com_\.txt|sse_net_cn|drewry|news_google_com_rss_search_q_(?:%22|SCFI)/;
const KEYS = /BDI|BCI|BPI|BSI|BHSI|BDTI|BCTI|Baltic|ConTex|HARPEX|Comprehensive|VLSFO|MGO|IFO|World Container Index|FBX/g;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  for (const f of fs.readdirSync(dir).filter(f => PICK.test(f))) {
    const raw = fs.readFileSync(path.join(dir, f), "utf8");
    const out = await p.evaluate(([html, keys]) => {
      const d = new DOMParser().parseFromString(html.replace(/<\/(td|th|div|p|li|span|tr|h\d|b|strong|a)>/gi, " $&"), "text/html");
      const tables = [...d.querySelectorAll("table")].slice(0, 8).map((t, i) => {
        let prev = t.previousElementSibling, head = "";
        for (let k = 0; k < 3 && prev; k++, prev = prev.previousElementSibling) head = (prev.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80) + " / " + head;
        return `TABLE ${i} [before: ${head}] class=${t.className}\n` + [...t.querySelectorAll("tr")].slice(0, 30).map(tr => "  " + [...tr.children].map(c => c.textContent.replace(/\s+/g, " ").trim()).join(" | ")).join("\n");
      });
      d.querySelectorAll("script,style").forEach(e => e.remove());
      const text = d.body.textContent.replace(/\s+/g, " ");
      const re = new RegExp(keys, "g"); let m, ctx = [], n = 0;
      while ((m = re.exec(text)) && n < 14) { ctx.push("  …" + text.slice(Math.max(0, m.index - 60), m.index + 140) + "…"); n++; re.lastIndex = m.index + 140; }
      return tables.join("\n") + "\nCONTEXT\n" + ctx.join("\n");
    }, [raw.slice(raw.indexOf("\n\n") + 2), KEYS.source]);
    const hints = (raw.match(/(?:url\s*[:=]\s*["'][^"']{4,160}["'])|(?:\$\.(?:get|post|ajax|getJSON)\s*\([^)]{0,200})|(?:fetch\(["'][^"']+)|(?:src=["'][^"']*(?:chart|index|scfi|wci|datawrapper|infogram)[^"']*["'])/gi) || []).slice(0, 25);
    const links = (raw.match(/href=["'][^"']*(?:tanker|baltic|indices)[^"']*["']/gi) || []).slice(0, 15);
    console.log(`\n========== ${f}\nHINTS ${hints.join("\n  ")}\nLINKS ${links.join("\n  ")} (${raw.length} bytes, ${raw.split("\n")[0]})\n${out}`);
  }
  await b.close();
})();
