import assert from "node:assert/strict";
import test from "node:test";
import { StreamLanguage } from "@codemirror/language";
import { EditorSelection, EditorState, Transaction } from "@codemirror/state";
import { history, redo, undo } from "@codemirror/commands";
import { showTooltip } from "../../editor/cm-view.ts";
import { InputOwnership } from "../../editor/input-handler.ts";
import { createManagedLocalEngine } from "../../engine/pack-runtime.ts";
import { createEmptyUserDictionary, normalizeUserDictionary } from "../../engine/user-dictionary.ts";
import { markdownContextField } from "../../editor/context.ts";
import {
  activeSessionToken,
  createSessionField,
} from "../../editor/session-field.ts";
import { PINNED_VIM_HOST_API_VERSION } from "../../editor/vim-mode.ts";

const proseLanguage = StreamLanguage.define({
  token(stream) {
    stream.skipToEnd();
    return null;
  },
});

function editor(doc = "", selection = { anchor: doc.length }, hostApiVersion = "", foreignTooltip = false, engine) {
  const mode = () => ({ enabled: true, language: "hi" });
  const field = createSessionField(mode, mode, () => null, engine);
  const otherTooltip = { pos: 0, create: () => ({ dom: undefined }) };
  let state = EditorState.create({
    doc,
    selection,
    extensions: [
      field,
      markdownContextField,
      proseLanguage,
      history(),
      EditorState.allowMultipleSelections.of(true),
      ...(foreignTooltip ? [showTooltip.of(otherTooltip)] : []),
    ],
  });
  const view = {
    get state() { return state; },
    composing: false,
    dom: { contains: () => true, addEventListener() {}, removeEventListener() {} },
    scrollDOM: { classList: { contains: () => false } },
    dispatch(spec) {
      state = spec instanceof Transaction ? spec.state : state.update(spec).state;
    },
  };
  const owner = new InputOwnership(view, field, false, engine, hostApiVersion);
  return {
    state: () => state,
    view,
    owner,
    field,
    type(text, userEvent = "input.type") {
      const from = state.selection.main.head;
      const ranges = state.selection.ranges;
      const transaction = state.update({
        changes: ranges.map((range) => ({ from: range.from, to: range.to, insert: text })),
        selection: EditorSelection.create(
          ranges.map((range) => EditorSelection.cursor(range.head + text.length)),
          state.selection.mainIndex,
        ),
        annotations: Transaction.userEvent.of(userEvent),
      });
      const handled = owner.handleInput(from, from, text, () => transaction);
      if (!handled) view.dispatch(transaction);
      owner.update({ transactions: [transaction] });
      return handled;
    },
    destroy() { owner.destroy(); },
  };
}

test("managed user overrides own typing and commits offline before a bundled pack is ready", () => {
  const engine = createManagedLocalEngine([]);
  engine.setUserDictionary(normalizeUserDictionary({
    ...createEmptyUserDictionary(),
    exactOverrides: [{ id: "offline-greeting", language: "hi", raw: "namaste", native: "नमस्ते" }],
  }));
  const view = editor("", { anchor: 0 }, "", false, engine);
  assert.equal(engine.status("hi").status, "unavailable");
  assert.equal(engine.userDataReady("hi"), true);

  for (const character of "namaste") assert.equal(view.type(character), true);
  assert.deepEqual(view.state().field(view.field).candidates.map((candidate) => [candidate.text, candidate.source]), [["नमस्ते", "override"]]);

  const cursor = view.state().selection.main.head;
  const boundary = view.state().update({
    changes: { from: cursor, insert: " " },
    selection: { anchor: cursor + 1 },
    annotations: Transaction.userEvent.of("input.type"),
  });
  assert.equal(view.owner.handleBoundaryInput(cursor, cursor, " ", () => boundary), true);
  assert.equal(view.state().doc.toString(), "नमस्ते ");
  assert.equal(undo(view.view), true);
  assert.equal(view.state().doc.toString(), "namaste");
  assert.equal(redo(view.view), true);
  assert.equal(view.state().doc.toString(), "नमस्ते ");

  view.destroy();
  engine.dispose();
});

test("typing during pack preparation remains exact Latin after the index becomes ready", () => {
  const tasks = [];
  const pack = {
    schemaVersion: 1, id: "hi-warmup", language: "hi", packVersion: "test-1",
    rankingPolicy: {
      id: "hi-rank", version: "1", scoreScale: "0..1",
      candidatePrecedence: ["exact-alias", "fuzzy-alias", "rules"],
      tieBreak: ["score-desc", "candidate-nfc-lexical"], aliasNormalization: "ascii-lowercase",
      priors: {
        source: { override: 0.99, "exact-alias": 0.94, "fuzzy-alias": 0.72, rules: 0.55 },
        commonnessBonus: 0.02, naturalnessBonus: 0.01, editDistancePenalty: 0.08,
        review: { reviewers: [{ reviewerId: "synthetic", decision: "approve", reviewedAt: "2026-12-08T00:00:00Z" }] },
      },
      autoCommit: { confidenceMetric: "top1-score", targetPrecision: 0.95, threshold: null, calibrationSetId: null, approval: null },
    },
    entries: Array.from({ length: 3 }, (_, index) => ({
      id: `entry-${index}`, native: `क${String.fromCharCode(0x0915 + index)}`, commonness: "common",
      aliases: [{ text: index === 0 ? "namaste" : `word${String.fromCharCode(97 + index)}`, normalizedKey: index === 0 ? "namaste" : `word${String.fromCharCode(97 + index)}`, naturalness: "natural" }],
    })),
    rules: [],
  };
  const engine = createManagedLocalEngine([pack], undefined, {
    schedule(callback) { tasks.push(callback); return callback; },
    cancel() {},
    itemsPerChunk: 1,
  });
  engine.setOwner({}, "hi");
  const view = editor("", { anchor: 0 }, "", false, engine);
  assert.equal(view.type("n"), false);
  assert.equal(view.state().doc.toString(), "n");
  assert.equal(activeSessionToken(view.state().field(view.field)), null);

  while (tasks.length) tasks.shift()();
  assert.equal(engine.status("hi").status, "ready");
  assert.equal(view.type("a"), false);
  assert.equal(view.state().doc.toString(), "na");
  assert.equal(activeSessionToken(view.state().field(view.field)), null);
  view.destroy();
  engine.dispose();
});

test("only exact single ASCII input.type insertions acquire a fresh token", () => {
  const view = editor();
  assert.equal(view.type("n"), true);
  assert.equal(view.type("a"), true);
  assert.equal(view.type("m"), true);
  assert.deepEqual(activeSessionToken(view.state().field(view.field)), { from: 0, to: 3, raw: "nam" });

  const multi = editor();
  assert.equal(multi.type("namaste"), false);
  assert.equal(multi.state().doc.toString(), "namaste");
  assert.equal(activeSessionToken(multi.state().field(multi.field)), null);

  const paste = editor();
  assert.equal(paste.type("n", "input.paste"), false);
  assert.equal(paste.state().doc.toString(), "n");
  assert.equal(activeSessionToken(paste.state().field(paste.field)), null);

  const dropped = editor();
  assert.equal(dropped.type("n", "input.drop"), false);
  assert.equal(dropped.state().doc.toString(), "n");
  assert.equal(activeSessionToken(dropped.state().field(dropped.field)), null);

  const programmatic = editor();
  programmatic.view.dispatch({ changes: { from: 0, insert: "namaste" }, selection: { anchor: 7 } });
  assert.equal(programmatic.state().doc.toString(), "namaste");
  assert.equal(activeSessionToken(programmatic.state().field(programmatic.field)), null);
});

test("stale raw ranges, old-word edits, and multicursor input stay exact and unowned", () => {
  const stale = editor();
  stale.type("n");
  stale.view.dispatch({ changes: { from: 0, to: 1, insert: "x" }, selection: { anchor: 1 } });
  assert.equal(stale.state().doc.toString(), "x");
  assert.equal(activeSessionToken(stale.state().field(stale.field)), null);

  const oldWord = editor("namaste", { anchor: 3 });
  assert.equal(oldWord.type("a"), false);
  assert.equal(oldWord.state().doc.toString(), "namaaste");
  assert.equal(activeSessionToken(oldWord.state().field(oldWord.field)), null);

  const protectedText = editor("`code`", { anchor: 3 });
  assert.equal(protectedText.type("x"), false);
  assert.equal(protectedText.state().doc.toString(), "`coxde`");
  assert.equal(activeSessionToken(protectedText.state().field(protectedText.field)), null);

  const multiple = editor(" ");
  multiple.view.dispatch({
    selection: EditorSelection.create([EditorSelection.cursor(0), EditorSelection.cursor(1)]),
  });
  assert.equal(multiple.type("n"), false);
  assert.equal(multiple.state().doc.toString(), "n n");
  assert.equal(multiple.state().field(multiple.field).phase, "Paused");
  assert.equal(multiple.state().field(multiple.field).reason, "selection");
});

test("history replay preserves document text and never reclaims the replayed input", () => {
  const view = editor();
  assert.equal(view.type("n"), true);
  assert.equal(undo(view.view), true);
  assert.equal(view.state().doc.toString(), "");
  assert.equal(activeSessionToken(view.state().field(view.field)), null);
  assert.equal(redo(view.view), true);
  assert.equal(view.state().doc.toString(), "n");
  assert.equal(activeSessionToken(view.state().field(view.field)), null);
});

test("composition text remains exact through settlement, then fresh typed input resumes", async () => {
  const view = editor();
  view.owner.startComposition();
  assert.equal(view.state().field(view.field).reason, "composition");
  view.owner.endComposition();
  assert.equal(view.type("नम ", "input.type.compose"), false);
  assert.equal(view.state().doc.toString(), "नम ");
  assert.equal(activeSessionToken(view.state().field(view.field)), null);
  await Promise.resolve();
  assert.equal(view.state().field(view.field).phase, "Ready");

  assert.equal(view.type("r"), true);
  assert.equal(view.state().doc.toString(), "नम r");
  assert.deepEqual(activeSessionToken(view.state().field(view.field)), { from: 3, to: 4, raw: "r" });
});

test("a composition transaction before compositionend does not settle ownership by itself", async () => {
  const view = editor();
  view.owner.startComposition();
  assert.equal(view.type("नम ", "input.type.compose"), false);
  assert.equal(view.state().doc.toString(), "नम ");
  view.owner.endComposition();
  await Promise.resolve();
  assert.equal(view.state().field(view.field).reason, "composition");

  view.owner.recordFreshKey({
    isComposing: false,
    repeat: false,
    isTrusted: true,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    key: "r",
    target: null,
  });
  assert.equal(view.type("r"), true);
  assert.equal(view.state().doc.toString(), "नम r");
});

test("Vim modes guard typed input, boundaries, candidate keys and first Escape", () => {
  const current = editor("", { anchor: 0 }, PINNED_VIM_HOST_API_VERSION);
  current.view.cm = {
    state: { vim: { mode: "insert", insertMode: true, visualMode: false, insertModeReturn: false }, overwrite: false },
    on() {},
    off() {},
  };
  for (const character of "namaste") assert.equal(current.type(character), true);

  current.view.cm.state.vim = { mode: "normal", insertMode: false, visualMode: false, insertModeReturn: false };
  const unmodifiedEscape = {
    key: "Escape", isComposing: false, keyCode: 27,
    altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
  };
  assert.equal(current.owner.handleEscape(unmodifiedEscape), false, "Normal-mode Escape stays with Vim");
  assert.equal(current.owner.handleEnter({ key: "Enter" }), false, "Normal-mode Enter stays with Vim");
  assert.equal(current.owner.handleTab(), false, "Normal-mode Tab stays with Vim");
  assert.equal(current.owner.handleBackspace(), false, "Normal-mode deletion stays with Vim");

  current.view.cm.state.vim = { mode: "insert", insertMode: true, visualMode: false, insertModeReturn: false };
  assert.equal(current.owner.handleEscape(unmodifiedEscape), true, "Insert-mode Escape dismisses the candidate state");
  assert.equal(current.state().doc.toString(), "namaste");
  assert.equal(current.state().field(current.field).phase, "Literal");
  assert.equal(unmodifiedEscape.defaultPrevented, undefined, "the event is not cancelled, so Vim sees the same Escape");
});

test("unknown or unpinned Vim state fails closed while an absent Vim adapter remains ordinary input", () => {
  const unknown = editor("", { anchor: 0 }, PINNED_VIM_HOST_API_VERSION);
  unknown.view.scrollDOM.classList.contains = (name) => name === "cm-vimMode";
  assert.equal(unknown.type("n"), false);
  assert.equal(unknown.state().doc.toString(), "n");
  assert.equal(unknown.state().field(unknown.field).phase, "Ready");

  const unpinned = editor("", { anchor: 0 }, "1.15.1");
  unpinned.view.cm = {
    state: { vim: { mode: "insert", insertMode: true, visualMode: false, insertModeReturn: false }, overwrite: false },
    on() {},
    off() {},
  };
  assert.equal(unpinned.type("n"), false);
  assert.equal(unpinned.state().doc.toString(), "n");

  const plain = editor();
  assert.equal(plain.type("n"), true);
});

test("an active host suggestion tooltip keeps Enter and Escape", () => {
  const current = editor("", { anchor: 0 }, "", true);
  for (const character of "namaste") assert.equal(current.type(character), true);
  const plainEvent = {
    key: "Enter", isComposing: false, keyCode: 13,
    altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
  };
  assert.equal(current.owner.handleEnter(plainEvent), false);
  assert.equal(current.state().doc.toString(), "namaste");
  assert.equal(current.state().field(current.field).phase, "Collecting");
  assert.equal(current.owner.handleEscape({ ...plainEvent, key: "Escape", keyCode: 27 }), false);
  assert.equal(current.state().field(current.field).phase, "Collecting");
});

test("an untagged post-composition edit resumes only with a matching distinct key", () => {
  const view = editor();
  view.owner.startComposition();
  view.owner.endComposition();
  view.owner.recordFreshKey({
    isComposing: false,
    repeat: false,
    isTrusted: true,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    key: "s",
    target: null,
  });
  assert.equal(view.type("s"), true);
  assert.equal(view.state().doc.toString(), "s");
  assert.deepEqual(activeSessionToken(view.state().field(view.field)), { from: 0, to: 1, raw: "s" });

  const mismatch = editor();
  mismatch.owner.startComposition();
  mismatch.owner.endComposition();
  mismatch.owner.recordFreshKey({
    isComposing: false,
    repeat: false,
    isTrusted: true,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    key: "x",
    target: null,
  });
  assert.equal(mismatch.type("s"), false);
  assert.equal(mismatch.state().doc.toString(), "s");
  assert.equal(mismatch.state().field(mismatch.field).reason, "composition");
});
