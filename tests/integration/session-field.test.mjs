import assert from "node:assert/strict";
import test from "node:test";
import { EditorSelection, EditorState, Transaction } from "@codemirror/state";
import { history, redo, undo } from "@codemirror/commands";
import {
  cancelSession, createSessionField, keepLiteral, keepNextLiteral, pauseSession, recordConversion,
  selectCandidate, sessionInput, sessionStamp, setEditorMode, tokenLength,
} from "../../editor/session-field.ts";

function editor(doc = "", fileOf = () => null) {
  const mode = () => ({ enabled: true, language: "hi" });
  const engine = {
    suggest: () => [{ id: "candidate-1", text: "राम", source: "lexicon", score: 0.9 }],
    suggestDetailed: () => ({ candidates: [], literalFallback: { kind: "latin", text: "" }, expansions: 0, ruleCandidates: 0, budgetExhausted: false }),
    assessConfidence: () => ({ topCandidateId: "candidate-1", score: 0.9, threshold: 0.8, calibrated: true, canAutoCommit: true }),
    canAutoCommit: () => true,
    canContinueToken: (_language, raw) => !/['-]/.test(raw),
    literalFallback: (text) => ({ kind: "latin", text }),
  };
  const field = createSessionField(mode, mode, fileOf, engine);
  let state = EditorState.create({
    doc,
    selection: { anchor: doc.length },
    extensions: [field, history(), EditorState.allowMultipleSelections.of(true)],
  });
  return {
    get state() { return state; },
    get session() { return state.field(field); },
    get stamp() { return sessionStamp(state.field(field)); },
    dispatch(spec) { state = state.update(spec).state; },
    edit(from, to, insert, head, effects) {
      this.dispatch({ changes: { from, to, insert }, selection: { anchor: head }, effects });
    },
    type(text) {
      for (const character of text) {
        const from = state.selection.main.head;
        this.edit(from, from, character, from + character.length,
          /^[A-Za-z]$/.test(character) ? sessionInput.of("letter") : undefined);
      }
    },
  };
}

test("UTF-16 mapping and exact substring checks reject stale or foreign candidate selections", () => {
  const view = editor("😀 ");
  const split = editor("😀 ");
  view.type("Ram");
  split.type("Ram");
  const stamp = view.stamp;
  assert.deepEqual(view.session.token, { from: 3, to: 6, raw: "Ram" });
  assert.equal(tokenLength("😀a"), 2);

  view.dispatch({ effects: selectCandidate.of({ stamp, id: "candidate-1" }) });
  split.dispatch({ effects: selectCandidate.of({ stamp, id: "candidate-1" }) });
  assert.equal(view.session.candidateId, "candidate-1");
  assert.equal(split.session.candidateId, null);

  view.dispatch({ changes: { from: 0, insert: "😀" } });
  assert.deepEqual(view.session.token, { from: 5, to: 8, raw: "Ram" });
  view.dispatch({ effects: selectCandidate.of({ stamp, id: "stale" }) });
  assert.equal(view.session.candidateId, null);

  view.dispatch({ changes: { from: 5, to: 8, insert: "Ram" } });
  assert.equal(view.session.phase, "Ready");
});

test("literal exemption survives mapped edits and suffix deletion until the boundary", () => {
  const view = editor("😀 ");
  view.type("Ram");
  view.dispatch({ effects: keepLiteral.of(view.stamp) });
  view.dispatch({ changes: { from: 0, insert: "x" } });
  assert.deepEqual(view.session.token, { from: 4, to: 7, raw: "Ram" });
  view.edit(6, 7, "", 6, sessionInput.of("backspace"));
  view.type("j");
  assert.equal(view.session.phase, "Literal");
  assert.equal(view.session.token.raw, "Raj");
  view.edit(7, 7, " ", 8);
  assert.equal(view.session.phase, "Ready");
  view.dispatch({ effects: keepNextLiteral.of(null) });
  view.type("Ram");
  assert.equal(view.session.phase, "Literal");
  view.dispatch({ effects: setEditorMode.of({ enabled: false, language: "hi" }) });
  assert.equal(view.session.phase, "EN");
  assert.equal(view.state.doc.toString(), "x😀 Raj Ram");
});

test("only fresh owned input starts collection; overlong tokens remain literal", () => {
  const view = editor("old");
  view.type("Word");
  assert.equal(view.session.phase, "Ready");
  view.edit(7, 7, " paste ", 14);
  assert.equal(view.session.phase, "Ready");
  const fresh = editor("old ");
  fresh.type("a".repeat(64));
  assert.equal(fresh.session.phase, "Collecting");
  fresh.type("a");
  assert.equal(fresh.session.phase, "Literal");
  fresh.edit(68, 69, "", 68, sessionInput.of("backspace"));
  assert.equal(fresh.session.phase, "Literal");
  fresh.dispatch({ selection: { anchor: 0 } });
  assert.equal(fresh.session.phase, "Ready");
});

test("one session input effect cannot claim an unproved multi-character insertion", () => {
  const view = editor();
  view.edit(0, 0, "namaste", 7, sessionInput.of("letter"));
  assert.equal(view.state.doc.toString(), "namaste");
  assert.equal(view.session.phase, "Ready");
});

test("selection and policy pause invalidate the session without resurrecting the old token", () => {
  const view = editor();
  view.type("Ram");
  view.dispatch({ selection: EditorSelection.create([EditorSelection.cursor(0), EditorSelection.cursor(3)]) });
  assert.equal(view.session.reason, "selection");
  view.dispatch({ selection: { anchor: 3 } });
  assert.equal(view.session.phase, "Ready");
  view.dispatch({ effects: pauseSession.of("composition") });
  view.type("x");
  assert.equal(view.session.reason, "composition");
  view.dispatch({ effects: pauseSession.of(null) });
  view.type("y");
  assert.equal(view.session.phase, "Ready");
  assert.equal(view.state.doc.toString(), "Ramxy");
});

test("recovery maps through unrelated edits and delimiter deletion, then invalidates on movement or undo", () => {
  const view = editor("😀 ");
  view.type("Ram");
  function convert() {
    const stamp = view.stamp;
    view.edit(stamp.from, stamp.to, "राम ", stamp.from + 4, recordConversion.of({
      stamp,
      record: { raw: "Ram", converted: "राम", from: stamp.from, to: stamp.from + 3, cursor: stamp.from + 4 },
    }));
  }
  convert();
  assert.equal(view.session.phase, "Ready");
  view.dispatch({ changes: { from: 0, insert: "😀" } });
  assert.equal(view.session.recovery.from, 5);
  view.dispatch({
    changes: { from: 8, to: 9 },
    selection: { anchor: 8 },
    annotations: Transaction.userEvent.of("delete.backward"),
  });
  assert.equal(view.session.recovery.cursor, 8);
  view.dispatch({ selection: { anchor: 5 } });
  assert.equal(view.session.recovery, null);
  assert.equal(undo(view), true);
  assert.equal(redo(view), true);
  assert.equal(view.session.phase, "Ready");
  assert.equal(view.session.recovery, null);
});

test("a stale candidate or partial replacement cannot publish a recovery record", () => {
  const view = editor();
  view.type("Ram");
  const stamp = view.stamp;
  view.edit(0, 1, "र", 1, recordConversion.of({
    stamp,
    record: { raw: "Ram", converted: "र", from: 0, to: 1, cursor: 1 },
  }));
  assert.equal(view.session.recovery, null);
  view.edit(0, 3, "राम", 3, recordConversion.of({
    stamp,
    record: { raw: "Ram", converted: "राम", from: 0, to: 3, cursor: 3 },
  }));
  assert.equal(view.session.recovery, null);
});

test("recovery expires on blur, file switch and overlapping edits", () => {
  function convertedView(fileOf = () => null) {
    const view = editor("", fileOf);
    view.type("Ram");
    const stamp = view.stamp;
    view.edit(stamp.from, stamp.to, "राम ", stamp.from + 4, recordConversion.of({
      stamp,
      record: { raw: "Ram", converted: "राम", from: stamp.from, to: stamp.from + 3, cursor: stamp.from + 4 },
    }));
    assert.ok(view.session.recovery);
    return view;
  }

  const blurred = convertedView();
  blurred.dispatch({ effects: cancelSession.of(null) });
  assert.equal(blurred.session.recovery, null);

  let file = {};
  const switched = convertedView(() => file);
  file = {};
  switched.dispatch({});
  assert.equal(switched.session.recovery, null);

  const overlapped = convertedView();
  overlapped.dispatch({ changes: { from: 1, to: 2, insert: "्" }, selection: { anchor: 4 } });
  assert.equal(overlapped.session.recovery, null);
});
