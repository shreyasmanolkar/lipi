import assert from "node:assert/strict";
import test from "node:test";
import { EditorState } from "@codemirror/state";
import { EditorSessions } from "../../editor/phonetic-typing-view.ts";
import { sessionInput } from "../../editor/session-field.ts";
import { createDefaultSettings } from "../../settings.ts";
import { editorIndicator } from "../../ui/editor-indicator.ts";

function setup(settings = createDefaultSettings()) {
  let active = null;
  const metadata = new WeakMap();
  const owner = new EditorSessions(settings, {
    editorOf: (state) => metadata.get(state)?.editor ?? null,
    fileOf: (state) => metadata.get(state)?.file ?? null,
    activeEditor: () => active?.info.editor ?? null,
  });

  function pane(file = {}) {
    const info = { editor: {}, file };
    let state = EditorState.create({ extensions: owner.extension });
    const view = {
      info,
      get state() { return state; },
      get session() { return state.field(owner.field); },
      dispatch(spec) {
        state = state.update(spec).state;
        metadata.set(state, info);
      },
      focus() { active = view; },
      type(text) {
        for (const letter of text) {
          const from = state.selection.main.head;
          view.dispatch({
            changes: { from, insert: letter },
            selection: { anchor: from + 1 },
            effects: sessionInput.of("letter"),
          });
        }
      },
    };
    metadata.set(state, info);
    view.dispatch({});
    view.destroy = owner.register(view);
    return view;
  }
  return { owner, pane };
}

test("active controls change only the selected pane and preserve its language across EN", () => {
  const { owner, pane } = setup();
  const file = {};
  const first = pane(file);
  const split = pane(file);

  assert.equal(owner.canToggleActive(), false);
  assert.equal(owner.toggleActive(), false);
  first.focus();

  assert.equal(owner.setLanguageActive("mr"), true);
  assert.deepEqual(first.session.mode, { enabled: true, language: "mr" });
  assert.deepEqual(split.session.mode, { enabled: false, language: "hi" });
  first.type("namaste");
  assert.equal(first.session.phase, "Collecting");

  assert.equal(owner.setEnglishActive(), true);
  assert.equal(first.session.phase, "EN");
  assert.equal(first.state.doc.toString(), "namaste");
  assert.deepEqual(first.session.mode, { enabled: false, language: "mr" });
  assert.equal(owner.toggleActive(), true);
  assert.deepEqual(first.session.mode, { enabled: true, language: "mr" });
  assert.deepEqual(split.session.mode, { enabled: false, language: "hi" });
});

test("cycle and direct language selection follow the active pane and enabled set", () => {
  const { owner, pane } = setup();
  const first = pane({});
  const split = pane(first.info.file);
  first.focus();

  assert.equal(owner.setLanguageActive("mr"), true);
  assert.equal(owner.cycleLanguagesActive(), true);
  assert.deepEqual(first.session.mode, { enabled: true, language: "ta" });

  split.focus();
  assert.equal(owner.setLanguageActive("bn"), true);
  assert.deepEqual(split.session.mode, { enabled: true, language: "bn" });
  assert.deepEqual(first.session.mode, { enabled: true, language: "ta" });
  assert.equal(owner.setLanguageActive("hi", first), false, "stale controls cannot target an inactive split");

  owner.reconfigure({ ...createDefaultSettings(), defaultLanguage: "hi", enabledLanguages: ["hi"] });
  assert.equal(owner.canSetLanguageActive("mr"), false);
  assert.equal(owner.setLanguageActive("mr"), false);
  assert.equal(owner.setLanguageActive("hi"), true);
  assert.deepEqual(split.session.mode, { enabled: true, language: "hi" });
});

test("the active editor indicator includes a readable pause reason", () => {
  const state = EditorState.create();
  const session = {
    phase: "Paused",
    mode: { enabled: true, language: "hi" },
    reason: "code",
  };
  const indicator = editorIndicator(state, session);
  assert.equal(indicator.label, "हिन्दी · paused in code");
  assert.match(indicator.title, /Hindi — paused in code/);
});
