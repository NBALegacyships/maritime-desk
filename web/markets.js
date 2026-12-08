/* Markets: bunker prices, Baltic dry & tanker indices, container indices,
   energy, commodities, shipping shares and FX.
   Free public pages are read and checked against sane ranges, so a page
   that changes layout shows "not available" instead of a wrong number. */
"use strict";
const MARKETS = (() => {
  const H = { "Accept-Language": "en-GB,en;q=0.9" };

  // ---------------------------------------------------------------- helpers
  const num = s => { if (s == null) return null; const v = parseFloat(String(s).replace(/[,\s]/g, "")); return isFinite(v) ? v : null; };
  function htmlText(html) {
    // a space before each closing tag keeps table cells apart ("1450.12 1420.55")
    const d = new DOMParser().parseFromString(html.replace(/<\/(td|th|div|p|li|span|tr|h\d|b|strong|a|dd|dt)>/gi, " $&"), "text/html");
    d.querySelectorAll("script,style,noscript,svg").forEach(e => e.remove());
    return (d.body ? d.body.textContent : "").replace(/ /g, " ").replace(/\s+/g, " ");
  }
  // numbers found within `win` characters after each match of `label`
  function after(text, label, min, max, win = 80) {
    const re = new RegExp(label.source, "gi"); let m;
    while ((m = re.exec(text))) {
      const seg = text.slice(m.index + m[0].length, m.index + m[0].length + win);
      const nums = (seg.match(/-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?/g) || []).map(num).filter(v => v != null && v >= min && v <= max);
      if (nums.length) return nums;
    }
    return null;
  }
  async function get(url, headers) {
    const r = await P.http(url, { headers: { ...H, ...(headers || {}) } });
    if (!r.status || r.status >= 400) throw new Error("HTTP " + r.status);
    if (!r.body || r.body.length < 20) throw new Error("empty page");
    return r.body;
  }
  const today = () => new Date().toISOString().slice(0, 10);
  function hist() { try { return JSON.parse(localStorage.mhist || "{}"); } catch (e) { return {}; } }
  // remember one value per day for indices that have no history of their own
  function remember(H, id, v, asof) {
    const day = (asof || today()).slice(0, 10), h = H[id] || (H[id] = []);
    const i = h.findIndex(x => x[0] === day);
    if (i >= 0) h[i][1] = v; else h.push([day, v]);
    h.sort((a, b) => a[0].localeCompare(b[0])); if (h.length > 90) h.splice(0, h.length - 90);
    const prev = h.length > 1 ? h[h.length - 2][1] : null;
    return { prev, spark: h.map(x => x[1]) };
  }

  // ---------------------------------------------------------------- Yahoo Finance
  const YAHOO = [
    ["Energy", "BZ=F", "Brent crude", "USD/bbl"],
    ["Energy", "CL=F", "WTI crude", "USD/bbl"],
    ["Energy", "HO=F", "Gasoil / ULSD (NY)", "USD/gal"],
    ["Energy", "RB=F", "Gasoline (RBOB)", "USD/gal"],
    ["Energy", "NG=F", "Natural gas (Henry Hub)", "USD/MMBtu"],
    ["Energy", "TTF=F", "Natural gas (Dutch TTF)", "EUR/MWh"],
    ["Commodities", "TIO=F", "Iron ore 62% Fe", "USD/t"],
    ["Commodities", "MTF=F", "Coal (Rotterdam API2)", "USD/t"],
    ["Commodities", "ZW=F", "Wheat", "USc/bu"],
    ["Commodities", "ZC=F", "Corn", "USc/bu"],
    ["Commodities", "ZS=F", "Soybeans", "USc/bu"],
    ["Commodities", "SB=F", "Sugar", "USc/lb"],
    ["Commodities", "HG=F", "Copper", "USD/lb"],
    ["Commodities", "ALI=F", "Aluminium", "USD/t"],
    ["Commodities", "GC=F", "Gold", "USD/oz"],
    ["Freight funds", "BDRY", "Dry bulk freight ETF (BDRY)", "USD"],
    ["Freight funds", "BWET", "Tanker freight ETF (BWET)", "USD"],
    ["Shipping shares", "FRO", "Frontline", "USD"],
    ["Shipping shares", "DHT", "DHT Holdings", "USD"],
    ["Shipping shares", "STNG", "Scorpio Tankers", "USD"],
    ["Shipping shares", "SBLK", "Star Bulk", "USD"],
    ["Shipping shares", "GNK", "Genco", "USD"],
    ["Shipping shares", "ZIM", "ZIM", "USD"],
    ["Shipping shares", "MATX", "Matson", "USD"],
    ["Shipping shares", "SCI.NS", "Shipping Corp of India", "INR"],
    ["Shipping shares", "GESHIP.NS", "Great Eastern Shipping", "INR"],
    ["Currencies", "INR=X", "USD / INR", "INR"],
    ["Currencies", "EURUSD=X", "EUR / USD", "USD"],
    ["Currencies", "SGD=X", "USD / SGD", "SGD"],
    ["Currencies", "CNY=X", "USD / CNY", "CNY"],
  ];
  async function yahoo(sym) {
    let err;
    for (const host of ["query1", "query2"]) {
      try {
        const body = await get(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1mo&interval=1d`, { Accept: "application/json" });
        const res = JSON.parse(body).chart.result[0], meta = res.meta;
        const closes = ((res.indicators.quote[0] || {}).close || []).filter(c => c != null);
        const value = meta.regularMarketPrice ?? closes[closes.length - 1];
        if (value == null) throw new Error("no price");
        const prev = closes.length >= 2 ? (Math.abs(closes[closes.length - 1] - value) < 1e-9 ? closes[closes.length - 2] : closes[closes.length - 1]) : meta.chartPreviousClose;
        return { value, prev, spark: closes.slice(-22), asof: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null, source: "Yahoo Finance" };
      } catch (e) { err = e; }
    }
    throw err;
  }

  // ---------------------------------------------------------------- Baltic indices
  const BALTIC = [
    ["BDI", "Baltic Dry Index", /Baltic Dry(?: Index)?|\bBDI\b/, 200, 15000],
    ["BCI", "Capesize index (BCI)", /\bBCI\b|Capesize index/, 100, 30000],
    ["BPI", "Panamax index (BPI)", /\bBPI\b|Panamax index/, 100, 15000],
    ["BSI", "Supramax index (BSI)", /\bBSI\b|Supramax index/, 100, 10000],
    ["BHSI", "Handysize index (BHSI)", /\bBHSI\b|Handysize index/, 100, 8000],
    ["BDTI", "Dirty tanker index (BDTI)", /\bBDTI\b|Baltic Dirty Tanker(?: Index)?|dirty tanker index/, 200, 6000],
    ["BCTI", "Clean tanker index (BCTI)", /\bBCTI\b|Baltic Clean Tanker(?: Index)?|clean tanker index/, 200, 5000],
  ];
  const BALTIC_PAGES = [
    ["Hellenic Shipping News", "https://www.hellenicshippingnews.com/"],
    ["Trading Economics", "https://tradingeconomics.com/commodity/baltic"],
    ["Hellenic Shipping News (dry bulk)", "https://www.hellenicshippingnews.com/category/shipping-news/dry-bulk-market/"],
    ["Hellenic Shipping News (tankers)", "https://www.hellenicshippingnews.com/category/shipping-news/hellenic-shipping-news/tanker-market/"],
  ];

  // ---------------------------------------------------------------- container indices
  const CONTAINER = [
    { id: "CONTEX", name: "New ConTex (charter rates)", unit: "points", min: 100, max: 6000,
      pages: [["VHSS", "https://www.vhss.de/en/"], ["VHSS", "https://www.vhss.de/"]], label: /New ConTex|ConTex/ },
    { id: "HARPEX", name: "Harpex (charter rates)", unit: "points", min: 100, max: 8000,
      pages: [["Harper Petersen", "https://www.harperpetersen.com/harpex"]], label: /HARPEX(?: Index)?/ },
    { id: "WCI", name: "Drewry World Container Index", unit: "USD/40ft", min: 500, max: 20000,
      pages: [["Drewry", "https://www.drewry.co.uk/supply-chain-advisors/supply-chain-expertise/world-container-index-assessed-by-drewry"]],
      parse: t => { const m = t.match(/(?:World Container Index|WCI)[^$]{0,260}?\$\s?([\d,]{3,6}(?:\.\d+)?)\s*(?:per|\/)\s*40\s?-?\s?ft/i) || t.match(/composite[^$]{0,200}?\$\s?([\d,]{3,6})/i); return m ? [num(m[1])] : null; } },
    { id: "SCFI", name: "Shanghai Containerized Freight Index", unit: "points", min: 300, max: 12000,
      pages: [["SSE", "https://en.sse.net.cn/indices/scfinew.jsp"]], label: /Comprehensive Index/, win: 240, pick: "second" },
    { id: "FBX", name: "Freightos Baltic Index (global)", unit: "USD/FEU", min: 300, max: 20000,
      pages: [["Freightos", "https://fbx.freightos.com/"], ["Freightos", "https://www.freightos.com/enterprise/terminal/freightos-baltic-index-global-container-pricing-index/"]],
      parse: t => { const m = t.match(/FBX(?:\s*Global(?:\s*Container)?(?:\s*Index)?)?[^$]{0,120}?\$\s?([\d,]{3,6})/i); return m ? [num(m[1])] : null; } },
  ];

  // ---------------------------------------------------------------- bunkers
  const PORTS = ["Singapore", "Rotterdam", "Fujairah", "Houston", "Gibraltar", "Antwerp", "Hong Kong", "Shanghai", "Busan", "Tokyo",
    "Istanbul", "Piraeus", "Algeciras", "Panama", "Santos", "Los Angeles", "New York", "Mumbai", "Colombo", "Durban", "Zhoushan",
    "Las Palmas", "Malta", "Port Louis", "Global 20", "G20", "Global Average", "Global 4", "G4"];
  const GRADES = [["VLSFO", /VLSFO|0\.5\s*%|LSFO/i], ["MGO", /LSMGO|MGO|Marine Gas ?Oil/i], ["IFO380", /IFO\s?380|HSFO|380\s?cst/i]];
  const BUNKER_PAGES = [
    ["Ship & Bunker", "https://shipandbunker.com/prices"],
    ["Ship & Bunker (G20)", "https://shipandbunker.com/prices/av/global/av-g20-global-20-ports-average"],
    ["Bunker Index", "https://www.bunkerindex.com/prices/"],
  ];
  function parseBunkerTables(html) {
    const d = new DOMParser().parseFromString(html, "text/html");
    const out = {}; // port -> grade -> value
    for (const table of d.querySelectorAll("table")) {
      // grade for the whole table, from a heading or caption close before it
      let ctx = "", el = table;
      for (let k = 0; k < 6 && el && !ctx; k++) { let s = el.previousElementSibling; while (s && !ctx) { const t = s.textContent || ""; if (GRADES.some(g => g[1].test(t)) && t.length < 400) ctx = t; s = s.previousElementSibling; } el = el.parentElement; }
      const cap = (table.querySelector("caption, thead") || {}).textContent || "";
      const rows = [...table.querySelectorAll("tr")].map(tr => [...tr.querySelectorAll("th,td")].map(c => c.textContent.replace(/\s+/g, " ").trim()));
      if (rows.length < 2) continue;
      const head = rows.find(r => r.some(c => GRADES.some(g => g[1].test(c)))) || rows[0];
      const colGrade = head.map(c => { const g = GRADES.find(g => g[1].test(c)); return g ? g[0] : null; });
      const tableGrade = (GRADES.find(g => g[1].test(cap)) || GRADES.find(g => g[1].test(ctx)) || [null])[0];
      for (const r of rows) {
        if (r === head || !r.length) continue;
        const port = PORTS.find(p => r[0].toLowerCase().includes(p.toLowerCase())) || (r[1] && PORTS.find(p => r[1].toLowerCase().includes(p.toLowerCase())));
        if (!port) continue;
        r.forEach((c, i) => {
          const v = num((c.match(/\d{3,4}(?:\.\d+)?/) || [])[0]);
          if (v == null || v < 150 || v > 3000) return;
          const g = colGrade[i] || (colGrade.some(Boolean) ? null : tableGrade);
          if (!g) return;
          const P_ = out[port] || (out[port] = {});
          if (P_[g] == null) P_[g] = v;
        });
      }
    }
    return out;
  }
  // last resort: "Singapore VLSFO ... $567/mt" in page text
  function parseBunkerText(text) {
    const out = {};
    for (const port of PORTS) for (const [g, re] of GRADES) {
      const m = text.match(new RegExp(port + "[^.$]{0,60}?(?:" + re.source + ")[^$\\d]{0,40}\\$?\\s?(\\d{3,4}(?:\\.\\d+)?)\\s*(?:/mt|per (?:metric )?tonne|/t)", "i"));
      if (m) { const v = num(m[m.length - 1]); if (v >= 150 && v <= 3000) (out[port] || (out[port] = {}))[g] = v; }
    }
    return out;
  }

  // optional: OilPriceAPI key entered in Settings
  const OPA_CODES = ["VLSFO_SGSIN_USD", "VLSFO_NLRTM_USD", "VLSFO_AEFJR_USD", "MGO_05S_SGSIN_USD", "MGO_05S_NLRTM_USD", "HFO_380_SGSIN_USD", "HFO_380_NLRTM_USD"];
  async function oilPriceApi(key) {
    const out = {};
    for (const code of OPA_CODES) {
      try {
        const body = await get("https://api.oilpriceapi.com/v1/prices/latest?by_code=" + code, { Authorization: "Token " + key, Accept: "application/json" });
        const d = JSON.parse(body).data; if (!d || d.price == null) continue;
        const port = /SGSIN/.test(code) ? "Singapore" : /NLRTM/.test(code) ? "Rotterdam" : "Fujairah";
        const g = /VLSFO/.test(code) ? "VLSFO" : /MGO/.test(code) ? "MGO" : "IFO380";
        (out[port] || (out[port] = {}))[g] = d.price;
      } catch (e) { /* code not in plan */ }
    }
    return out;
  }

  // ---------------------------------------------------------------- refresh
  async function refresh() {
    const started = Date.now();
    const Hs = hist(), groups = {}, status = [];
    const add = (g, it) => (groups[g] || (groups[g] = [])).push(it);
    const cache = new Map();
    const page = (url) => { if (!cache.has(url)) cache.set(url, get(url).then(h => ({ html: h, text: htmlText(h) }))); return cache.get(url); };
    const prevData = stored();
    const prevItem = id => prevData && prevData.groups.flatMap(g => g.items).find(i => i.id === id);

    // 1. bunkers
    const bunkers = {}; let bunkerSrc = [];
    const key = (localStorage.opaKey || "").trim();
    if (key) { try { const o = await oilPriceApi(key); if (Object.keys(o).length) { Object.assign(bunkers, o); bunkerSrc.push("OilPriceAPI"); } } catch (e) {} }
    for (const [name, url] of BUNKER_PAGES) {
      try {
        const p = await page(url);
        let found = parseBunkerTables(p.html);
        if (!Object.keys(found).length) found = parseBunkerText(p.text);
        let n = 0;
        for (const [port, g] of Object.entries(found)) for (const [gr, v] of Object.entries(g)) { const b = bunkers[port] || (bunkers[port] = {}); if (b[gr] == null) { b[gr] = v; n++; } }
        status.push({ name: name + " bunkers", url, ok: n > 0, count: n, error: n ? "" : "no prices found on page" });
        if (n) bunkerSrc.push(name.replace(/ \(.*/, ""));
      } catch (e) { status.push({ name: name + " bunkers", url, ok: false, count: 0, error: String(e.message || e) }); }
    }
    const bunkerRows = Object.entries(bunkers).map(([port, g]) => {
      const row = { port, grades: {} };
      for (const [gr] of GRADES) if (g[gr] != null) { const r = remember(Hs, "bunker:" + port + ":" + gr, g[gr]); row.grades[gr] = { value: g[gr], prev: r.prev, change_pct: r.prev ? +((g[gr] - r.prev) / r.prev * 100).toFixed(2) : null }; }
      return row;
    }).filter(r => Object.keys(r.grades).length)
      .sort((a, b) => (PORTS.indexOf(a.port) - PORTS.indexOf(b.port)));

    // 2. Baltic indices
    const baltic = {};
    for (const [name, url] of BALTIC_PAGES) {
      if (BALTIC.every(b => baltic[b[0]])) break;
      try {
        const p = await page(url); let n = 0;
        for (const [id, , label, min, max] of BALTIC) {
          if (baltic[id]) continue;
          const v = after(p.text, label, min, max, 60);
          if (v) { baltic[id] = { value: v[0], source: name }; n++; }
        }
        status.push({ name: name + " (Baltic)", url, ok: n > 0, count: n, error: n ? "" : "no index values found" });
      } catch (e) { status.push({ name: name + " (Baltic)", url, ok: false, count: 0, error: String(e.message || e) }); }
    }
    for (const [id, name, , ,] of BALTIC) {
      const b = baltic[id];
      if (b) { const r = remember(Hs, id, b.value); add("Baltic indices", { id, name, unit: "points", value: b.value, prev: r.prev, spark: r.spark, source: b.source }); }
      else { const o = prevItem(id); add("Baltic indices", o && o.value != null ? { ...o, stale: true } : { id, name, unit: "points", value: null, source: "", missing: true }); }
    }

    // 3. container indices
    for (const c of CONTAINER) {
      let got = null;
      for (const [src, url] of c.pages) {
        try {
          const p = await page(url);
          const vals = c.parse ? c.parse(p.text) : after(p.text, c.label, c.min, c.max, c.win || 80);
          const ok = vals && vals.filter(v => v >= c.min && v <= c.max);
          if (ok && ok.length) { got = { value: c.pick === "second" && ok.length > 1 ? ok[1] : ok[0], source: src }; status.push({ name: c.name, url, ok: true, count: 1 }); break; }
          status.push({ name: c.name, url, ok: false, count: 0, error: "value not found on page" });
        } catch (e) { status.push({ name: c.name, url, ok: false, count: 0, error: String(e.message || e) }); }
      }
      if (got) { const r = remember(Hs, c.id, got.value); add("Container indices", { id: c.id, name: c.name, unit: c.unit, value: got.value, prev: r.prev, spark: r.spark, source: got.source }); }
      else { const o = prevItem(c.id); add("Container indices", o && o.value != null ? { ...o, stale: true } : { id: c.id, name: c.name, unit: c.unit, value: null, missing: true }); }
    }

    // 4. Yahoo instruments, 4 at a time
    let i = 0, yOk = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (i < YAHOO.length) {
        const [g, sym, name, unit] = YAHOO[i++];
        try { const q = await yahoo(sym); yOk++; add(g, { id: sym, name, unit, ...q }); }
        catch (e) { const o = prevItem(sym); if (o) add(g, { ...o, stale: true }); }
      }
    }));
    status.push({ name: "Yahoo Finance", url: "https://finance.yahoo.com", ok: yOk > 0, count: yOk, error: yOk ? "" : "no prices" });

    try { localStorage.mhist = JSON.stringify(Hs); } catch (e) {}
    const order = ["Baltic indices", "Container indices", "Energy", "Freight funds", "Commodities", "Shipping shares", "Currencies"];
    for (const g of Object.keys(groups)) { const idx = YAHOO.map(y => y[1]); groups[g].sort((a, b) => idx.indexOf(a.id) - idx.indexOf(b.id)); }
    const data = {
      updated: new Date().toISOString(), ms: Date.now() - started,
      bunkers: { rows: bunkerRows, source: [...new Set(bunkerSrc)].join(", ") },
      groups: order.filter(g => groups[g]).map(g => ({ name: g, items: groups[g].map(it => ({ ...it, change_pct: it.value != null && it.prev ? +((it.value - it.prev) / it.prev * 100).toFixed(2) : null })) })),
      sources: status,
    };
    if (!bunkerRows.length && prevData && prevData.bunkers && prevData.bunkers.rows.length) data.bunkers = { ...prevData.bunkers, stale: true };
    try { localStorage.markets = JSON.stringify(data); } catch (e) {}
    return data;
  }
  function stored() { try { return JSON.parse(localStorage.markets || "null"); } catch (e) { return null; } }

  return { refresh, stored, GRADES, parseBunkerTables, parseBunkerText, after, htmlText,
    pages: () => [...BUNKER_PAGES, ...BALTIC_PAGES, ...CONTAINER.flatMap(c => c.pages)] };
})();
