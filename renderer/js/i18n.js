const en = {
  untitled: "Untitled",
  app: "Padoru",
  file: "File",
  edit: "Edit",
  format: "Format",
  view: "View",
  help: "Help",
  new: "New",
  open: "Open...",
  save: "Save",
  saveAs: "Save As...",
  openGist: "Open from Gist...",
  syncFile: "Sync this file",
  signIn: "Sign in to GitHub...",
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
  gistSync: "Gist Sync",
  defaultSettings: "Default Settings",
  classicSettings: "Classic Settings",
  confirmDefaultSettings: "Reset all settings to the defaults?",
  confirmClassicSettings: "Apply classic settings? This turns off Highlight Current Line and Highlight Symbols, and restores the default font.",
  viewHelp: "View Help",
  about: "About Padoru",
  saveChanges: "Do you want to save changes to {name}?",
  dontSave: "Don't Save",
  cancel: "Cancel",
  cannotFind: 'Cannot find "{text}"',
  ansiLoss:
    "This file contains characters in Unicode format which will be lost if you save this file as an ANSI encoded text file. To keep the Unicode information, click Cancel below and then select one of the Unicode options from the Encoding drop down list. Continue?",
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
  helpBody:
    "File: New, Open, Save, Save As.\nEdit: Undo, Redo, Cut, Copy, Paste, Find, Replace, Go To, Time/Date (F5).\nFormat: Word Wrap and Font.\nView: Status Bar, Dark Mode, Highlight Current Line, Highlight Symbols, Gist Sync, Default Settings, Classic Settings.\n\nGo To works when Word Wrap is off.",
};

const tables = { en, "en-US": en, "en-GB": en };

let active = en;

export function setLocale(locale) {
  const key = String(locale || "en-US");
  active = tables[key] || tables[key.split("-")[0]] || tables["en-US"];
}

export function t(key, vars) {
  let s = active[key] || en[key] || key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
  }
  return s;
}
