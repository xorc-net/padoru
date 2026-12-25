const { contextBridge, ipcRenderer, webUtils } = require("electron");

function pathJoin(...parts) {
  const sep = process.platform === "win32" ? "\\" : "/";
  return parts
    .filter((p) => p != null && p !== "")
    .map((part, i) => {
      let s = String(part);
      if (i > 0) s = s.replace(/^[\\/]+/, "");
      if (i < parts.length - 1) s = s.replace(/[\\/]+$/, "");
      return s;
    })
    .join(sep);
}

contextBridge.exposeInMainWorld("padoru", {
  platform: process.platform,
  pathSep: process.platform === "win32" ? "\\" : "/",
  pathJoin,
  getLocale: () => ipcRenderer.invoke("app:locale"),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  setSettings: (patch) => ipcRenderer.invoke("settings:set", patch),
  setNativeTheme: (mode) => ipcRenderer.invoke("theme:set", mode),
  setTitle: (title) => ipcRenderer.invoke("window:title", title),
  setDirty: (dirty) => ipcRenderer.send("window:dirty", dirty),
  closeWindow: () => ipcRenderer.invoke("window:close"),
  newWindow: () => ipcRenderer.invoke("window:new"),
  getWindowBounds: () => ipcRenderer.invoke("window:bounds"),
  setWindowBounds: (bounds) => ipcRenderer.send("window:set-bounds", bounds),
  isMaximized: () => ipcRenderer.invoke("window:maximized"),
  onMaximized: (cb) => ipcRenderer.on("window:maximized", (_e, on) => cb(!!on)),

  openPathDialog: (opts) => ipcRenderer.invoke("fs:list", opts),
  readFileStart: (filePath, encoding) => ipcRenderer.invoke("fs:read-start", { filePath, encoding }),
  saveFile: (payload) => ipcRenderer.invoke("fs:save", payload),
  saveFileChunks: (payload) => ipcRenderer.invoke("fs:save-chunks", payload),
  saveBegin: (payload) => ipcRenderer.invoke("fs:save-begin", payload),
  saveChunk: (payload) => ipcRenderer.invoke("fs:save-chunk", payload),
  saveEnd: (payload) => ipcRenderer.invoke("fs:save-end", payload),
  exists: (filePath) => ipcRenderer.invoke("fs:exists", filePath),
  stat: (filePath) => ipcRenderer.invoke("fs:stat", filePath),
  defaultSaveDir: () => ipcRenderer.invoke("fs:default-dir"),
  pendingOpen: () => ipcRenderer.invoke("fs:pending-open"),
  getPathForFile: (file) => webUtils.getPathForFile(file),

  githubStatus: (opts) => ipcRenderer.invoke("github:status", opts || {}),
  githubSignIn: (token) => ipcRenderer.invoke("github:signin", token),
  githubSignOut: () => ipcRenderer.invoke("github:signout"),
  gistList: () => ipcRenderer.invoke("gist:list"),
  gistPush: (payload) => ipcRenderer.invoke("gist:push", payload),
  gistPull: (uidOrId) => ipcRenderer.invoke("gist:pull", uidOrId),
  gistRemoteInfo: (uid) => ipcRenderer.invoke("gist:remote-info", uid),
  gistIndexGet: () => ipcRenderer.invoke("gist:index-get"),
  gistIndexSet: (index) => ipcRenderer.invoke("gist:index-set", index),

  onFileChunk: (cb) => {
    ipcRenderer.removeAllListeners("fs:chunk");
    ipcRenderer.on("fs:chunk", (_e, data) => cb(data));
  },
  onSyncProgress: (cb) => {
    ipcRenderer.removeAllListeners("sync:progress");
    ipcRenderer.on("sync:progress", (_e, data) => cb(data));
  },
  onOpenFile: (cb) => ipcRenderer.on("fs:open-path", (_e, filePath) => cb(filePath)),
  onCloseRequest: (cb) => ipcRenderer.on("window:close-request", () => cb()),
  confirmClose: (ok) => ipcRenderer.send("window:close-confirmed", ok),

  openExternal: (url) => ipcRenderer.invoke("shell:open-external", url),
  openDialog: (opts) => ipcRenderer.invoke("dialog:open", opts),
  dialogInit: () => ipcRenderer.invoke("dialog:init"),
  dialogFinish: (result) => ipcRenderer.send("dialog:finish", result),
  dialogEmit: (payload) => ipcRenderer.send("dialog:emit", payload),
  closeDialogs: () => ipcRenderer.invoke("dialog:close-all"),
  onDialogEvent: (cb) => ipcRenderer.on("dialog:event", (_e, data) => cb(data)),
  onDialogReinit: (cb) => ipcRenderer.on("dialog:reinit", (_e, data) => cb(data)),
});
