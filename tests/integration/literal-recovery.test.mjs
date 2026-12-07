import assert from "node:assert/strict";
import test from "node:test";
import { StreamLanguage } from "@codemirror/language";
import { EditorState, Transaction } from "@codemirror/state";
import { history, redo, undo } from "@codemirror/commands";
import { markdownContextField } from "../../editor/context.ts";
import { editorSettingsExtension } from "../../editor/editor-settings.ts";
import { EditorSessions } from "../../editor/phonetic-typing-view.ts";
import { recordConversion, sessionInput } from "../../editor/session-field.ts";
import { createDefaultSettings } from "../../settings.ts";

const proseLanguage = StreamLanguage.define({ token(stream) { stream.skipToEnd(); return null; } });

function editor() {
  const settings = { ...createDefaultSettings(), newPaneMode: "native" };
  const editorIdentity = {};
  const file = {};
  const engine = {
    suggest: () => [{ id: "ram", text: "राम", source: "lexicon", score: 0.9 }],
    assessConfidence: () => ({ topCandidateId: "ram", score: 0.9, threshold: 0.8, calibrated: true, canAutoCommit: true }),
    canAutoCommit: () => true,
    canContinueToken: (_language, raw) => !/['-]/.test(raw),
  };
  const sessions = new EditorSessions(settings, {
    editorOf: () => editorIdentity,
    fileOf: () => file,
    activeEditor: () => editorIdentity,
  }, engine);
  let state = EditorState.create({ extensions: [
    sessions.field,
    markdownContextField,
    proseLanguage,
    editorSettingsExtension(() => settings),
    history(),
  ] });
  const view = {
    get state() { return state; },
    dispatch(spec) { state = spec instanceof Transaction ? spec.state : state.update(spec).state; },
  };
  sessions.register(view);
  function type(raw) {
    for (const letter of raw) {
      const from = state.selection.main.head;
      view.dispatch(state.update({
        changes: { from, insert: letter },
        selection: { anchor: from + letter.length },
        effects: sessionInput.of("letter"),
        annotations: Transaction.userEvent.of("input.type"),
      }));
    }
  }
  return { sessions, view, state: () => state, type, field: sessions.field };
}

test("active editor actions preserve current and next tokens and expose exact Revert", () => {
  const current = editor();
  current.type("Ram");
  assert.equal(current.sessions.canKeepEnglishActive(), true);
  assert.equal(current.sessions.keepEnglishActive(), true);
  assert.equal(current.state().field(current.field).phase, "Literal");

  const next = editor();
  assert.equal(next.sessions.canMarkLiteralNextActive(), true);
  assert.equal(next.sessions.markLiteralNextActive(), true);
  next.type("Ram");
  assert.equal(next.state().field(next.field).phase, "Literal");

  const revert = editor();
  revert.type("Ram");
  const session = revert.state().field(revert.field);
  const stamp = { ...session.token, editor: session.editor, revision: session.revision, language: session.mode.language };
  revert.view.dispatch({
    changes: { from: stamp.from, to: stamp.to, insert: "राम " },
    selection: { anchor: stamp.from + 4 },
    effects: recordConversion.of({
      stamp,
      record: { raw: "Ram", converted: "राम", from: stamp.from, to: stamp.from + 3, cursor: stamp.from + 4 },
    }),
  });
  assert.equal(revert.sessions.canRevertLastConversionActive(), true);
  assert.equal(revert.sessions.revertLastConversionActive(), true);
  assert.equal(revert.state().doc.toString(), "Ram ");
  assert.equal(revert.state().field(revert.field).phase, "Literal");
  assert.equal(undo(revert.view), true);
  assert.equal(revert.state().doc.toString(), "राम ");
  assert.equal(redo(revert.view), true);
  assert.equal(revert.state().doc.toString(), "Ram ");
});
