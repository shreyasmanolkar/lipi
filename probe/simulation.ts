import { EditorState, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { createL02BoundaryExtension } from "./l02-boundary";
import { createL03CompositionExtension } from "./l03-composition";
import { editorEditorField, editorInfoField } from "./simulation-host";

type TraceEntry = { seq: number; event: string; detail: Record<string, unknown> };
type Edit = (insert: string, userEvent: string, remove?: number) => void;
type Scenario = {
  name: string;
  expectedText: string;
  classifications: string[];
  replay: (view: EditorView, edit: Edit) => void;
};

const fresh = "fresh-single-ascii";
const native = "native-composition";
const uncertain = "uncertain-or-non-eligible";

function composition(view: EditorView, name: string, data = "") {
  view.dom.dispatchEvent(new CompositionEvent(name, { data }));
}

function input(view: EditorView, type: string, data: string | null, composing = false) {
  for (const name of ["beforeinput", "input"]) {
    view.dom.dispatchEvent(new InputEvent(name, { inputType: type, data, isComposing: composing }));
  }
}

function key(view: EditorView, key: string, composing = false) {
  for (const name of ["keydown", "keyup"]) {
    view.dom.dispatchEvent(new KeyboardEvent(name, { key, isComposing: composing }));
  }
}

function typeWithKey(view: EditorView, edit: Edit, letter: string) {
  view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: letter }));
  input(view, "insertText", letter);
  edit(letter, "input.type");
  view.dom.dispatchEvent(new KeyboardEvent("keyup", { key: letter }));
}

// Events target the probe listener. Explicit transactions supply the proposed
// host ordering without relying on an untrusted event to perform an OS edit.
const scenarios: Scenario[] = [
  {
    name: "Final Latin composition before end",
    expectedText: "a b",
    classifications: [native, uncertain, fresh],
    replay(view, edit) {
      composition(view, "compositionstart");
      input(view, "insertCompositionText", "a", true);
      edit("a", "input.type.compose");
      composition(view, "compositionend", "a");
      input(view, "insertText", " ");
      edit(" ", "input.type");
      typeWithKey(view, edit, "b");
    },
  },
  {
    name: "Final Indic composition after end",
    expectedText: "नमस्ते b",
    classifications: [native, uncertain, fresh],
    replay(view, edit) {
      composition(view, "compositionstart");
      composition(view, "compositionupdate", "नमस्ते");
      composition(view, "compositionend", "नमस्ते");
      input(view, "insertCompositionText", "नमस्ते");
      edit("नमस्ते", "input.type.compose");
      edit(" ", "input.type");
      input(view, "insertText", "b");
      edit("b", "input.type");
    },
  },
  {
    name: "Late untagged input before tagged settlement",
    expectedText: "xa b",
    classifications: ["composition-settling", native, uncertain, fresh],
    replay(view, edit) {
      composition(view, "compositionstart");
      composition(view, "compositionend", "x");
      input(view, "insertText", "x");
      edit("x", "input.type");
      edit("a", "input.type.compose");
      edit(" ", "input.type");
      edit("b", "input.type");
    },
  },
  {
    name: "Intermediate composition followed by untagged final Latin",
    expectedText: "ax b",
    classifications: [native, "composition-settling", uncertain, fresh],
    replay(view, edit) {
      composition(view, "compositionstart");
      edit("a", "input.type.compose");
      composition(view, "compositionend", "ax");
      input(view, "insertText", "x");
      edit("x", "input.type");
      edit(" ", "input.type");
      typeWithKey(view, edit, "b");
    },
  },
  {
    name: "Software input without a settlement marker stays literal",
    expectedText: "a bc",
    classifications: [native, uncertain, "composition-settling", "composition-settling"],
    replay(view, edit) {
      composition(view, "compositionstart");
      edit("a", "input.type.compose");
      composition(view, "compositionend", "a");
      edit(" ", "input.type");
      input(view, "insertText", "b");
      edit("b", "input.type");
      input(view, "insertText", "c");
      edit("c", "input.type");
    },
  },
  {
    name: "Autocorrect and multi-character dictation",
    expectedText: "the blue kite",
    classifications: [uncertain, uncertain, uncertain],
    replay(view, edit) {
      edit("teh", "input.type");
      input(view, "insertReplacementText", "the");
      edit("the", "input.type", 3);
      input(view, "insertText", " blue kite");
      edit(" blue kite", "input.type");
    },
  },
  {
    name: "Physical key events, dead key, Backspace and Enter",
    expectedText: "é\n",
    classifications: [native, fresh, uncertain, uncertain],
    replay(view, edit) {
      key(view, "Dead");
      composition(view, "compositionstart");
      key(view, "e", true);
      edit("é", "input.type.compose");
      composition(view, "compositionend", "é");
      typeWithKey(view, edit, "x");
      key(view, "Backspace");
      edit("", "delete.backward", 1);
      key(view, "Enter");
      edit("\n", "input");
    },
  },
];

function recorder() {
  const events: TraceEntry[] = [];
  return {
    events,
    record(event: string, detail: Record<string, unknown> = {}) {
      events.push({ seq: events.length + 1, event, detail });
    },
  };
}

function run(scenario: Scenario, path: "raw" | "fallback") {
  const { events, record } = recorder();
  const prefix = `L03 ${path} simulation: `;
  const parent = document.body.appendChild(document.createElement("div"));
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: prefix + "|",
      selection: { anchor: prefix.length },
      extensions: [editorEditorField, editorInfoField, createL03CompositionExtension(record)],
    }),
  });
  let textExact: boolean;
  try {
    scenario.replay(view, (insert, userEvent, remove = 0) => {
      const to = view.state.selection.main.head;
      const from = to - remove;
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
        annotations: Transaction.userEvent.of(userEvent),
      });
    });
    textExact = view.state.doc.toString() === prefix + scenario.expectedText + "|" &&
      view.state.selection.main.head === prefix.length + scenario.expectedText.length;
  } finally {
    view.destroy();
    parent.remove();
  }
  const transactionEvent = path === "raw" ? "l03.raw-transaction" : "l03.fallback-classification";
  const classifications = events.filter(({ event }) => event === transactionEvent)
    .map(({ detail }) => detail.classification);
  return {
    scenario: scenario.name, path, textExact, classifications, events,
    passed: textExact && JSON.stringify(classifications) === JSON.stringify(scenario.classifications),
  };
}

const runs = scenarios.flatMap((scenario) => [run(scenario, "raw"), run(scenario, "fallback")]);
const touch = recorder();
new EditorView({
  parent: document.querySelector("#editor")!,
  state: EditorState.create({
    doc: "L03 touch candidate: |",
    selection: { anchor: "L03 touch candidate: ".length },
    extensions: [
      editorInfoField,
      editorEditorField,
      createL02BoundaryExtension(touch.record),
      createL03CompositionExtension(touch.record),
    ],
  }),
});
const report = {
  simulationVersion: 2,
  evidence: "scripted-browser-replay",
  runs,
  touchEvents: touch.events,
};
const result = document.querySelector("#results")!;
result.textContent = runs.map(({ passed, scenario, path }) =>
  `${passed ? "PASS" : "FAIL"} · ${scenario} (${path})`).join("\n");
result.setAttribute("data-passed", String(runs.every(({ passed }) => passed)));
const copy = document.querySelector<HTMLButtonElement>("#copy")!;
copy.disabled = false;
copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
    copy.textContent = "Copied";
  } catch {
    result.textContent = JSON.stringify(report, null, 2);
  }
});
