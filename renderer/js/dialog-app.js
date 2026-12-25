import { mountDialog } from "./dialogs.js";
import { setLocale } from "./i18n.js";

const api = window.padoru;

async function boot() {
  const locale = await api.getLocale();
  setLocale(locale);
  document.documentElement.lang = locale || "en";
  const settings = await api.getSettings();
  document.documentElement.setAttribute("data-theme", settings.darkMode === false ? "light" : "dark");
  const init = await api.dialogInit();
  mountDialog(init || { kind: "message", title: "Padoru", text: "", buttons: [{ id: "ok", label: "OK", default: true }] });
  api.onDialogReinit((next) => mountDialog(next));
}

boot();
