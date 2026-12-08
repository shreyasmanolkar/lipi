import assert from "node:assert/strict";
import test from "node:test";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { EditorSessions } from "../../editor/phonetic-typing-view.ts";
import { editorSettingsChanged, settingsFromState } from "../../editor/editor-settings.ts";
import { sessionInput } from "../../editor/session-field.ts";
import { createDefaultSettings } from "../../settings.ts";
import { createLocalEngine } from "../../engine/local-engine.ts";
import { createEmptyUserDictionary, normalizeUserDictionary } from "../../engine/user-dictionary.ts";

function vault(settings = createDefaultSettings(), engine = createLocalEngine()) {
  let active = null;
  const metadata = new WeakMap();
  const owner = new EditorSessions(settings, {
    editorOf: (state) => metadata.get(state)?.editor ?? null,
    fileOf: (state) => metadata.get(state)?.file ?? null,
    activeEditor: () => active?.info.editor ?? null,
  }, "", engine);
  function pane(file = {}) {
    const info = { editor: {}, file };
    let state = EditorState.create({ extensions: owner.extension });
    const view = {
      info,
      transactions: [],
      get state() { return state; },
      get session() { return state.field(owner.field); },
      dispatch(spec) {
        const transaction = state.update(spec);
        state = transaction.state;
        metadata.set(state, info);
        view.transactions.push(transaction);
      },
      type(word) {
        for (const letter of word) {
          const from = state.selection.main.head;
          view.dispatch({
            changes: { from, insert: letter },
            selection: { anchor: from + letter.length },
            effects: /^[A-Za-z]$/.test(letter) ? sessionInput.of("letter") : undefined,
          });
        }
      },
      focus() { active = view; },
    };
    metadata.set(state, info);
    view.dispatch({});
    view.destroy = owner.register(view);
    return view;
  }
  return { owner, pane };
}

const hindi = { enabled: true, language: "hi" };
const marathi = { enabled: true, language: "mr" };

test("settings reconfigure current and future panes with effects only", () => {
  const { owner, pane } = vault();
  const current = pane();
  current.type("Synthetic");
  const changed = { ...createDefaultSettings(), candidatePopup: false, stateScope: "vault" };
  owner.reconfigure(changed);
  const transaction = current.transactions.at(-1);

  assert.equal(current.state.doc.toString(), "Synthetic");
  assert.equal(transaction.docChanged, false);
  assert.ok(transaction.effects.some((effect) => effect.is(editorSettingsChanged)));
  assert.equal(settingsFromState(current.state), changed);
  assert.equal(settingsFromState(pane().state), changed);
});

test("user dictionary edits cancel current sessions and apply to the next token without document edits", () => {
  const previousDictionary = normalizeUserDictionary({
    ...createEmptyUserDictionary(),
    literalWords: [{ id: "placeholder", language: "hi", raw: "placeholder" }],
  });
  const settings = { ...createDefaultSettings(), userDictionary: previousDictionary };
  const nextDictionary = normalizeUserDictionary({
    ...createEmptyUserDictionary(),
    exactOverrides: [{ id: "new-ram", language: "hi", raw: "ram", native: "राम" }],
  });
  const engine = createLocalEngine([], previousDictionary);
  const { owner, pane } = vault(settings, engine);
  const current = pane();
  current.focus();
  assert.equal(owner.setActiveMode(hindi), true);
  current.type("ram");
  assert.equal(current.session.phase, "Collecting");
  assert.deepEqual(current.session.candidates, []);

  owner.reconfigure({ ...settings, userDictionary: nextDictionary });
  assert.equal(current.state.doc.toString(), "ram");
  assert.equal(current.transactions.at(-1).docChanged, false);
  assert.equal(current.session.phase, "Ready");

  const fresh = pane();
  fresh.focus();
  assert.equal(owner.setActiveMode(hindi), true);
  fresh.type("ram");
  assert.deepEqual(fresh.session.candidates.map((candidate) => [candidate.text, candidate.source]), [["राम", "override"]]);
});

test("same-file panes and detached panes keep independent state; scope shares only mode", () => {
  const { owner, pane } = vault();
  const otherVault = vault({ ...createDefaultSettings(), stateScope: "vault" });
  const file = {};
  const first = pane(file);
  const split = pane(file);
  const detached = pane(file);
  const unrelated = otherVault.pane(file);
  assert.equal(owner.setActiveMode(hindi), false);

  first.focus();
  assert.equal(owner.setActiveMode(hindi), true);
  first.type("Ram");
  assert.equal(first.session.phase, "Collecting");
  assert.equal(split.session.phase, "EN");
  assert.equal(detached.session.phase, "EN");

  owner.reconfigure({ ...createDefaultSettings(), stateScope: "vault" });
  for (const view of [first, split, detached, pane()]) {
    assert.deepEqual(view.session.mode, hindi);
    assert.equal(view.session.phase, "Ready");
    assert.equal(view.session.recovery, null);
  }
  assert.equal(first.state.doc.toString(), "Ram");
  detached.type("namaste");
  assert.equal(detached.session.token.raw, "namaste");
  assert.equal(split.session.phase, "Ready");

  detached.focus();
  owner.setActiveMode(marathi);
  assert.deepEqual(first.session.mode, marathi);
  assert.equal(detached.session.phase, "Ready");
  assert.equal(unrelated.session.phase, "EN");

  owner.reconfigure(createDefaultSettings());
  assert.deepEqual(first.session.mode, marathi);
  assert.deepEqual(split.session.mode, marathi);
  owner.setActiveMode(hindi);
  assert.deepEqual(detached.session.mode, hindi);
  assert.deepEqual(first.session.mode, marathi);
  assert.equal(pane().session.phase, "EN");
});

test("file replacement, blur and disposal cancel state without document edits", () => {
  const { owner, pane } = vault();
  const view = pane();
  view.focus();
  owner.setActiveMode(hindi);
  view.type("Ram");
  const [focusEffect] = view.state.facet(EditorView.focusChangeEffect);
  assert.equal(focusEffect(view.state, true), null);
  view.dispatch({ effects: focusEffect(view.state, false) });
  assert.equal(view.session.phase, "Ready");

  view.info.file = {};
  owner.syncFiles();
  assert.equal(view.session.phase, "EN");
  assert.equal(view.state.doc.toString(), "Ram");
  view.dispatch({ changes: { from: 3, insert: " " }, selection: { anchor: 4 } });
  owner.setActiveMode(hindi);
  view.type("namaste");
  owner.dispose();
  assert.equal(view.session.phase, "Ready");
  assert.equal(view.state.doc.toString(), "Ram namaste");
  assert.equal(owner.setActiveMode(hindi), false);
  view.destroy();
  view.destroy();
});

test("vault mode survives file switches and a disabled native language falls back to EN", () => {
  const { owner, pane } = vault({ ...createDefaultSettings(), stateScope: "vault" });
  const view = pane();
  const closed = pane();
  closed.destroy();
  view.focus();
  owner.setActiveMode(marathi);
  view.type("Ram");
  view.info.file = {};
  view.dispatch({ changes: { from: 0, to: 3, insert: "New note" } });
  assert.equal(view.session.phase, "Ready");
  assert.deepEqual(view.session.mode, marathi);
  assert.equal(closed.session.phase, "EN");
  const settings = createDefaultSettings();
  owner.reconfigure({ ...settings, stateScope: "vault", enabledLanguages: ["hi"] });
  assert.equal(view.session.phase, "EN");
  assert.equal(pane().session.phase, "EN");
});
