import { EditorState, Compartment, RangeSetBuilder } from "@codemirror/state";
import {
  EditorView,
  keymap,
  highlightActiveLine,
  dropCursor,
  Decoration,
  ViewPlugin,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  insertTab,
  undo,
  redo,
  deleteGroupBackward,
} from "@codemirror/commands";

const wrapComp = new Compartment();
const lineComp = new Compartment();
const symbolComp = new Compartment();
const fontComp = new Compartment();
const editComp = new Compartment();
const nonAlnumMark = Decoration.mark({ class: "cm-nonalnum" });
const defaultTextChar = /[\p{L}\p{N}\p{M}\s]/u;

function buildNonAlnum(view) {
  const builder = new RangeSetBuilder();
  for (const { from, to } of view.visibleRanges) {
    const text = view.state.doc.sliceString(from, to);
    for (let i = 0; i < text.length; ) {
      const ch = String.fromCodePoint(text.codePointAt(i));
      if (!defaultTextChar.test(ch)) builder.add(from + i, from + i + ch.length, nonAlnumMark);
      i += ch.length;
    }
  }
  return builder.finish();
}

function highlightNonAlnum() {
  return ViewPlugin.fromClass(
    class {
      constructor(view) {
        this.decorations = buildNonAlnum(view);
      }
      update(update) {
        if (update.docChanged || update.viewportChanged) this.decorations = buildNonAlnum(update.view);
      }
    },
    { decorations: (plugin) => plugin.decorations }
  );
}

export function createEditor(parent, opts) {
  const state = {
    view: null,
    dirty: false,
    overwrite: false,
    large: false,
  };

  const updateListener = EditorView.updateListener.of((update) => {
    if (update.docChanged) {
      state.dirty = true;
      opts.onDirty(true);
    }
    if (update.selectionSet || update.docChanged) opts.onCaret();
  });

  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: "",
      extensions: [
        history(),
        dropCursor(),
        EditorState.tabSize.of(8),
        EditorState.allowMultipleSelections.of(false),
        wrapComp.of([]),
        lineComp.of(opts.highlightLine ? highlightActiveLine() : []),
        symbolComp.of(opts.highlightSymbols !== false ? highlightNonAlnum() : []),
        fontComp.of(fontTheme(opts.font)),
        editComp.of(EditorView.editable.of(true)),
        keymap.of([
          { key: "Tab", run: insertTab, shift: insertTab },
          { key: "Ctrl-Backspace", run: deleteGroupBackward },
          { key: "Mod-Backspace", run: deleteGroupBackward },
          ...defaultKeymap,
          ...historyKeymap,
          { key: "Mod-z", run: undo },
          { key: "Mod-y", run: redo },
          {
            key: "Insert",
            run: () => {
              state.overwrite = !state.overwrite;
              return true;
            },
          },
        ]),
        EditorView.domEventHandlers({
          keydown(event, v) {
            if (state.overwrite && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
              const pos = v.state.selection.main.head;
              if (pos < v.state.doc.length && v.state.doc.sliceString(pos, pos + 1) !== "\n") {
                v.dispatch({
                  changes: { from: pos, to: pos + 1, insert: event.key },
                  selection: { anchor: pos + 1 },
                });
                event.preventDefault();
                return true;
              }
            }
            return false;
          },
        }),
        updateListener,
        EditorView.theme({
          "&": { height: "100%", backgroundColor: "transparent" },
          ".cm-content": { fontFamily: "inherit", caretColor: "var(--caret)" },
        }),
      ],
    }),
  });
  state.view = view;
  view.contentDOM.spellcheck = false;
  return {
    view,
    state,
    setDoc(text) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text || "" },
        selection: { anchor: 0 },
      });
      state.dirty = false;
      opts.onDirty(false);
    },
    append(text) {
      if (!text) return;
      view.dispatch({
        changes: { from: view.state.doc.length, insert: text },
      });
    },
    getText() {
      return view.state.doc.toString();
    },
    *iterChunks(size = 64 * 1024) {
      const doc = view.state.doc;
      for (let i = 0; i < doc.length; i += size) {
        yield doc.sliceString(i, Math.min(doc.length, i + size));
      }
      if (doc.length === 0) yield "";
    },
    setWrap(on) {
      view.dispatch({ effects: wrapComp.reconfigure(on ? EditorView.lineWrapping : []) });
    },
    setHighlight(on) {
      view.dispatch({ effects: lineComp.reconfigure(on ? highlightActiveLine() : []) });
    },
    setSymbolHighlight(on) {
      view.dispatch({ effects: symbolComp.reconfigure(on ? highlightNonAlnum() : []) });
    },
    setFont(font) {
      view.dispatch({ effects: fontComp.reconfigure(fontTheme(font)) });
    },
    setEditable(on) {
      view.dispatch({ effects: editComp.reconfigure(EditorView.editable.of(on)) });
    },
    markClean() {
      state.dirty = false;
      opts.onDirty(false);
    },
    caret() {
      const pos = view.state.selection.main.head;
      const line = view.state.doc.lineAt(pos);
      let col = 1;
      const text = line.text;
      for (let i = 0; i < pos - line.from; i++) {
        if (text[i] === "\t") col += 8 - ((col - 1) % 8);
        else col += 1;
      }
      return { line: line.number, col, pos };
    },
    focus() {
      view.focus();
    },
  };
}

function fontTheme(font) {
  const family = (font && font.fontFamily) || "Lucida Console";
  const size = (font && font.fontSize) || 10;
  const style = (font && font.fontStyle) || "Regular";
  const italic = /italic|oblique/i.test(style) ? "italic" : "normal";
  const weight = /bold/i.test(style) ? "700" : "400";
  return EditorView.theme({
    ".cm-scroller": {
      fontFamily: `"${family}", "Lucida Console", Menlo, "DejaVu Sans Mono", monospace`,
      fontSize: `${size}pt`,
      fontStyle: italic,
      fontWeight: weight,
    },
  });
}
