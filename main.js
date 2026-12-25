const { app, BrowserWindow, ipcMain, nativeTheme, safeStorage, Menu, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const fsp = require("fs/promises");
const crypto = require("crypto");
const { Worker } = require("worker_threads");
const iconv = require("iconv-lite");
const https = require("https");

const LARGE_BYTES = 8 * 1024 * 1024;
const CHUNK = 256 * 1024;
const GIST_CAP = 900 * 1024;

let worker = null;
let workerSeq = 1;
const workerWait = new Map();
const saveSessions = new Map();
let saveSeq = 1;

function appIconPath() {
  if (process.platform === "win32") {
    const ico = path.join(__dirname, "assets", "icon.ico");
    if (fs.existsSync(ico)) return ico;
  }
  return path.join(__dirname, "assets", "icon.png");
}

function getWorker() {
  if (worker) return worker;
  const workerPath = path.join(__dirname, "workers", "io-search.bundle.js").replace("app.asar", "app.asar.unpacked");
  worker = new Worker(workerPath);
  worker.on("message", (msg) => {
    const wait = workerWait.get(msg.id);
    if (wait) {
      workerWait.delete(msg.id);
      if (msg.ok) wait.resolve(msg);
      else wait.reject(new Error(msg.error || "worker error"));
    }
  });
  worker.on("error", (err) => {
    for (const [, wait] of workerWait) wait.reject(err);
    workerWait.clear();
    worker = null;
  });
  return worker;
}

function workerCall(payload) {
  const id = workerSeq++;
  return new Promise((resolve, reject) => {
    workerWait.set(id, { resolve, reject });
    getWorker().postMessage({ ...payload, id });
  });
}

function userFile(name) {
  return path.join(app.getPath("userData"), name);
}

function colorRef(hex) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (b << 16) | (g << 8) | r;
}

let dwmSetWindowAttribute = null;
function getDwmSetWindowAttribute() {
  if (process.platform !== "win32") return null;
  if (dwmSetWindowAttribute) return dwmSetWindowAttribute;
  try {
    const koffi = require("koffi");
    const dwm = koffi.load("dwmapi.dll");
    dwmSetWindowAttribute = dwm.func("long DwmSetWindowAttribute(void *hwnd, int attr, void *attrValue, uint attrSize)");
  } catch {
    dwmSetWindowAttribute = null;
  }
  return dwmSetWindowAttribute;
}

function captionColor(dark) {
  return dark ? "#1B2129" : "#B9D1EA";
}

function captionTextColor(dark) {
  return dark ? "#FFFFFF" : "#000000";
}

let captionDark = true;

function setWindowsCaption(win, hex) {
  const setAttr = getDwmSetWindowAttribute();
  if (!setAttr || !win || win.isDestroyed()) return;
  const handle = win.getNativeWindowHandle();
  if (!handle || handle.length < 4) return;
  const hwnd = handle.length >= 8 ? handle.readBigUInt64LE(0) : BigInt(handle.readUInt32LE(0));
  if (!hwnd) return;
  const color = Buffer.alloc(4);
  color.writeInt32LE(colorRef(hex));
  setAttr(hwnd, 35, color, 4);
  setAttr(hwnd, 34, color, 4);
  const text = Buffer.alloc(4);
  text.writeInt32LE(colorRef(captionTextColor(captionDark)));
  setAttr(hwnd, 36, text, 4);
}

function paintCaption(win) {
  setWindowsCaption(win, captionColor(captionDark));
}

function refreshCaption(win) {
  paintCaption(win);
  if (!win || win.isDestroyed()) return;
  for (const delay of [0, 80, 250]) {
    setTimeout(() => {
      if (!win.isDestroyed()) paintCaption(win);
    }, delay);
  }
}

function bindCaptionRefresh(win) {
  for (const ev of ["show", "focus", "blur", "restore", "maximize", "unmaximize", "resized"]) {
    win.on(ev, () => refreshCaption(win));
  }
  win.on("resize", () => paintCaption(win));
}

const defaultSettings = {
  wordWrap: true,
  statusBar: true,
  darkMode: true,
  highlightLine: true,
  highlightSymbols: true,
  gistSync: false,
  autoSyncNewDocs: false,
  newWindow: true,
  fontFamily: "Lucida Console",
  fontStyle: "Regular",
  fontSize: 10,
  width: 640,
  height: 480,
  x: undefined,
  y: undefined,
  fileSync: {},
  recentFiles: [],
  dialogSort: { column: "name", dir: "asc" },
};

function loadSettings() {
  try {
    const raw = fs.readFileSync(userFile("settings.json"), "utf8").replace(/^\uFEFF/, "");
    return { ...defaultSettings, ...JSON.parse(raw), fileSync: { ...defaultSettings.fileSync, ...(JSON.parse(raw).fileSync || {}) } };
  } catch {
    return { ...defaultSettings, fileSync: {} };
  }
}

function saveSettings(next) {
  fs.writeFileSync(userFile("settings.json"), JSON.stringify(next, null, 2));
}

function loadIndex() {
  try {
    return JSON.parse(fs.readFileSync(userFile("gist-index.json"), "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return {};
  }
}

function saveIndex(index) {
  fs.writeFileSync(userFile("gist-index.json"), JSON.stringify(index, null, 2));
}

function saveToken(token) {
  const file = userFile("github.token");
  if (safeStorage.isEncryptionAvailable()) {
    fs.writeFileSync(file, safeStorage.encryptString(token));
  } else {
    fs.writeFileSync(file, token, "utf8");
  }
}

function loadToken() {
  const file = userFile("github.token");
  if (!fs.existsSync(file)) return null;
  const buf = fs.readFileSync(file);
  try {
    if (safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(buf);
  } catch {
    /* fall through */
  }
  const text = buf.toString("utf8");
  return text || null;
}

function clearToken() {
  const file = userFile("github.token");
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

function detectEncoding(buf) {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return "utf8bom";
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return "unicode";
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return "unicodebe";
  let zeros = 0;
  const n = Math.min(buf.length, 512);
  for (let i = 1; i < n; i += 2) if (buf[i] === 0) zeros++;
  if (n > 16 && zeros > n / 6) return "unicode";
  return "ansi";
}

function utf8SplitPoint(buf) {
  if (!buf.length) return 0;
  let i = buf.length - 1;
  while (i >= 0 && (buf[i] & 0xc0) === 0x80) i--;
  if (i < 0) return 0;
  const lead = buf[i];
  let need = 1;
  if ((lead & 0x80) === 0) need = 1;
  else if ((lead & 0xe0) === 0xc0) need = 2;
  else if ((lead & 0xf0) === 0xe0) need = 3;
  else if ((lead & 0xf8) === 0xf0) need = 4;
  const have = buf.length - i;
  return have < need ? i : buf.length;
}

function takeComplete(buf, encoding, isFirst) {
  if (encoding === "unicode" || encoding === "unicodebe" || encoding === "utf16le" || encoding === "utf16be") {
    const even = buf.length - (buf.length % 2);
    return { slice: buf.slice(0, even), leftover: buf.slice(even) };
  }
  if (encoding === "utf8" || encoding === "utf8bom") {
    const n = utf8SplitPoint(buf);
    return { slice: buf.slice(0, n), leftover: buf.slice(n) };
  }
  return { slice: buf, leftover: Buffer.alloc(0) };
}

function encodeText(text, encoding) {
  if (encoding === "unicode") return Buffer.concat([Buffer.from([0xff, 0xfe]), iconv.encode(text, "utf16-le")]);
  if (encoding === "unicodebe") return Buffer.concat([Buffer.from([0xfe, 0xff]), iconv.encode(text, "utf16-be")]);
  if (encoding === "utf8bom") return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, "utf8")]);
  if (encoding === "utf8") return Buffer.from(text, "utf8");
  return iconv.encode(text, "windows-1252");
}

function canAnsi(text) {
  const encoded = iconv.encode(text, "windows-1252");
  return iconv.decode(encoded, "windows-1252") === text;
}

function splitUtf8(buf, cap) {
  const parts = [];
  let i = 0;
  while (i < buf.length) {
    let end = Math.min(buf.length, i + cap);
    if (end < buf.length) {
      while (end > i && (buf[end] & 0xc0) === 0x80) end--;
      if (end === i) end = Math.min(buf.length, i + cap);
    }
    parts.push(buf.slice(i, end));
    i = end;
  }
  return parts;
}

function githubRequest(method, apiPath, token, body, onProgress) {
  return new Promise((resolve, reject) => {
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = https.request(
      {
        hostname: "api.github.com",
        path: apiPath,
        method,
        headers: {
          "User-Agent": "Padoru",
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          ...(data ? { "Content-Type": "application/json", "Content-Length": data.length } : {}),
        },
      },
      (res) => {
        const chunks = [];
        let received = 0;
        const totalDown = Number(res.headers["content-length"]) || 0;
        res.on("data", (c) => {
          chunks.push(c);
          received += c.length;
          if (onProgress) onProgress({ direction: "down", current: received, total: totalDown });
        });
        res.on("end", () => {
          const raw = Buffer.concat(chunks).toString("utf8");
          let json = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch {
            json = { message: raw };
          }
          if (res.statusCode >= 400) {
            reject(new Error((json && json.message) || `GitHub ${res.statusCode}`));
          } else resolve(json);
        });
      }
    );
    req.on("error", reject);
    if (!data) {
      req.end();
      return;
    }
    let uploaded = 0;
    const chunkSize = 64 * 1024;
    const writeNext = () => {
      if (uploaded >= data.length) {
        req.end();
        return;
      }
      const end = Math.min(uploaded + chunkSize, data.length);
      const ok = req.write(data.subarray(uploaded, end));
      uploaded = end;
      if (onProgress) onProgress({ direction: "up", current: uploaded, total: data.length });
      if (ok) writeNext();
      else req.once("drain", writeNext);
    };
    writeNext();
  });
}

function progressSender(e) {
  return (payload) => {
    if (e && e.sender && !e.sender.isDestroyed()) e.sender.send("sync:progress", payload);
  };
}

function pct(current, total) {
  if (!total) return 0;
  return Math.max(0, Math.min(100, Math.round((current / total) * 100)));
}

const windows = new Map();

function fileArgFromArgv(argv) {
  const args = argv.slice(app.isPackaged ? 1 : 2);
  for (const a of args) {
    if (!a || a.startsWith("-")) continue;
    try {
      if (fs.existsSync(a) && fs.statSync(a).isFile()) return path.resolve(a);
    } catch {
      /* ignore */
    }
  }
  return null;
}

function createWindow(openPath) {
  const settings = loadSettings();
  captionDark = settings.darkMode !== false;
  nativeTheme.themeSource = settings.darkMode ? "dark" : "light";
  const win = new BrowserWindow({
    width: settings.width || 640,
    height: settings.height || 480,
    x: settings.x,
    y: settings.y,
    minWidth: 320,
    minHeight: 240,
    frame: true,
    show: false,
    backgroundColor: settings.darkMode ? "#191919" : "#ffffff",
    backgroundMaterial: "none",
    icon: appIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.setMenuBarVisibility(false);
  win.setTitle("Untitled - Padoru");
  refreshCaption(win);
  const state = { dirty: false, allowClose: false, pendingOpen: openPath || null };
  windows.set(win.id, { win, state });

  win.loadFile(path.join(__dirname, "renderer", "index.html"));
  win.once("ready-to-show", () => {
    win.show();
    refreshCaption(win);
  });
  bindCaptionRefresh(win);

  win.on("close", (e) => {
    if (state.allowClose) return;
    e.preventDefault();
    win.webContents.send("window:close-request");
  });

  win.on("closed", () => {
    closeDialogsFor(win.id);
    windows.delete(win.id);
  });

  let boundsTimer = null;
  const writeBounds = () => {
    boundsTimer = null;
    if (win.isDestroyed() || win.isMinimized()) return;
    const b = win.getBounds();
    const s = loadSettings();
    saveSettings({ ...s, width: b.width, height: b.height, x: b.x, y: b.y });
  };
  const persistBounds = () => {
    if (win.isDestroyed() || win.isMinimized()) return;
    clearTimeout(boundsTimer);
    boundsTimer = setTimeout(writeBounds, 250);
  };
  win.on("resize", persistBounds);
  win.on("move", persistBounds);
  win.on("close", writeBounds);
  win.on("maximize", () => win.webContents.send("window:maximized", true));
  win.on("unmaximize", () => win.webContents.send("window:maximized", false));
  return win;
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv) => {
    createWindow(fileArgFromArgv(argv));
  });

  app.whenReady().then(() => {
    app.setAppUserModelId("com.padoru.app");
    Menu.setApplicationMenu(null);
    createWindow(fileArgFromArgv(process.argv));
    app.on("activate", () => {
      if (windows.size === 0) createWindow();
    });
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

const dialogWins = new Map();

function dialogCancelValue(init) {
  if (!init) return null;
  if (init.kind === "help" || init.kind === "about") return "ok";
  if (init.kind === "message") {
    const buttons = init.buttons || [];
    if (buttons.find((b) => b.id === "cancel")) return "cancel";
    return buttons.length ? buttons[buttons.length - 1].id : "ok";
  }
  return null;
}

function dialogSpec(opts) {
  const kind = opts && opts.kind;
  if (kind === "file") return { width: 580, height: 460, title: opts.mode === "save" ? "Save As" : "Open", resizable: true };
  if (kind === "find") return { width: 460, height: opts.replace ? 210 : 230, title: opts.replace ? "Replace" : "Find", resizable: false };
  if (kind === "font") return { width: 480, height: 430, title: "Font", resizable: false };
  if (kind === "about") return { width: 420, height: 230, title: "About Padoru", resizable: false };
  if (kind === "help") return { width: 420, height: 500, title: "View Help", resizable: true };
  if (kind === "goto") return { width: 280, height: 140, title: "Go To", resizable: false };
  if (kind === "pat") return { width: 460, height: 190, title: "Set up Remote Sync", resizable: false };
  if (kind === "gist") return { width: 560, height: 360, title: "Open from Remote", resizable: true };
  if (kind === "settings") return { width: 460, height: 268, title: "Settings", resizable: false };
  if (kind === "message") return { width: 400, height: 138, title: (opts && opts.title) || "Padoru", resizable: false };
  return { width: 420, height: 170, title: (opts && opts.title) || "Padoru", resizable: false };
}

function closeDialogWindow(rec, result) {
  if (!rec || rec.settled) return;
  rec.settled = true;
  rec.resolve(result);
  if (rec.win && !rec.win.isDestroyed()) rec.win.close();
}

function closeDialogsFor(parentId) {
  for (const rec of [...dialogWins.values()]) {
    if (rec.parentId === parentId) closeDialogWindow(rec, dialogCancelValue(rec.init));
  }
}

function findDialogFor(parentId) {
  for (const rec of dialogWins.values()) {
    if (rec.parentId === parentId && rec.init && rec.init.kind === "find" && rec.win && !rec.win.isDestroyed()) return rec;
  }
  return null;
}

function openDialogWindow(parent, opts) {
  const init = opts || {};
  if (init.kind === "find") {
    const existing = findDialogFor(parent.id);
    if (existing) {
      existing.init = init;
      existing.win.webContents.send("dialog:reinit", init);
      existing.win.setTitle(init.replace ? "Replace" : "Find");
      refreshCaption(existing.win);
      if (parent && !parent.isDestroyed()) refreshCaption(parent);
      existing.win.focus();
      return existing.promise;
    }
  }
  const spec = dialogSpec(init);
  const settings = loadSettings();
  const win = new BrowserWindow({
    parent,
    modal: !!init.modal,
    width: spec.width,
    height: spec.height,
    minWidth: Math.min(spec.width, 280),
    minHeight: Math.min(spec.height, 120),
    resizable: spec.resizable,
    minimizable: false,
    maximizable: spec.resizable,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    frame: true,
    autoHideMenuBar: true,
    backgroundColor: settings.darkMode === false ? "#f0f0f0" : "#2f2f2f",
    backgroundMaterial: "none",
    icon: appIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.setMenuBarVisibility(false);
  win.setTitle(spec.title);
  refreshCaption(win);
  win.on("page-title-updated", (e) => e.preventDefault());
  const pb = parent.getBounds();
  win.setPosition(
    Math.round(pb.x + Math.max(0, (pb.width - spec.width) / 2)),
    Math.round(pb.y + Math.max(0, (pb.height - spec.height) / 2))
  );
  let resolveFn;
  const promise = new Promise((resolve) => {
    resolveFn = resolve;
  });
  const rec = { parentId: parent.id, init, win, promise, resolve: resolveFn, settled: false };
  dialogWins.set(win.id, rec);
  win.loadFile(path.join(__dirname, "renderer", "dialog.html"));
  win.once("ready-to-show", () => {
    win.show();
    refreshCaption(win);
    if (parent && !parent.isDestroyed()) refreshCaption(parent);
  });
  bindCaptionRefresh(win);
  win.on("closed", () => {
    dialogWins.delete(win.id);
    if (!rec.settled) {
      rec.settled = true;
      rec.resolve(dialogCancelValue(init));
    }
    if (init.kind === "find" && parent && !parent.isDestroyed()) {
      parent.webContents.send("dialog:event", { kind: "find", type: "closed" });
    }
    if (parent && !parent.isDestroyed()) refreshCaption(parent);
  });
  return promise;
}

ipcMain.handle("dialog:open", (e, opts) => {
  const parent = BrowserWindow.fromWebContents(e.sender);
  if (!parent) return dialogCancelValue(opts);
  return openDialogWindow(parent, opts || {});
});
ipcMain.handle("dialog:init", (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const rec = win && dialogWins.get(win.id);
  return rec ? rec.init : null;
});
ipcMain.on("dialog:finish", (e, result) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const rec = win && dialogWins.get(win.id);
  if (rec) closeDialogWindow(rec, result);
});
ipcMain.on("dialog:emit", (e, payload) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const rec = win && dialogWins.get(win.id);
  const parentRec = rec && windows.get(rec.parentId);
  if (parentRec && parentRec.win && !parentRec.win.isDestroyed()) {
    parentRec.win.webContents.send("dialog:event", payload);
  }
});
ipcMain.handle("dialog:close-all", (e) => {
  const parent = BrowserWindow.fromWebContents(e.sender);
  if (parent) closeDialogsFor(parent.id);
  return true;
});

ipcMain.handle("shell:open-external", (_e, url) => {
  if (url !== "https://github.com/xorc-net/padoru/blob/master/README.md") return false;
  return shell.openExternal(url);
});
ipcMain.handle("app:locale", () => app.getLocale());
ipcMain.handle("settings:get", () => loadSettings());
ipcMain.handle("settings:set", (_e, patch) => {
  const cur = loadSettings();
  const next = { ...cur, ...patch };
  if (patch && patch.fileSync) next.fileSync = { ...cur.fileSync, ...patch.fileSync };
  saveSettings(next);
  return next;
});
ipcMain.handle("theme:set", (e, mode) => {
  const dark = mode === "dark";
  captionDark = dark;
  nativeTheme.themeSource = dark ? "dark" : "light";
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) {
    win.setBackgroundColor(dark ? "#191919" : "#ffffff");
    refreshCaption(win);
  }
  for (const rec of dialogWins.values()) {
    if (rec.win && !rec.win.isDestroyed()) {
      rec.win.setBackgroundColor(dark ? "#2f2f2f" : "#f0f0f0");
      refreshCaption(rec.win);
    }
  }
});
ipcMain.handle("window:new", () => {
  createWindow();
  return true;
});
ipcMain.handle("window:title", (e, title) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) {
    win.setTitle(title);
    refreshCaption(win);
  }
});
ipcMain.on("window:dirty", (e, dirty) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const rec = win && windows.get(win.id);
  if (rec) rec.state.dirty = !!dirty;
});
ipcMain.handle("window:close", (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const rec = win && windows.get(win.id);
  if (rec) rec.state.allowClose = true;
  if (win) win.close();
});
ipcMain.handle("window:bounds", (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  return win ? win.getBounds() : null;
});
ipcMain.handle("window:maximized", (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  return !!(win && win.isMaximized());
});
ipcMain.on("window:set-bounds", (e, bounds) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || win.isMaximized() || !bounds) return;
  const min = win.getMinimumSize();
  win.setBounds({
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.max(min[0] || 320, Math.round(bounds.width)),
    height: Math.max(min[1] || 240, Math.round(bounds.height)),
  });
});
ipcMain.on("window:close-confirmed", (e, ok) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const rec = win && windows.get(win.id);
  if (ok && rec && win) {
    rec.state.allowClose = true;
    win.close();
  }
});

ipcMain.handle("fs:pending-open", (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const rec = win && windows.get(win.id);
  if (!rec) return null;
  const p = rec.state.pendingOpen;
  rec.state.pendingOpen = null;
  return p;
});
ipcMain.handle("fs:default-dir", () => app.getPath("documents"));
ipcMain.handle("fs:exists", (_e, filePath) => fs.existsSync(filePath));
ipcMain.handle("fs:stat", async (_e, filePath) => {
  const s = await fsp.stat(filePath);
  return { size: s.size, mtimeMs: s.mtimeMs };
});
ipcMain.handle("fs:list", async (_e, opts) => {
  const dir = opts && opts.dir ? opts.dir : app.getPath("documents");
  const filter = (opts && opts.filter) || "txt";
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  const items = [];
  const parent = path.dirname(dir);
  if (parent && parent !== dir) items.push({ name: "..", dir: true, path: parent });
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      let mtimeMs = 0;
      try {
        mtimeMs = (await fsp.stat(full)).mtimeMs;
      } catch {
        mtimeMs = 0;
      }
      items.push({ name: ent.name, dir: true, path: full, mtimeMs });
    } else if (filter === "all" || ent.name.toLowerCase().endsWith(".txt")) {
      let size = 0;
      let mtimeMs = 0;
      try {
        const st = await fsp.stat(full);
        size = st.size;
        mtimeMs = st.mtimeMs;
      } catch {
        size = 0;
        mtimeMs = 0;
      }
      items.push({ name: ent.name, dir: false, path: full, size, mtimeMs });
    }
  }
  items.sort((a, b) => {
    if (a.name === "..") return -1;
    if (b.name === "..") return 1;
    return a.name.localeCompare(b.name);
  });
  return { dir, items };
});

ipcMain.handle("fs:read-start", async (e, { filePath, encoding }) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const stat = await fsp.stat(filePath);
  const large = stat.size >= LARGE_BYTES;
  const fh = await fsp.open(filePath, "r");
  try {
    if (!large) {
      const buf = Buffer.alloc(stat.size);
      await fh.read(buf, 0, stat.size, 0);
      await fh.close();
      const decoded = await workerCall({ type: "decode", buffer: buf, encoding: encoding || "auto" });
      return {
        path: filePath,
        name: path.basename(filePath),
        encoding: decoded.encoding,
        large: false,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        text: decoded.text,
      };
    }
    const first = Buffer.alloc(Math.min(CHUNK, stat.size));
    await fh.read(first, 0, first.length, 0);
    const guessed = encoding && encoding !== "auto" ? encoding : detectEncoding(first);
    (async () => {
      let offset = 0;
      let leftover = Buffer.alloc(0);
      let firstChunk = true;
      while (offset < stat.size) {
        const len = Math.min(CHUNK, stat.size - offset);
        const buf = Buffer.alloc(len);
        await fh.read(buf, 0, len, offset);
        offset += len;
        const combined = Buffer.concat([leftover, buf]);
        const doneReading = offset >= stat.size;
        const taken = doneReading ? { slice: combined, leftover: Buffer.alloc(0) } : takeComplete(combined, guessed, firstChunk);
        leftover = taken.leftover;
        if (!taken.slice.length && !doneReading) continue;
        const decoded = await workerCall({
          type: "decode",
          buffer: taken.slice,
          encoding: guessed,
          stripBom: firstChunk,
        });
        firstChunk = false;
        if (win && !win.isDestroyed()) {
          win.webContents.send("fs:chunk", { text: decoded.text, done: false });
        }
      }
      if (leftover.length && win && !win.isDestroyed()) {
        const decoded = await workerCall({ type: "decode", buffer: leftover, encoding: guessed, stripBom: false });
        win.webContents.send("fs:chunk", { text: decoded.text, done: true });
      } else if (win && !win.isDestroyed()) {
        win.webContents.send("fs:chunk", { text: "", done: true });
      }
      await fh.close();
    })().catch(async (err) => {
      try {
        await fh.close();
      } catch {
        /* ignore */
      }
      if (win && !win.isDestroyed()) win.webContents.send("fs:chunk", { error: String(err.message || err), done: true });
    });
    return {
      path: filePath,
      name: path.basename(filePath),
      encoding: guessed,
      large: true,
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      text: "",
    };
  } catch (err) {
    try {
      await fh.close();
    } catch {
      /* ignore */
    }
    throw err;
  }
});

ipcMain.handle("fs:save", async (_e, { filePath, text, encoding, force }) => {
  if (encoding === "ansi" && !force && !canAnsi(text)) {
    return { ok: false, ansiLoss: true };
  }
  await fsp.writeFile(filePath, encodeText(text, encoding || "ansi"));
  return { ok: true };
});

ipcMain.handle("fs:save-begin", async (_e, { filePath, encoding, force }) => {
  const id = saveSeq++;
  const tmp = filePath + ".padoru-tmp";
  const out = fs.createWriteStream(tmp);
  const session = { id, filePath, tmp, encoding: encoding || "ansi", force: !!force, out, ansiLoss: false };
  saveSessions.set(id, session);
  const write = (buf) =>
    new Promise((resolve, reject) => {
      out.write(buf, (err) => (err ? reject(err) : resolve()));
    });
  if (session.encoding === "unicode") await write(Buffer.from([0xff, 0xfe]));
  else if (session.encoding === "unicodebe") await write(Buffer.from([0xfe, 0xff]));
  else if (session.encoding === "utf8bom") await write(Buffer.from([0xef, 0xbb, 0xbf]));
  return { id };
});

ipcMain.handle("fs:save-chunk", async (_e, { id, text }) => {
  const session = saveSessions.get(id);
  if (!session) throw new Error("No save session");
  if (session.encoding === "ansi" && !session.force && !canAnsi(text)) {
    session.ansiLoss = true;
    return { ok: false, ansiLoss: true };
  }
  const write = (buf) =>
    new Promise((resolve, reject) => {
      session.out.write(buf, (err) => (err ? reject(err) : resolve()));
    });
  if (session.encoding === "unicode") await write(iconv.encode(text, "utf16-le"));
  else if (session.encoding === "unicodebe") await write(iconv.encode(text, "utf16-be"));
  else if (session.encoding === "utf8" || session.encoding === "utf8bom") await write(Buffer.from(text, "utf8"));
  else await write(iconv.encode(text, "windows-1252"));
  return { ok: true };
});

ipcMain.handle("fs:save-end", async (_e, { id, abort }) => {
  const session = saveSessions.get(id);
  if (!session) throw new Error("No save session");
  saveSessions.delete(id);
  if (abort || session.ansiLoss) {
    session.out.destroy();
    await fsp.unlink(session.tmp).catch(() => {});
    return session.ansiLoss ? { ok: false, ansiLoss: true } : { ok: false };
  }
  await new Promise((resolve, reject) => session.out.end((err) => (err ? reject(err) : resolve())));
  await fsp.rename(session.tmp, session.filePath);
  return { ok: true };
});

ipcMain.handle("fs:save-chunks", async (_e, { filePath, chunks, encoding, force }) => {
  const tmp = filePath + ".padoru-tmp";
  const out = fs.createWriteStream(tmp);
  const write = (buf) =>
    new Promise((resolve, reject) => {
      out.write(buf, (err) => (err ? reject(err) : resolve()));
    });
  try {
    if (encoding === "unicode") await write(Buffer.from([0xff, 0xfe]));
    else if (encoding === "unicodebe") await write(Buffer.from([0xfe, 0xff]));
    else if (encoding === "utf8bom") await write(Buffer.from([0xef, 0xbb, 0xbf]));
    for (const part of chunks) {
      if (encoding === "ansi" && !force && !canAnsi(part)) {
        out.close();
        await fsp.unlink(tmp).catch(() => {});
        return { ok: false, ansiLoss: true };
      }
      if (encoding === "unicode") await write(iconv.encode(part, "utf16-le"));
      else if (encoding === "unicodebe") await write(iconv.encode(part, "utf16-be"));
      else if (encoding === "utf8" || encoding === "utf8bom") await write(Buffer.from(part, "utf8"));
      else await write(iconv.encode(part, "windows-1252"));
    }
    await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
    await fsp.rename(tmp, filePath);
    return { ok: true };
  } catch (err) {
    out.destroy();
    await fsp.unlink(tmp).catch(() => {});
    throw err;
  }
});

ipcMain.handle("github:status", async (e, opts) => {
  const token = loadToken();
  if (!token) return { signedIn: false, hasToken: false };
  if (opts && opts.network === false) return { signedIn: true, hasToken: true, login: "" };
  const send = progressSender(e);
  send({ text: "Checking GitHub sign-in...", indeterminate: true });
  try {
    const user = await githubRequest("GET", "/user", token, null, (p) => {
      send({
        text: p.total ? `Checking GitHub sign-in... ${pct(p.current, p.total)}%` : "Checking GitHub sign-in...",
        current: p.current,
        total: p.total,
        indeterminate: !p.total,
      });
    });
    return { signedIn: true, hasToken: true, login: user.login };
  } catch {
    return { signedIn: false, hasToken: true };
  }
});

ipcMain.handle("github:signin", async (e, token) => {
  const send = progressSender(e);
  send({ text: "Signing in to GitHub...", indeterminate: true });
  const user = await githubRequest("GET", "/user", token, null, (p) => {
    send({
      text: p.total ? `Signing in to GitHub... ${pct(p.current, p.total)}%` : "Signing in to GitHub...",
      current: p.current,
      total: p.total,
      indeterminate: !p.total,
    });
  });
  saveToken(token);
  return { signedIn: true, login: user.login };
});

ipcMain.handle("github:signout", () => {
  clearToken();
  return { signedIn: false };
});

async function listAllGists(token, send, label) {
  const all = [];
  for (let page = 1; page <= 20; page++) {
    if (send) send({ text: `${label || "Listing remote files"}... page ${page}`, current: page - 1, total: 20, indeterminate: true });
    const batch = await githubRequest("GET", `/gists?per_page=100&page=${page}`, token, null, (p) => {
      if (!send) return;
      send({
        text: p.total ? `${label || "Listing remote files"}... ${pct(p.current, p.total)}%` : `${label || "Listing remote files"}...`,
        current: p.current,
        total: p.total,
        indeterminate: !p.total,
      });
    });
    if (!batch || !batch.length) break;
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

ipcMain.handle("gist:list", async (e) => {
  const token = loadToken();
  if (!token) throw new Error("Not signed in");
  const send = progressSender(e);
  send({ text: "Listing remote files...", indeterminate: true });
  const gists = await listAllGists(token, send, "Listing remote files");
  const logical = [];
  const seen = new Set();
  for (const g of gists) {
    const desc = g.description || "";
    const man = desc.match(/^\[padoru\]\s+(\S+)\s+manifest$/);
    const single = desc.match(/^\[padoru\]\s+(\S+)\s+(.+)$/);
    if (man) {
      seen.add(man[1]);
      logical.push({ uid: man[1], id: g.id, description: desc, updated: g.updated_at, split: true });
    } else if (single && !single[2].startsWith("part ") && single[2] !== "manifest") {
      if (!seen.has(single[1])) {
        logical.push({
          uid: single[1],
          id: g.id,
          fileName: single[2],
          description: desc,
          updated: g.updated_at,
          split: false,
        });
      }
    }
  }
  let splitDone = 0;
  const splitTotal = logical.filter((item) => item.split).length;
  for (const item of logical) {
    if (item.split) {
      splitDone += 1;
      send({ text: `Reading remote file list... ${splitDone}/${splitTotal}`, current: splitDone, total: splitTotal });
      try {
        const full = await githubRequest("GET", `/gists/${item.id}`, token);
        const file = full.files && full.files["padoru.json"];
        if (file && file.content) {
          const meta = JSON.parse(file.content);
          item.fileName = meta.fileName;
          item.parts = meta.parts;
          item.updated = meta.updated || item.updated;
        }
      } catch {
        /* ignore */
      }
    }
  }
  send({ text: "Remote file list ready", current: 1, total: 1 });
  return logical;
});

ipcMain.handle("gist:push", async (e, payload) => {
  const token = loadToken();
  if (!token) throw new Error("Not signed in");
  const send = progressSender(e);
  const text = payload.text || "";
  const fileName = payload.fileName || "untitled.txt";
  const uid = payload.uid || crypto.randomUUID();
  const buf = Buffer.from(text, "utf8");
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  const index = loadIndex();
  send({ text: `Uploading ${fileName}...`, indeterminate: true });

  async function upsert(id, description, files, label) {
    const onProgress = (p) => {
      const verb = p.direction === "up" ? "Uploading" : "Waiting for GitHub";
      send({
        text: p.total ? `${label} ${pct(p.current, p.total)}%` : `${verb} ${fileName}...`,
        current: p.current,
        total: p.total,
        indeterminate: !p.total,
      });
    };
    if (id) return githubRequest("PATCH", `/gists/${id}`, token, { description, files }, onProgress);
    return githubRequest("POST", "/gists", token, { description, public: false, files }, onProgress);
  }

  if (buf.length <= GIST_CAP) {
    const existing = index[payload.localKey] || {};
    const desc = `[padoru] ${uid} ${fileName}`;
    const res = await upsert(existing.gistId && !existing.split ? existing.gistId : null, desc, {
      [fileName]: { content: text },
    }, `Uploading ${fileName}...`);
    index[payload.localKey || uid] = {
      uid,
      gistId: res.id,
      gistIds: [res.id],
      fileName,
      lastSynced: Date.now(),
      updated: res.updated_at,
      split: false,
    };
    saveIndex(index);
    send({ text: `Uploaded ${fileName}`, current: 1, total: 1 });
    return { uid, split: false, gistId: res.id, slow: false };
  }

  const rawParts = splitUtf8(buf, GIST_CAP);
  const partIds = [];
  const prev = index[payload.localKey] || {};
  for (let i = 0; i < rawParts.length; i++) {
    const desc = `[padoru] ${uid} part ${i + 1}/${rawParts.length}`;
    const prevId = prev.split && prev.gistIds && prev.gistIds[i + 1];
    send({ text: `Uploading part ${i + 1} of ${rawParts.length}...`, current: i, total: rawParts.length + 1 });
    const res = await upsert(prevId || null, desc, { [`part-${i + 1}.txt`]: { content: rawParts[i].toString("utf8") } }, `Uploading part ${i + 1} of ${rawParts.length}...`);
    partIds.push(res.id);
  }
  const manifest = { uid, fileName, parts: partIds, sha256, updated: new Date().toISOString() };
  send({ text: "Uploading remote manifest...", current: rawParts.length, total: rawParts.length + 1 });
  const manRes = await upsert(prev.split ? prev.gistId : null, `[padoru] ${uid} manifest`, {
    "padoru.json": { content: JSON.stringify(manifest, null, 2) },
  }, "Uploading remote manifest...");
  index[payload.localKey || uid] = {
    uid,
    gistId: manRes.id,
    gistIds: [manRes.id, ...partIds],
    fileName,
    lastSynced: Date.now(),
    updated: manifest.updated,
    split: true,
  };
  saveIndex(index);
  send({ text: `Uploaded ${fileName}`, current: 1, total: 1 });
  return { uid, split: true, gistId: manRes.id, slow: true, parts: partIds.length };
});

ipcMain.handle("gist:pull", async (e, uidOrId) => {
  const token = loadToken();
  if (!token) throw new Error("Not signed in");
  const send = progressSender(e);
  send({ text: "Finding remote file...", indeterminate: true });
  const list = await listAllGists(token, send, "Finding remote file");
  let target = list.find((g) => g.id === uidOrId);
  if (!target) {
    target = list.find((g) => (g.description || "").includes(uidOrId));
  }
  if (!target) throw new Error("Gist not found");
  const desc = target.description || "";
  const man = desc.match(/^\[padoru\]\s+(\S+)\s+manifest$/);
  const downloadProgress = (label) => (p) => {
    send({
      text: p.total ? `${label} ${pct(p.current, p.total)}%` : `${label}`,
      current: p.current,
      total: p.total,
      indeterminate: !p.total,
    });
  };
  if (man) {
    send({ text: "Downloading remote manifest...", indeterminate: true });
    const full = await githubRequest("GET", `/gists/${target.id}`, token, null, downloadProgress("Downloading remote manifest..."));
    const meta = JSON.parse(full.files["padoru.json"].content);
    let text = "";
    for (let i = 0; i < meta.parts.length; i++) {
      const pid = meta.parts[i];
      send({ text: `Downloading part ${i + 1} of ${meta.parts.length}...`, current: i, total: meta.parts.length });
      const part = await githubRequest("GET", `/gists/${pid}`, token, null, downloadProgress(`Downloading part ${i + 1} of ${meta.parts.length}...`));
      const fname = Object.keys(part.files)[0];
      text += part.files[fname].content || "";
    }
    const sha = crypto.createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
    if (meta.sha256 && meta.sha256 !== sha) throw new Error("Gist checksum mismatch");
    send({ text: "Download complete", current: 1, total: 1 });
    return { uid: meta.uid, fileName: meta.fileName, text, updated: meta.updated, split: true };
  }
  send({ text: "Downloading remote copy...", indeterminate: true });
  const full = await githubRequest("GET", `/gists/${target.id}`, token, null, downloadProgress("Downloading remote copy..."));
  const fname = Object.keys(full.files)[0];
  const single = desc.match(/^\[padoru\]\s+(\S+)\s+(.+)$/);
  send({ text: "Download complete", current: 1, total: 1 });
  return {
    uid: single ? single[1] : target.id,
    fileName: (single && single[2]) || fname,
    text: full.files[fname].content || "",
    updated: full.updated_at,
    split: false,
  };
});

ipcMain.handle("gist:remote-info", async (e, uid) => {
  const token = loadToken();
  if (!token || !uid) return null;
  const send = progressSender(e);
  send({ text: "Checking remote copy...", indeterminate: true });
  const list = await listAllGists(token, send, "Checking remote copy");
  const hit = list.find((g) => (g.description || "").includes(uid));
  if (!hit) return null;
  send({ text: "Remote copy checked", current: 1, total: 1 });
  return { updated: hit.updated_at, id: hit.id, description: hit.description };
});

ipcMain.handle("gist:index-get", () => loadIndex());
ipcMain.handle("gist:index-set", (_e, index) => {
  saveIndex(index || {});
  return true;
});
