import { undo, redo, selectAll } from "@codemirror/commands";
import { createEditor } from "./editor.js";
import { buildMenus, showContext } from "./menus.js";
import {
  savePrompt,
  messageBox,
  openFind,
  openGoTo,
  openFont,
  openAbout,
  openHelp,
  openFileDialog,
  openPatDialog,
  openGistPicker,
  dismissOverlay,
  dialogsBlocking,
} from "./dialog-client.js";
import { t, setLocale } from "./i18n.js";

const api = window.padoru;
const LARGE_CHARS = 8 * 1024 * 1024;
const IS_WIN = api.platform === "win32";

function defaultEncoding() {
  return IS_WIN ? "ansi" : "utf8";
}

function defaultEol() {
  return IS_WIN ? "\r\n" : "\n";
}

function hasExtension(filePath) {
  const base = String(filePath || "").split(/[/\\]/).pop() || "";
  return /\.[^.]+$/.test(base);
}

const DEFAULT_FONT = { fontFamily: "Lucida Console", fontStyle: "Regular", fontSize: 10 };

const state = {
  filePath: null,
  fileName: t("untitled"),
  encoding: defaultEncoding(),
  eol: defaultEol(),
  dirty: false,
  wordWrap: true,
  globalWrap: true,
  statusBar: true,
  darkMode: true,
  highlightLine: true,
  highlightSymbols: true,
  gistSync: false,
  syncFile: false,
  signedIn: false,
  login: "",
  gistUid: null,
  lastSynced: 0,
  font: { ...DEFAULT_FONT },
  lastFind: { query: "", matchCase: false, dir: "down" },
  large: false,
  canPaste: true,
  fileSync: {},
  recentFiles: [],
  dialogSort: { column: "name", dir: "asc" },
};

let editor;
let menus;

function title() {
  return `${state.dirty ? "*" : ""}${state.fileName} - Padoru`;
}

function applyChrome() {
  document.documentElement.setAttribute("data-theme", state.darkMode ? "dark" : "light");
  const showStatus = state.statusBar || state.large;
  document.body.classList.toggle("status-on", showStatus);
  document.getElementById("status").classList.toggle("hidden", !showStatus);
  const mode = document.getElementById("status-mode");
  mode.textContent = t("largeFile");
  mode.classList.toggle("hidden", !state.large);
  api.setNativeTheme(state.darkMode ? "dark" : "light");
  api.setTitle(title());
}

function menuState() {
  const sel = editor.view.state.selection.main;
  return {
    ...state,
    hasSel: sel.from !== sel.to,
    canUndo: true,
    canRedo: true,
    recentFiles: state.recentFiles,
  };
}

function updateStatus() {
  const c = editor.caret();
  document.getElementById("status-pos").textContent = `Ln ${c.line}, Col ${c.col}`;
}

function setOpening(on) {
  document.getElementById("opening").classList.toggle("hidden", !on);
}

async function persist(patch) {
  Object.assign(state, patch);
  const payload = {
    wordWrap: state.globalWrap,
    statusBar: state.statusBar,
    darkMode: state.darkMode,
    highlightLine: state.highlightLine,
    highlightSymbols: state.highlightSymbols,
    gistSync: state.gistSync,
    fontFamily: state.font.fontFamily,
    fontStyle: state.font.fontStyle,
    fontSize: state.font.fontSize,
    fileSync: state.fileSync,
    recentFiles: state.recentFiles,
  };
  if (patch && patch.dialogSort) payload.dialogSort = state.dialogSort;
  await api.setSettings(payload);
}

async function persistFileFlags() {
  if (!state.filePath) return;
  state.fileSync[state.filePath] = {
    syncFile: !!state.syncFile,
    gistUid: state.gistUid,
    lastSynced: state.lastSynced || 0,
  };
  await persist({});
}

async function confirmDirty() {
  if (!state.dirty) return true;
  const ans = await savePrompt(state.fileName);
  if (ans === "cancel") return false;
  if (ans === "save") return save(false);
  return true;
}

async function confirmSettings(text) {
  const ans = await messageBox({
    title: t("app"),
    text,
    buttons: [
      { id: "ok", label: "OK", default: true },
      { id: "cancel", label: t("cancel") },
    ],
  });
  return ans === "ok";
}

function applyFontAndHighlights() {
  editor.setFont(state.font);
  editor.setHighlight(state.highlightLine);
  editor.setSymbolHighlight(state.highlightSymbols);
}

async function applyDefaultSettings() {
  if (!(await confirmSettings(t("confirmDefaultSettings")))) return;
  state.globalWrap = true;
  state.statusBar = true;
  state.darkMode = true;
  state.highlightLine = true;
  state.highlightSymbols = true;
  state.gistSync = false;
  state.font = { ...DEFAULT_FONT };
  state.dialogSort = { column: "name", dir: "asc" };
  restoreWrapForFile(state.large);
  applyFontAndHighlights();
  await persist({ dialogSort: state.dialogSort });
  applyChrome();
  menus.render();
}

async function applyClassicSettings() {
  if (!(await confirmSettings(t("confirmClassicSettings")))) return;
  state.highlightLine = false;
  state.highlightSymbols = false;
  state.font = { ...DEFAULT_FONT };
  applyFontAndHighlights();
  await persist({});
  menus.render();
}

function detectEol(sample) {
  if (!sample) return defaultEol();
  if (sample.includes("\r\n")) return "\r\n";
  if (sample.includes("\n")) return "\n";
  if (sample.includes("\r")) return "\r";
  return defaultEol();
}

function withEol(text) {
  const normalized = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (state.eol === "\n") return normalized;
  return normalized.replace(/\n/g, state.eol);
}

function applyLog(text) {
  if (text.split(/\r?\n/, 1)[0] === ".LOG") {
    const stamp = new Date().toLocaleString();
    return text.replace(/\s*$/, "") + "\r\n" + stamp + "\r\n";
  }
  return text;
}

function restoreWrapForFile(large) {
  state.wordWrap = large ? false : !!state.globalWrap;
  editor.setWrap(state.wordWrap);
}

async function maybeRemoteNewer(filePath, mtimeMs) {
  if (!state.gistSync || !state.signedIn || !state.gistUid) return;
  try {
    const info = await api.gistRemoteInfo(state.gistUid);
    if (!info || !info.updated) return;
    const remote = Date.parse(info.updated);
    if (remote > (mtimeMs || 0) + 1000 && remote > (state.lastSynced || 0) + 1000) {
      const ans = await messageBox({
        title: t("app"),
        text: t("remoteNewer", { name: state.fileName }),
        buttons: [
          { id: "local", label: t("keepLocal"), default: true },
          { id: "gist", label: t("useGist") },
        ],
      });
      if (ans === "gist") {
        const pulled = await api.gistPull(state.gistUid);
        await setEditorText(pulled.text || "");
        editor.markClean();
        state.dirty = false;
      }
    }
  } catch {
    /* ignore network errors on open */
  }
}

async function setEditorText(text) {
  if ((text || "").length >= LARGE_CHARS) {
    state.large = true;
    editor.state.large = true;
    editor.setDoc("");
    for (let i = 0; i < text.length; i += 64 * 1024) {
      editor.append(text.slice(i, i + 64 * 1024));
      if (i % (256 * 1024) === 0) await new Promise((r) => setTimeout(r, 0));
    }
    restoreWrapForFile(true);
    applyChrome();
  } else {
    state.large = false;
    editor.state.large = false;
    editor.setDoc(text || "");
    restoreWrapForFile(false);
    applyChrome();
  }
}

async function rememberRecent(filePath) {
  if (!filePath) return;
  const next = [filePath, ...(state.recentFiles || []).filter((p) => p !== filePath)].slice(0, 8);
  await persist({ recentFiles: next });
  if (menus) menus.render();
}

async function pruneRecents() {
  const src = state.recentFiles || [];
  const next = [];
  for (const p of src) {
    try {
      if (await api.exists(p)) next.push(p);
    } catch {
      /* drop unreadable paths */
    }
  }
  if (next.length !== src.length || next.some((p, i) => p !== src[i])) {
    await persist({ recentFiles: next });
  }
}

function normalizeDialogSort(value) {
  if (value && typeof value === "object") {
    const column = value.column === "date" || value.column === "type" ? value.column : "name";
    return { column, dir: value.dir === "desc" ? "desc" : "asc" };
  }
  if (value === "date") return { column: "date", dir: "desc" };
  return { column: "name", dir: "asc" };
}

async function syncDialogSort() {
  const settings = await api.getSettings();
  state.dialogSort = normalizeDialogSort(settings.dialogSort);
}

async function loadPath(filePath, encoding) {
  setOpening(true);
  try {
    let firstPaint = false;
    let err = null;
    let finished = false;
    let liveAppend = false;
    const buffered = [];
    let resolveWait;
    const waiter = new Promise((resolve) => {
      resolveWait = resolve;
    });

    function paintChunk(text) {
      if (!text) return;
      if (!firstPaint) state.eol = detectEol(text);
      editor.append(text);
      if (!firstPaint) {
        firstPaint = true;
        setOpening(false);
        editor.setEditable(true);
      }
    }

    function drainBuffered() {
      while (buffered.length) paintChunk(buffered.shift());
    }

    api.onFileChunk((data) => {
      if (data.error) err = data.error;
      if (data.text) {
        if (liveAppend) paintChunk(data.text);
        else buffered.push(data.text);
      }
      if (data.done && !finished) {
        finished = true;
        resolveWait();
      }
    });

    const meta = await api.readFileStart(filePath, encoding || "auto");
    state.filePath = meta.path;
    state.fileName = meta.name;
    state.encoding = meta.encoding || defaultEncoding();
    if (!meta.large) state.eol = defaultEol();
    state.large = !!meta.large;
    editor.state.large = state.large;
    applyChrome();
    const flags = (state.fileSync && state.fileSync[meta.path]) || {};
    state.syncFile = !!flags.syncFile;
    state.gistUid = flags.gistUid || null;
    state.lastSynced = flags.lastSynced || 0;
    if (meta.large) {
      editor.setDoc("");
      editor.setEditable(false);
      restoreWrapForFile(true);
      drainBuffered();
      liveAppend = true;
      drainBuffered();
      if (!finished) await waiter;
      drainBuffered();
      editor.setEditable(true);
      if (err) await messageBox({ title: t("app"), text: err, buttons: [{ id: "ok", label: "OK", default: true }] });
      const sample = editor.view.state.doc.sliceString(0, Math.min(editor.view.state.doc.length, 65536));
      state.eol = detectEol(sample);
      let textHead = editor.view.state.doc.sliceString(0, 8);
      if (textHead.startsWith(".LOG")) {
        const logged = applyLog(editor.getText());
        editor.setDoc(logged);
        state.dirty = true;
      }
    } else {
      state.eol = detectEol(meta.text || "");
      let text = applyLog(meta.text || "");
      editor.setDoc(text);
      restoreWrapForFile(false);
      if (text !== (meta.text || "")) state.dirty = true;
      else {
        editor.markClean();
        state.dirty = false;
      }
    }
    if (!state.dirty) {
      editor.markClean();
      state.dirty = false;
    }
    api.setDirty(state.dirty);
    applyChrome();
    updateStatus();
    menus.render();
    await rememberRecent(meta.path);
    await maybeRemoteNewer(meta.path, meta.mtimeMs);
  } catch (e) {
    await messageBox({ title: t("app"), text: errText(e), buttons: [{ id: "ok", label: "OK", default: true }] });
  } finally {
    setOpening(false);
  }
}

async function newFile() {
  if (!(await confirmDirty())) return;
  state.filePath = null;
  state.fileName = t("untitled");
  state.encoding = defaultEncoding();
  state.eol = defaultEol();
  state.syncFile = false;
  state.gistUid = null;
  state.lastSynced = 0;
  state.large = false;
  editor.state.large = false;
  editor.setDoc("");
  restoreWrapForFile(false);
  editor.markClean();
  state.dirty = false;
  api.setDirty(false);
  applyChrome();
  menus.render();
}

async function openFile() {
  if (!(await confirmDirty())) return;
  const pick = await openFileDialog({ mode: "open", encoding: "auto" });
  await syncDialogSort();
  if (!pick) return;
  await loadPath(pick.path, pick.encoding);
}

async function collectText() {
  if (!state.large) return editor.getText();
  let out = "";
  for (const part of editor.iterChunks(64 * 1024)) out += part;
  return out;
}

async function writeDocument(dest, enc, force) {
  if (!state.large) {
    return api.saveFile({ filePath: dest, text: withEol(editor.getText()), encoding: enc, force });
  }
  const begun = await api.saveBegin({ filePath: dest, encoding: enc, force });
  try {
    for (const part of editor.iterChunks(64 * 1024)) {
      const r = await api.saveChunk({ id: begun.id, text: withEol(part) });
      if (r && r.ansiLoss) {
        await api.saveEnd({ id: begun.id, abort: true });
        return { ok: false, ansiLoss: true };
      }
    }
    return api.saveEnd({ id: begun.id });
  } catch (err) {
    await api.saveEnd({ id: begun.id, abort: true }).catch(() => {});
    throw err;
  }
}

async function save(saveAs) {
  let dest = state.filePath;
  let enc = state.encoding || defaultEncoding();
  if (saveAs || !dest) {
    const pick = await openFileDialog({
      mode: "save",
      encoding: enc === "auto" ? defaultEncoding() : enc,
      saveAs: !!saveAs,
      fileName: state.fileName,
    });
    await syncDialogSort();
    if (!pick) return false;
    dest = pick.path;
    enc = pick.encoding === "auto" ? defaultEncoding() : pick.encoding;
    if (!hasExtension(dest) && enc) dest += ".txt";
  }
  let result = await writeDocument(dest, enc, false);
  if (result && result.ansiLoss) {
    const go = await messageBox({
      title: t("app"),
      text: t("ansiLoss"),
      buttons: [
        { id: "ok", label: "OK", default: true },
        { id: "cancel", label: t("cancel") },
      ],
    });
    if (go !== "ok") return false;
    result = await writeDocument(dest, "ansi", true);
  }
  if (!result || result.ok === false) return false;
  state.filePath = dest;
  state.fileName = dest.split(/[/\\]/).pop();
  state.encoding = enc;
  editor.markClean();
  state.dirty = false;
  api.setDirty(false);
  applyChrome();
  menus.render();
  if (state.gistSync && state.syncFile && state.signedIn) {
    await pushGist();
  }
  await persistFileFlags();
  await rememberRecent(dest);
  return true;
}

async function pushGist() {
  const text = withEol(await collectText());
  if (BufferByteLength(text) > 900 * 1024) {
    const ok = await messageBox({
      title: t("app"),
      text: t("gistSlow"),
      buttons: [
        { id: "ok", label: "OK", default: true },
        { id: "cancel", label: t("cancel") },
      ],
    });
    if (ok !== "ok") return;
  }
  try {
    const res = await api.gistPush({
      text,
      fileName: state.fileName,
      uid: state.gistUid,
      localKey: state.filePath || state.gistUid,
    });
    state.gistUid = res.uid;
    state.lastSynced = Date.now();
    await persistFileFlags();
  } catch (err) {
    await messageBox({ title: t("app"), text: errText(err), buttons: [{ id: "ok", label: "OK", default: true }] });
  }
}

function BufferByteLength(text) {
  return new TextEncoder().encode(text).length;
}

function errText(err) {
  return String(err && err.message ? err.message : err).replace(
    /^Error invoking remote method '[^']+': (?:Error: )?/,
    ""
  );
}

async function findInDoc(query, matchCase, dir, from) {
  if (!query) return -1;
  const doc = editor.view.state.doc;
  const needle = matchCase ? query : query.toLowerCase();
  const overlap = Math.max(needle.length - 1, 0);
  const sliceSize = 64 * 1024;
  if (dir === "up") {
    let pos = from;
    let carry = "";
    while (pos > 0) {
      const start = Math.max(0, pos - sliceSize);
      const piece = doc.sliceString(start, pos) + carry;
      const hay = matchCase ? piece : piece.toLowerCase();
      const idx = hay.lastIndexOf(needle);
      if (idx >= 0) return start + idx;
      carry = piece.slice(0, overlap);
      pos = start;
      if (state.large) await new Promise((r) => setTimeout(r, 0));
    }
    return -1;
  }
  let pos = from;
  let carry = "";
  let carryFrom = from;
  while (pos < doc.length) {
    const end = Math.min(doc.length, pos + sliceSize);
    const piece = carry + doc.sliceString(pos, end);
    const hay = matchCase ? piece : piece.toLowerCase();
    const idx = hay.indexOf(needle);
    if (idx >= 0) return carryFrom + idx;
    carry = piece.slice(Math.max(0, piece.length - overlap));
    carryFrom = end - carry.length;
    pos = end;
    if (state.large) await new Promise((r) => setTimeout(r, 0));
  }
  return -1;
}

async function doFind(opts) {
  state.lastFind = opts;
  const sel = editor.view.state.selection.main;
  const from = opts.dir === "up" ? sel.from : sel.to;
  const idx = await findInDoc(opts.query, opts.matchCase, opts.dir, from);
  if (idx < 0) {
    await messageBox({
      title: t("app"),
      text: t("cannotFind", { text: opts.query }),
      buttons: [{ id: "ok", label: "OK", default: true }],
    });
    return;
  }
  editor.view.dispatch({
    selection: { anchor: idx, head: idx + opts.query.length },
    scrollIntoView: true,
  });
  editor.focus();
}

async function doReplace(opts) {
  const sel = editor.view.state.selection.main;
  const selected = editor.view.state.doc.sliceString(sel.from, sel.to);
  const match = opts.matchCase ? selected === opts.query : selected.toLowerCase() === opts.query.toLowerCase();
  if (match) {
    editor.view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: opts.replaceWith },
      selection: { anchor: sel.from + opts.replaceWith.length },
    });
  }
  await doFind({ ...opts, dir: "down" });
}

async function doReplaceAll(opts) {
  if (!opts.query) return;
  const changes = [];
  let pos = 0;
  while (pos <= editor.view.state.doc.length) {
    const idx = await findInDoc(opts.query, opts.matchCase, "down", pos);
    if (idx < 0) break;
    changes.push({ from: idx, to: idx + opts.query.length, insert: opts.replaceWith });
    pos = idx + Math.max(opts.query.length, 1);
    if (changes.length % 200 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  if (!changes.length) return;
  for (let i = 0; i < changes.length; i += 200) {
    const batch = changes.slice(i, i + 200);
    const delta = batch.reduce((n, c) => n + (c.insert.length - (c.to - c.from)), 0);
    editor.view.dispatch({ changes: batch });
    for (let j = i + 200; j < changes.length; j++) {
      changes[j] = { from: changes[j].from + delta, to: changes[j].to + delta, insert: changes[j].insert };
    }
    await new Promise((r) => setTimeout(r, 0));
  }
}

async function run(cmd) {
  menus.close();
  document.getElementById("context").classList.add("hidden");
  if (typeof cmd === "string" && cmd.startsWith("recent:")) {
    const recentPath = cmd.slice("recent:".length);
    if (!(await confirmDirty())) return;
    return loadPath(recentPath, "auto");
  }
  switch (cmd) {
    case "new":
      return newFile();
    case "open":
      return openFile();
    case "save":
      return save(false);
    case "saveAs":
      return save(true);
    case "exit":
      return requestClose();
    case "undo":
      undo(editor.view);
      editor.focus();
      return;
    case "redo":
      redo(editor.view);
      editor.focus();
      return;
    case "cut":
      document.execCommand("cut");
      return;
    case "copy":
      document.execCommand("copy");
      return;
    case "paste":
      document.execCommand("paste");
      return;
    case "delete": {
      const sel = editor.view.state.selection.main;
      if (sel.from !== sel.to) editor.view.dispatch({ changes: { from: sel.from, to: sel.to, insert: "" } });
      return;
    }
    case "find":
      openFind({
        replace: false,
        initial: state.lastFind.query,
        onFind: doFind,
      });
      return;
    case "findNext":
      if (!state.lastFind.query) return run("find");
      return doFind(state.lastFind);
    case "replace":
      openFind({
        replace: true,
        initial: state.lastFind.query,
        onFind: doFind,
        onReplace: doReplace,
        onReplaceAll: doReplaceAll,
      });
      return;
    case "goto":
      if (state.wordWrap) return;
      return openGoTo(editor.view.state.doc.lines, (n) => {
        const line = editor.view.state.doc.line(Math.min(Math.max(1, n), editor.view.state.doc.lines));
        editor.view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
        editor.focus();
      });
    case "selectAll":
      selectAll(editor.view);
      return;
    case "timeDate": {
      const stamp = new Date().toLocaleString();
      const pos = editor.view.state.selection.main.head;
      editor.view.dispatch({ changes: { from: pos, insert: stamp }, selection: { anchor: pos + stamp.length } });
      return;
    }
    case "wordWrap": {
      if (state.large) {
        if (!state.wordWrap) {
          const ok = await messageBox({
            title: t("app"),
            text: t("wrapWarn"),
            buttons: [
              { id: "ok", label: "OK", default: true },
              { id: "cancel", label: t("cancel") },
            ],
          });
          if (ok !== "ok") return;
        }
        state.wordWrap = !state.wordWrap;
        editor.setWrap(state.wordWrap);
        applyChrome();
        menus.render();
        return;
      }
      const next = !state.wordWrap;
      editor.setWrap(next);
      state.wordWrap = next;
      state.globalWrap = next;
      await persist({});
      applyChrome();
      menus.render();
      return;
    }
    case "font":
      return openFont(state.font, async (font) => {
        state.font = font;
        editor.setFont(font);
        await persist({});
      });
    case "statusBar":
      await persist({ statusBar: !state.statusBar });
      applyChrome();
      menus.render();
      return;
    case "darkMode":
      await persist({ darkMode: !state.darkMode });
      applyChrome();
      menus.render();
      return;
    case "highlightLine":
      await persist({ highlightLine: !state.highlightLine });
      editor.setHighlight(state.highlightLine);
      menus.render();
      return;
    case "highlightSymbols":
      await persist({ highlightSymbols: !state.highlightSymbols });
      editor.setSymbolHighlight(state.highlightSymbols);
      menus.render();
      return;
    case "defaultSettings":
      return applyDefaultSettings();
    case "classicSettings":
      return applyClassicSettings();
    case "gistSync":
      await persist({ gistSync: !state.gistSync });
      if (state.gistSync) {
        const gh = await api.githubStatus({ network: true });
        state.signedIn = !!gh.signedIn;
        state.login = gh.login || "";
      }
      menus.render();
      return;
    case "syncFile":
      if (!state.filePath || !state.signedIn || !state.gistSync) return;
      state.syncFile = !state.syncFile;
      await persistFileFlags();
      menus.render();
      if (state.syncFile) await save(false);
      return;
    case "signIn":
      if (state.signedIn) {
        await api.githubSignOut();
        state.signedIn = false;
        state.login = "";
        menus.render();
        return;
      }
      {
        const token = await openPatDialog();
        if (!token) return;
        try {
          const res = await api.githubSignIn(token);
          state.signedIn = true;
          state.login = res.login;
        } catch (err) {
          await messageBox({ title: t("app"), text: errText(err), buttons: [{ id: "ok", label: "OK", default: true }] });
        }
        menus.render();
      }
      return;
    case "openGist": {
      if (!state.gistSync) return;
      if (!(await confirmDirty())) return;
      try {
        const items = await api.gistList();
        const pick = await openGistPicker(items);
        if (!pick) return;
        const pulled = await api.gistPull(pick.uid || pick.id);
        state.filePath = null;
        state.fileName = pulled.fileName || t("untitled");
        state.gistUid = pulled.uid;
        state.encoding = IS_WIN ? "utf8bom" : "utf8";
        state.eol = detectEol(pulled.text || "");
        state.syncFile = false;
        await setEditorText(pulled.text || "");
        editor.markClean();
        state.dirty = false;
        api.setDirty(false);
        applyChrome();
        menus.render();
      } catch (err) {
        await messageBox({ title: t("app"), text: errText(err), buttons: [{ id: "ok", label: "OK", default: true }] });
      }
      return;
    }
    case "viewHelp":
      return openHelp();
    case "about":
      return openAbout();
    default:
      return;
  }
}

async function requestClose() {
  if (!(await confirmDirty())) {
    api.confirmClose(false);
    return;
  }
  api.confirmClose(true);
}

function bindGrip() {
  const grip = document.querySelector(".grip");
  if (!grip) return;
  const setMaximized = (on) => document.body.classList.toggle("maximized", !!on);
  api.isMaximized().then(setMaximized);
  api.onMaximized(setMaximized);
  grip.addEventListener("mousedown", async (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    if (await api.isMaximized()) return;
    const start = await api.getWindowBounds();
    if (!start) return;
    const sx = e.screenX;
    const sy = e.screenY;
    let pending = null;
    let frame = 0;
    const flush = () => {
      frame = 0;
      if (!pending) return;
      api.setWindowBounds(pending);
      pending = null;
    };
    const move = (ev) => {
      pending = {
        x: start.x,
        y: start.y,
        width: start.width + (ev.screenX - sx),
        height: start.height + (ev.screenY - sy),
      };
      if (!frame) frame = requestAnimationFrame(flush);
    };
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
      if (frame) cancelAnimationFrame(frame);
      flush();
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  });
}

function bindKeys() {
  window.addEventListener("keydown", (e) => {
    const overlayOpen = dialogsBlocking();
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const map = {
      n: "new",
      o: "open",
      s: "save",
      f: "find",
      h: "replace",
      g: "goto",
      a: "selectAll",
    };
    if (mod && map[key] && !e.shiftKey) {
      if (overlayOpen) return;
      e.preventDefault();
      run(map[key]);
    } else if (e.key === "F3") {
      e.preventDefault();
      run("findNext");
    } else if (e.key === "F5") {
      e.preventDefault();
      run("timeDate");
    } else if (e.key === "F1") {
      e.preventDefault();
      run("viewHelp");
    } else if (e.key === "Escape") {
      if (dismissOverlay()) e.preventDefault();
    }
  });
}

async function boot() {
  const locale = await api.getLocale();
  setLocale(locale);
  document.documentElement.lang = locale || "en";
  const settings = await api.getSettings();
  state.globalWrap = settings.wordWrap !== false;
  state.wordWrap = state.globalWrap;
  state.statusBar = settings.statusBar !== false;
  state.darkMode = settings.darkMode !== false;
  state.highlightLine = settings.highlightLine !== false;
  state.highlightSymbols = settings.highlightSymbols !== false;
  state.gistSync = !!settings.gistSync;
  state.fileSync = settings.fileSync || {};
  state.recentFiles = Array.isArray(settings.recentFiles) ? settings.recentFiles.filter(Boolean).slice(0, 8) : [];
  state.dialogSort = normalizeDialogSort(settings.dialogSort);
  state.font = {
    fontFamily: settings.fontFamily || DEFAULT_FONT.fontFamily,
    fontStyle: settings.fontStyle || DEFAULT_FONT.fontStyle,
    fontSize: settings.fontSize || DEFAULT_FONT.fontSize,
  };
  if (state.gistSync) {
    const gh = await api.githubStatus({ network: true });
    state.signedIn = !!gh.signedIn;
    state.login = gh.login || "";
  } else {
    const gh = await api.githubStatus({ network: false });
    state.signedIn = !!gh.hasToken;
    state.login = gh.login || "";
  }

  editor = createEditor(document.getElementById("editor-host"), {
    font: state.font,
    highlightLine: state.highlightLine,
    highlightSymbols: state.highlightSymbols,
    onDirty: (d) => {
      state.dirty = d;
      api.setDirty(d);
      api.setTitle(title());
    },
    onCaret: updateStatus,
  });
  editor.setWrap(state.wordWrap);
  editor.setHighlight(state.highlightLine);
  editor.setSymbolHighlight(state.highlightSymbols);
  applyChrome();
  menus = buildMenus(document.getElementById("menubar"), menuState, run, async (menuId) => {
    if (menuId === "file") await pruneRecents();
  });
  bindKeys();
  bindGrip();
  updateStatus();
  editor.focus();

  api.onOpenFile((p) => loadPath(p, "auto"));
  api.onCloseRequest(() => requestClose());
  const pending = await api.pendingOpen();
  if (pending) await loadPath(pending, "auto");

  document.getElementById("editor-host").addEventListener("contextmenu", (e) => {
    e.preventDefault();
    showContext(e.clientX, e.clientY, menuState(), run);
  });
  document.addEventListener("mousedown", (e) => {
    if (!e.target.isConnected) return;
    if (!e.target.closest("#context")) document.getElementById("context").classList.add("hidden");
  });
  window.addEventListener(
    "dragover",
    (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    },
    true
  );
  window.addEventListener(
    "drop",
    async (e) => {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (!files || !files.length) return;
      e.preventDefault();
      e.stopPropagation();
      const f = files[0];
      const p = (api.getPathForFile && api.getPathForFile(f)) || f.path;
      if (p) {
        if (!(await confirmDirty())) return;
        await loadPath(p, "auto");
      }
    },
    true
  );
}

boot();
