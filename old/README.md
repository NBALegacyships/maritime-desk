# Maritime Desk

Maritime news (commercial, technical, bunkers, dry bulk, tankers, commodities), market data
(Baltic indices, bunker prices by port, energy, dry cargoes) with alerts, and an Android app.

Everything runs on GitHub Actions (`.github/workflows/maritime.yml`):
- every hour: fetch news + prices, publish to GitHub Pages (`docs/`)
- after files are uploaded: build the Android app and publish it under **Releases**

Pages: `https://<username>.github.io/maritime-desk/` · App: Releases → MaritimeDesk.apk

Customise: `feeds.yml` (sources, keywords), `market.yml` (watchlist, alert thresholds).
Optional secret `OILPRICEAPI_KEY` unlocks Baltic indices and port bunker prices.
