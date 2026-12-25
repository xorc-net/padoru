import { t } from "./i18n.js";

import { dialogsBlocking } from "./dialog-client.js";

function overlayBlocking() {
  return dialogsBlocking();
}

export function buildMenus(root, getState, run, prepare) {
  const menus = [
    {
      id: "file",
      label: t("file"),
      mnemonic: "F",
      items: [
        { id: "new", label: t("new"), shortcut: "Ctrl+N", mnemonic: "N" },
        { id: "open", label: t("open"), shortcut: "Ctrl+O", mnemonic: "O" },
        { id: "save", label: t("save"), shortcut: "Ctrl+S", mnemonic: "S" },
        { id: "saveAs", label: t("saveAs"), mnemonic: "A" },
        { sep: true },
        { id: "openGist", label: t("openGist") },
        { id: "syncFile", label: t("syncFile"), check: true },
        { id: "signIn", label: t("signIn") },
        { sep: true },
        { id: "exit", label: t("exit"), mnemonic: "x" },
      ],
    },
    {
      id: "edit",
      label: t("edit"),
      mnemonic: "E",
      items: [
        { id: "undo", label: t("undo"), shortcut: "Ctrl+Z", mnemonic: "U" },
        { id: "redo", label: t("redo"), shortcut: "Ctrl+Y", mnemonic: "R" },
        { sep: true },
        { id: "cut", label: t("cut"), shortcut: "Ctrl+X", mnemonic: "t" },
        { id: "copy", label: t("copy"), shortcut: "Ctrl+C", mnemonic: "C" },
        { id: "paste", label: t("paste"), shortcut: "Ctrl+V", mnemonic: "P" },
        { id: "delete", label: t("del"), shortcut: "Del", mnemonic: "l" },
        { sep: true },
        { id: "find", label: t("find"), shortcut: "Ctrl+F", mnemonic: "F" },
        { id: "findNext", label: t("findNext"), shortcut: "F3", mnemonic: "N" },
        { id: "replace", label: t("replace"), shortcut: "Ctrl+H", mnemonic: "R" },
        { id: "goto", label: t("goto"), shortcut: "Ctrl+G", mnemonic: "G" },
        { sep: true },
        { id: "selectAll", label: t("selectAll"), shortcut: "Ctrl+A", mnemonic: "A" },
        { id: "timeDate", label: t("timeDate"), shortcut: "F5", mnemonic: "D" },
      ],
    },
    {
      id: "format",
      label: t("format"),
      mnemonic: "o",
      items: [
        { id: "wordWrap", label: t("wordWrap"), check: true, mnemonic: "W" },
        { id: "font", label: t("font"), mnemonic: "F" },
      ],
    },
    {
      id: "view",
      label: t("view"),
      mnemonic: "V",
      items: [
        { id: "statusBar", label: t("statusBar"), check: true, mnemonic: "S" },
        { id: "darkMode", label: t("darkMode"), check: true },
        { id: "highlightLine", label: t("highlightLine"), check: true },
        { id: "highlightSymbols", label: t("highlightSymbols"), check: true },
        { id: "gistSync", label: t("gistSync"), check: true },
        { sep: true },
        { id: "defaultSettings", label: t("defaultSettings") },
        { id: "classicSettings", label: t("classicSettings") },
      ],
    },
    {
      id: "help",
      label: t("help"),
      mnemonic: "H",
      items: [
        { id: "viewHelp", label: t("viewHelp"), mnemonic: "H" },
        { sep: true },
        { id: "about", label: t("about"), mnemonic: "A" },
      ],
    },
  ];

  let openId = null;
  let clickedOpenId = null;
  let menuBarActive = false;
  let altAlone = false;
  let selIndex = 0;

  function close() {
    openId = null;
    clickedOpenId = null;
    menuBarActive = false;
    document.body.classList.remove("show-mnemonics");
    render();
  }

  async function activateBar() {
    menuBarActive = true;
    document.body.classList.add("show-mnemonics");
    if (!openId) {
      await prepareMenu(menus[0].id);
      openId = menus[0].id;
    }
    selIndex = 0;
    render();
  }

  function itemsFor(menu, st) {
    if (menu.id !== "file") return menu.items;
    const recents = Array.isArray(st.recentFiles) ? st.recentFiles : [];
    const items = [];
    for (const item of menu.items) {
      if (item.id === "exit") {
        if (recents.length) {
          items.push({ sep: true });
          recents.forEach((filePath, i) => {
            const name = String(filePath).split(/[/\\]/).pop() || filePath;
            items.push({ id: "recent:" + filePath, label: `${i + 1}  ${name}` });
          });
        }
      }
      items.push(item);
    }
    return items;
  }

  async function prepareMenu(id) {
    if (prepare) await prepare(id);
  }

  function render() {
    const st = getState();
    document.querySelectorAll(".menu-drop").forEach((n) => n.remove());
    root.innerHTML = "";
    for (const menu of menus) {
      const top = document.createElement("div");
      top.className = "menu-top" + (openId === menu.id ? " open" : "") + (menuBarActive && !openId ? " hot" : "");
      top.dataset.id = menu.id;
      top.innerHTML = labelHtml(menu.label, menu.mnemonic);
      top.addEventListener("mousedown", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (openId === menu.id && clickedOpenId === menu.id) {
          openId = null;
          clickedOpenId = null;
          menuBarActive = false;
          document.body.classList.remove("show-mnemonics");
          selIndex = 0;
          render();
          return;
        }
        menuBarActive = true;
        openId = menu.id;
        clickedOpenId = menu.id;
        selIndex = 0;
        document.body.classList.add("show-mnemonics");
        render();
        await prepareMenu(menu.id);
        if (openId === menu.id) render();
      });
      top.addEventListener("dblclick", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      top.addEventListener("mouseenter", async () => {
        if (!openId || openId === menu.id) return;
        const from = openId;
        await prepareMenu(menu.id);
        if (openId !== from) return;
        openId = menu.id;
        render();
      });
      root.appendChild(top);
      if (openId === menu.id) {
        const drop = document.createElement("div");
        drop.className = "menu-drop";
        const rect = top.getBoundingClientRect();
        drop.style.left = rect.left + "px";
        drop.style.top = rect.bottom + "px";
        let visible = 0;
        for (const item of itemsFor(menu, st)) {
          if (item.sep) {
            const sep = document.createElement("div");
            sep.className = "menu-sep";
            drop.appendChild(sep);
            continue;
          }
          const row = document.createElement("div");
          const disabled = isDisabled(item.id, st);
          row.className = "menu-item" + (disabled ? " disabled" : "") + (visible === selIndex ? " kb" : "");
          const checked = isChecked(item.id, st);
          row.innerHTML = `<span class="menu-gutter">${checked ? "✓" : ""}</span><span class="menu-label">${labelHtml(displayLabel(item, st), item.mnemonic)}</span><span class="menu-shortcut">${item.shortcut || ""}</span>`;
          row.addEventListener("mousedown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!disabled) {
              close();
              run(item.id);
            }
          });
          drop.appendChild(row);
          visible++;
        }
        document.body.appendChild(drop);
      }
    }
  }

  function displayLabel(item, st) {
    if (item.id === "signIn") return st.signedIn ? `${t("signOut")} (${st.login || ""})` : t("signIn");
    return item.label;
  }

  document.addEventListener("mousedown", (e) => {
    if (!e.target.isConnected) return;
    if (!e.target.closest("#menubar") && !e.target.closest(".menu-drop")) close();
  });

  document.addEventListener(
    "keydown",
    (e) => {
      if (overlayBlocking()) return;
      if (e.key === "Alt") {
        altAlone = true;
        document.body.classList.add("show-mnemonics");
        return;
      }
      altAlone = false;
      if (e.key === "F10") {
        e.preventDefault();
        activateBar();
        return;
      }
      const letter = e.key.length === 1 ? e.key.toLowerCase() : "";
      if ((e.altKey && !e.ctrlKey && letter) || ((menuBarActive || openId) && letter && !e.ctrlKey && !e.metaKey)) {
        if (openId) {
          const items = currentItems();
          const hitItem = items.find((it) => it.mnemonic && it.mnemonic.toLowerCase() === letter && !isDisabled(it.id, getState()));
          if (hitItem && !e.altKey) {
            e.preventDefault();
            e.stopPropagation();
            close();
            run(hitItem.id);
            return;
          }
        }
        const hit = menus.find((m) => m.mnemonic.toLowerCase() === letter);
        if (hit && (e.altKey || menuBarActive || openId)) {
          e.preventDefault();
          e.stopPropagation();
          menuBarActive = true;
          prepareMenu(hit.id).then(() => {
            openId = hit.id;
            selIndex = 0;
            document.body.classList.add("show-mnemonics");
            render();
          });
          return;
        }
      }
      if (e.key === "Escape" && (openId || menuBarActive)) {
        e.preventDefault();
        e.stopPropagation();
        close();
        return;
      }
      if ((openId || menuBarActive) && (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter")) {
        e.preventDefault();
        if (!openId) {
          prepareMenu(menus[0].id).then(() => {
            openId = menus[0].id;
            moveMenuSel(e.key);
          });
          return;
        }
        moveMenuSel(e.key);
      }
      if ((openId || menuBarActive) && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        const i = Math.max(0, menus.findIndex((m) => m.id === openId));
        const next = e.key === "ArrowRight" ? (i + 1) % menus.length : (i - 1 + menus.length) % menus.length;
        prepareMenu(menus[next].id).then(() => {
          openId = menus[next].id;
          selIndex = 0;
          render();
        });
      }
    },
    true
  );

  document.addEventListener("keyup", (e) => {
    if (e.key === "Alt") {
      if (altAlone) {
        if (menuBarActive || openId) close();
        else activateBar();
      }
      altAlone = false;
      if (!menuBarActive && !openId) document.body.classList.remove("show-mnemonics");
    }
  });

  function currentItems() {
    const menu = menus.find((m) => m.id === openId);
    return menu ? itemsFor(menu, getState()).filter((it) => !it.sep) : [];
  }
  function moveMenuSel(key) {
    const items = currentItems();
    if (!items.length) return;
    if (key === "Enter") {
      const item = items[selIndex];
      if (item && !isDisabled(item.id, getState())) {
        close();
        run(item.id);
      }
      return;
    }
    selIndex = key === "ArrowDown" ? (selIndex + 1) % items.length : (selIndex - 1 + items.length) % items.length;
    render();
  }

  render();
  return { render, close, menus };
}

function labelHtml(label, mnemonic) {
  if (!mnemonic) return escapeHtml(label);
  const i = label.toLowerCase().indexOf(mnemonic.toLowerCase());
  if (i < 0) return escapeHtml(label);
  return escapeHtml(label.slice(0, i)) + `<span class="mnemonic">${escapeHtml(label[i])}</span>` + escapeHtml(label.slice(i + 1));
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function isChecked(id, st) {
  if (id === "wordWrap") return st.wordWrap;
  if (id === "statusBar") return st.statusBar;
  if (id === "darkMode") return st.darkMode;
  if (id === "highlightLine") return st.highlightLine;
  if (id === "highlightSymbols") return st.highlightSymbols;
  if (id === "gistSync") return st.gistSync;
  if (id === "syncFile") return st.syncFile;
  return false;
}

function isDisabled(id, st) {
  if (id === "cut" || id === "copy" || id === "delete") return !st.hasSel;
  if (id === "paste") return !st.canPaste;
  if (id === "goto") return st.wordWrap;
  if (id === "syncFile") return !st.signedIn || !st.gistSync || !st.filePath;
  if (id === "openGist") return !st.signedIn || !st.gistSync;
  if (id === "undo") return !st.canUndo;
  if (id === "redo") return !st.canRedo;
  return false;
}

export function showContext(x, y, st, run) {
  const el = document.getElementById("context");
  const items = [
    { id: "undo", label: t("undo"), disabled: !st.canUndo },
    { id: "redo", label: t("redo"), disabled: !st.canRedo },
    { sep: true },
    { id: "cut", label: t("cut"), disabled: !st.hasSel },
    { id: "copy", label: t("copy"), disabled: !st.hasSel },
    { id: "paste", label: t("paste") },
    { id: "delete", label: t("del"), disabled: !st.hasSel },
    { sep: true },
    { id: "selectAll", label: t("selectAll") },
  ];
  el.innerHTML = "";
  for (const item of items) {
    if (item.sep) {
      const sep = document.createElement("div");
      sep.className = "menu-sep";
      el.appendChild(sep);
      continue;
    }
    const row = document.createElement("div");
    row.className = "menu-item" + (item.disabled ? " disabled" : "");
    row.innerHTML = `<span class="menu-gutter"></span><span class="menu-label">${item.label}</span>`;
    row.addEventListener("mousedown", (e) => {
      e.preventDefault();
      el.classList.add("hidden");
      if (!item.disabled) run(item.id);
    });
    el.appendChild(row);
  }
  el.style.left = x + "px";
  el.style.top = y + "px";
  el.classList.remove("hidden");
}
