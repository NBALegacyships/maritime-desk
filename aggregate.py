#!/usr/bin/env python3
"""Fetch maritime RSS/Atom feeds, merge, dedupe, route into categories
(commercial, technical, bunkers, drybulk, tankers, commodities ...) and write
one RSS feed per category + an HTML page into docs/ (served by GitHub Pages)."""

import calendar
import os
import html
import re
import sys
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from pathlib import Path
from xml.sax.saxutils import escape

import feedparser
import requests
import yaml
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).parent
OUT = ROOT / "docs"
# Browser-like user agent: some news sites block unknown clients.
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0 Safari/537.36 MaritimeNewsAggregator/1.2")


def download(url):
    """Fetch with requests (uses certifi certificates, so it works on macOS python.org
    installs that lack system certificates), then parse. Local paths are parsed directly."""
    if not url.startswith(("http://", "https://")):
        return feedparser.parse(url)
    try:
        r = requests.get(url, timeout=25, headers={
            "User-Agent": UA,
            "Accept": "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8"})
        r.raise_for_status()
    except Exception as e:  # noqa: BLE001
        d = feedparser.FeedParserDict(entries=[], bozo=1, bozo_exception=e)
        return d
    return feedparser.parse(r.content)


def clean(text, limit=400):
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = html.unescape(re.sub(r"\s+", " ", text)).strip()
    return text[:limit] + ("…" if len(text) > limit else "")


def entry_time(e):
    for key in ("published_parsed", "updated_parsed"):
        t = e.get(key)
        if t:
            return datetime.fromtimestamp(calendar.timegm(t), tz=timezone.utc)
    return datetime.now(timezone.utc)


def compile_keywords(kw):
    """One case-insensitive whole-word regex per category (so 'ws' won't match 'news')."""
    return {c: re.compile(r"\b(" + "|".join(re.escape(w) for w in words) + r")\b", re.I)
            for c, words in kw.items() if words}


def route(item, feed_cats, patterns):
    text = item["title"] + " " + item["summary"]
    fixed = {c for c in feed_cats if c != "auto"}
    matched = {c for c, rx in patterns.items() if rx.search(text)}
    cats = fixed | matched
    return cats or {"commercial"}


def fetch_all(cfg):
    cutoff = datetime.now(timezone.utc) - timedelta(days=cfg["settings"]["max_age_days"])
    patterns = compile_keywords(cfg.get("keywords", {}))
    items, seen, failures = [], set(), []

    with ThreadPoolExecutor(max_workers=8) as pool:  # download all feeds in parallel
        parsed = list(pool.map(lambda f: download(f["url"]), cfg["feeds"]))

    for f, d in zip(cfg["feeds"], parsed):
        feed_cats = f.get("category", "auto")
        feed_cats = [feed_cats] if isinstance(feed_cats, str) else feed_cats
        if d.bozo and not d.entries:
            failures.append(f"{f['name']}: {d.get('bozo_exception', 'no entries')}")
            continue
        count = 0
        for e in d.entries:
            link = (e.get("link") or "").split("?utm")[0]
            title = clean(e.get("title"), 300)
            key = link or title.lower()
            # Google News titles end in " - Publisher"; dedupe on the bare title too
            tkey = re.sub(r"\s+-\s+[^-]+$", "", title).lower()
            if not key or key in seen or tkey in seen:
                continue
            when = entry_time(e)
            if when < cutoff:
                continue
            seen.update({key, tkey})
            item = {"title": title, "link": link, "source": f["name"], "date": when,
                    "summary": clean(e.get("summary") or e.get("description"))}
            item["cats"] = route(item, feed_cats, patterns)
            items.append(item)
            count += 1
        print(f"  {f['name']}: {count} items")

    items.sort(key=lambda i: i["date"], reverse=True)
    return items, failures


def write_rss(path, title, items, site):
    now = format_datetime(datetime.now(timezone.utc))
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0"><channel>',
        f"<title>{escape(title)}</title><link>{escape(site)}</link>",
        f"<description>{escape(title)} – aggregated maritime news</description>",
        f"<lastBuildDate>{now}</lastBuildDate>",
    ]
    for i in items:
        parts.append(
            "<item>"
            f"<title>{escape('[' + i['source'] + '] ' + i['title'])}</title>"
            f"<link>{escape(i['link'])}</link><guid>{escape(i['link'] or i['title'])}</guid>"
            f"<pubDate>{format_datetime(i['date'])}</pubDate>"
            f"<category>{escape(', '.join(sorted(i['cats'])))}</category>"
            f"<description>{escape(i['summary'])}</description>"
            "</item>"
        )
    parts.append("</channel></rss>")
    path.write_text("\n".join(parts), encoding="utf-8")


def write_html(path, items, categories):
    rows = "\n".join(
        f'<li data-cat="{" ".join(sorted(i["cats"]))}"><a href="{html.escape(i["link"])}" target="_blank" rel="noopener">'
        f'{html.escape(i["title"])}</a><span>{html.escape(i["source"])} · '
        f'{i["date"]:%d %b %H:%M} UTC · {", ".join(sorted(i["cats"]))}</span></li>'
        for i in items
    )
    buttons = '<button onclick="f(\'\')">All</button>' + "".join(
        f'<button onclick="f(\'{c}\')">{c.title()}</button>' for c in categories)
    feeds = " · ".join(f'<a href="{c}.xml">{c}</a>' for c in categories)
    path.write_text(f"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Maritime News</title>
<link rel="alternate" type="application/rss+xml" title="All" href="feed.xml">
<style>
body{{font:16px/1.45 system-ui,sans-serif;max-width:860px;margin:auto;padding:16px;color:#1b2a3a}}
h1{{margin:.2em 0}} ul{{list-style:none;padding:0}} nav{{display:flex;flex-wrap:wrap;gap:6px}}
li{{padding:10px 0;border-bottom:1px solid #e3e8ee}} li a{{font-weight:600;color:#0b4f8a;text-decoration:none}}
li span{{display:block;font-size:13px;color:#667}} button{{border:1px solid #bcc;background:#f4f7fa;border-radius:14px;padding:4px 12px}}
.mk{{display:inline-block;margin:6px 0 10px;padding:6px 12px;background:#0b4f8a;color:#fff;border-radius:6px;text-decoration:none}}
</style>
<h1>⚓ Maritime News</h1>
<a class="mk" href="markets.html">📈 Markets: BDI · bunkers · commodities</a>
<p>Updated {datetime.now(timezone.utc):%d %b %Y %H:%M} UTC · RSS: <a href="feed.xml">all</a> · {feeds} · <a href="alerts.xml">market alerts</a></p>
<nav>{buttons}<input id="q" placeholder="Search…" oninput="f(cur)"></nav>
<ul id="l">{rows or '<li>No news loaded yet. If this persists, check the internet connection or the activity log (Settings tab in Maritime Desk / Actions log on GitHub).</li>'}</ul>
<script>
let cur='';function f(c){{cur=c;const q=document.getElementById('q').value.toLowerCase();
document.querySelectorAll('#l li').forEach(li=>{{li.style.display=(!c||li.dataset.cat.split(' ').includes(c))&&li.textContent.toLowerCase().includes(q)?'':'none'}})}}
</script></html>""", encoding="utf-8")


def main():
    cfg = yaml.safe_load((ROOT / "feeds.yml").read_text())
    site = os.environ.get("SITE_URL") or cfg["settings"]["site_url"]
    cap = cfg["settings"]["max_items"]
    OUT.mkdir(exist_ok=True)

    print("Fetching feeds…")
    items, failures = fetch_all(cfg)

    categories = list(dict.fromkeys(["commercial", "technical", *cfg.get("keywords", {}).keys()]))
    write_rss(OUT / "feed.xml", "Maritime News – All", items[:cap], site)
    for cat in categories:
        sub = [i for i in items if cat in i["cats"]][:cap]
        write_rss(OUT / f"{cat}.xml", f"Maritime News – {cat.title()}", sub, site)
    write_html(OUT / "index.html", items[:cap], categories)

    print(f"Wrote {len(items)} items across {len(categories)} categories.")
    if failures:
        print("Failed feeds (check/replace URL):\n  " + "\n  ".join(failures))
    if failures and len(failures) == len(cfg["feeds"]) and __name__ == "__main__":
        sys.exit(1)
    return len(items), failures


if __name__ == "__main__":
    main()
