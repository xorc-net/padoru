import { t } from "./i18n.js";

const api = window.padoru;

let modalOpen = 0;
let findOpen = false;
let findHandlers = null;

api.onDialogEvent((ev) => {
  if (!ev || ev.kind !== "find" || !findHandlers) return;
  if (ev.type === "find" && findHandlers.onFind) findHandlers.onFind(ev.opts);
  if (ev.type === "replace" && findHandlers.onReplace) findHandlers.onReplace(ev.opts);
  if (ev.type === "replaceAll" && findHandlers.onReplaceAll) findHandlers.onReplaceAll(ev.opts);
  if (ev.type === "closed") {
    const onClose = findHandlers.onClose;
    findHandlers = null;
    findOpen = false;
    if (onClose) onClose();
  }
});

function trackModal(promise) {
  modalOpen += 1;
  return Promise.resolve(promise).finally(() => {
    modalOpen = Math.max(0, modalOpen - 1);
  });
}

export function dialogsBlocking() {
  return modalOpen > 0;
}

export function dismissOverlay() {
  if (modalOpen > 0 || findOpen) {
    api.closeDialogs();
    findOpen = false;
    return true;
  }
  return false;
}

export function messageBox({ title, text, buttons }) {
  return trackModal(api.openDialog({ kind: "message", modal: true, title, text, buttons }));
}

export function savePrompt(name) {
  return messageBox({
    title: t("app"),
    text: t("saveChanges", { name }),
    buttons: [
      { id: "save", label: t("save"), default: true },
      { id: "dont", label: t("dontSave") },
      { id: "cancel", label: t("cancel") },
    ],
  });
}

export function openFind({ replace, initial, onFind, onReplace, onReplaceAll, onClose }) {
  findOpen = true;
  findHandlers = { onFind, onReplace, onReplaceAll, onClose };
  return api.openDialog({ kind: "find", modal: false, replace: !!replace, initial: initial || "" });
}

export function openGoTo(maxLine, onGo) {
  return trackModal(api.openDialog({ kind: "goto", modal: true, maxLine })).then((n) => {
    if (n) onGo(n);
    return n;
  });
}

export function openFont(current, onOk) {
  return trackModal(api.openDialog({ kind: "font", modal: true, current })).then((next) => {
    if (next) onOk(next);
    return next;
  });
}

export function openAbout() {
  return trackModal(api.openDialog({ kind: "about", modal: true }));
}

export function openHelp() {
  return trackModal(api.openDialog({ kind: "help", modal: true }));
}

export function openFileDialog({ mode, encoding, saveAs, fileName }) {
  return trackModal(api.openDialog({ kind: "file", modal: true, mode, encoding, saveAs, fileName }));
}

export function openPatDialog() {
  return trackModal(api.openDialog({ kind: "pat", modal: true }));
}

export function openGistPicker(items) {
  return trackModal(api.openDialog({ kind: "gist", modal: true, items }));
}

export function openSettings(current) {
  return trackModal(api.openDialog({
    kind: "settings",
    modal: true,
    autoSyncNewDocs: !!(current && current.autoSyncNewDocs),
    newWindow: !current || current.newWindow !== false,
    signedIn: !!(current && current.signedIn),
    login: (current && current.login) || "",
  }));
}
