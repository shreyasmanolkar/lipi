import assert from "node:assert/strict";
import test from "node:test";
import { StreamLanguage } from "@codemirror/language";
import { EditorState, Transaction } from "@codemirror/state";
import { showTooltip } from "../../editor/cm-view.ts";
import { candidateTooltipExtension, chooseCandidateRow, hasForeignTooltipOwner, moveCandidateSelection, requestCandidatePopup, selectCandidateNumber } from "../../editor/candidate-tooltip.ts";
import { markdownContextField } from "../../editor/context.ts";
import { editorSettingsExtension } from "../../editor/editor-settings.ts";
import { createSessionField, sessionInput } from "../../editor/session-field.ts";
import { createDefaultSettings } from "../../settings.ts";

const proseLanguage = StreamLanguage.define({ token(stream) { stream.skipToEnd(); return null; } });
const candidates = [
  { id: "safe-first", text: "नमस्ते", source: "lexicon", score: 0.9 },
  { id: "safe-second", text: "<img src=x onerror=alert(1)>", source: "lexicon", score: 0.8 },
];

function makeEngine() {
  return {
    suggest() { return candidates; },
    assessConfidence(_language, values) {
      return { topCandidateId: values[0]?.id ?? null, score: values[0]?.score ?? null, threshold: 1, calibrated: true, canAutoCommit: false };
    },
    canContinueToken() { return true; },
  };
}

function editor({ popup = true, navigationKeys = true, numberMode = "after-navigation", foreignTooltip = false } = {}) {
  const settings = {
    ...createDefaultSettings(),
    candidatePopup: popup,
    candidateNavigationKeys: navigationKeys,
    candidateNumberMode: numberMode,
  };
  const mode = () => ({ enabled: true, language: "hi" });
  const field = createSessionField(mode, mode, () => null, makeEngine());
  const otherTooltip = { pos: 0, create: () => ({ dom: globalThis.document?.createElement("div") }) };
  let state = EditorState.create({
    extensions: [
      field,
      editorSettingsExtension(() => settings),
      markdownContextField,
      proseLanguage,
      ...(foreignTooltip ? [showTooltip.of(otherTooltip)] : []),
      candidateTooltipExtension(field),
    ],
  });
  const view = {
    get state() { return state; },
    dispatch(spec) { state = spec instanceof Transaction ? spec.state : state.update(spec).state; },
    focus() {},
  };
  function type(text) {
    for (const character of text) {
      const from = state.selection.main.head;
      view.dispatch({
        changes: { from, insert: character },
        selection: { anchor: from + character.length },
        effects: sessionInput.of("letter"),
        annotations: Transaction.userEvent.of("input.type"),
      });
    }
  }
  return { field, view, type, otherTooltip };
}

const plainArrowEvent = {
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  isComposing: false,
};

function tooltipFor(state) {
  return state.facet(showTooltip).find((tooltip) => tooltip !== null) ?? null;
}

test("candidate tooltip projects the exact token end and manual opening works when hidden", () => {
  const hidden = editor({ popup: false });
  hidden.type("namaste");
  assert.equal(tooltipFor(hidden.view.state), null);

  assert.equal(requestCandidatePopup(hidden.view, hidden.field), true);
  const shown = tooltipFor(hidden.view.state);
  assert.ok(shown);
  assert.equal(shown.pos, 7);
  assert.equal(shown.end, 7);
  const create = shown.create;

  hidden.view.dispatch({});
  assert.equal(tooltipFor(hidden.view.state).create, create, "keeps the same tooltip view while its state updates");
});

test("keyboard navigation selects candidates and pointer-row selection commits once without a delimiter", () => {
  const current = editor({ popup: false });
  current.type("namaste");
  assert.equal(requestCandidatePopup(current.view, current.field), true);
  assert.equal(moveCandidateSelection(current.view, current.field, 1, plainArrowEvent), true);
  assert.equal(current.view.state.field(current.field).activeCandidateIndex, 0);

  assert.equal(moveCandidateSelection(current.view, current.field, 1, plainArrowEvent), true);
  assert.equal(current.view.state.field(current.field).activeCandidateIndex, 1);
  assert.equal(chooseCandidateRow(current.view, current.field, 1), true);
  assert.equal(current.view.state.doc.toString(), candidates[1].text);
  assert.equal(current.view.state.selection.main.head, candidates[1].text.length);
  assert.equal(chooseCandidateRow(current.view, current.field, 1), false, "a stale popup cannot commit twice");
  assert.equal(current.view.state.doc.toString(), candidates[1].text);
});

test("the Keep-English option is keyboard-reachable and leaves the exact Latin token literal", () => {
  const current = editor({ popup: true });
  current.type("namaste");
  assert.equal(moveCandidateSelection(current.view, current.field, 1, plainArrowEvent), true);
  assert.equal(moveCandidateSelection(current.view, current.field, 1, plainArrowEvent), true);
  assert.equal(moveCandidateSelection(current.view, current.field, 1, plainArrowEvent), true);
  assert.equal(current.view.state.field(current.field).activeCandidateIndex, candidates.length);

  assert.equal(chooseCandidateRow(current.view, current.field, candidates.length), true);
  const session = current.view.state.field(current.field);
  assert.equal(current.view.state.doc.toString(), "namaste");
  assert.equal(session.phase, "Literal");
  assert.deepEqual(session.token, { from: 0, to: 7, raw: "namaste" });
  assert.equal(tooltipFor(current.view.state), null);
});

test("modified navigation keys pass through", () => {
  const current = editor();
  current.type("namaste");
  assert.equal(moveCandidateSelection(current.view, current.field, 1, { ...plainArrowEvent, ctrlKey: true }), false);
  assert.equal(current.view.state.field(current.field).activeCandidateIndex, null);
});

test("default number gating leaves version-like digits and unavailable candidate numbers untouched", () => {
  const current = editor();
  current.type("version");
  assert.equal(selectCandidateNumber(current.view, current.field, { ...plainArrowEvent, key: "2", keyCode: 50 }), false);
  current.view.dispatch({
    changes: { from: 7, insert: "2" },
    selection: { anchor: 8 },
    annotations: Transaction.userEvent.of("input.type"),
  });
  assert.equal(current.view.state.doc.toString(), "version2");

  const unavailable = editor();
  unavailable.type("namaste");
  assert.equal(moveCandidateSelection(unavailable.view, unavailable.field, 1, { ...plainArrowEvent, key: "ArrowDown" }), true);
  assert.equal(selectCandidateNumber(unavailable.view, unavailable.field, { ...plainArrowEvent, key: "3", keyCode: 51 }), false);
  assert.equal(unavailable.view.state.doc.toString(), "namaste");
});

test("number selection commits only after navigation or in direct mode", () => {
  const afterNavigation = editor();
  afterNavigation.type("namaste");
  assert.equal(selectCandidateNumber(afterNavigation.view, afterNavigation.field, { ...plainArrowEvent, key: "2", keyCode: 50 }), false);
  assert.equal(moveCandidateSelection(afterNavigation.view, afterNavigation.field, 1, { ...plainArrowEvent, key: "ArrowDown" }), true);
  assert.equal(selectCandidateNumber(afterNavigation.view, afterNavigation.field, { ...plainArrowEvent, key: "2", keyCode: 50 }), true);
  assert.equal(afterNavigation.view.state.doc.toString(), candidates[1].text);

  const direct = editor({ numberMode: "direct" });
  direct.type("namaste");
  assert.equal(selectCandidateNumber(direct.view, direct.field, { ...plainArrowEvent, key: "2", keyCode: 50 }), true);
  assert.equal(direct.view.state.doc.toString(), candidates[1].text);
  assert.equal(selectCandidateNumber(direct.view, direct.field, { ...plainArrowEvent, key: "2", keyCode: 50 }), false);
});

test("manual popup enables navigation while disabled navigation keys and host tooltips retain ownership", () => {
  const manual = editor({ popup: false });
  manual.type("namaste");
  assert.equal(moveCandidateSelection(manual.view, manual.field, 1, { ...plainArrowEvent, key: "ArrowDown" }), false);
  assert.equal(requestCandidatePopup(manual.view, manual.field), true);
  assert.equal(moveCandidateSelection(manual.view, manual.field, 1, { ...plainArrowEvent, key: "ArrowDown" }), true);

  const disabled = editor({ navigationKeys: false });
  disabled.type("namaste");
  assert.equal(moveCandidateSelection(disabled.view, disabled.field, 1, { ...plainArrowEvent, key: "ArrowDown" }), false);
  assert.equal(selectCandidateNumber(disabled.view, disabled.field, { ...plainArrowEvent, key: "2", keyCode: 50 }), false);

  const hostOwned = editor({ foreignTooltip: true });
  hostOwned.type("namaste");
  assert.equal(hasForeignTooltipOwner(hostOwned.view.state), true);
  assert.equal(hostOwned.view.state.facet(showTooltip).filter(Boolean).includes(hostOwned.otherTooltip), true);
  assert.equal(hostOwned.view.state.facet(showTooltip).filter(Boolean).length, 1, "the candidate tooltip stays suppressed");
  assert.equal(moveCandidateSelection(hostOwned.view, hostOwned.field, 1, { ...plainArrowEvent, key: "ArrowDown" }), false);
  assert.equal(selectCandidateNumber(hostOwned.view, hostOwned.field, { ...plainArrowEvent, key: "2", keyCode: 50 }), false);
  assert.equal(chooseCandidateRow(hostOwned.view, hostOwned.field, 0), false);
});
