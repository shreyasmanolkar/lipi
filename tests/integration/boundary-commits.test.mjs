import assert from "node:assert/strict";
import test from "node:test";
import { StreamLanguage } from "@codemirror/language";
import { EditorState, StateEffect, Transaction } from "@codemirror/state";
import { deleteCharBackward, history, isolateHistory, redo, undo } from "@codemirror/commands";
import { markdownContextField } from "../../editor/context.ts";
import { InputOwnership } from "../../editor/input-handler.ts";
import { buildCommitTransaction, pluginOrigin, revertLastConversion } from "../../editor/commit-builder.ts";
import { editorSettingsExtension } from "../../editor/editor-settings.ts";
import {
  cancelSession,
  createSessionField,
  keepLiteral,
  keepNextLiteral,
  selectCandidate,
  sessionStamp,
} from "../../editor/session-field.ts";
import { createDefaultSettings } from "../../settings.ts";
import { createLocalEngine } from "../../engine/local-engine.ts";
import { createEmptyUserDictionary, normalizeUserDictionary } from "../../engine/user-dictionary.ts";

const proseLanguage = StreamLanguage.define({ token(stream) { stream.skipToEnd(); return null; } });
const candidates = [
  { id: "low", text: "नमस्ते", source: "lexicon", score: 0.61 },
  { id: "second", text: "नमस्कार", source: "lexicon", score: 0.58 },
];

function controlledEngine({ confident = ["namaste", "example", "https", "foo", "k'ya", "foo-bar"], aliases = ["k'ya", "foo-bar"] } = {}) {
  return {
    suggest({ raw }) { return raw === "namaste" || raw === "example" || raw === "https" || raw === "foo" || raw === "k'ya" || raw === "foo-bar" ? candidates : []; },
    suggestDetailed({ raw }) { return { candidates: this.suggest({ raw }), literalFallback: { kind: "latin", text: raw }, expansions: 0, ruleCandidates: 0, budgetExhausted: false }; },
    assessConfidence(_language, values) {
      const top = values[0];
      const enabled = top && confident.some((raw) => raw === this.currentRaw);
      return { topCandidateId: top?.id ?? null, score: top?.score ?? null, threshold: 0.8, calibrated: true, canAutoCommit: Boolean(enabled) };
    },
    canAutoCommit(request, candidate) { return confident.includes(request.raw) && candidate.id === "low"; },
    canContinueToken(_language, raw) {
      const key = raw.toLowerCase();
      return !/['-]/.test(key) || aliases.some((alias) => alias.startsWith(key));
    },
    literalFallback(text) { return { kind: "latin", text }; },
    // The session reducer asks confidence after suggest. Keep this deterministic per lookup.
    get currentRaw() { return this._raw; },
    set currentRaw(value) { this._raw = value; },
  };
}

function makeEngine(options = {}) {
  const engine = controlledEngine(options);
  const suggest = engine.suggest.bind(engine);
  engine.suggest = (request) => {
    engine.currentRaw = request.raw;
    return suggest(request);
  };
  return engine;
}

function editor({ doc = "", candidatePopup = true, smartBackspace = true, engine = makeEngine() } = {}) {
  const mode = () => ({ enabled: true, language: "hi" });
  const field = createSessionField(mode, mode, () => null, engine);
  const settings = { ...createDefaultSettings(), candidatePopup, smartBackspace };
  let state = EditorState.create({
    doc,
    selection: { anchor: doc.length },
    extensions: [
      field,
      markdownContextField,
      proseLanguage,
      editorSettingsExtension(() => settings),
      history(),
      EditorState.allowMultipleSelections.of(true),
    ],
  });
  const view = {
    get state() { return state; },
    composing: false,
    dom: { contains: () => true, addEventListener() {}, removeEventListener() {} },
    dispatch(spec) { state = spec instanceof Transaction ? spec.state : state.update(spec).state; },
  };
  const owner = new InputOwnership(view, field, false, engine);
  function type(text, userEvent = "input.type") {
    const from = state.selection.main.head;
    const transaction = state.update({
      changes: { from, insert: text },
      selection: { anchor: from + text.length },
      annotations: Transaction.userEvent.of(userEvent),
    });
    const handled = owner.handleInput(from, from, text, () => transaction) ||
      owner.handleBoundaryInput(from, from, text, () => transaction);
    if (!handled) view.dispatch(transaction);
    return handled;
  }
  return {
    state: () => state,
    view,
    owner,
    field,
    type,
    backspace() {
      const handled = owner.handleBackspace();
      if (!handled) deleteCharBackward(view);
      return handled;
    },
    typeText(text) { for (const character of text) type(character); },
    stamp() { return sessionStamp(state.field(field)); },
    session() { return state.field(field); },
    destroy() { owner.destroy(); },
  };
}

test("synchronous candidates feed the session and Space commits with one delimiter and isolated history", () => {
  const view = editor();
  view.typeText("namaste");
  assert.equal(view.session().phase, "Collecting");
  assert.deepEqual(view.session().candidates.map((candidate) => candidate.text), ["नमस्ते", "नमस्कार"]);
  assert.equal(view.session().autoCommitCandidateId, "low");

  assert.equal(view.type(" "), true);
  assert.equal(view.state().doc.toString(), "नमस्ते ");
  assert.equal(view.state().selection.main.head, 7);
  assert.equal(undo(view.view), true);
  assert.equal(view.state().doc.toString(), "namaste");
  assert.equal(redo(view.view), true);
  assert.equal(view.state().doc.toString(), "नमस्ते ");
});

test("the shared builder validates context and maps host selection, effects, origin and delimiter", () => {
  const view = editor();
  view.typeText("namaste");
  const state = view.state();
  const cursor = state.selection.main.head;
  const mappedPosition = StateEffect.define({ map(position, changes) { return changes.mapPos(position, 1); } });
  const base = state.update({
    changes: { from: cursor, insert: " " },
    selection: { anchor: cursor + 1 },
    effects: mappedPosition.of(cursor + 1),
    annotations: Transaction.userEvent.of("input.type"),
  });
  const transaction = buildCommitTransaction(view.view, view.field, { intent: "automatic", base, boundary: " " });
  assert.ok(transaction);
  assert.equal(transaction.newDoc.toString(), "नमस्ते ");
  assert.equal(transaction.newSelection.main.head, 7);
  assert.equal(transaction.annotation(Transaction.userEvent), "input.type");
  assert.equal(transaction.annotation(pluginOrigin), "commit");
  assert.equal(transaction.annotation(isolateHistory), "full");
  assert.equal(transaction.effects.find((effect) => effect.is(mappedPosition)).value, 7);

  const url = editor({ engine: makeEngine({ confident: ["https"] }) });
  url.typeText("https");
  const urlState = url.state();
  const urlCursor = urlState.selection.main.head;
  const colon = urlState.update({
    changes: { from: urlCursor, insert: ":" },
    selection: { anchor: urlCursor + 1 },
    annotations: Transaction.userEvent.of("input.type"),
  });
  assert.equal(buildCommitTransaction(url.view, url.field, { intent: "automatic", base: colon, boundary: ":" }), null);
});

test("automatic confidence abstains while an explicit candidate commits independently", () => {
  const uncertain = editor({ engine: makeEngine({ confident: [] }) });
  uncertain.typeText("namaste");
  assert.equal(uncertain.session().autoCommitCandidateId, null);
  assert.equal(uncertain.type(" "), false);
  assert.equal(uncertain.state().doc.toString(), "namaste ");

  const chosen = editor({ engine: makeEngine({ confident: [] }) });
  chosen.typeText("namaste");
  chosen.view.dispatch({ effects: selectCandidate.of({ stamp: chosen.stamp(), id: "second" }) });
  assert.equal(chosen.type("!"), true);
  assert.equal(chosen.state().doc.toString(), "नमस्कार!");
  assert.equal(undo(chosen.view), true);
  assert.equal(chosen.state().doc.toString(), "namaste");
  assert.equal(redo(chosen.view), true);
  assert.equal(chosen.state().doc.toString(), "नमस्कार!");
});

test("ordinary, Unicode and smart punctuation are preserved exactly", () => {
  for (const punctuation of [",", "!", "।", "॥", "。", "？", "…", "—", "”"]) {
    const view = editor();
    view.typeText("namaste");
    assert.equal(view.type(punctuation), true, punctuation);
    assert.equal(view.state().doc.toString(), `नमस्ते${punctuation}`, punctuation);
    assert.equal(view.state().selection.main.head, `नमस्ते${punctuation}`.length, punctuation);
  }
});

test("apostrophe and hyphen stay boundaries unless a reviewed pack alias declares the prefix", () => {
  const boundary = editor({ engine: makeEngine({ aliases: [] }) });
  boundary.typeText("foo");
  assert.equal(boundary.type("-"), true);
  assert.equal(boundary.state().doc.toString(), "नमस्ते-");

  const declared = editor();
  declared.typeText("k");
  assert.equal(declared.type("'"), true);
  assert.equal(declared.session().token.raw, "k'");
  assert.equal(declared.type("y"), true);
  assert.equal(declared.type("a"), true);
  assert.equal(declared.session().token.raw, "k'ya");
  assert.equal(declared.type(" "), true);
  assert.equal(declared.state().doc.toString(), "नमस्ते ");

  const declaredHyphen = editor();
  declaredHyphen.typeText("foo");
  assert.equal(declaredHyphen.type("-"), true);
  assert.equal(declaredHyphen.type("b"), true);
  assert.equal(declaredHyphen.type("a"), true);
  assert.equal(declaredHyphen.type("r"), true);
  assert.equal(declaredHyphen.type(" "), true);
  assert.equal(declaredHyphen.state().doc.toString(), "नमस्ते ");
});

test("digits remain literal and do not become candidate selection or disappear", () => {
  const view = editor();
  view.typeText("namaste");
  assert.equal(view.type("2"), false);
  assert.equal(view.state().doc.toString(), "namaste2");
  assert.notEqual(view.state().doc.toString(), "नमस्ते2");
  assert.equal(view.session().phase, "Ready");
});

test("Enter commits before the host newline and leaves the host event and undo order intact", () => {
  const view = editor();
  view.typeText("namaste");
  assert.equal(view.owner.handleEnter(), true);
  assert.equal(view.state().doc.toString(), "नमस्ते");
  const cursor = view.state().selection.main.head;
  view.view.dispatch({
    changes: { from: cursor, insert: "\n" },
    selection: { anchor: cursor + 1 },
    annotations: Transaction.userEvent.of("input.type"),
  });
  assert.equal(view.state().doc.toString(), "नमस्ते\n");
  assert.equal(undo(view.view), true);
  assert.equal(view.state().doc.toString(), "नमस्ते");
  assert.equal(undo(view.view), true);
  assert.equal(view.state().doc.toString(), "namaste");
  assert.equal(redo(view.view), true);
  assert.equal(view.state().doc.toString(), "नमस्ते");
  assert.equal(redo(view.view), true);
  assert.equal(view.state().doc.toString(), "नमस्ते\n");

  const abstained = editor({ engine: makeEngine({ confident: [] }) });
  abstained.typeText("namaste");
  assert.equal(abstained.owner.handleEnter(), false);
  assert.equal(abstained.state().doc.toString(), "namaste");
  const rawCursor = abstained.state().selection.main.head;
  abstained.view.dispatch({ changes: { from: rawCursor, insert: "\n" }, selection: { anchor: rawCursor + 1 } });
  assert.equal(abstained.state().doc.toString(), "namaste\n");
});

test("visible Tab commits only an explicit row; hidden Tab commits confident text and delegates", () => {
  const visible = editor();
  visible.typeText("namaste");
  visible.view.dispatch({ effects: selectCandidate.of({ stamp: visible.stamp(), id: "second" }) });
  assert.equal(visible.owner.handleTab(), true);
  assert.equal(visible.state().doc.toString(), "नमस्कार");

  const hidden = editor({ candidatePopup: false });
  hidden.typeText("namaste");
  assert.equal(hidden.owner.handleTab(), false);
  assert.equal(hidden.state().doc.toString(), "नमस्ते");
  const cursor = hidden.state().selection.main.head;
  hidden.view.dispatch({ changes: { from: cursor, insert: "\t" }, selection: { anchor: cursor + 1 } });
  assert.equal(hidden.state().doc.toString(), "नमस्ते\t");

  const hiddenUncertain = editor({ candidatePopup: false, engine: makeEngine({ confident: [] }) });
  hiddenUncertain.typeText("namaste");
  assert.equal(hiddenUncertain.owner.handleTab(), false);
  assert.equal(hiddenUncertain.state().doc.toString(), "namaste");
  const rawCursor = hiddenUncertain.state().selection.main.head;
  hiddenUncertain.view.dispatch({ changes: { from: rawCursor, insert: "\t" }, selection: { anchor: rawCursor + 1 } });
  assert.equal(hiddenUncertain.state().doc.toString(), "namaste\t");
});

test("Keep-English preserves the current token and Literal-next applies to the next token", () => {
  const current = editor();
  current.typeText("namaste");
  current.view.dispatch({ effects: keepLiteral.of(current.stamp()) });
  assert.equal(current.session().phase, "Literal");
  assert.equal(current.type(" "), false);
  assert.equal(current.state().doc.toString(), "namaste ");

  const escape = editor();
  escape.typeText("namaste");
  assert.equal(escape.owner.handleEscape(), true);
  assert.equal(escape.state().doc.toString(), "namaste");
  assert.equal(escape.session().phase, "Literal");
  assert.equal(escape.type(" "), false);
  assert.equal(escape.state().doc.toString(), "namaste ");

  const next = editor();
  next.view.dispatch({ effects: keepNextLiteral.of(null) });
  next.typeText("namaste");
  assert.equal(next.session().phase, "Literal");
  assert.equal(next.type(" "), false);
  assert.equal(next.state().doc.toString(), "namaste ");

  const pending = editor();
  pending.typeText("namaste");
  pending.type(".");
  pending.view.dispatch({ effects: keepNextLiteral.of(null) });
  assert.equal(pending.session().literalNext, true);
});

test("exact overrides commit as one undoable conversion while literal and protected words stay Latin", () => {
  const dictionary = normalizeUserDictionary({
    ...createEmptyUserDictionary(),
    exactOverrides: [
      { id: "greeting", language: "hi", raw: "namaste", native: "नमस्ते" },
      { id: "name", language: "hi", raw: "ram", native: "राम" },
    ],
    aliases: [{ id: "greeting-alias", language: "hi", alias: "namaskar", native: "नमस्कार" }],
    literalWords: [{ id: "keep-api", language: "hi", raw: "api" }],
  });
  const engine = createLocalEngine([], dictionary);

  const converted = editor({ engine });
  converted.typeText("namaste");
  assert.equal(converted.session().candidates[0].source, "override");
  assert.equal(converted.type(" "), true);
  assert.equal(converted.state().doc.toString(), "नमस्ते ");
  assert.equal(undo(converted.view), true);
  assert.equal(converted.state().doc.toString(), "namaste");
  assert.equal(redo(converted.view), true);
  assert.equal(converted.state().doc.toString(), "नमस्ते ");

  const literal = editor({ engine });
  literal.typeText("api");
  assert.deepEqual(literal.session().candidates, []);
  assert.equal(literal.type(" "), false);
  assert.equal(literal.state().doc.toString(), "api ");

  const protectedCode = editor({ doc: "`", engine });
  protectedCode.typeText("ram");
  assert.equal(protectedCode.type(" "), false);
  assert.equal(protectedCode.state().doc.toString(), "`ram ");
  assert.equal(protectedCode.session().phase, "Ready");
});

test("Backspace edits a collected Latin token through the host grapheme command and refreshes candidates", () => {
  const view = editor();
  view.typeText("namaste");
  assert.equal(view.backspace(), true);
  assert.equal(view.state().doc.toString(), "namast");
  assert.equal(view.session().phase, "Collecting");
  assert.equal(view.session().token.raw, "namast");
  assert.deepEqual(view.session().candidates, []);
  assert.equal(view.state().selection.main.head, 6);

  assert.equal(view.type("e"), true);
  assert.equal(view.session().token.raw, "namaste");
  assert.deepEqual(view.session().candidates.map((candidate) => candidate.text), ["नमस्ते", "नमस्कार"]);
});

test("smart Backspace recovers exact Latin text as Literal with one undoable transaction", () => {
  const view = editor();
  view.typeText("namaste");
  assert.equal(view.type(" "), true);
  assert.deepEqual(view.session().recovery, {
    raw: "namaste", converted: "नमस्ते", from: 0, to: 6, cursor: 7,
  });

  assert.equal(view.backspace(), false);
  assert.equal(view.state().doc.toString(), "नमस्ते");
  assert.deepEqual(view.session().recovery, {
    raw: "namaste", converted: "नमस्ते", from: 0, to: 6, cursor: 6,
  });
  assert.equal(view.backspace(), true);
  assert.equal(view.state().doc.toString(), "namaste");
  assert.equal(view.state().selection.main.head, 7);
  assert.equal(view.session().phase, "Literal");
  assert.equal(view.session().token.raw, "namaste");

  assert.equal(undo(view.view), true);
  assert.equal(view.state().doc.toString(), "नमस्ते");
  assert.equal(view.session().recovery, null);
  assert.equal(undo(view.view), true);
  assert.equal(view.state().doc.toString(), "नमस्ते ");
  assert.equal(undo(view.view), true);
  assert.equal(view.state().doc.toString(), "namaste");
  assert.equal(redo(view.view), true);
  assert.equal(view.state().doc.toString(), "नमस्ते ");
  assert.equal(redo(view.view), true);
  assert.equal(view.state().doc.toString(), "नमस्ते");
  assert.equal(redo(view.view), true);
  assert.equal(view.state().doc.toString(), "namaste");
});

test("explicit Revert preserves the delimiter and keeps the restored spelling literal", () => {
  const view = editor();
  view.typeText("namaste");
  view.type(" ");
  assert.equal(revertLastConversion(view.view, view.field), true);
  assert.equal(view.state().doc.toString(), "namaste ");
  assert.equal(view.state().selection.main.head, 7);
  assert.equal(view.session().phase, "Literal");
  assert.equal(view.type(" "), false);
  assert.equal(view.state().doc.toString(), "namaste  ");
  assert.equal(undo(view.view), true);
  assert.equal(view.state().doc.toString(), "namaste ");
  assert.equal(undo(view.view), true);
  assert.equal(view.state().doc.toString(), "नमस्ते ");
  assert.equal(redo(view.view), true);
  assert.equal(view.state().doc.toString(), "namaste ");
  assert.equal(view.session().recovery, null);
});

test("Enter recovery, stale recovery and disabled smart Backspace preserve the host undo and deletion paths", () => {
  const entered = editor();
  entered.typeText("namaste");
  assert.equal(entered.owner.handleEnter(), true);
  assert.equal(entered.backspace(), true);
  assert.equal(entered.state().doc.toString(), "namaste");
  assert.equal(entered.session().phase, "Literal");
  assert.equal(undo(entered.view), true);
  assert.equal(entered.state().doc.toString(), "नमस्ते");
  assert.equal(redo(entered.view), true);
  assert.equal(entered.state().doc.toString(), "namaste");

  const moved = editor();
  moved.typeText("namaste");
  moved.type(" ");
  moved.view.dispatch({ selection: { anchor: 0 } });
  assert.equal(moved.session().recovery, null);
  assert.equal(moved.owner.handleBackspace(), false);
  moved.view.dispatch({ selection: { anchor: moved.state().doc.length } });
  const beforeMovedHostDelete = moved.state().doc.toString();
  assert.equal(moved.owner.handleBackspace(), false);
  assert.equal(deleteCharBackward(moved.view), true);
  assert.notEqual(moved.state().doc.toString(), beforeMovedHostDelete);

  const disabled = editor({ smartBackspace: false });
  disabled.typeText("namaste");
  disabled.type(" ");
  assert.equal(disabled.backspace(), false);
  assert.equal(disabled.state().doc.toString(), "नमस्ते");
  assert.equal(disabled.owner.handleBackspace(), false);
  const beforeDisabledHostDelete = disabled.state().doc.toString();
  assert.equal(deleteCharBackward(disabled.view), true);
  assert.notEqual(disabled.state().doc.toString(), beforeDisabledHostDelete);

  const grapheme = editor({ doc: "😀" });
  assert.equal(grapheme.owner.handleBackspace(), false);
  assert.equal(deleteCharBackward(grapheme.view), true);
  assert.equal(grapheme.state().doc.toString(), "");
});

test("each later conversion replaces the editor's single recovery record", () => {
  const view = editor();
  view.typeText("namaste");
  view.type(" ");
  assert.equal(view.session().recovery.raw, "namaste");
  view.typeText("namaste");
  view.type(" ");
  assert.deepEqual(view.session().recovery, {
    raw: "namaste", converted: "नमस्ते", from: 7, to: 13, cursor: 14,
  });
});

test("provisional period resolves only on a boundary, explicit choice, movement, blur or following letter", () => {
  const backspaced = editor();
  backspaced.typeText("namaste");
  backspaced.type(".");
  assert.equal(backspaced.backspace(), true);
  assert.equal(backspaced.state().doc.toString(), "namaste");
  assert.equal(backspaced.session().phase, "Collecting");
  assert.equal(backspaced.session().token.raw, "namaste");

  const explicit = editor({ engine: makeEngine({ confident: [] }) });
  explicit.typeText("namaste");
  assert.equal(explicit.type("."), true);
  assert.equal(explicit.state().doc.toString(), "namaste.");
  assert.equal(explicit.session().phase, "ProvisionalPeriod");
  explicit.view.dispatch({ effects: selectCandidate.of({ stamp: explicit.stamp(), id: "second" }) });
  assert.equal(explicit.owner.handleTab(), true);
  assert.equal(explicit.state().doc.toString(), "नमस्कार.");
  assert.equal(explicit.state().selection.main.head, "नमस्कार.".length);
  assert.equal(undo(explicit.view), true);
  assert.equal(explicit.state().doc.toString(), "namaste.");
  assert.equal(redo(explicit.view), true);
  assert.equal(explicit.state().doc.toString(), "नमस्कार.");

  const boundary = editor();
  boundary.typeText("namaste");
  boundary.type(".");
  assert.equal(boundary.type(" "), true);
  assert.equal(boundary.state().doc.toString(), "नमस्ते. ");

  const moved = editor();
  moved.typeText("namaste");
  moved.type(".");
  moved.view.dispatch({ selection: { anchor: 0 } });
  assert.equal(moved.state().doc.toString(), "namaste.");
  assert.equal(moved.session().phase, "Ready");

  const blurred = editor();
  blurred.typeText("namaste");
  blurred.type(".");
  blurred.view.dispatch({ effects: cancelSession.of(null) });
  assert.equal(blurred.state().doc.toString(), "namaste.");

  const letter = editor({ engine: makeEngine({ confident: ["example"] }) });
  letter.typeText("example");
  letter.type(".");
  letter.type("c");
  letter.typeText("om");
  assert.equal(letter.state().doc.toString(), "example.com");
  assert.equal(letter.session().phase, "Ready");
});

test("domains, email, URL schemes, paths and version fragments fail open unchanged", () => {
  for (const text of ["example.com", "a@b.com", "https://example.com", "C:\\temp\\file", "version2.4"]) {
    const view = editor({ engine: makeEngine({ confident: ["example", "a", "https", "C", "version"] }) });
    view.typeText(text);
    assert.equal(view.state().doc.toString(), text, text);
  }
});

test("syntax delimiters cancel without being consumed by a candidate commit", () => {
  for (const delimiter of ["`", "[", "{", "$", "<", "#", "\\", "]", "}", ">", "*", "_", "~", "|", "/", "@", "="]) {
    const view = editor();
    view.typeText("namaste");
    assert.equal(view.type(delimiter), false, delimiter);
    assert.equal(view.state().doc.toString(), `namaste${delimiter}`, delimiter);
    assert.equal(view.session().phase, "Ready", delimiter);
  }
});
