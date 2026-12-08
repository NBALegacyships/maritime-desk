// Sample pages for testing the readers offline: node tools/selftest.js out (with MOCK=1)
const now = new Date().toUTCString();
const rss = n => `<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>
<item><title>Houthi missile attack hits bulk carrier in Red Sea ${n}</title><link>https://ex.com/${n}/1</link><pubDate>${now}</pubDate><description>&lt;p&gt;A capesize bulker was struck.&lt;/p&gt;</description></item>
<item><title>VLCC rates climb as OPEC+ lifts output ${n}</title><link>https://ex.com/${n}/2</link><pubDate>${now}</pubDate><description>Tanker market firm.</description></item>
<item><title>Singapore VLSFO bunker prices ease ${n}</title><link>https://ex.com/${n}/3</link><pubDate>${now}</pubDate></item></channel></rss>`;
const yahoo = `{"chart":{"result":[{"meta":{"regularMarketPrice":101.5,"currency":"USD","regularMarketTime":${Math.floor(Date.now() / 1000)}},"indicators":{"quote":[{"close":[95,97,null,100,101.5]}]}}]}}`;
const pad = "<p>" + "lorem ipsum ".repeat(30) + "</p>";
module.exports = function mock(url) {
  if (/yahoo/.test(url)) return yahoo;
  if (/shipandbunker\.com\/prices$/.test(url)) return `<html><body>${pad}<h2>VLSFO prices</h2><table><tr><th>Port</th><th>Price</th><th>Change</th></tr>
    <tr><td>Singapore</td><td>$567.50</td><td>-2.00</td></tr><tr><td>Rotterdam</td><td>$531.00</td><td>+1.00</td></tr><tr><td>Global 20 Ports Average</td><td>$590.00</td><td>0</td></tr></table>
    <h2>MGO prices</h2><table><tr><th>Port</th><th>Price</th></tr><tr><td>Singapore</td><td>720.00</td></tr></table>
    <table><tr><th>Port</th><th>VLSFO</th><th>MGO</th><th>IFO380</th></tr><tr><td>Fujairah</td><td>585</td><td>810</td><td>430</td></tr></table></body></html>`;
  if (/hellenicshippingnews\.com\/$/.test(url)) return `<html><body>${pad}<div class="baltic"><span>BDI</span> <b>1,532</b> <span>+12</span>  <span>BCI</span> 2,345 <span>BDTI</span> 1,104 <span>BCTI</span> 712 <span>BPI</span> 1,420</div></body></html>`;
  if (/vhss/.test(url)) return `<html><body>${pad}<p>New ConTex 1,145 (+3)</p></body></html>`;
  if (/drewry/.test(url)) return `<html><body>${pad}<p>The composite World Container Index decreased 2% to $2,123 per 40ft container this week.</p></body></html>`;
  if (/sse\.net\.cn/.test(url)) return `<html><body>${pad}<table><tr><td>Comprehensive Index</td><td></td><td>1450.12</td><td>1420.55</td><td>-29.57</td></tr></table></body></html>`;
  if (/\/feed|rss/.test(url)) return rss(url.length);
  return null;
};
