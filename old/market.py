#!/usr/bin/env python3
"""Collect freight indices, bunker prices and commodity prices, keep a daily
history in data/history.csv, and publish docs/markets.html, markets.json,
markets.xml (daily snapshot) and alerts.xml (big day-on-day moves)."""

import csv
import html
import json
import os
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from pathlib import Path
from xml.sax.saxutils import escape

import requests
import yaml

ROOT = Path(__file__).parent
OUT, DATA = ROOT / "docs", ROOT / "data"
HIST, ALERTS = DATA / "history.csv", DATA / "alerts.json"
NOW = datetime.now(timezone.utc)
TODAY = NOW.date().isoformat()


# ---------------------------------------------------------------- history
def load_history():
    h = {}
    if HIST.exists():
        with HIST.open() as f:
            for r in csv.DictReader(f):
                h.setdefault(r["id"], {})[r["date"]] = float(r["value"])
    return h


def save_history(h, keep_days=730):
    cutoff = (NOW - timedelta(days=keep_days)).date().isoformat()
    DATA.mkdir(exist_ok=True)
    with HIST.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["date", "id", "value"])
        for sid in sorted(h):
            for d in sorted(h[sid]):
                if d >= cutoff:
                    w.writerow([d, sid, h[sid][d]])


# ---------------------------------------------------------------- providers
def fetch_oilpriceapi(symbols, hist, errors):
    key = os.environ.get("OILPRICEAPI_KEY")
    if not symbols:
        return
    if not key:
        errors.append("OILPRICEAPI_KEY secret not set – skipped Baltic indices / port bunker prices")
        return
    by_code = {s["code"]: s for s in symbols}
    try:
        r = requests.get("https://api.oilpriceapi.com/v1/prices/latest",
                         params={"by_code": ",".join(by_code)},
                         headers={"Authorization": f"Token {key}"}, timeout=30)
        r.raise_for_status()
        data = r.json().get("data", {})
    except Exception as e:  # noqa: BLE001
        errors.append(f"OilPriceAPI: {e}")
        return
    rows = data.get("prices", [data] if "code" in data else [])
    got = set()
    for p in rows:
        s = by_code.get(p.get("code"))
        if not s or p.get("price") is None:
            continue
        day = (p.get("created_at") or TODAY)[:10]
        hist.setdefault(s["id"], {})[day] = float(p["price"])
        got.add(s["code"])
    for code in set(by_code) - got:
        errors.append(f"OilPriceAPI: no data for {code} (check code / plan)")


def fetch_yahoo(symbols, hist, errors):
    if not symbols:
        return
    import yfinance as yf  # imported lazily so the script runs without it if unused
    for s in symbols:
        try:
            df = yf.Ticker(s["code"]).history(period="6mo", interval="1d", auto_adjust=False)
            if df.empty:
                raise ValueError("empty")
            for ts, close in df["Close"].dropna().items():
                hist.setdefault(s["id"], {})[ts.date().isoformat()] = round(float(close), 4)
        except Exception as e:  # noqa: BLE001
            errors.append(f"Yahoo {s['code']}: {e}")


# ---------------------------------------------------------------- analytics
def pct(a, b):
    return None if a is None or not b else (a - b) / b * 100


def value_on_or_before(series, day):
    keys = [d for d in series if d <= day]
    return series[max(keys)] if keys else None


def summarise(s, series):
    if not series:
        return None
    dates = sorted(series)
    last_d = dates[-1]
    last = series[last_d]
    prev = series[dates[-2]] if len(dates) > 1 else None
    ld = datetime.fromisoformat(last_d)
    w = value_on_or_before(series, (ld - timedelta(days=7)).date().isoformat())
    m = value_on_or_before(series, (ld - timedelta(days=30)).date().isoformat())
    return {**{k: s.get(k) for k in ("id", "name", "group", "unit")},
            "date": last_d, "last": last, "dod": pct(last, prev), "wow": pct(last, w),
            "mom": pct(last, m), "spark": [series[d] for d in dates[-60:]]}


def sparkline(vals, w=120, h=28):
    if len(vals) < 2:
        return ""
    lo, hi = min(vals), max(vals)
    rng = (hi - lo) or 1
    pts = " ".join(f"{i * w / (len(vals) - 1):.1f},{h - (v - lo) / rng * (h - 4) - 2:.1f}"
                   for i, v in enumerate(vals))
    color = "#1a7f37" if vals[-1] >= vals[0] else "#c62828"
    return f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}"><polyline fill="none" stroke="{color}" stroke-width="1.6" points="{pts}"/></svg>'


def fmt_pct(v):
    if v is None:
        return '<td class="n">–</td>'
    cls = "up" if v > 0 else "dn" if v < 0 else ""
    return f'<td class="n {cls}">{v:+.1f}%</td>'


def fmt_num(v):
    return f"{v:,.0f}" if abs(v) >= 1000 else f"{v:,.2f}"


# ---------------------------------------------------------------- outputs
def write_html(rows, errors):
    groups = {}
    for r in rows:
        groups.setdefault(r["group"], []).append(r)
    body = ""
    for g, rs in groups.items():
        trs = "".join(
            f'<tr><td><b>{html.escape(r["name"])}</b><small>{r["unit"]} · {r["date"]}</small></td>'
            f'<td class="n">{fmt_num(r["last"])}</td>{fmt_pct(r["dod"])}{fmt_pct(r["wow"])}{fmt_pct(r["mom"])}'
            f'<td>{sparkline(r["spark"])}</td></tr>' for r in rs)
        body += (f"<h2>{html.escape(g)}</h2><div class='t'><table><tr><th></th><th>Last</th><th>1d</th>"
                 f"<th>1w</th><th>1m</th><th>60 obs</th></tr>{trs}</table></div>")
    notes = "".join(f"<li>{html.escape(e)}</li>" for e in errors)
    (OUT / "markets.html").write_text(f"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Maritime Markets</title>
<link rel="alternate" type="application/rss+xml" title="Market alerts" href="alerts.xml">
<style>
body{{font:15px/1.4 system-ui,sans-serif;max-width:900px;margin:auto;padding:16px;color:#1b2a3a}}
h2{{font-size:17px;margin:22px 0 6px;border-bottom:2px solid #0b4f8a;padding-bottom:3px}}
.t{{overflow-x:auto}} table{{border-collapse:collapse;width:100%}} td,th{{padding:6px 8px;border-bottom:1px solid #e3e8ee;white-space:nowrap}}
th{{font-size:12px;color:#667;text-align:right}} td small{{display:block;color:#889;font-size:11px}}
.n{{text-align:right;font-variant-numeric:tabular-nums}} .up{{color:#1a7f37}} .dn{{color:#c62828}}
details{{margin-top:24px;color:#667;font-size:13px}}
table{{table-layout:fixed}} td:first-child,th:first-child{{white-space:normal;width:42%}}
@media(max-width:560px){{td:nth-child(5),th:nth-child(5),td:nth-child(6),th:nth-child(6){{display:none}}
td,th{{padding:6px 4px}} td:first-child,th:first-child{{width:52%}}}}
</style>
<h1>📈 Maritime Markets</h1>
<p>Updated {NOW:%d %b %Y %H:%M} UTC · <a href="index.html">News</a> · RSS: <a href="markets.xml">daily snapshot</a> · <a href="alerts.xml">alerts</a> · <a href="markets.json">JSON</a></p>
{body}
<details><summary>Data notes</summary><ul>{notes or "<li>All sources OK</li>"}
<li>Baltic indices &amp; port bunker prices: OilPriceAPI. Futures/ETFs: Yahoo Finance (delayed). BDTI/BCTI are licensed Baltic Exchange data – see the Tankers news feed.</li>
<li>For information only – not for trading or contractual use.</li></ul></details></html>""", encoding="utf-8")


def rss(path, title, items):
    out = ['<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>',
           f"<title>{escape(title)}</title><link>markets.html</link><description>{escape(title)}</description>",
           f"<lastBuildDate>{format_datetime(NOW)}</lastBuildDate>"]
    for it in items:
        out.append(f"<item><title>{escape(it['title'])}</title><link>{escape(it.get('link', 'markets.html'))}</link>"
                   f"<guid isPermaLink=\"false\">{escape(it['guid'])}</guid><pubDate>{it['pubDate']}</pubDate>"
                   f"<description>{escape(it['desc'])}</description></item>")
    out.append("</channel></rss>")
    path.write_text("\n".join(out), encoding="utf-8")


def snapshot_item(rows, site):
    key = [r for r in rows if r["id"] in ("BDI", "BCI", "BWET", "VLSFO-SIN", "VLSFO-FUJ", "BRENT", "IRONORE")] or rows[:6]
    title = "Markets " + TODAY + ": " + " | ".join(
        f"{r['id']} {fmt_num(r['last'])}" + (f" ({r['dod']:+.1f}%)" if r["dod"] is not None else "") for r in key)
    desc = "\n".join(f"{r['name']}: {fmt_num(r['last'])} {r['unit']} (1d {r['dod'] or 0:+.1f}%, "
                     f"1w {r['wow'] or 0:+.1f}%, 1m {r['mom'] or 0:+.1f}%) as of {r['date']}" for r in rows)
    return {"title": title, "guid": f"snapshot-{TODAY}", "pubDate": format_datetime(NOW),
            "desc": desc, "link": site + "markets.html"}


def update_alerts(rows, cfg, site):
    alerts = json.loads(ALERTS.read_text()) if ALERTS.exists() else []
    known = {a["guid"] for a in alerts}
    default = cfg.get("alert_default_pct", 5)
    by_id = {s["id"]: s for s in cfg["symbols"]}
    for r in rows:
        thr = by_id[r["id"]].get("alert_pct", default)
        if r["dod"] is None or abs(r["dod"]) < thr:
            continue
        guid = f"{r['id']}-{r['date']}"
        if guid in known:
            continue
        arrow = "▲" if r["dod"] > 0 else "▼"
        alerts.append({"guid": guid, "pubDate": format_datetime(NOW), "link": site + "markets.html",
                       "title": f"{arrow} {r['name']} {r['dod']:+.1f}% to {fmt_num(r['last'])} {r['unit']}",
                       "desc": f"{r['name']} moved {r['dod']:+.1f}% day-on-day (threshold {thr}%). "
                               f"1w {r['wow'] or 0:+.1f}%, 1m {r['mom'] or 0:+.1f}%. Data date {r['date']}."})
    alerts = alerts[-100:]
    DATA.mkdir(exist_ok=True)
    ALERTS.write_text(json.dumps(alerts, indent=1))
    return list(reversed(alerts))


def main():
    global NOW, TODAY  # recomputed each run (the desktop app runs for days)
    NOW = datetime.now(timezone.utc)
    TODAY = NOW.date().isoformat()
    cfg = yaml.safe_load((ROOT / "market.yml").read_text())
    site = os.environ.get("SITE_URL") or yaml.safe_load((ROOT / "feeds.yml").read_text())["settings"]["site_url"]
    OUT.mkdir(exist_ok=True)
    hist, errors = load_history(), []

    syms = cfg["symbols"]
    fetch_oilpriceapi([s for s in syms if s["provider"] == "oilpriceapi"], hist, errors)
    fetch_yahoo([s for s in syms if s["provider"] == "yahoo"], hist, errors)
    save_history(hist)

    rows = [r for s in syms if (r := summarise(s, hist.get(s["id"], {})))]
    write_html(rows, errors)
    (OUT / "markets.json").write_text(json.dumps({"updated": NOW.isoformat(), "rows": rows}, indent=1))

    # daily snapshot feed: keep last 30 snapshots
    snap_file = DATA / "snapshots.json"
    snaps = json.loads(snap_file.read_text()) if snap_file.exists() else []
    if rows:
        snaps = [s for s in snaps if s["guid"] != f"snapshot-{TODAY}"] + [snapshot_item(rows, site)]
    snap_file.write_text(json.dumps(snaps[-30:], indent=1))
    rss(OUT / "markets.xml", "Maritime Markets – daily snapshot", list(reversed(snaps[-30:])))
    rss(OUT / "alerts.xml", "Maritime Markets – alerts", update_alerts(rows, cfg, site))

    print(f"Market rows: {len(rows)}")
    for e in errors:
        print("  !", e)


if __name__ == "__main__":
    main()
