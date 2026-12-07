import assert from "node:assert/strict";
import test from "node:test";
import { StreamLanguage } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { classifyMarkdownContext, markdownContextField } from "../../editor/context.ts";

const language = StreamLanguage.define({
  token(stream) {
    stream.skipToEnd();
    return null;
  },
});
const protectedBy = (zone) => ({ kind: "protected", zone });
const prose = { kind: "prose" };
const pause = { kind: "pause", reason: "uncertain-markdown" };

function classifyEnd(state, length = 7) {
  const to = state.doc.length;
  return classifyMarkdownContext(state, { from: to - length, to, boundary: " " });
}

test("an unavailable syntax tree, multiline range, or over-budget line pauses safely", () => {
  const doc = "namaste";
  const unavailable = EditorState.create({ doc, extensions: [markdownContextField] });
  assert.deepEqual(classifyEnd(unavailable), pause);

  const overBudget = EditorState.create({
    doc: "a".repeat(1025) + "\nnamaste",
    extensions: [markdownContextField, language],
  });
  assert.deepEqual(classifyEnd(overBudget), pause);
  assert.deepEqual(classifyMarkdownContext(overBudget, { from: 0, to: overBudget.doc.length }), pause);
});

test("bounded backfill preserves open blocks and invalidates edited checkpoints", () => {
  const prefix = "x".repeat(128) + "\n";
  let state = EditorState.create({
    doc: "~~~~\n" + prefix.repeat(12) + "namaste",
    extensions: [markdownContextField, language],
  });
  assert.deepEqual(classifyEnd(state), pause);
  assert.deepEqual(classifyEnd(state), protectedBy("code"));
  const previous = state;
  state = state.update({ changes: { from: 0, to: 4, insert: "text" } }).state;
  assert.deepEqual(classifyEnd(state), pause);
  assert.deepEqual(classifyEnd(state), prose);
  // Reading an older immutable state cannot reuse the newer document's checkpoints.
  assert.deepEqual(classifyEnd(previous), pause);
  assert.deepEqual(classifyEnd(previous), protectedBy("code"));
});

test("warm cache supports a 10,000-edit replay across a long protected block without stringifying the document", () => {
  const doc = "<!--\n" + ("x".repeat(79) + "\n").repeat(20) + "--> namaste";
  let state = EditorState.create({ doc, extensions: [markdownContextField, language] });
  const prototype = Object.getPrototypeOf(state.doc);
  const stringify = prototype.toString;
  prototype.toString = () => assert.fail("Whole document stringification");
  try {
    assert.deepEqual(classifyEnd(state), pause);
    assert.deepEqual(classifyEnd(state), prose);
    for (let i = 0; i < 10000; i++) {
      const from = state.doc.length - 1;
      state = state.update({ changes: { from, to: from + 1, insert: i % 2 ? "e" : "a" } }).state;
      assert.deepEqual(classifyEnd(state), prose);
    }
  } finally {
    prototype.toString = stringify;
  }
});
