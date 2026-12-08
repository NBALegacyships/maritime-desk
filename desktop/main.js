// Maritime News & Market App - desktop shell (Windows, macOS, Linux).
const { app, BrowserWindow, ipcMain, net, shell, Tray, Menu, nativeImage } = require("electron");
const path = require("path");
const fs = require("fs");

const SELFTEST = process.argv.includes("--selftest");
const OUT = (process.argv.find(a => a.startsWith("--out=")) || "--out=selftest-out").slice(6);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
let win = null, tray = null, quitting = false;

if (!SELFTEST && !app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId("com.maritimenews.app");

function createWindow() {
  win = new BrowserWindow({
    width: 1200, height: 820, minWidth: 380, minHeight: 500,
    title: "Maritime News & Market App", backgroundColor: "#0a2540", show: !SELFTEST || process.env.SHOW === "1",
    icon: path.join(__dirname, "build", "tray.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      additionalArguments: ["--app-version=" + app.getVersion(), "--selftest=" + (SELFTEST ? "1" : "0")],
    },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, "app-web", "index.html"));
  // links in the page open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("file:")) { e.preventDefault(); openExternal(url); } });
  // keep running in the tray (Windows) / dock (macOS) so 30-minute alerts continue
  win.on("close", e => {
    if (!quitting && !SELFTEST && process.platform !== "linux") { e.preventDefault(); win.hide(); }
  });
}

function openExternal(url) {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
}

function createTray() {
  if (process.platform !== "win32") return;
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "build", "tray.png")).resize({ width: 16, height: 16 }));
  tray.setToolTip("Maritime News & Market App");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open", click: () => { win.show(); win.focus(); } },
    { label: "Quit", click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on("click", () => { win.show(); win.focus(); });
}

// ------------------------------------------------------------ bridge
ipcMain.handle("http", async (_e, url, headers) => {
  if (!/^https?:\/\//i.test(url)) return { status: 0, body: "bad url", url };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  try {
    const r = await net.fetch(url, {
      headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/xml,application/rss+xml,application/json;q=0.9,*/*;q=0.8", ...headers },
      signal: ctl.signal, redirect: "follow",
    });
    const body = await r.text();
    return { status: r.status, body: body.length > 6e6 ? body.slice(0, 6e6) : body, url: r.url };
  } catch (e) {
    return { status: 0, body: String(e && e.message || e), url };
  } finally { clearTimeout(timer); }
});
ipcMain.on("open", (_e, url) => openExternal(url));
ipcMain.on("notify-settings", () => {
  if (process.platform === "darwin") shell.openExternal("x-apple.systempreferences:com.apple.preference.notifications");
  else if (process.platform === "win32") shell.openExternal("ms-settings:notifications");
});
ipcMain.on("log", (_e, s) => { if (!SELFTEST || !s.startsWith("SELFTEST")) console.log(s.slice(0, 2000)); });

// ------------------------------------------------------------ automated self-test
ipcMain.on("selftest-done", async (_e, json) => {
  if (!SELFTEST) return;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "report.json"), json);
  win.setSize(1280, 860);
  for (const tab of ["news", "alerts", "bunkers", "markets", "settings"]) {
    await win.webContents.executeJavaScript(`showTab(${JSON.stringify(tab)})`);
    await new Promise(r => setTimeout(r, 700));
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, `desktop-${process.platform}-${tab}.png`), img.toPNG());
  }
  const rep = JSON.parse(json);
  const ok = rep.news && rep.news.count > 0;
  console.log(`SELFTEST ${process.platform}: ${rep.news ? rep.news.count : 0} stories, ${rep.markets.items.filter(i => !i.missing).length} prices`);
  quitting = true;
  app.exit(ok ? 0 : 1);
});

app.whenReady().then(() => {
  createWindow();
  createTray();
  if (SELFTEST) setTimeout(() => { console.error("SELFTEST timed out"); app.exit(2); }, 300000);
});
app.on("second-instance", () => { if (win) { win.show(); win.focus(); } });
app.on("activate", () => { if (win) win.show(); });
app.on("before-quit", () => { quitting = true; });
app.on("window-all-closed", () => { if (process.platform !== "darwin" || SELFTEST) app.quit(); });
