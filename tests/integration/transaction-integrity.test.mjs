import assert from "node:assert/strict";
import test from "node:test";
import { StreamLanguage } from "@codemirror/language";
import { Compartment, EditorSelection, EditorState, Transaction } from "@codemirror/state";
import { deleteCharBackward, history, isolateHistory, redo, undo } from "@codemirror/commands";
import { EditorView } from "../../editor/cm-view.ts";
import { commitExplicitCandidate, revertLastConversion } from "../../editor/commit-builder.ts";
import { InputOwnership } from "../../editor/input-handler.ts";
import { EditorSessions } from "../../editor/phonetic-typing-view.ts";
import { selectCandidate, sessionStamp } from "../../editor/session-field.ts";
import { createDefaultSettings } from "../../settings.ts";
import { markdownContexts, tokenFixture } from "../fixtures/markdown-context.mjs";

const language = StreamLanguage.define({ token(stream) { stream.skipToEnd(); return null; } });
const native = { hi: "क्\u200dषि", mr: "मराठी", ta: "தமிழ்", bn: "ক্\u200cষ" };
const engine = {
  suggest: ({ raw, language }) => /^[a-z]+$/i.test(raw)
    ? [{ id: "fixture", text: native[language], source: "lexicon", score: 1 }]
    : [],
  assessConfidence: () => ({ topCandidateId: "fixture", score: 1, threshold: 0.8, calibrated: true, canAutoCommit: true }),
  canAutoCommit: () => true,
  canContinueToken: () => true,
};

function editor(doc, anchor, profile = "hi") {
  const settings = { ...createDefaultSettings(), newPaneMode: "native", defaultLanguage: profile };
  const sessions = new EditorSessions(settings, {
    editorOf: () => null, fileOf: () => null, activeEditor: () => null,
  }, "", engine);
  const field = sessions.field;
  const lipi = new Compartment();
  let owner;
  let state = EditorState.create({
    doc, selection: { anchor },
    extensions: [lipi.of(sessions.extension), language, history(), EditorState.allowMultipleSelections.of(true)],
  });
  const transactions = [];
  const view = {
    dom: new EventTarget(),
    composing: false,
    get state() { return state; },
    dispatch(spec) {
      const tr = spec instanceof Transaction ? spec : state.update(spec);
      assert.equal(tr.startState, state);
      transactions.push(tr);
      state = tr.state;
      owner.update({ transactions: [tr] });
    },
  };
  owner = new InputOwnership(view, field, true, engine);
  return {
    view, field, transactions,
    session: () => state.field(field),
    blur() {
      const effects = state.facet(EditorView.focusChangeEffect).map((effect) => effect(state, false)).filter(Boolean);
      view.dispatch({ effects });
    },
    type(text, event = "input.type") {
      const { from, to } = state.selection.main;
      const insertion = () => state.update({
        changes: { from, to, insert: text },
        selection: { anchor: from + text.length },
        annotations: Transaction.userEvent.of(event),
      });
      const handled = owner.handleInput(from, to, text, insertion) || owner.handleBoundaryInput(from, to, text, insertion);
      if (!handled) view.dispatch(insertion());
      return handled;
    },
    enter() {
      owner.handleEnter({ key: "Enter", keyCode: 13, isComposing: false });
      return this.type("\n");
    },
    backspace: () => owner.handleBackspace() || deleteCharBackward(view),
    unload() {
      sessions.dispose();
      owner.destroy();
      view.dispatch({ effects: lipi.reconfigure([]) });
    },
  };
}

function assertState(editor, text, cursor) {
  const { state } = editor.view;
  assert.equal(state.doc.toString(), text);
  assert.ok(state.selection.eq(EditorSelection.single(cursor)), `Expected cursor at UTF-16 offset ${cursor}`);
  const session = state.field(editor.field, false);
  for (const [range, content] of [[session?.token, session?.token?.raw], [session?.recovery, session?.recovery?.converted]]) {
    if (!range) continue;
    assert.ok(range.from >= 0 && range.from <= range.to && range.to <= state.doc.length);
    assert.equal(state.sliceDoc(range.from, range.to), content);
  }
}

function assertChanges(transaction, expected) {
  const actual = [];
  transaction.changes.iterChanges((from, to, _newFrom, _newTo, insert) => actual.push([from, to, insert.toString()]));
  assert.deepEqual(actual, expected);
}

for (const [name, marked, zone, boundary = " "] of markdownContexts) {
  const raw = marked.slice(marked.indexOf("«") + 1, marked.indexOf("»"));
  if (!/^[A-Za-z]+$/.test(raw) || zone === "defer-period") continue;
  // An empty heading can look like a tag prefix to the parser-independent scanner.
  if (name === "heading prose") continue;
  test(`corpus typing preserves surrounding Markdown: ${name}`, () => {
    const { text, from, to } = tokenFixture(marked);
    const before = text.slice(0, from);
    const after = text.slice(to);
    const ed = editor(before + after, from);
    try {
      for (const letter of raw) ed.type(letter);
      if (boundary === "\n") ed.enter();
      else ed.type(boundary);
      const expected = zone === "prose" ? native.hi : raw;
      assertState(ed, before + expected + boundary + after, from + expected.length + boundary.length);
    } finally {
      ed.unload();
    }
  });
}

function random(seed) {
  let state = seed >>> 0;
  return (size) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 2 ** 32 * size);
  };
}

const unicode = ["e\u0301", "👩🏽‍💻", "क्ष", "ক্\u200dষ", "a\u200cb", "தமிழ்", "🇮🇳"];
const profiles = Object.keys(native);
const configuredSeed = process.env.LIPI_TEST_SEED;
if (configuredSeed !== undefined) {
  assert.match(configuredSeed, /^\d+$/, "LIPI_TEST_SEED must be a decimal uint32");
  assert.ok(Number(configuredSeed) <= 0xffffffff, "LIPI_TEST_SEED exceeds uint32");
}
for (const seed of configuredSeed === undefined ? [23, 2608, 0xdecafbad] : [Number(configuredSeed)]) {
  test(`seeded Unicode transaction integrity (seed ${seed})`, async (t) => {
    const pick = random(seed);
    for (let index = 0; index < 72; index++) {
      const chunk = () => Array.from({ length: 1 + pick(4) }, () => unicode[pick(unicode.length)]).join(" ");
      const before = `<!--\n${chunk()}\n-->\n${chunk()} `;
      const after = `\n\`\`\`txt\n${chunk()}\n\`\`\`\n`;
      const profile = profiles[Math.floor(index / 6) % profiles.length];
      const converted = native[profile];
      const raw = Array.from({ length: 3 + pick(8) }, () => "aBcDeFgH"[pick(8)]).join("");
      const operation = index % 6;
      await t.test(`case ${index}, operation ${operation}, ${profile}`, async () => {
        const start = before.length;
        const end = start + raw.length;
        const ed = editor(before + after, start, profile);
        const check = (token, cursor = token.length) => assertState(ed, before + token + after, start + cursor);
        try {
          for (const letter of raw) assert.equal(ed.type(letter), true);
          check(raw);
          const stamp = sessionStamp(ed.session());
          assert.ok(stamp);
          if (operation === 0) {
            assert.equal(ed.type(" "), true);
            check(converted + " ");
            assertChanges(ed.transactions.at(-1), [[start, end, converted + " "]]);
            assert.equal(undo(ed.view), true);
            check(raw);
            assert.equal(redo(ed.view), true);
            check(converted + " ");
            assert.equal(ed.session().recovery, null);
          } else if (operation === 1) {
            assert.equal(ed.type(" "), true);
            const prefixEdit = chunk() + "\n";
            ed.view.dispatch({ changes: { from: 0, insert: prefixEdit } });
            const mappedStart = prefixEdit.length + start;
            assertState(ed, prefixEdit + before + converted + " " + after, mappedStart + converted.length + 1);
            assert.equal(revertLastConversion(ed.view, ed.field), true);
            assertChanges(ed.transactions.at(-1), [[mappedStart, mappedStart + converted.length, raw]]);
            assertState(ed, prefixEdit + before + raw + " " + after, mappedStart + raw.length);
          } else if (operation === 2) {
            assert.equal(ed.type(" "), true);
            assert.equal(ed.backspace(), true);
            check(converted);
            assert.equal(ed.backspace(), true);
            check(raw);
            assertChanges(ed.transactions.at(-1), [[start, start + converted.length, raw]]);
            assert.equal(ed.session().phase, "Literal");
            assert.equal(undo(ed.view), true);
            check(converted);
            assert.equal(redo(ed.view), true);
            check(raw);
            ed.type(" ");
            check(raw + " ");
          } else if (operation === 3) {
            ed.blur();
            ed.view.dispatch({ effects: selectCandidate.of({ stamp, id: "fixture" }) });
            assert.equal(commitExplicitCandidate(ed.view, ed.field, "fixture", stamp), false);
            check(raw);
            ed.type(" ");
            check(raw + " ");
          } else if (operation === 4) {
            const insert = chunk();
            const offset = 1 + pick(raw.length - 1);
            const replacement = raw.slice(0, offset) + insert + raw.slice(offset + 1);
            ed.view.dispatch({
              changes: [{ from: 0, insert: "\n" }, { from: start + offset, to: start + offset + 1, insert }],
              annotations: isolateHistory.of("full"),
              effects: selectCandidate.of({ stamp, id: "fixture" }),
            });
            assert.equal(commitExplicitCandidate(ed.view, ed.field, "fixture", stamp), false);
            assertState(ed, "\n" + before + replacement + after, start + 1 + replacement.length);
            assert.equal(undo(ed.view), true);
            check(raw);
            assert.equal(redo(ed.view), true);
            assertState(ed, "\n" + before + replacement + after, start + 1 + replacement.length);
          } else {
            ed.view.dom.dispatchEvent(new Event("compositionstart"));
            assert.equal(ed.session().reason, "composition");
            ed.view.dispatch({ selection: { anchor: start, head: end } });
            ed.view.dom.dispatchEvent(new Event("compositionend"));
            const finalInput = chunk();
            assert.equal(ed.type(finalInput, "input.type.compose"), false);
            check(finalInput);
            assertChanges(ed.transactions.at(-1), [[start, end, finalInput]]);
            ed.unload();
            const count = ed.transactions.length;
            ed.view.dom.dispatchEvent(new Event("compositionstart"));
            ed.view.dom.dispatchEvent(new Event("compositionend"));
            await Promise.resolve();
            assert.equal(ed.transactions.length, count);
            assert.equal(ed.view.state.field(ed.field, false), undefined);
            assert.equal(ed.type(" "), false);
            check(finalInput + " ");
          }
        } finally {
          if (ed.view.state.field(ed.field, false)) ed.unload();
        }
      });
    }
  });
}
