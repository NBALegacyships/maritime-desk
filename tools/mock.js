// Sample pages shaped like the real ones (taken from the build log layout dump),
// for testing the readers offline: MOCK=1 node tools/selftest.js out
const now = new Date().toUTCString();
const rss = n => `<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>
<item><title>Houthi missile attack hits bulk carrier in Red Sea ${n}</title><link>https://ex.com/${n}/1</link><pubDate>${now}</pubDate><description>&lt;p&gt;A capesize bulker was struck.&lt;/p&gt;</description></item>
<item><title>VLCC rates climb as OPEC+ lifts output ${n}</title><link>https://ex.com/${n}/2</link><pubDate>${now}</pubDate><description>Tanker market firm.</description></item></channel></rss>`;
const gn = titles => `<?xml version="1.0"?><rss version="2.0"><channel>${titles.map((t, i) => `<item><title>${t}</title><link>https://n.com/${i}</link><pubDate>${now}</pubDate></item>`).join("")}</channel></rss>`;
const yahoo = `{"chart":{"result":[{"meta":{"regularMarketPrice":101.5,"currency":"USD","regularMarketTime":${Math.floor(Date.now() / 1000)}},"indicators":{"quote":[{"close":[95,97,null,100,101.5]}]}}]}}`;
const sb = `<html><body><div>Global Averages All averages → Global Average VLSFO Dec 7 $873.50/mt +9.00 Sep 8 – Dec 7 High $999.00 Spread $134.50 Low $864.50 HSFO $661.50 +3.00 MGO $1,333.50 -10.00 Global 20 Ports VLSFO Dec 7 $825.00/mt +7.00 Sep 8 – Dec 7 High $953.00 Spread $138.50 Low $814.50 HSFO $645.50 +1.00 MGO $1,286.00 -5.50</div>
<table class="prices-table"><tr><th>Port</th><th>VLSFO</th><th>HSFO</th><th>MGO</th><th></th></tr>
<tr><td>APAC Average</td><td>$895.50 <span>+14.50</span></td><td>$667.00 <span>+6.00</span></td><td>$1,231.50 <span>-5.00</span></td><td>Dec 7</td></tr>
<tr><td>Singapore</td><td>$848.00 <span>+10.00</span></td><td>$595.00 <span>+3.50</span></td><td>$1,089.50 <span>+20.50</span></td><td>Dec 7</td></tr>
<tr><td>Busan</td><td colspan="4">Subscribe → or Sign in →</td></tr></table>
<table class="prices-table"><tr><th>Port</th><th>VLSFO</th><th>HSFO</th><th>MGO</th><th></th></tr>
<tr><td>Piraeus</td><td>$785.00 <span>+10.00</span></td><td>$623.00 <span>-1.50</span></td><td>$1,235.00 <span>—</span></td><td>Dec 7</td></tr></table></body></html>`;
module.exports = function mock(url) {
  if (/yahoo/.test(url)) return yahoo;
  if (/shipandbunker\.com\/prices$/.test(url)) return sb;
  if (/dry-bulk-market/.test(url)) return `<html><body><h2>Baltic Dry Index climbs to 3336 up 41 points</h2><p>The BCI 182 5TC, having fallen to $43,012 on Tuesday</p></body></html>`;
  if (/hellenicshippingnews\.com\/$/.test(url)) return `<html><body><p>The Baltic Capesize Index rose 52 points to 4,102 points. Panamax index at 2,368.</p></body></html>`;
  if (/vhss/.test(url)) return `<html><body><table><tr><td>Datum</td><td>Type 1100</td><td>Type 1800</td><td>ConTex</td></tr><tr><td>08.12.2026</td><td>18.550</td><td>39.236</td><td>1705</td></tr><tr><td>03.12.2026</td><td>18.532</td><td>39.027</td><td>1701</td></tr></table></body></html>`;
  if (/harperpetersen/.test(url)) return `<html><body><p>developed in 2004</p><table><tr><td></td><td>Index</td><td>700</td></tr><tr><td>04-Dec-2026</td><td>2,589</td><td>10,500</td></tr><tr><td>27-Nov-2026</td><td>2,585</td><td>11,000</td></tr></table></body></html>`;
  if (/freightos/.test(url)) return `<html><body><p>Current FBX $3,436.20 Volatility 0.68 %</p></body></html>`;
  if (/news\.google\.com.*World%20Container/.test(url)) return gn(["Drewry WCI composite rises 7% to $2,145 per 40ft container - Drewry"]);
  if (/news\.google\.com.*SCFI/.test(url)) return gn(["SCFI rises to 1,452.33 points as Asia-Europe rates climb - Splash247"]);
  if (/news\.google\.com.*Tanker/.test(url)) return gn(["Baltic Dirty Tanker Index climbs to 1,104 points - TradeWinds"]);
  if (/news\.google\.com/.test(url)) return gn(["Nothing relevant here"]);
  if (/\/feed|rss/.test(url)) return rss(url.length);
  return null;
};
