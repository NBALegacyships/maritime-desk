/* Platform adapter: one interface for Android (WebView bridge), desktop
   (Electron preload) and a plain browser used by the automated tests.
   Everything else in the app only talks to window.P. */
"use strict";
window.P = (() => {
  // ---------- Android: Java object injected as window.AndroidBridge
  if (window.AndroidBridge) {
    const B = window.AndroidBridge, cbs = {};
    let n = 0;
    window.__androidHttp = (id, status, body, finalUrl) => {
      const f = cbs[id]; delete cbs[id];
      if (f) f({ status, body: body || "", url: finalUrl || "" });
    };
    return {
      kind: "android",
      http: (url, opts = {}) => new Promise(res => {
        const id = "h" + (++n); cbs[id] = res;
        B.http(url, id, JSON.stringify(opts.headers || {}));
      }),
      open: u => B.open(u),
      share: (t, u) => B.share(t, u),
      notifyState: () => B.notifyState(),
      setNotify: on => B.setNotify(!!on),
      openNotifySettings: () => B.openNotifySettings(),
      notify: null, // Android posts notifications from its background job
      markSeen: ids => B.markSeen(JSON.stringify(ids)),
      configure: cfg => B.configure(JSON.stringify(cfg)),
      version: () => B.version(),
      log: s => B.log(String(s)),
      startTab: () => B.startTab(),
      selftest: () => B.isSelftest(),
    };
  }

  // ---------- Desktop: Electron preload exposes window.desktop
  if (window.desktop) {
    const D = window.desktop;
    const notifState = () => {
      if (localStorage.notify === "off") return "off";
      return "on";
    };
    return {
      kind: "desktop",
      http: (url, opts = {}) => D.http(url, opts.headers || {}),
      open: u => D.open(u),
      share: (t, u) => { navigator.clipboard && navigator.clipboard.writeText(t + "\n" + u); },
      notifyState: notifState,
      setNotify: on => { localStorage.notify = on ? "on" : "off"; window.onNotifyChanged && onNotifyChanged(); },
      openNotifySettings: () => D.openNotifySettings(),
      notify: (title, body, url) => {
        if (notifState() !== "on") return;
        const n = new Notification(title, { body, silent: false });
        n.onclick = () => { if (url) D.open(url); };
      },
      markSeen: () => {},
      configure: () => {},
      version: () => D.version,
      log: s => D.log(String(s)),
      startTab: () => "news",
      selftest: () => D.selftest,
      selftestDone: report => D.selftestDone(report),
    };
  }

  // ---------- Plain browser (automated tests use window.__nodeHttp)
  const hasNode = typeof window.__nodeHttp === "function";
  return {
    kind: hasNode ? "test" : "browser",
    http: async (url, opts = {}) => {
      if (hasNode) return window.__nodeHttp(url, opts.headers || {});
      const r = await fetch(url, { headers: opts.headers || {} });
      return { status: r.status, body: await r.text(), url: r.url };
    },
    open: u => window.open(u, "_blank", "noopener"),
    share: () => {},
    notifyState: () => "off",
    setNotify: () => {},
    openNotifySettings: () => {},
    notify: null,
    markSeen: () => {},
    configure: () => {},
    version: () => "dev",
    log: s => console.log(s),
    startTab: () => (location.hash.slice(1).split("&")[0] || "news"),
    selftest: () => /selftest/.test(location.hash),
  };
})();
