import assert from "node:assert/strict";
import test from "node:test";
import { StreamLanguage } from "@codemirror/language";
import { EditorSelection, EditorState, Transaction } from "@codemirror/state";
import { history, redo, undo } from "@codemirror/commands";
import { markdownContextField } from "../../editor/context.ts";
import { EditorSessions } from "../../editor/phonetic-typing-view.ts";
import { createLocalEngine } from "../../engine/local-engine.ts";
import { createDefaultSettings } from "../../settings.ts";
import { buildSpeechInsertionTransaction } from "../../speech/insertion.ts";

const language = StreamLanguage.define({ token(stream) { stream.skipToEnd(); return null; } });

function harness(doc, position) {
  let state = EditorState.create({
    doc,
    selection: EditorSelection.single(position),
    extensions: [markdownContextField, language, history()],
  });
  const view = {
    get state() { return state; },
    dispatch(transaction) { state = transaction.state; },
    dom: new EventTarget(),
  };
  const target = {
    view,
    doc: state.doc,
    editor: {},
    file: {},
    from: position,
    to: position,
    language: "hi",
    modeEnabled: false,
    modeLanguage: "hi",
  };
  return { view, target, state: () => state, replaceState: (next) => { state = next; } };
}

test("final transcript inserts once as an isolated undoable user edit", () => {
  const h = harness("Before after", 7);
  const transaction = buildSpeechInsertionTransaction(h.target, "नमस्ते");
  assert.ok(transaction);
  assert.equal(transaction.annotation(Transaction.userEvent), "input.complete");
  assert.equal(transaction.docChanged, true);
  h.view.dispatch(transaction);
  assert.equal(h.state().doc.toString(), "Before नमस्तेafter");
  assert.equal(h.state().selection.main.head, 13);
  assert.equal(undo({ state: h.state(), dispatch: (tr) => h.replaceState(tr.state) }), true);
  assert.equal(h.state().doc.toString(), "Before after");
  assert.equal(redo({ state: h.state(), dispatch: (tr) => h.replaceState(tr.state) }), true);
  assert.equal(h.state().doc.toString(), "Before नमस्तेafter");
});

test("stale, protected, and uncertain insertion points are rejected without a transaction", () => {
  const stale = harness("A note", 2);
  stale.replaceState(stale.state().update({ changes: { from: 0, insert: "new " } }).state);
  assert.equal(buildSpeechInsertionTransaction(stale.target, "text"), null);

  const protectedCode = harness("~~~\ninside\n~~~", 7);
  assert.equal(buildSpeechInsertionTransaction(protectedCode.target, "text"), null);

  const uncertain = harness("x".repeat(1025), 1024);
  assert.equal(buildSpeechInsertionTransaction(uncertain.target, "text"), null);
});

test("editor session binds speech insertion to one active pane, file, mode, and caret", () => {
  const editor = {};
  const file = {};
  const metadata = new WeakMap();
  const sessions = new EditorSessions(createDefaultSettings(), {
    editorOf: (state) => metadata.get(state)?.editor ?? null,
    fileOf: (state) => metadata.get(state)?.file ?? null,
    activeEditor: () => editor,
  }, "", createLocalEngine());
  let state = EditorState.create({
    doc: "synthetic prose",
    selection: EditorSelection.single(4),
    extensions: [sessions.extension, language, history()],
  });
  const view = {
    dom: new EventTarget(),
    get state() { return state; },
    dispatch(spec) {
      const transaction = spec instanceof Transaction ? spec : state.update(spec);
      state = transaction.state;
      metadata.set(state, { editor, file });
    },
  };
  metadata.set(state, { editor, file });
  const unregister = sessions.register(view);
  try {
    const target = sessions.captureSpeechTarget();
    assert.ok(target);
    assert.equal(target.language, "hi");
    assert.equal(sessions.isSpeechTargetCurrent(target), true);
    assert.equal(sessions.commitSpeechTarget(target, "नमस्ते"), true);
    assert.equal(state.doc.toString(), "syntनमस्तेhetic prose");
    assert.equal(sessions.isSpeechTargetCurrent(target), false);
    assert.equal(undo({ state, dispatch: (transaction) => { state = transaction.state; metadata.set(state, { editor, file }); } }), true);
    assert.equal(state.doc.toString(), "synthetic prose");
  } finally {
    unregister();
    sessions.dispose();
  }
});
