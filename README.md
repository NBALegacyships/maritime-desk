# Maritime News & Market App

Shipping news, safety alerts and market prices in one app for **Android, Windows, macOS and Linux**.
Every app fetches its data itself, straight from the sources, **every 30 minutes**.

| Tab | What you get |
|---|---|
| **News** | Stories from 24 sources, including gCaptain, Splash247, Maritime Executive, Hellenic Shipping News, Safety4Sea, Offshore Energy, Marine Insight, The Loadstar, Container News, Seatrade, Maritime Gateway, Ship & Bunker, Manifold Times, Riviera, MarineLink, Baird Maritime and Google News searches. Filters for dry bulk, tankers, bunkers, containers, commodities and ports, plus search. |
| **Alerts** | Piracy, attacks, Red Sea and Hormuz security, collisions, groundings, fires, detentions, sanctions, storms and port closures. Each new alert sends a notification; on Android the check runs every 30 minutes even when the app is closed. |
| **Bunkers** | VLSFO, MGO and IFO380 prices by port (Singapore, Rotterdam, Fujairah, Houston and more), plus crude and gasoil benchmarks. |
| **Markets** | Baltic Dry Index with capesize, panamax, supramax and handysize; dirty and clean tanker indices (BDTI, BCTI); New ConTex, Harpex, Drewry WCI, SCFI and FBX; Brent, WTI, gas, iron ore, coal, grains and metals; shipping shares (including SCI and GE Shipping); USD/INR and other currencies. |
| **Settings** | Notifications, an optional OilPriceAPI key, and a live ✓/✗ list showing which sources answered. |

## Download

Open **Releases** (right-hand side of this page) and pick the file for your device.

### Install

- **Android:** download the `.apk`, open it, and allow "Install unknown apps" for your browser when asked. Then open the app and allow notifications.
- **Windows:** run the `…-win-x64.exe` installer. If SmartScreen appears, tap **More info → Run anyway** (the app is not signed with a paid certificate). The `…-windows-portable.exe` runs without installing. Closing the window keeps the app in the system tray, so alerts keep coming; right-click the tray icon to quit.
- **macOS:** download `MaritimeNewsMarket-Mac-AppleChip.zip` (M1–M4) or `MaritimeNewsMarket-Mac-Intel.zip`, double-click it, and drag **Maritime News and Market** to Applications. The first time, right-click the app and choose **Open** (or **System Settings → Privacy & Security → Open Anyway**). If macOS says the app is damaged, run this once in Terminal:
  `xattr -cr "/Applications/Maritime News and Market.app"`
- **Linux:** make the `.AppImage` executable (`chmod +x`) and run it, or install the `.deb` on Ubuntu or Debian.

## About the data

- **News and prices are read from free public pages and feeds.** If a site changes its layout, that one value shows *n/a* (or its last known value) instead of a wrong number, and Settings shows which sources answered.
- **Baltic Exchange indices (BDI, BDTI, BCTI) and ContEx are licensed data.** The app reads them from public pages that republish them, so they can lag the official figures by up to a day.
- **Bunker prices:** if the free pages stop answering, add a key from oilpriceapi.com in Settings.

## How it is built

| Folder | Contents |
|---|---|
| `web/` | The app itself: screens (`index.html`, `app.js`), news reader (`news.js`) and price readers (`markets.js`). Shared by every platform. |
| `android/` | Android project: a WebView shell, a native HTTP bridge, and the 30-minute background alert job. |
| `desktop/` | Electron shell for Windows, macOS and Linux. |
| `tools/` | Automated tests. |
| `.github/workflows/build.yml` | On every push: live source test, APK build and emulator test, desktop builds with a test on each system, then a release. |

Every build's **Summary** page in the Actions tab lists which sources answered, with screenshots attached as artifacts.

## Old version

The earlier Maritime Desk (hourly website, RSS feeds and first Android app) is kept in `old/`. Its hourly workflow is switched off.
