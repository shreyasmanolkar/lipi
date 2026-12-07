import assert from "node:assert/strict";
import test from "node:test";
import { EditorState } from "@codemirror/state";
import { PhoneticTypingView } from "../../editor/phonetic-typing-view.ts";
import {
  activeEditorSettingsViewCount,
  editorSettingsChanged,
  editorSettingsExtension,
  reconfigureEditorSettings,
  settingsFromState,
} from "../../editor/editor-settings.ts";
import { createDefaultSettings } from "../../settings.ts";

test("changing settings reconfigures an existing editor without changing note text", () => {
  const original = createDefaultSettings();
  const registeredExtension = editorSettingsExtension(original);
  let state = EditorState.create({
    doc: "Synthetic note stays exactly as written.",
    extensions: [registeredExtension],
  });
  const transactions = [];
  const view = {
    get state() { return state; },
    dispatch(spec) {
      const transaction = state.update(spec);
      transactions.push(transaction);
      state = transaction.state;
    },
  };
  const instance = new PhoneticTypingView(view);
  const changed = { ...original, candidatePopup: false, stateScope: "vault" };

  reconfigureEditorSettings(changed);
  instance.update({ state });

  assert.equal(state.doc.toString(), "Synthetic note stays exactly as written.");
  assert.equal(settingsFromState(state).candidatePopup, false);
  assert.equal(settingsFromState(state).stateScope, "vault");
  assert.equal(transactions.length, 1);
  assert.equal(transactions[0].docChanged, false);
  assert.ok(transactions[0].effects.some((effect) => effect.is(editorSettingsChanged)));

  const laterPane = EditorState.create({ doc: "New pane", extensions: [registeredExtension] });
  assert.equal(settingsFromState(laterPane).candidatePopup, false);
  assert.equal(settingsFromState(laterPane).stateScope, "vault");

  instance.destroy();
  assert.equal(activeEditorSettingsViewCount(), 0);
});

test("new panes use the latest settings and repeated teardown leaves no registered views", () => {
  const defaults = createDefaultSettings();
  const registeredExtension = editorSettingsExtension(defaults);
  const configured = { ...defaults, defaultLanguage: "mr", newPaneMode: "native" };
  reconfigureEditorSettings(configured);
  const state = EditorState.create({ doc: "New pane", extensions: [registeredExtension] });
  const instance = new PhoneticTypingView({ state, dispatch() {} });
  assert.equal(instance.language, "mr");
  instance.destroy();

  const original = createDefaultSettings();

  for (let iteration = 0; iteration < 30; iteration += 1) {
    const extension = editorSettingsExtension(original);
    let state = EditorState.create({ doc: "Lifecycle probe", extensions: [extension] });
    const view = {
      get state() { return state; },
      dispatch(spec) { state = state.update(spec).state; },
    };
    const instance = new PhoneticTypingView(view);
    assert.equal(activeEditorSettingsViewCount(), 1);
    instance.destroy();
    instance.destroy();
    assert.equal(activeEditorSettingsViewCount(), 0);
  }

  reconfigureEditorSettings(original);
  assert.equal(activeEditorSettingsViewCount(), 0);
});
