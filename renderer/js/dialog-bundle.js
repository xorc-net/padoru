(() => {
  // renderer/js/i18n.js
  var en = {
    untitled: "Untitled",
    app: "Padoru",
    file: "File",
    edit: "Edit",
    format: "Format",
    view: "Config",
    help: "Help",
    new: "New",
    open: "Open...",
    save: "Save",
    saveAs: "Save As...",
    openGist: "Open from Remote...",
    signIn: "Set up Remote Sync...",
    signOut: "Sign out",
    exit: "Exit",
    undo: "Undo",
    redo: "Redo",
    cut: "Cut",
    copy: "Copy",
    paste: "Paste",
    del: "Delete",
    find: "Find...",
    findNext: "Find Next",
    replace: "Replace...",
    goto: "Go To...",
    selectAll: "Select All",
    timeDate: "Time/Date",
    wordWrap: "Word Wrap",
    font: "Font...",
    statusBar: "Status Bar",
    largeFile: "-- Large File Mode --",
    darkMode: "Dark Mode",
    highlightLine: "Highlight Current Line",
    highlightSymbols: "Highlight Symbols",
    gistSync: "Remote Sync",
    newWindow: "New File opens in new window",
    settings: "Settings...",
    autoSyncNewDocs: "Automatically turn on Remote Sync for each new document",
    syncDone: "Remote sync complete",
    syncError: "Sync Error: ",
    defaultSettings: "Default Settings",
    classicSettings: "Classic Settings",
    confirmDefaultSettings: "Reset all settings to the defaults?",
    confirmClassicSettings: "Apply classic settings? This turns off Highlight Current Line and Highlight Symbols, and restores the default font.",
    viewHelp: "View Help",
    hotkeys: "Hotkeys",
    about: "About Padoru",
    saveChanges: "Do you want to save changes to {name}?",
    dontSave: "Don't Save",
    cancel: "Cancel",
    cannotFind: 'Cannot find "{text}"',
    ansiLoss: "This file contains characters in Unicode format which will be lost if you save this file as an ANSI encoded text file. To keep the Unicode information, click Cancel below and then select one of the Unicode options from the Encoding drop down list. Continue?",
    wrapWarn: "Word Wrap on a large file can make scrolling slow. Enable Word Wrap anyway?",
    gistSlow: "This file is larger than a single gist. Padoru will split it across multiple secret gists. This may be slow. Continue?",
    opening: "Opening...",
    findWhat: "Find what:",
    replaceWith: "Replace with:",
    matchCase: "Match case",
    direction: "Direction",
    up: "Up",
    down: "Down",
    replaceOne: "Replace",
    replaceAll: "Replace All",
    lineNumber: "Line number:",
    lookIn: "Look in:",
    fileName: "File name:",
    filesOfType: "Files of type:",
    encoding: "Encoding:",
    sortName: "Name",
    sortDate: "Date",
    sortType: "Type",
    fileFolder: "File folder",
    textDocument: "Text Document",
    genericFile: "File",
    textDocs: "Text Documents (*.txt)",
    allFiles: "All Files (*.*)",
    keepLocal: "Keep local",
    useGist: "Use gist",
    remoteNewer: "The gist copy of {name} is newer than the local file. Keep the local file or use the gist?",
    aboutBody: "A plain-text editor inspired by classic Windows Notepad.",
    documentation: "View documentation on github"
  };
  var tables = { en, "en-US": en, "en-GB": en };
  var active = en;
  function setLocale(locale) {
    const key = String(locale || "en-US");
    active = tables[key] || tables[key.split("-")[0]] || tables["en-US"];
  }
  function t(key, vars) {
    let s = active[key] || en[key] || key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
    }
    return s;
  }

  // renderer/js/encodings.js
  function encodingsFor(platform) {
    const common = [
      { id: "ansi", label: "ANSI" },
      { id: "unicode", label: "Unicode" },
      { id: "unicodebe", label: "Unicode big endian" }
    ];
    if (platform === "win32") {
      return [...common, { id: "utf8bom", label: "UTF-8" }];
    }
    return [...common, { id: "utf8", label: "UTF-8" }, { id: "utf8bom", label: "UTF-8 with BOM" }];
  }
  var ENCODINGS = encodingsFor(typeof window !== "undefined" && window.padoru ? window.padoru.platform : "win32");

  // renderer/js/dialogs.js
  var api = window.padoru;
  var root = () => document.getElementById("root");
  var dismissFn = null;
  function finish(result) {
    dismissFn = null;
    api.dialogFinish(result);
  }
  function focusDefault() {
    const o = root();
    const btn = o.querySelector("button.default") || o.querySelector("button");
    const input = o.querySelector("input[type=text], input[type=password], input[type=number]");
    if (input) input.focus();
    else if (btn) btn.focus();
  }
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (dismissFn) dismissFn();
        return;
      }
      if (e.key === "Enter") {
        if (e.target.tagName === "BUTTON" || e.target.tagName === "TEXTAREA") return;
        if (e.target.id === "file-path") return;
        const btn = root().querySelector("button.default");
        if (btn) {
          e.preventDefault();
          e.stopPropagation();
          btn.click();
        }
      }
    },
    true
  );
  function renderMessage(init) {
    const buttons = init.buttons || [{ id: "ok", label: "OK", default: true }];
    const text = init.text;
    const title = init.title || t("app");
    const dlgClass = "dlg msg-dlg";
    root().innerHTML = `<div class="${dlgClass}">
    <div class="body"><div class="msg-text">${escapeHtml(text || "")}</div>
    <div class="btns">${buttons.map((b, i) => `<button data-i="${i}" class="${b.default ? "default" : ""}">${escapeHtml(b.label)}</button>`).join("")}</div></div></div>`;
    dismissFn = () => finish(buttons.find((b) => b.id === "cancel") ? "cancel" : buttons[buttons.length - 1].id);
    root().querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => finish(buttons[Number(btn.dataset.i)].id));
    });
    document.title = title;
    focusDefault();
  }
  function findOpts(replace) {
    const o = root();
    return {
      query: o.querySelector("#find-what").value,
      matchCase: o.querySelector("#find-case").checked,
      dir: replace ? "down" : o.querySelector("input[name=dir]:checked").value,
      replaceWith: replace ? o.querySelector("#repl-with").value : ""
    };
  }
  function renderFind(init) {
    const replace = !!init.replace;
    root().innerHTML = `<div class="dlg find-dlg">
    <div class="body find-body">
      <div class="find-fields">
        <div class="row"><label>${t("findWhat")}</label><input id="find-what" type="text" value="${escapeAttr(init.initial || "")}" /></div>
        ${replace ? `<div class="row"><label>${t("replaceWith")}</label><input id="repl-with" type="text" /></div>` : ""}
        <div class="row"><label class="inline"><input id="find-case" type="checkbox" /> ${t("matchCase")}</label></div>
        ${replace ? "" : `<fieldset><legend>${t("direction")}</legend>
          <label class="inline"><input type="radio" name="dir" value="up" /> ${t("up")}</label>
          <label class="inline"><input type="radio" name="dir" value="down" checked /> ${t("down")}</label>
        </fieldset>`}
      </div>
      <div class="find-btns">
        <button id="find-next" class="default">${t("findNext")}</button>
        ${replace ? `<button id="repl-one">${t("replaceOne")}</button><button id="repl-all">${t("replaceAll")}</button>` : ""}
        <button id="find-cancel">${t("cancel")}</button>
      </div>
    </div>
  </div>`;
    const what = root().querySelector("#find-what");
    what.focus();
    what.select();
    const emitFind = () => api.dialogEmit({ kind: "find", type: "find", opts: findOpts(replace) });
    dismissFn = () => finish(null);
    root().querySelector("#find-next").onclick = emitFind;
    const enterFind = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        emitFind();
      }
    };
    what.addEventListener("keydown", enterFind);
    if (replace) {
      root().querySelector("#repl-with").addEventListener("keydown", enterFind);
      root().querySelector("#repl-one").onclick = () => api.dialogEmit({ kind: "find", type: "replace", opts: findOpts(true) });
      root().querySelector("#repl-all").onclick = () => api.dialogEmit({ kind: "find", type: "replaceAll", opts: findOpts(true) });
    }
    root().querySelector("#find-cancel").onclick = () => finish(null);
  }
  function renderGoTo(init) {
    const maxLine = init.maxLine || 1;
    root().innerHTML = `<div class="dlg">
    <div class="body"><div class="row"><label>${t("lineNumber")}</label><input id="goto-line" type="number" min="1" max="${maxLine}" value="1" /></div>
      <div class="btns"><button id="mf-ok" class="default">OK</button><button id="mf-cancel">${t("cancel")}</button></div>
    </div>
  </div>`;
    dismissFn = () => finish(null);
    root().querySelector("#mf-cancel").onclick = () => finish(null);
    root().querySelector("#mf-ok").onclick = () => finish(Number(root().querySelector("#goto-line").value) || 1);
    const input = root().querySelector("#goto-line");
    input.focus();
    input.select();
  }
  function renderFont(init) {
    const baseFonts = [
      "Lucida Console",
      "Lucida Sans Unicode",
      "Consolas",
      "Courier New",
      "Segoe UI",
      "Microsoft Sans Serif",
      "Tahoma",
      "Arial",
      "Menlo",
      "Monaco",
      "DejaVu Sans Mono",
      "Liberation Mono",
      "Helvetica Neue",
      "Nimbus Sans"
    ];
    const moreFonts = [
      "Calibri",
      "Cambria",
      "Candara",
      "Comic Sans MS",
      "Constantia",
      "Corbel",
      "Georgia",
      "Impact",
      "Lucida Sans",
      "Palatino Linotype",
      "Times New Roman",
      "Trebuchet MS",
      "Verdana",
      "Ubuntu",
      "Cantarell",
      "DejaVu Sans",
      "Liberation Sans"
    ];
    const styles = ["Regular", "Oblique", "Bold", "Bold Oblique"];
    const sizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
    let current = { ...init.current || { fontFamily: "Lucida Console", fontStyle: "Regular", fontSize: 10 } };
    let fonts = baseFonts.slice();
    const paint = () => {
      root().innerHTML = `<div class="dlg font-dlg">
    <div class="body">
      <div class="font-cols">
        <div><label>Font:</label><input id="font-family-edit" type="text" value="${escapeAttr(current.fontFamily)}" /><select id="font-family" size="8">${fonts.map((f) => `<option ${f === current.fontFamily ? "selected" : ""}>${f}</option>`).join("")}</select></div>
        <div><label>Font style:</label><input id="font-style-edit" type="text" value="${escapeAttr(current.fontStyle)}" /><select id="font-style" size="8">${styles.map((f) => `<option ${f === current.fontStyle ? "selected" : ""}>${f}</option>`).join("")}</select></div>
        <div><label>Size:</label><input id="font-size-edit" type="text" value="${escapeAttr(String(current.fontSize))}" /><select id="font-size" size="8">${sizes.map((f) => `<option ${f === current.fontSize ? "selected" : ""}>${f}</option>`).join("")}</select></div>
      </div>
      <fieldset class="sample-box"><legend>Sample</legend>
      <div class="sample" id="font-sample">AaBbYyZz</div></fieldset>
      <div class="row"><label>Script:</label><select id="font-script"><option>Western</option></select></div>
      <div class="row"><a href="#" id="more-fonts">Show more fonts</a></div>
      <div class="btns"><button id="font-ok" class="default">OK</button><button id="font-cancel">${t("cancel")}</button></div>
    </div>
  </div>`;
      const sample = root().querySelector("#font-sample");
      const refresh = () => {
        const family = root().querySelector("#font-family-edit").value || root().querySelector("#font-family").value;
        const size = root().querySelector("#font-size-edit").value || root().querySelector("#font-size").value;
        const st = root().querySelector("#font-style-edit").value || root().querySelector("#font-style").value;
        sample.style.fontFamily = family;
        sample.style.fontSize = size + "pt";
        sample.style.fontWeight = /Bold/i.test(st) ? "700" : "400";
        sample.style.fontStyle = /Oblique|Italic/i.test(st) ? "italic" : "normal";
      };
      root().querySelector("#font-family").onchange = () => {
        root().querySelector("#font-family-edit").value = root().querySelector("#font-family").value;
        refresh();
      };
      root().querySelector("#font-style").onchange = () => {
        root().querySelector("#font-style-edit").value = root().querySelector("#font-style").value;
        refresh();
      };
      root().querySelector("#font-size").onchange = () => {
        root().querySelector("#font-size-edit").value = root().querySelector("#font-size").value;
        refresh();
      };
      root().querySelectorAll("input").forEach((s) => s.addEventListener("input", refresh));
      refresh();
      root().querySelector("#more-fonts").onclick = (e) => {
        e.preventDefault();
        fonts = Array.from(/* @__PURE__ */ new Set([...baseFonts, ...moreFonts]));
        current = {
          fontFamily: root().querySelector("#font-family-edit").value,
          fontStyle: root().querySelector("#font-style-edit").value,
          fontSize: Number(root().querySelector("#font-size-edit").value) || 10
        };
        paint();
      };
      root().querySelector("#font-ok").onclick = () => {
        finish({
          fontFamily: root().querySelector("#font-family-edit").value || "Lucida Console",
          fontStyle: root().querySelector("#font-style-edit").value || "Regular",
          fontSize: Number(root().querySelector("#font-size-edit").value) || 10
        });
      };
      root().querySelector("#font-cancel").onclick = () => finish(null);
      dismissFn = () => finish(null);
      focusDefault();
    };
    paint();
  }
  var DOCS_URL = "https://github.com/xorc-net/padoru/blob/master/README.md";
  function shortcutMod() {
    return api.platform === "darwin" ? "Cmd" : "Ctrl";
  }
  function helpHotkeys() {
    const mod = shortcutMod();
    const redo = api.platform === "darwin" ? `${mod}+Shift+Z` : `${mod}+Y`;
    return [
      [t("new"), `${mod}+N`],
      [t("open"), `${mod}+O`],
      [t("save"), `${mod}+S`],
      [t("undo"), `${mod}+Z`],
      [t("redo"), redo],
      [t("cut"), `${mod}+X`],
      [t("copy"), `${mod}+C`],
      [t("paste"), `${mod}+V`],
      [t("del"), "Del"],
      [t("find"), `${mod}+F`],
      [t("findNext"), "F3"],
      [t("replace"), `${mod}+H`],
      [t("goto"), `${mod}+G`],
      [t("selectAll"), `${mod}+A`],
      [t("timeDate"), "F5"],
      [t("viewHelp"), "F1"]
    ];
  }
  function renderHelp() {
    const rows = helpHotkeys().map(([label, key]) => `<div class="help-row"><span class="help-label">${escapeHtml(label)}</span><span class="help-leader" aria-hidden="true"></span><span class="help-key">${escapeHtml(key)}</span></div>`).join("");
    root().innerHTML = `<div class="dlg help-dlg">
    <div class="body">
      <div class="help-heading">${escapeHtml(t("hotkeys"))}</div>
      <div class="help-list">${rows}</div>
      <div class="help-docs"><a href="${DOCS_URL}" id="help-docs">${escapeHtml(t("documentation"))}<span class="help-ext" aria-hidden="true"></span></a></div>
      <div class="btns"><button id="help-ok" class="default">OK</button></div>
    </div>
  </div>`;
    dismissFn = () => finish("ok");
    root().querySelector("#help-ok").onclick = () => finish("ok");
    root().querySelector("#help-docs").onclick = (e) => {
      e.preventDefault();
      api.openExternal(DOCS_URL);
    };
    document.title = t("viewHelp");
    focusDefault();
  }
  function renderAbout() {
    root().innerHTML = `<div class="dlg about-dlg">
    <div class="body about-body">
      <div class="about-row">
        <img class="about-icon" src="icon.png" alt="" />
        <div>
          <div class="about-name">Padoru</div>
          <div>Version 1.1</div>
          <div class="about-copy">${t("aboutBody")}</div>
          <div class="about-copy">Copyright \xA9 Padoru. MIT License.</div>
        </div>
      </div>
      <div class="btns"><button id="about-ok" class="default">OK</button></div>
    </div>
  </div>`;
    dismissFn = () => finish("ok");
    root().querySelector("#about-ok").onclick = () => finish("ok");
    focusDefault();
  }
  var FOLDER_SVG = '<svg class="file-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="#f6d26b" stroke="#c9a227" stroke-width="0.8" d="M1.2 4.2h4.3l1.2 1.4H14.8v8.2H1.2z"/><path fill="#ffe08a" d="M1.2 3.2h4.1l1.1 1.2H7.2v1.2H1.2z"/></svg>';
  var PARENT_SVG = '<svg class="file-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="#f6d26b" stroke="#c9a227" stroke-width="0.8" d="M1.2 4.2h4.3l1.2 1.4H14.8v8.2H1.2z"/><path fill="#3a6ea5" d="M8 6.2 5.2 9h1.8v3h2V9h1.8z"/></svg>';
  var TXT_SVG = '<svg class="file-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="#ffffff" stroke="#7a7a7a" stroke-width="0.8" d="M3.2 1.4h6.4L12.8 4.6v10H3.2z"/><path fill="#d0d0d0" d="M9.6 1.4v3.2h3.2"/><path stroke="#4a7ab5" stroke-width="1" d="M5 7.2h6M5 9.4h6M5 11.6h4"/></svg>';
  var FILE_SVG = '<svg class="file-ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="#ffffff" stroke="#7a7a7a" stroke-width="0.8" d="M3.2 1.4h6.4L12.8 4.6v10H3.2z"/><path fill="#d0d0d0" d="M9.6 1.4v3.2h3.2"/></svg>';
  function fileIcon(item) {
    if (item.name === "..") return PARENT_SVG;
    if (item.dir) return FOLDER_SVG;
    if (/\.txt$/i.test(item.name)) return TXT_SVG;
    return FILE_SVG;
  }
  function normalizeDialogSort(value) {
    if (value && typeof value === "object") {
      const column = value.column === "date" || value.column === "type" ? value.column : "name";
      return { column, dir: value.dir === "desc" ? "desc" : "asc" };
    }
    if (value === "date") return { column: "date", dir: "desc" };
    return { column: "name", dir: "asc" };
  }
  function itemType(item) {
    if (item.dir) return t("fileFolder");
    if (/\.txt$/i.test(item.name)) return t("textDocument");
    const dot = item.name.lastIndexOf(".");
    if (dot > 0 && dot < item.name.length - 1) return item.name.slice(dot + 1).toUpperCase() + " " + t("genericFile");
    return t("genericFile");
  }
  function formatItemDate(item) {
    if (!item.mtimeMs) return "";
    return new Date(item.mtimeMs).toLocaleString(void 0, {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
  }
  function sortDialogItems(items, sort) {
    const parent = items.filter((item) => item.name === "..");
    const rest = items.filter((item) => item.name !== "..");
    const dirMul = sort.dir === "desc" ? -1 : 1;
    rest.sort((a, b) => {
      let delta = 0;
      if (sort.column === "date") delta = (a.mtimeMs || 0) - (b.mtimeMs || 0);
      else if (sort.column === "type") delta = itemType(a).localeCompare(itemType(b));
      else delta = a.name.localeCompare(b.name);
      if (delta) return delta * dirMul;
      return a.name.localeCompare(b.name) * dirMul;
    });
    return parent.concat(rest);
  }
  function sortMark(sort, column) {
    if (sort.column !== column) return "";
    return sort.dir === "desc" ? " \u25BC" : " \u25B2";
  }
  function splitSaveName(name) {
    const base = String(name || "").split(/[/\\]/).pop() || t("untitled");
    const dot = base.lastIndexOf(".");
    if (dot > 0) return { stem: base.slice(0, dot), ext: base.slice(dot) };
    return { stem: base, ext: "" };
  }
  function nextSaveAsBase(stem) {
    const spaced = /\s/.test(stem);
    if (spaced) {
      const match2 = stem.match(/^(.*) \((\d+)\)$/);
      if (match2) return { stem: match2[1], extStyle: "paren", start: Number(match2[2]) + 1 };
      return { stem, extStyle: "paren", start: 1 };
    }
    const match = stem.match(/^(.*)-(\d+)$/);
    if (match && Number(match[2]) >= 2) return { stem: match[1], extStyle: "dash", start: Number(match[2]) + 1 };
    return { stem, extStyle: "dash", start: 2 };
  }
  async function uniqueSaveAsName(current, dir) {
    const split = splitSaveName(current);
    const base = nextSaveAsBase(split.stem);
    for (let n = base.start; n < 1e4; n++) {
      const candidate = base.extStyle === "paren" ? `${base.stem} (${n})${split.ext}` : `${base.stem}-${n}${split.ext}`;
      const full = api.pathJoin(dir, candidate);
      if (await api.exists(full)) continue;
      if (!split.ext && await api.exists(full + ".txt")) continue;
      return candidate;
    }
    return base.extStyle === "paren" ? `${base.stem} (${base.start})${split.ext}` : `${base.stem}-${base.start}${split.ext}`;
  }
  async function renderFile(init) {
    const mode = init.mode === "save" ? "save" : "open";
    let dir = await api.defaultSaveDir();
    let filter = "txt";
    let enc = init.encoding || (api.platform === "win32" ? "ansi" : "utf8");
    let fileName = mode === "save" ? "*.txt" : "";
    if (mode === "save" && init.saveAs) fileName = await uniqueSaveAsName(init.fileName, dir);
    const settings = await api.getSettings();
    let sort = normalizeDialogSort(settings.dialogSort);
    let listedItems = [];
    const colMin = { name: 80, date: 90, type: 60 };
    const cols = { name: 0, date: 148, type: 110 };
    let colDragged = false;
    function listGutter() {
      const list = root().querySelector("#file-list");
      if (!list) return 0;
      return Math.max(0, list.offsetWidth - list.clientWidth);
    }
    function availWidth() {
      const wrap = root().querySelector(".file-list-wrap");
      if (!wrap) return 0;
      return Math.max(0, wrap.clientWidth - listGutter());
    }
    function measuredCol(col) {
      const cell = root().querySelector(`.file-head-col[data-col="${col}"]`);
      return cell ? Math.round(cell.getBoundingClientRect().width) : cols[col] || colMin[col];
    }
    function clampCols() {
      const avail = availWidth();
      if (!avail) return;
      cols.date = Math.min(Math.max(colMin.date, cols.date), Math.max(colMin.date, avail - colMin.name - cols.type));
      cols.type = Math.min(Math.max(colMin.type, cols.type), Math.max(colMin.type, avail - colMin.name - cols.date));
      if (cols.name) {
        cols.name = Math.min(Math.max(colMin.name, cols.name), Math.max(colMin.name, avail - cols.date - cols.type));
      }
    }
    function applyCols() {
      const wrap = root().querySelector(".file-list-wrap");
      if (!wrap) return;
      clampCols();
      wrap.style.setProperty("--col-name", cols.name ? cols.name + "px" : "minmax(80px, 1fr)");
      wrap.style.setProperty("--col-date", cols.date + "px");
      wrap.style.setProperty("--col-type", cols.type + "px");
      wrap.style.setProperty("--file-scroll", listGutter() + "px");
    }
    function bindColResize() {
      root().querySelectorAll(".file-col-resizer").forEach((handle) => {
        handle.addEventListener("mousedown", (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          const col = handle.dataset.resize;
          const startX = e.clientX;
          const startW = measuredCol(col);
          const startDate = cols.date;
          colDragged = false;
          const onMove = (ev) => {
            const dx = ev.clientX - startX;
            if (Math.abs(dx) > 2) colDragged = true;
            if (col === "name") cols.date = startDate - dx;
            else cols[col] = startW + dx;
            applyCols();
          };
          const onUp = () => {
            document.removeEventListener("mousemove", onMove);
            document.removeEventListener("mouseup", onUp);
          };
          document.addEventListener("mousemove", onMove);
          document.addEventListener("mouseup", onUp);
        });
      });
    }
    function renderHead() {
      const head = root().querySelector("#file-head");
      if (!head) return;
      head.querySelectorAll("button[data-col]").forEach((btn) => {
        const col = btn.dataset.col;
        const label = col === "date" ? t("sortDate") : col === "type" ? t("sortType") : t("sortName");
        btn.textContent = label + sortMark(sort, col);
        btn.classList.toggle("active", sort.column === col);
      });
    }
    function renderList() {
      const list = root().querySelector("#file-list");
      list.innerHTML = "";
      for (const item of sortDialogItems(listedItems, sort)) {
        const row = document.createElement("div");
        row.className = "file-row";
        row.innerHTML = `<span class="file-col-name">${fileIcon(item)}<span class="file-name">${escapeHtml(item.name)}</span></span><span class="file-col-date">${escapeHtml(formatItemDate(item))}</span><span class="file-col-type">${escapeHtml(itemType(item))}</span>`;
        row.dataset.path = item.path;
        row.dataset.dir = item.dir ? "1" : "0";
        row.onclick = () => {
          list.querySelectorAll(".file-row").forEach((d) => d.classList.remove("sel"));
          row.classList.add("sel");
          if (!item.dir) root().querySelector("#file-name").value = item.name;
        };
        row.ondblclick = async () => {
          if (item.dir) {
            dir = item.path;
            await refresh();
          } else {
            finish({ path: item.path, encoding: root().querySelector("#file-enc").value });
          }
        };
        list.appendChild(row);
      }
      renderHead();
      applyCols();
    }
    async function refresh() {
      const data = await api.openPathDialog({ dir, filter });
      dir = data.dir;
      listedItems = data.items;
      root().querySelector("#file-path").value = dir;
      renderList();
    }
    root().innerHTML = `<div class="dlg file-dlg">
    <div class="body">
      <div class="row"><label>${t("lookIn")}</label><input id="file-path" type="text" style="flex:1" /></div>
      <div class="file-list-wrap">
        <div id="file-head" class="file-head">
          <div class="file-head-col" data-col="name">
            <button type="button" data-col="name">${t("sortName")}</button>
            <span class="file-col-resizer" data-resize="name"></span>
          </div>
          <div class="file-head-col" data-col="date">
            <button type="button" data-col="date">${t("sortDate")}</button>
            <span class="file-col-resizer" data-resize="date"></span>
          </div>
          <div class="file-head-col" data-col="type">
            <button type="button" data-col="type">${t("sortType")}</button>
            <span class="file-col-resizer" data-resize="type"></span>
          </div>
        </div>
        <div id="file-list" class="file-list"></div>
      </div>
      <div class="row"><label>${t("fileName")}</label><input id="file-name" type="text" style="flex:1" value="${escapeAttr(fileName)}" /></div>
      <div class="row"><label>${t("filesOfType")}</label>
        <select id="file-filter"><option value="txt">${t("textDocs")}</option><option value="all">${t("allFiles")}</option></select>
      </div>
      <div class="row"><label>${t("encoding")}</label>
        <select id="file-enc">
          ${mode === "open" ? `<option value="auto">Auto</option>` : ""}
          ${encodingsFor(api.platform).map((e) => `<option value="${e.id}" ${e.id === enc ? "selected" : ""}>${e.label}</option>`).join("")}
        </select>
      </div>
      <div class="btns">
        <button id="file-ok" class="default">${mode === "save" ? "Save" : "Open"}</button>
        <button id="file-cancel">${t("cancel")}</button>
      </div>
    </div>
  </div>`;
    root().querySelector("#file-filter").onchange = async (e) => {
      filter = e.target.value;
      await refresh();
    };
    bindColResize();
    applyCols();
    window.addEventListener("resize", applyCols);
    root().querySelector("#file-head").onclick = async (e) => {
      if (colDragged || e.target.closest(".file-col-resizer")) {
        colDragged = false;
        return;
      }
      const btn = e.target.closest("button[data-col]");
      if (!btn) return;
      const column = btn.dataset.col;
      if (sort.column === column) sort = { column, dir: sort.dir === "asc" ? "desc" : "asc" };
      else sort = { column, dir: "asc" };
      await api.setSettings({ dialogSort: sort });
      renderList();
    };
    root().querySelector("#file-enc").onchange = (e) => {
      enc = e.target.value;
    };
    root().querySelector("#file-path").addEventListener("keydown", async (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        dir = root().querySelector("#file-path").value.trim() || dir;
        await refresh();
      }
    });
    const fileNameInput = root().querySelector("#file-name");
    fileNameInput.addEventListener("mousedown", (e) => {
      if (document.activeElement === fileNameInput) return;
      e.preventDefault();
      fileNameInput.focus();
      fileNameInput.select();
    });
    fileNameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        root().querySelector("#file-ok").click();
      }
    });
    dismissFn = () => finish(null);
    root().querySelector("#file-cancel").onclick = () => finish(null);
    root().querySelector("#file-ok").onclick = async () => {
      const name = root().querySelector("#file-name").value.trim();
      if (!name) return;
      const full = name.includes("\\") || name.includes("/") ? name : api.pathJoin(dir, name);
      enc = root().querySelector("#file-enc").value;
      finish({ path: full, encoding: enc });
    };
    await refresh();
    if (mode === "save") {
      fileNameInput.focus();
      fileNameInput.select();
    } else {
      focusDefault();
    }
  }
  function renderPat() {
    root().innerHTML = `<div class="dlg">
    <div class="body">
      <p>Paste a personal access token with <b>gist</b> scope. Create one at github.com/settings/tokens.</p>
      <div class="row"><input id="pat" type="password" style="flex:1" /></div>
      <div class="btns"><button id="pat-ok" class="default">OK</button><button id="pat-cancel">${t("cancel")}</button></div>
    </div>
  </div>`;
    dismissFn = () => finish(null);
    root().querySelector("#pat-cancel").onclick = () => finish(null);
    root().querySelector("#pat-ok").onclick = () => finish(root().querySelector("#pat").value.trim() || null);
    root().querySelector("#pat").focus();
  }
  function renderGist(init) {
    const items = init.items || [];
    root().innerHTML = `<div class="dlg file-dlg">
    <div class="body">
      <div id="gist-list" class="file-list"></div>
      <div class="btns"><button id="gist-ok" class="default">Open</button><button id="gist-cancel">${t("cancel")}</button></div>
    </div>
  </div>`;
    const list = root().querySelector("#gist-list");
    let selected = null;
    for (const item of items) {
      const row = document.createElement("div");
      row.textContent = `${item.fileName || item.uid}${item.split ? " (split)" : ""}`;
      row.onclick = () => {
        selected = item;
        list.querySelectorAll("div").forEach((d) => d.classList.remove("sel"));
        row.classList.add("sel");
      };
      row.ondblclick = () => finish(item);
      list.appendChild(row);
    }
    dismissFn = () => finish(null);
    root().querySelector("#gist-cancel").onclick = () => finish(null);
    root().querySelector("#gist-ok").onclick = () => finish(selected);
    focusDefault();
  }
  function renderSettings(init) {
    root().innerHTML = `<div class="dlg settings-dlg">
    <div class="body">
      <label class="inline"><input type="checkbox" id="new-window"${!init || init.newWindow !== false ? " checked" : ""} /> ${escapeHtml(t("newWindow"))}</label>
      <label class="inline"><input type="checkbox" id="auto-sync-new"${init && init.autoSyncNewDocs ? " checked" : ""} /> ${escapeHtml(t("autoSyncNewDocs"))}</label>
      <div class="settings-actions">
        <button id="settings-default">${escapeHtml(t("defaultSettings"))}</button>
        <button id="settings-classic">${escapeHtml(t("classicSettings"))}</button>
      </div>
      <div class="settings-actions">
        <button id="settings-sync">${escapeHtml(init && init.signedIn ? `${t("signOut")} (${init.login || ""})` : t("signIn"))}</button>
      </div>
      <div class="btns"><button id="settings-ok" class="default">OK</button><button id="settings-cancel">${t("cancel")}</button></div>
    </div>
  </div>`;
    dismissFn = () => finish(null);
    root().querySelector("#settings-cancel").onclick = () => finish(null);
    root().querySelector("#settings-ok").onclick = () => finish({
      autoSyncNewDocs: !!root().querySelector("#auto-sync-new").checked,
      newWindow: !!root().querySelector("#new-window").checked
    });
    root().querySelector("#settings-default").onclick = () => finish({ action: "defaultSettings" });
    root().querySelector("#settings-classic").onclick = () => finish({ action: "classicSettings" });
    root().querySelector("#settings-sync").onclick = () => finish({ action: "signIn" });
    document.title = "Settings";
    focusDefault();
  }
  function mountDialog(init) {
    const kind = init && init.kind || "message";
    if (kind === "find") return renderFind(init);
    if (kind === "goto") return renderGoTo(init);
    if (kind === "font") return renderFont(init);
    if (kind === "about") return renderAbout();
    if (kind === "help") return renderHelp();
    if (kind === "file") return renderFile(init);
    if (kind === "pat") return renderPat();
    if (kind === "gist") return renderGist(init);
    if (kind === "settings") return renderSettings(init);
    return renderMessage(init);
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/\n/g, "<br>");
  }
  function escapeAttr(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  }

  // renderer/js/dialog-app.js
  var api2 = window.padoru;
  async function boot() {
    const locale = await api2.getLocale();
    setLocale(locale);
    document.documentElement.lang = locale || "en";
    const settings = await api2.getSettings();
    document.documentElement.setAttribute("data-theme", settings.darkMode === false ? "light" : "dark");
    const init = await api2.dialogInit();
    mountDialog(init || { kind: "message", title: "Padoru", text: "", buttons: [{ id: "ok", label: "OK", default: true }] });
    api2.onDialogReinit((next) => mountDialog(next));
  }
  boot();
})();
