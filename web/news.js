/* News: fetch RSS/Atom feeds, tag stories, flag alerts, keep a 10-day archive. */
"use strict";
const NEWS = (() => {
  const gnews = q => "https://news.google.com/rss/search?q=" + encodeURIComponent(q + " when:2d") + "&hl=en-IN&gl=IN&ceid=IN:en";

  // name, url. A source that fails is skipped and shown as ✗ in Settings.
  const SOURCES = [
    ["gCaptain", "https://gcaptain.com/feed/"],
    ["Splash247", "https://splash247.com/feed/"],
    ["Maritime Executive", "https://maritime-executive.com/articles.rss"],
    ["Hellenic Shipping News", "https://www.hellenicshippingnews.com/feed/"],
    ["Safety4Sea", "https://safety4sea.com/feed/"],
    ["Offshore Energy", "https://www.offshore-energy.biz/feed/"],
    ["Marine Insight", "https://www.marineinsight.com/feed/"],
    ["The Loadstar", "https://theloadstar.com/feed/"],
    ["Container News", "https://container-news.com/feed/"],
    ["Seatrade Maritime", "https://www.seatrade-maritime.com/rss.xml"],
    ["Maritime Gateway", "https://www.maritimegateway.com/feed/"],
    ["Manifold Times", "https://www.manifoldtimes.com/feed/"],
    ["MarineLink", "https://www.marinelink.com/news/rss"],
    ["Ship & Bunker", "https://shipandbunker.com/news/feed"],
    ["World Maritime News", "https://www.offshore-energy.biz/maritime/feed/"],
    ["Seanews", "https://seanews.co.uk/feed/"],
    ["Marine Log", "https://www.marinelog.com/feed/"],
    ["Ajot", "https://www.ajot.com/rss/news.xml"],
    ["Baird Maritime", "https://www.bairdmaritime.com/feed/"],
    ["Google News · dry bulk", gnews('dry bulk OR capesize OR panamax OR "Baltic Dry"')],
    ["Google News · tankers", gnews("tanker rates OR VLCC OR suezmax OR aframax")],
    ["Google News · bunkers", gnews('bunker fuel OR VLSFO OR "marine fuel"')],
    ["Google News · containers", gnews('container shipping rates OR "freight rates" OR liner')],
    ["Google News · India shipping", gnews('India shipping OR "DG Shipping" OR "Indian ports"')],
    ["Google News · Lloyd's List & TradeWinds", gnews("site:lloydslist.com OR site:tradewindsnews.com")],
    ["Google News · Safety4Sea & Riviera", gnews("site:safety4sea.com OR site:rivieramm.com")],
    ["Google News · security", gnews('ship attack OR piracy OR "Red Sea" shipping OR vessel seized')],
  ];

  const rx = words => new RegExp("\\b(" + words.join("|") + ")\\b", "i");
  const CATS = {
    drybulk: rx(["dry ?bulk", "bulkers?", "bulk carriers?", "capesizes?", "panamax(es)?", "kamsarmax", "supramax(es)?", "ultramax", "handysizes?", "handymax", "baltic dry", "BDI", "iron ore", "coal", "grains?", "bauxite"]),
    tankers: rx(["tankers?", "VLCCs?", "ULCC", "suezmax(es)?", "aframax(es)?", "LR1", "LR2", "MR tankers?", "product tankers?", "crude carriers?", "LNG carriers?", "LPG carriers?", "VLGCs?", "shadow fleet", "dark fleet", "BDTI", "BCTI"]),
    bunkers: rx(["bunkers?", "bunkering", "VLSFO", "HSFO", "LSMGO", "MGO", "marine fuels?", "marine gasoil", "fuel oil", "IFO ?380", "methanol", "ammonia", "scrubbers?", "FuelEU", "EU ETS"]),
    containers: rx(["containers?", "containerships?", "TEUs?", "FEUs?", "liners?", "Maersk", "MSC", "CMA CGM", "Hapag-Lloyd", "COSCO", "Ocean Network Express", "Evergreen", "ZIM", "freight rates?", "SCFI", "WCI", "Drewry", "ConTex", "Harpex"]),
    commodities: rx(["iron ore", "coal", "grains?", "wheat", "corn", "soy(beans?)?", "steel", "copper", "crude oil", "brent", "WTI", "OPEC\\+?", "LNG", "LPG", "fertili[sz]ers?", "bauxite", "nickel", "sugar"]),
    ports: rx(["ports?", "terminals?", "harbou?r", "berths?", "congestion", "canal", "JNPA", "Mundra", "Chennai", "Kandla", "Paradip", "Vizhinjam", "Cochin", "Singapore", "Rotterdam", "Fujairah"]),
  };
  // Alert words. The same pattern is handed to the Android background job.
  const ALERT_SRC = "\\b(piracy|pirates?|hijack(ed|ing)?|boarded|armed robbery|attack(ed|s)?|missiles?|drones?|Houthis?|Red Sea|Bab el-Mandeb|Strait of Hormuz|Black Sea|seized|seizure|detained|detention|arrested|collisions?|collided|grounding|grounded|aground|sinks?|sinking|sank|capsiz(e|ed|es)|fire on board|onboard fire|engine room fire|vessel fire|ship fire|blaze|explosions?|exploded|oil spill|spill|man overboard|missing|rescued|mayday|distress|cyclones?|typhoons?|hurricanes?|storm warning|port clos(ed|ure)|(port|dock|dockworkers?|workers?|labou?r) strikes?|strike action|blockade|sanctions?|GPS jamming|spoofing|casualty|casualties|killed|dead|died|evacuated|abandon(ed)? ship)\\b";
  const ALERT_FALSE_SRC = "\\b(ceasefire|strike price|price war|missing out)\\b";
  const ALERT = new RegExp(ALERT_SRC, "i"), ALERT_FALSE = new RegExp(ALERT_FALSE_SRC, "i");
  const KEEP_DAYS = 10, MAX_ITEMS = 800;

  function clean(s, limit = 320) {
    if (!s) return "";
    const d = new DOMParser().parseFromString("<body>" + s, "text/html");
    let t = (d.body.textContent || "").replace(/\s+/g, " ").trim();
    t = t.replace(/The post .{0,200}? appeared first on .*$/, "").trim();
    if (t.length > limit) t = t.slice(0, limit).replace(/\s+\S*$/, "") + "…";
    return t;
  }
  function hash(s) { let h = 5381, g = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = (h * 33) ^ c; g = (g * 33) ^ c; } return (h >>> 0).toString(16) + (g >>> 0).toString(16); }
  const normTitle = t => t.toLowerCase().replace(/\s+-\s+[^-]{2,60}$/, "").replace(/[^a-z0-9]+/g, " ").trim();
  const txt = (el, sel) => { const e = el.getElementsByTagName(sel)[0]; return e ? e.textContent : ""; };

  function parseFeed(xml, name) {
    const doc = new DOMParser().parseFromString(xml, "text/xml");
    if (doc.getElementsByTagName("parsererror").length && !doc.getElementsByTagName("item").length) throw new Error("not a feed");
    const google = name.startsWith("Google News");
    const nodes = [...doc.getElementsByTagName("item"), ...doc.getElementsByTagName("entry")].slice(0, 60);
    const out = [];
    for (const it of nodes) {
      let title = clean(txt(it, "title"), 240);
      let link = txt(it, "link").trim();
      if (!link) { const l = it.getElementsByTagName("link")[0]; link = l ? (l.getAttribute("href") || "") : ""; }
      if (!title || !link) continue;
      let source = name;
      if (google) {
        source = txt(it, "source") || "Google News";
        title = title.replace(/\s+-\s+[^-]{2,60}$/, "");
      }
      const when = txt(it, "pubDate") || txt(it, "published") || txt(it, "updated") || txt(it, "dc:date");
      let t = Date.parse(when); if (isNaN(t)) t = Date.now();
      if (t > Date.now() + 2 * 3600e3) t = Date.now();
      const summary = google ? "" : clean(txt(it, "description") || txt(it, "summary") || txt(it, "content"));
      out.push({ id: hash(link), title, link, source, published: new Date(t).toISOString(), summary });
    }
    if (!out.length) throw new Error("no stories");
    return out;
  }

  function classify(it) {
    const text = it.title + " " + (it.summary || "");
    it.categories = Object.keys(CATS).filter(k => CATS[k].test(text));
    const m = ALERT_FALSE.test(it.title) ? null : it.title.match(ALERT);
    it.alert = !!m;
    it.alert_reason = m ? m[0].toLowerCase() : "";
    return it;
  }

  async function pool(list, n, fn) {
    const res = new Array(list.length); let i = 0;
    await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; res[k] = await fn(list[k]); } }));
    return res;
  }

  function stored() { try { return JSON.parse(localStorage.news || "null"); } catch (e) { return null; } }

  async function refresh() {
    const started = Date.now();
    const results = await pool(SOURCES, 6, async ([name, url]) => {
      const t0 = Date.now();
      try {
        const r = await P.http(url);
        if (r.status >= 400 || !r.status) throw new Error("HTTP " + r.status);
        const items = parseFeed(r.body, name);
        return { name, url, ok: true, count: items.length, ms: Date.now() - t0, items };
      } catch (e) {
        return { name, url, ok: false, count: 0, ms: Date.now() - t0, error: String(e.message || e).slice(0, 120), items: [] };
      }
    });
    const prev = stored();
    const byId = new Map();
    for (const it of (prev ? prev.items : [])) byId.set(it.id, it);
    for (const r of results) for (const it of r.items) byId.set(it.id, it);
    const cutoff = Date.now() - KEEP_DAYS * 864e5, seenT = new Set(), items = [];
    for (const it of [...byId.values()].sort((a, b) => b.published.localeCompare(a.published))) {
      if (Date.parse(it.published) < cutoff) continue;
      const k = normTitle(it.title); if (seenT.has(k)) continue; seenT.add(k);
      items.push(classify(it)); if (items.length >= MAX_ITEMS) break;
    }
    const data = {
      updated: new Date().toISOString(), ms: Date.now() - started, items,
      sources: results.map(({ items, ...s }) => s),
    };
    if (results.some(r => r.ok) || !prev) {
      try { localStorage.news = JSON.stringify(data); } catch (e) { data.items = items.slice(0, 300); localStorage.news = JSON.stringify(data); }
    }
    return results.some(r => r.ok) ? data : (prev ? { ...prev, offline: true } : data);
  }

  return {
    SOURCES, CATS, refresh, stored, parseFeed, classify,
    config: () => ({ feeds: SOURCES.map(s => ({ name: s[0], url: s[1] })), alert: ALERT_SRC, alertFalse: ALERT_FALSE_SRC }),
  };
})();
