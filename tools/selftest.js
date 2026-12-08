// Runs the shared app in Chromium with real network access, waits for one
// full refresh, then writes report.json, a Markdown summary, screenshots and
// the raw body of every page fetched (for fixing parsers).
// Usage: node tools/selftest.js [outDir]
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const OUT = path.resolve(process.argv[2] || "selftest-out");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
fs.mkdirSync(path.join(OUT, "raw"), { recursive: true });
const slug = u => u.replace(/^https?:\/\//, "").replace(/[^a-z0-9]+/gi, "_").slice(0, 120);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 412, height: 900 }, deviceScaleFactor: 1 });
  page.on("pageerror", e => console.log("PAGE ERROR:", e.message));
  const mock = process.env.MOCK ? require("./mock") : null;
  await page.exposeFunction("__nodeHttp", async (url, headers) => {
    if (mock) { const b = mock(url); return b ? { status: 200, body: b, url } : { status: 404, body: "not found " + "x".repeat(300), url }; }
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 30000);
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/xml,application/rss+xml,application/json;q=0.9,*/*;q=0.8", "Accept-Language": "en-GB,en;q=0.9", ...headers }, signal: ctl.signal, redirect: "follow" });
      const body = await r.text();
      fs.writeFileSync(path.join(OUT, "raw", slug(url) + ".txt"), `${r.status} ${r.url}\n\n` + body);
      return { status: r.status, body, url: r.url };
    } catch (e) {
      fs.writeFileSync(path.join(OUT, "raw", slug(url) + ".txt"), `ERR ${e.cause ? e.cause.code || e.cause.message : e.message}`);
      return { status: 0, body: String(e.cause ? e.cause.code || e.cause.message : e.message), url };
    } finally { clearTimeout(t); }
  });
  await page.goto("file://" + path.resolve(__dirname, "..", "web", "index.html") + "#news&selftest");
  await page.waitForFunction(() => window.__selftest, null, { timeout: 280000 });
  const report = await page.evaluate(() => window.__selftest);
  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 1));
  for (const tab of ["news", "alerts", "bunkers", "markets", "settings"]) {
    await page.evaluate(t => showTab(t), tab); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `browser-${tab}.png`) });
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, "summary.md"), require("./summary").markdown(report, "Live source test"));
  console.log(require("./summary").markdown(report, "Live source test"));
  process.exit(report.news && report.news.count > 0 ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
