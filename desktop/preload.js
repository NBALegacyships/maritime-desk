// Exposes a small, safe API to the shared screens (web/platform.js).
const { contextBridge, ipcRenderer } = require("electron");
const arg = name => (process.argv.find(a => a.startsWith("--" + name + "=")) || "").split("=").slice(1).join("=");
contextBridge.exposeInMainWorld("desktop", {
  http: (url, headers) => ipcRenderer.invoke("http", String(url), headers || {}),
  open: url => ipcRenderer.send("open", String(url)),
  openNotifySettings: () => ipcRenderer.send("notify-settings"),
  log: s => ipcRenderer.send("log", String(s)),
  selftestDone: report => ipcRenderer.send("selftest-done", JSON.stringify(report)),
  version: arg("app-version"),
  selftest: arg("selftest") === "1",
});
