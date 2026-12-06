import assert from "node:assert/strict";
import test from "node:test";
import { history, redo, undo } from "@codemirror/commands";
import { EditorState, Transaction } from "@codemirror/state";

test("normal CM6 text input remains editable and undoable with host history", () => {
  let state = EditorState.create({
    doc: "Synthetic note",
    extensions: [history()],
  });
  const dispatch = (transaction) => {
    state = transaction.state;
  };

  const input = state.update({
    changes: { from: state.doc.length, insert: "!" },
    annotations: Transaction.userEvent.of("input.type"),
  });
  dispatch(input);
  assert.equal(state.doc.toString(), "Synthetic note!");

  assert.equal(undo({ state, dispatch }), true);
  assert.equal(state.doc.toString(), "Synthetic note");

  assert.equal(redo({ state, dispatch }), true);
  assert.equal(state.doc.toString(), "Synthetic note!");
});
