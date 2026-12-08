/* Screens and the 30-minute refresh loop. */
"use strict";
const REFRESH_MIN = 30;
const $ = s => document.querySelector(s);
const view = $("#view");
const CATS = [["all", "All"], ["drybulk", "Dry bulk"], ["tankers", "Tankers"], ["bunkers", "Bunkers"], ["containers", "Containers"], ["commodities", "Commodities"], ["ports", "Ports"]];
const LABEL = Object.fromEntries(CATS);
const S = { tab: "news", cat: "all", q: "", limit: 60, news: NEWS.stored(), markets: MARKETS.stored(), busy: 0, lastRun: 0 };

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
function ago(iso) { if (!iso) return ""; const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); if (m < 1) return "just now"; if (m < 60) return m + " min ago"; const h = Math.round(m / 60); if (h < 48) return h + " h ago"; return Math.round(h / 24) + " days ago"; }
function fmt(v) { if (v == null) return "–"; return Math.abs(v) >= 1000 ? v.toLocaleString("en", { maximumFractionDigits: 0 }) : v.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function toast(t) { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove("on"), 2200); }
const SHARE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';

// ------------------------------------------------------------ refresh
function seenAlerts() { try { return new Set(JSON.parse(localStorage.seenAlerts || "[]")); } catch (e) { return new Set(); } }
async function refreshAll(reason) {
  if (S.busy) return;
  S.busy = 1; S.lastRun = Date.now(); $("#refresh").classList.add("spin"); header();
  const firstEver = !S.news;
  const [n, m] = await Promise.allSettled([NEWS.refresh(), MARKETS.refresh()]);
  if (n.status === "fulfilled") S.news = n.value;
  if (m.status === "fulfilled") S.markets = m.value;
  S.busy = 0; $("#refresh").classList.remove("spin");
  // desktop notifications for alerts that are new since last refresh
  if (S.news) {
    const ids = S.news.items.filter(i => i.alert).map(i => i.id);
    const known = new Set(JSON.parse(localStorage.notified || "[]"));
    if (!firstEver && P.notify && reason !== "selftest") {
      const fresh = S.news.items.filter(i => i.alert && !known.has(i.id)).slice(0, 5);
      for (const i of fresh) P.notify("⚠ " + i.title, i.source + (i.alert_reason ? " · " + i.alert_reason : ""), i.link);
    }
    localStorage.notified = JSON.stringify(ids);
    P.markSeen(ids); // Android: the background job won't notify these again
  }
  render();
  return { news: S.news, markets: S.markets };
}
setInterval(() => refreshAll("timer"), REFRESH_MIN * 60000);
window.onResumeApp = () => { if (Date.now() - S.lastRun > REFRESH_MIN * 60000) refreshAll("resume"); };
document.addEventListener("visibilitychange", () => { if (!document.hidden) window.onResumeApp(); });

// ------------------------------------------------------------ chrome
function badge() {
  const b = $("#badge"); if (!S.news) { b.hidden = true; return; }
  const seen = seenAlerts(); const n = S.news.items.filter(i => i.alert && !seen.has(i.id)).length;
  b.hidden = !n; b.textContent = n > 99 ? "99+" : n;
}
function header() {
  const d = ["markets", "bunkers"].includes(S.tab) ? S.markets : S.news;
  $("#sub").textContent = S.busy ? "Updating…" : d ? "Updated " + ago(d.updated) + (d.offline ? " · offline" : "") + " · auto every " + REFRESH_MIN + " min" : " ";
  document.querySelectorAll("#nav button").forEach(b => b.setAttribute("aria-current", b.dataset.t === S.tab));
}
function showTab(t) {
  S.tab = t; S.limit = 60;
  if (t === "alerts" && S.news) localStorage.seenAlerts = JSON.stringify(S.news.items.filter(i => i.alert).map(i => i.id));
  render(); view.scrollTop = 0;
}
window.showTab = showTab;
window.onBack = () => { if (S.tab !== "news") { showTab("news"); return true; } return false; };
window.onNotifyChanged = () => { if (S.tab === "settings" || S.tab === "alerts") render(); };
function render() {
  header(); badge(); view.textContent = "";
  ({ news, alerts, bunkers, markets, settings })[S.tab]();
}
function waiting(what) { view.append(el("p", "empty", S.busy ? "Loading " + what + "… the first load takes up to a minute." : "Nothing yet. Check your internet connection and tap refresh.")); }

// ------------------------------------------------------------ news
function storyCard(i) {
  const c = el("article", "story" + (i.alert ? " al" : ""));
  const src = el("div", "src"); src.append(el("b", null, i.source), " · " + ago(i.published));
  c.append(src, el("h2", null, i.title));
  if (i.summary) c.append(el("p", null, i.summary));
  const tags = el("div");
  if (i.alert) tags.append(el("span", "tag a", i.alert_reason ? "alert · " + i.alert_reason : "alert"));
  for (const k of i.categories || []) tags.append(el("span", "tag", LABEL[k] || k));
  c.append(tags);
  const sh = el("button", "share"); sh.innerHTML = SHARE; sh.setAttribute("aria-label", "Share"); sh.title = P.kind === "desktop" ? "Copy link" : "Share";
  sh.onclick = e => { e.stopPropagation(); P.share(i.title, i.link); if (P.kind === "desktop") toast("Link copied"); };
  c.append(sh); c.onclick = () => P.open(i.link);
  return c;
}
function list(items) {
  if (!items.length) { view.append(el("p", "empty", "No stories here right now.")); return; }
  const box = el("div", "stories");
  for (const i of items.slice(0, S.limit)) box.append(storyCard(i));
  view.append(box);
  if (items.length > S.limit) { const m = el("button", "btn ghost more", "Show more (" + (items.length - S.limit) + ")"); m.onclick = () => { S.limit += 60; render(); }; view.append(m); }
}
function news() {
  if (!S.news) return waiting("news");
  const chips = el("div", "chips");
  for (const [k, l] of CATS) { const b = el("button", "chip", l); b.setAttribute("aria-pressed", k === S.cat); b.onclick = () => { S.cat = k; S.limit = 60; render(); }; chips.append(b); }
  view.append(chips);
  const q = el("input"); q.type = "search"; q.placeholder = "Search " + S.news.items.length + " stories"; q.value = S.q;
  q.oninput = () => { S.q = q.value; const pos = q.selectionStart; render(); const nq = view.querySelector("input"); nq.focus(); nq.setSelectionRange(pos, pos); };
  view.append(q);
  const t = S.q.trim().toLowerCase();
  list(S.news.items.filter(i => (S.cat === "all" || (i.categories || []).includes(S.cat)) && (!t || (i.title + " " + i.summary + " " + i.source).toLowerCase().includes(t))));
}
function alerts() {
  if (!S.news) return waiting("alerts");
  if (P.kind !== "browser" && P.kind !== "test" && P.notifyState() !== "on") {
    const n = el("div", "note"); n.append("Notifications for new alerts are off. ");
    const a = el("button", "btn ghost", "Turn on"); a.onclick = () => P.setNotify(true); n.append(a); view.append(n);
  }
  view.append(el("div", "grp", "Piracy · attacks · casualties · detentions · weather · port disruption"));
  list(S.news.items.filter(i => i.alert));
}

// ------------------------------------------------------------ markets
function spark(vals, up) {
  if (!vals || vals.length < 2) return null;
  const mn = Math.min(...vals), mx = Math.max(...vals), r = mx - mn || 1, ns = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(ns, "svg"); s.setAttribute("viewBox", "0 0 100 32"); s.setAttribute("preserveAspectRatio", "none");
  const p = document.createElementNS(ns, "polyline");
  p.setAttribute("fill", "none"); p.setAttribute("stroke-width", "2"); p.setAttribute("vector-effect", "non-scaling-stroke"); p.setAttribute("stroke", up ? "var(--up)" : "var(--down)");
  p.setAttribute("points", vals.map((v, i) => (i / (vals.length - 1) * 100).toFixed(1) + "," + (30 - (v - mn) / r * 28).toFixed(1)).join(" "));
  s.append(p); return s;
}
function changeEl(pct, stale) {
  const up = (pct || 0) >= 0;
  return el("div", "c " + (pct == null ? "" : up ? "up" : "down"), (pct == null ? "–" : (up ? "▲ +" : "▼ ") + pct.toFixed(2) + "%") + (stale ? "  (last known)" : ""));
}
function tile(i) {
  const t = el("div", "tile" + (i.missing ? " na" : ""));
  t.append(el("div", "n", i.name));
  const p = el("div", "p", i.missing ? "n/a" : fmt(i.value) + " "); if (!i.missing) p.append(el("span", "u", i.unit || "")); t.append(p);
  t.append(i.missing ? el("div", "s", "No free source answered") : changeEl(i.change_pct, i.stale));
  const s = spark(i.spark, (i.change_pct || 0) >= 0); if (s) t.append(s);
  if (i.source) t.append(el("div", "s", i.source));
  return t;
}
function markets() {
  const d = S.markets; if (!d) return waiting("prices");
  for (const g of d.groups) {
    view.append(el("div", "grp", g.name));
    const tiles = el("div", "tiles"); for (const i of g.items) tiles.append(tile(i)); view.append(tiles);
  }
  view.append(el("p", "src", "Prices can be delayed. Index values are read from public pages and may lag the official publication by a day."));
}
function bunkers() {
  const d = S.markets; if (!d) return waiting("bunker prices");
  const b = d.bunkers || { rows: [] };
  view.append(el("div", "grp", "Bunker prices · USD per tonne"));
  if (!b.rows.length) {
    view.append(el("div", "note warn", "No bunker price source answered this time. The app tries again every " + REFRESH_MIN + " minutes. For guaranteed prices you can add an OilPriceAPI key in Settings."));
  } else {
    const t = el("table", "bk"), hr = el("tr");
    hr.append(el("th", null, "Port")); for (const [g] of MARKETS.GRADES) hr.append(el("th", null, g));
    t.append(hr);
    for (const r of b.rows) {
      const tr = el("tr", r.avg ? "avg" : null); tr.append(el("td", null, r.port));
      for (const [g] of MARKETS.GRADES) {
        const c = r.grades[g], td = el("td", null, c ? fmt(c.value) : "–");
        if (c && c.change_pct != null) { const up = c.change_pct >= 0; td.append(el("small", up ? "up" : "down", (up ? "+" : "") + c.change_pct.toFixed(1) + "%")); }
        tr.append(td);
      }
      t.append(tr);
    }
    view.append(t);
    view.append(el("p", "src", "Source: " + (b.source || "public bunker price pages") + (b.date ? " · prices of " + b.date : "") + (b.stale ? " · last known prices" : "") + ". Change is against the previous trading day. HSFO is IFO380 high-sulphur fuel oil."));
  }
  const fuels = d.groups.find(g => g.name === "Energy");
  if (fuels) { view.append(el("div", "grp", "Crude and fuel benchmarks")); const tiles = el("div", "tiles"); fuels.items.forEach(i => tiles.append(tile(i))); view.append(tiles); }
}

// ------------------------------------------------------------ settings
function sourceList(title, list) {
  const c = el("div", "card srcs"); c.append(el("h3", null, title));
  const ok = list.filter(x => x.ok).length; c.append(el("p", null, ok + " of " + list.length + " answered at the last update."));
  for (const x of list) { const r = el("div"); r.append(el("span", x.ok ? "ok" : "bad", x.ok ? "✓" : "✗"), x.name); r.append(el("em", null, x.ok ? String(x.count) : (x.error || "failed"))); c.append(r); }
  view.append(c);
}
function settings() {
  if (P.kind !== "browser" && P.kind !== "test") {
    const n = el("div", "card"), st = P.notifyState();
    n.append(el("h3", null, "Alert notifications"), el("p", null, { on: "On. The app checks for new alert stories every " + REFRESH_MIN + " minutes" + (P.kind === "android" ? ", even when closed." : " while it is open."), off: "Off.", ask: "Allow notifications to hear about new alerts.", blocked: "Blocked in system settings." }[st] || st));
    const row = el("div", "row");
    const b = el("button", st === "on" ? "btn ghost" : "btn", st === "on" ? "Turn off" : "Turn on"); b.onclick = () => P.setNotify(st !== "on"); row.append(b);
    const s = el("button", "btn ghost", "System settings"); s.onclick = () => P.openNotifySettings(); row.append(s);
    n.append(row); view.append(n);
  }
  const k = el("div", "card");
  k.append(el("h3", null, "Optional: OilPriceAPI key"), el("p", null, "Bunker prices come from free public pages. If those stop answering, a key from oilpriceapi.com adds Singapore, Rotterdam and Fujairah prices."));
  const inp = el("input"); inp.type = "password"; inp.placeholder = "Paste key"; inp.value = localStorage.opaKey || ""; k.append(inp);
  const sv = el("button", "btn", "Save key"); sv.onclick = () => { localStorage.opaKey = inp.value.trim(); toast("Saved – refreshing"); refreshAll("key"); }; k.append(sv);
  view.append(k);
  if (S.news && S.news.sources) sourceList("News sources", S.news.sources);
  if (S.markets && S.markets.sources) sourceList("Price sources", S.markets.sources);
  view.append(el("p", "src", "Maritime News & Market App " + P.version() + " · " + P.kind));
}

// ------------------------------------------------------------ start
document.querySelectorAll("#nav button").forEach(b => b.onclick = () => showTab(b.dataset.t));
$("#refresh").onclick = () => { if (!S.busy) { toast("Refreshing…"); refreshAll("button"); } };
P.configure(NEWS.config());
S.tab = P.startTab() || "news";
render();
if (P.selftest()) {
  refreshAll("selftest").then(() => {
    const md = S.markets || { groups: [], bunkers: { rows: [] }, sources: [] };
    const report = {
      platform: P.kind, version: P.version(), when: new Date().toISOString(),
      news: S.news ? { count: S.news.items.length, alerts: S.news.items.filter(i => i.alert).length, ms: S.news.ms, sources: S.news.sources } : null,
      markets: {
        ms: md.ms, bunkers: md.bunkers,
        items: md.groups.flatMap(g => g.items.map(i => ({ group: g.name, id: i.id, name: i.name, value: i.value, missing: !!i.missing, stale: !!i.stale, source: i.source }))),
        sources: md.sources,
      },
    };
    window.__selftest = report;
    P.log("SELFTEST " + JSON.stringify(report));
    if (P.selftestDone) P.selftestDone(report);
  });
} else {
  refreshAll("start");
}
