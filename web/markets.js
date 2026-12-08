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

  const parse = html => new DOMParser().parseFromString(html.replace(/<\/(td|th|div|p|li|span|tr|h\d|b|strong|a)>/gi, " $&"), "text/html");
  const cellText = c => c.textContent.replace(/\s+/g, " ").trim();
  const tableRows = t => [...t.querySelectorAll("tr")].map(tr => [...tr.children].map(cellText));
  const pct = (v, chg) => (v != null && chg != null && v - chg) ? +(chg / (v - chg) * 100).toFixed(2) : null;

  // Google News headlines as a last resort: "... to $2,123 per 40ft", "... 1,234.5 points"
  async function headlines(query) {
    const xml = await get("https://news.google.com/rss/search?q=" + encodeURIComponent(query + " when:14d") + "&hl=en-US&gl=US&ceid=US:en");
    const d = new DOMParser().parseFromString(xml, "text/xml");
    return [...d.getElementsByTagName("item")].map(i => ({
      text: (i.getElementsByTagName("title")[0] || {}).textContent || "",
      date: Date.parse((i.getElementsByTagName("pubDate")[0] || {}).textContent || "") || 0,
    })).sort((a, b) => b.date - a.date);
  }
  async function fromHeadlines(query, re, min, max) {
    for (const h of await headlines(query)) {
      const m = h.text.match(re); if (!m) continue;
      const v = num(m[1]); if (v != null && v >= min && v <= max) return { value: v, asof: new Date(h.date).toISOString(), source: "News headline" };
    }
    return null;
  }

  // ---------------------------------------------------------------- Baltic indices
  const BALTIC = [
    ["BDI", "Baltic Dry Index", 200, 15000],
    ["BCI", "Capesize index (BCI)", 300, 30000],
    ["BPI", "Panamax index (BPI)", 200, 15000],
    ["BSI", "Supramax index (BSI)", 200, 10000],
    ["BHSI", "Handysize index (BHSI)", 150, 8000],
    ["BDTI", "Dirty tanker index (BDTI)", 300, 6000],
    ["BCTI", "Clean tanker index (BCTI)", 250, 5000],
  ];
  const LABELS = {
    BDI: "Baltic Dry Index", BCI: "(?:Baltic )?Capesize Index|\\bBCI\\b", BPI: "(?:Baltic )?Panamax Index|\\bBPI\\b",
    BSI: "(?:Baltic )?Supramax Index|\\bBSI\\b", BHSI: "(?:Baltic )?Handysize Index|\\bBHSI\\b",
    BDTI: "(?:Baltic )?Dirty Tanker Index|\\bBDTI\\b", BCTI: "(?:Baltic )?Clean Tanker Index|\\bBCTI\\b",
  };
  // "Baltic Dry Index climbs to 3336 up 41 points" (Hellenic Shipping News, daily)
  function balticFromText(text, id, min, max) {
    const lab = LABELS[id];
    let m = text.match(new RegExp("(?:" + lab + ")\\s*(?:\\(\\w+\\))?\\s*(?:climbs?|rises?|rose|gains?|gained|increased|falls?|fell|drops?|dropped|decreased|declined|eased|slips?|slipped|edges? (?:up|down)|is|was|at|stands? at)?\\s*(?:by\\s*)?(?:[\\d,.]+\\s*points?,?\\s*)?(?:to|at|reaching)?\\s*([\\d,]{3,6})(?:\\s*points)?\\s*(?:,?\\s*(up|down)\\s*([\\d,]+))?(?!\\s*5TC)(?![\\d,]*\\s*(?:dwt|mt|tonnes|%))", "i"));
    if (!m) return null;
    const v = num(m[1]); if (v == null || v < min || v > max) return null;
    const chg = m[3] ? num(m[3]) * (m[2].toLowerCase() === "down" ? -1 : 1) : null;
    return { value: v, prev: chg != null ? v - chg : null };
  }
  async function balticAll() {
    const got = {}, status = [];
    const pages = [
      ["Hellenic Shipping News", "https://www.hellenicshippingnews.com/category/shipping-news/dry-bulk-market/"],
      ["Hellenic Shipping News", "https://www.hellenicshippingnews.com/"],
    ];
    for (const [name, url] of pages) {
      try {
        const t = htmlText(await get(url)); let n = 0;
        for (const [id, , min, max] of BALTIC) if (!got[id]) { const r = balticFromText(t, id, min, max); if (r) { got[id] = { ...r, source: name }; n++; } }
        status.push({ name: name + " (Baltic indices)", url, ok: n > 0, count: n, error: n ? "" : "no index values" });
      } catch (e) { status.push({ name: name + " (Baltic indices)", url, ok: false, count: 0, error: String(e.message || e) }); }
    }
    // Trading Economics table: "Baltic Dry | 3,295.00 | | -3.00 | ..."
    if (!got.BDI) {
      const url = "https://tradingeconomics.com/commodity/baltic";
      try {
        const d = parse(await get(url));
        for (const t of d.querySelectorAll("table")) for (const r of tableRows(t)) {
          if (/^Baltic Dry$/i.test(r[0]) && !got.BDI) { const v = num(r[1]), c = num((r.slice(2).find(x => /^[+-]?\d/.test(x)) || "")); if (v >= 200) got.BDI = { value: v, prev: c != null ? v - c : null, source: "Trading Economics" }; }
        }
        status.push({ name: "Trading Economics (BDI)", url, ok: !!got.BDI, count: got.BDI ? 1 : 0, error: got.BDI ? "" : "not found" });
      } catch (e) { status.push({ name: "Trading Economics (BDI)", url, ok: false, count: 0, error: String(e.message || e) }); }
    }
    for (const [id, , min, max] of BALTIC) {
      if (got[id]) continue;
      try {
        for (const h of await headlines('"' + LABELS[id].split("|")[0].replace(/\(\?:Baltic \)\?/, "Baltic ").replace(/\\b/g, "") + '"')) {
          const r = balticFromText(h.text, id, min, max); if (r) { got[id] = { ...r, source: "News headline", asof: new Date(h.date).toISOString() }; break; }
        }
      } catch (e) { /* no headline */ }
    }
    return { got, status };
  }

  // ---------------------------------------------------------------- container indices
  const CONTAINER = [
    { id: "CONTEX", name: "New ConTex (charter rates)", unit: "points", min: 100, max: 6000, src: "VHSS",
      url: "https://www.vhss.de/en/",
      read: html => { // table header has a "ConTex" column; the first dated row holds the value
        const d = parse(html);
        for (const t of d.querySelectorAll("table")) {
          const rows = tableRows(t), h = rows.find(r => r.some(c => /^ConTex$/i.test(c)));
          if (!h) continue;
          const col = h.findIndex(c => /^ConTex$/i.test(c));
          const data = rows.filter(r => /^\d{2}\.\d{2}\.\d{4}$/.test(r[0]));
          if (data.length) return { value: num(data[0][col].replace(/\./g, "")), prev: data[1] ? num(data[1][col].replace(/\./g, "")) : null, asof: data[0][0].split(".").reverse().join("-") };
        }
        return null;
      } },
    { id: "HARPEX", name: "Harpex (charter rates)", unit: "points", min: 100, max: 8000, src: "Harper Petersen",
      url: "https://www.harperpetersen.com/harpex",
      read: html => {
        const d = parse(html);
        for (const t of d.querySelectorAll("table")) {
          const rows = tableRows(t).filter(r => /^\d{2}-\w{3}-\d{4}$/.test(r[0]));
          if (rows.length) return { value: num(rows[0][1]), prev: rows[1] ? num(rows[1][1]) : null, asof: new Date(rows[0][0]).toISOString() };
        }
        return null;
      } },
    { id: "WCI", name: "Drewry World Container Index", unit: "USD/40ft", min: 500, max: 20000, src: "Drewry",
      url: "https://www.drewry.co.uk/supply-chain-advisors/supply-chain-expertise/world-container-index-assessed-by-drewry",
      read: html => { const m = htmlText(html).match(/World Container Index[^$]{0,200}?(?:to|at|stood at)\s*\$\s?([\d,]{3,6}(?:\.\d+)?)\s*(?:per|\/)\s*40\s?-?\s?ft/i); return m ? { value: num(m[1]) } : null; },
      news: ['"World Container Index"', /(?:to|at)\s*(?:US)?\$\s?([\d,]{3,6}(?:\.\d+)?)\s*(?:per|\/|a)\s*40/i] },
    { id: "SCFI", name: "Shanghai Containerized Freight Index", unit: "points", min: 300, max: 12000, src: "SSE",
      url: "https://en.sse.net.cn/indices/scfinew.jsp",
      read: html => { const d = parse(html); for (const t of d.querySelectorAll("table")) for (const r of tableRows(t)) if (/Comprehensive Index/i.test(r[0])) { const n = r.slice(1).map(num).filter(v => v >= 300 && v <= 12000); if (n.length >= 2) return { value: n[1], prev: n[0] }; } return null; },
      news: ["SCFI points", /SCFI[^.$]{0,80}?(?:to|at|reached|of)\s*([\d,]{3,5}(?:\.\d+)?)\s*(?:points|pts)\b/i] },
    { id: "FBX", name: "Freightos Baltic Index (global)", unit: "USD/FEU", min: 300, max: 20000, src: "Freightos",
      url: "https://fbx.freightos.com/",
      read: html => { const m = htmlText(html).match(/Current FBX\s*\$\s?([\d,]{3,6}(?:\.\d+)?)/i); return m ? { value: num(m[1]) } : null; } },
  ];

  // ---------------------------------------------------------------- bunkers (Ship & Bunker)
  const GRADES = [["VLSFO", /VLSFO/i], ["HSFO", /HSFO|IFO\s?380/i], ["MGO", /MGO/i]];
  const priceCell = s => { const m = String(s).match(/\$?\s*(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?:\/mt)?\s*([+-]\s?\d[\d,]*(?:\.\d+)?|▲\s?[\d.,]+|▼\s?[\d.,]+|—)?/); if (!m) return null; const v = num(m[1]); let c = m[2] && m[2] !== "—" ? num(m[2].replace("▲", "").replace("▼", "-")) : (m[2] === "—" ? 0 : null); return v >= 150 && v <= 4000 ? { value: v, change: c } : null; };
  function shipAndBunker(html) {
    const d = parse(html), rows = [], seen = new Set();
    const text = htmlText(html);
    // global averages appear as text blocks: "Global Average VLSFO Dec 7 $873.50/mt +9.00 ... HSFO $661.50 +3.00 MGO $1,333.50 -10.00"
    for (const [label, name] of [["Global Average", "Global average"], ["Global 20 Ports", "Global 20 ports average"], ["Global 4 Ports", "Global 4 ports average"]]) {
      const m = text.match(new RegExp(label + "\\s*VLSFO\\s*(\\w{3} \\d{1,2})\\s*(\\$[\\d,.]+/mt\\s*(?:[+-][\\d,.]+|—)?).{0,120}?HSFO\\s*(\\$[\\d,.]+\\s*(?:[+-][\\d,.]+|—)?)\\s*MGO\\s*(\\$[\\d,.]+\\s*(?:[+-][\\d,.]+|—)?)"));
      if (m) { rows.push({ port: name, avg: true, date: m[1], grades: { VLSFO: priceCell(m[2]), HSFO: priceCell(m[3]), MGO: priceCell(m[4]) } }); seen.add(name); }
    }
    for (const t of d.querySelectorAll("table")) {
      const r = tableRows(t); if (r.length < 2) continue;
      const head = r[0], cols = head.map(c => (GRADES.find(g => g[1].test(c)) || [null])[0]);
      if (!/port/i.test(head[0]) || !cols.some(Boolean)) continue;
      for (const row of r.slice(1)) {
        const port = row[0]; if (!port || seen.has(port) || /subscribe|sign in/i.test(row.join(" "))) continue;
        const g = {}; cols.forEach((gr, i) => { if (gr && row[i]) { const p = priceCell(row[i]); if (p) g[gr] = p; } });
        if (Object.keys(g).length) { seen.add(port); rows.push({ port, avg: /average/i.test(port), date: row[row.length - 1], grades: g }); }
      }
    }
    return rows;
  }
  const OPA = { VLSFO_SGSIN_USD: ["Singapore", "VLSFO"], VLSFO_NLRTM_USD: ["Rotterdam", "VLSFO"], VLSFO_AEFJR_USD: ["Fujairah", "VLSFO"], MGO_05S_SGSIN_USD: ["Singapore", "MGO"], MGO_05S_NLRTM_USD: ["Rotterdam", "MGO"], HFO_380_SGSIN_USD: ["Singapore", "HSFO"], HFO_380_NLRTM_USD: ["Rotterdam", "HSFO"] };
  async function oilPriceApi(key) {
    const by = {};
    for (const [code, [port, g]] of Object.entries(OPA)) {
      try {
        const dd = JSON.parse(await get("https://api.oilpriceapi.com/v1/prices/latest?by_code=" + code, { Authorization: "Token " + key, Accept: "application/json" })).data;
        if (dd && dd.price != null) (by[port] || (by[port] = { port, grades: {} })).grades[g] = { value: dd.price, change: null };
      } catch (e) { /* not in plan */ }
    }
    return Object.values(by);
  }

  // ---------------------------------------------------------------- refresh
  async function refresh() {
    const started = Date.now(), Hs = hist(), groups = {}, status = [];
    const add = (g, it) => (groups[g] || (groups[g] = [])).push(it);
    const prevData = stored();
    const prevItem = id => prevData && prevData.groups.flatMap(g => g.items).find(i => i.id === id);
    const index = (group, id, name, unit, r, source) => {
      if (r && r.value != null) {
        const h = remember(Hs, id, r.value, r.asof);
        const prev = r.prev != null ? r.prev : h.prev;
        add(group, { id, name, unit, value: r.value, prev, spark: h.spark, source: r.source || source, asof: r.asof || null });
      } else {
        const o = prevItem(id);
        add(group, o && o.value != null ? { ...o, stale: true } : { id, name, unit, value: null, missing: true });
      }
    };

    const tasks = [];
    // 1. bunkers
    let bunkerRows = [], bunkerSrc = "";
    tasks.push((async () => {
      const url = "https://shipandbunker.com/prices";
      try {
        bunkerRows = shipAndBunker(await get(url)); bunkerSrc = "Ship & Bunker";
        status.push({ name: "Ship & Bunker (bunker prices)", url, ok: bunkerRows.length > 0, count: bunkerRows.length, error: bunkerRows.length ? "" : "no prices found" });
      } catch (e) { status.push({ name: "Ship & Bunker (bunker prices)", url, ok: false, count: 0, error: String(e.message || e) }); }
      const key = (localStorage.opaKey || "").trim();
      if (key) {
        const extra = await oilPriceApi(key);
        for (const r of extra) { const have = bunkerRows.find(b => b.port === r.port); if (have) { for (const g in r.grades) if (!have.grades[g]) have.grades[g] = r.grades[g]; } else bunkerRows.push(r); }
        status.push({ name: "OilPriceAPI", url: "https://www.oilpriceapi.com", ok: extra.length > 0, count: extra.length, error: extra.length ? "" : "no prices for this key" });
        if (extra.length) bunkerSrc += (bunkerSrc ? ", " : "") + "OilPriceAPI";
      }
    })());
    // 2. Baltic
    let baltic = { got: {} };
    tasks.push(balticAll().then(b => { baltic = b; status.push(...b.status); }));
    // 3. container indices
    const cont = {};
    for (const c of CONTAINER) tasks.push((async () => {
      try { const r = c.read(await get(c.url)); if (r && r.value >= c.min && r.value <= c.max) { cont[c.id] = { ...r, source: c.src }; status.push({ name: c.name, url: c.url, ok: true, count: 1 }); return; } status.push({ name: c.name, url: c.url, ok: false, count: 0, error: "value not on page" }); }
      catch (e) { status.push({ name: c.name, url: c.url, ok: false, count: 0, error: String(e.message || e) }); }
      if (c.news) { try { const r = await fromHeadlines(c.news[0], c.news[1], c.min, c.max); if (r) cont[c.id] = r; } catch (e) { } }
    })());
    // 4. Yahoo
    const yq = {};
    let yi = 0;
    tasks.push(Promise.all(Array.from({ length: 4 }, async () => { while (yi < YAHOO.length) { const sym = YAHOO[yi++][1]; try { yq[sym] = await yahoo(sym); } catch (e) { } } })));
    await Promise.all(tasks);

    for (const [id, name] of BALTIC) index("Baltic indices", id, name, "points", baltic.got[id]);
    for (const c of CONTAINER) index("Container indices", c.id, c.name, c.unit, cont[c.id]);
    for (const [g, sym, name, unit] of YAHOO) {
      if (yq[sym]) add(g, { id: sym, name, unit, ...yq[sym] });
      else { const o = prevItem(sym); if (o) add(g, { ...o, stale: true }); }
    }
    const yOk = Object.keys(yq).length;
    status.push({ name: "Yahoo Finance", url: "https://finance.yahoo.com", ok: yOk > 0, count: yOk, error: yOk ? "" : "no prices" });

    for (const r of bunkerRows) for (const [g, c] of Object.entries(r.grades)) {
      const h = remember(Hs, "bunker:" + r.port + ":" + g, c.value);
      c.prev = c.change != null ? c.value - c.change : h.prev;
      c.change_pct = c.prev ? +((c.value - c.prev) / c.prev * 100).toFixed(2) : null;
    }
    try { localStorage.mhist = JSON.stringify(Hs); } catch (e) {}
    const order = ["Baltic indices", "Container indices", "Energy", "Freight funds", "Commodities", "Shipping shares", "Currencies"];
    const data = {
      updated: new Date().toISOString(), ms: Date.now() - started,
      bunkers: { rows: bunkerRows, source: bunkerSrc, date: (bunkerRows.find(r => r.date) || {}).date || "" },
      groups: order.filter(g => groups[g]).map(g => ({ name: g, items: groups[g].map(it => ({ ...it, change_pct: it.value != null && it.prev ? +((it.value - it.prev) / it.prev * 100).toFixed(2) : null })) })),
      sources: status,
    };
    if (!bunkerRows.length && prevData && prevData.bunkers && prevData.bunkers.rows.length) data.bunkers = { ...prevData.bunkers, stale: true };
    try { localStorage.markets = JSON.stringify(data); } catch (e) {}
    return data;
  }
  function stored() { try { return JSON.parse(localStorage.markets || "null"); } catch (e) { return null; } }

  return { refresh, stored, GRADES, shipAndBunker, balticFromText, CONTAINER, htmlText };
})();
