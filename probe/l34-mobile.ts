import { StreamLanguage } from "@codemirror/language";
import { EditorState, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { candidateTooltipExtension, requestCandidatePopup } from "../editor/candidate-tooltip.ts";
import { markdownContextField } from "../editor/context.ts";
import { editorSettingsExtension } from "../editor/editor-settings.ts";
import { editorIndicator } from "../ui/editor-indicator.ts";
import { mobileControlsExtension } from "../editor/mobile-controls.ts";
import { createSessionField, sessionInput } from "../editor/session-field.ts";
import { createDefaultSettings } from "../settings.ts";

const candidates = [
  { id: "hindi-one", text: "नमस्ते", source: "lexicon" as const, score: 0.9 },
  { id: "hindi-two", text: "नमस्कार", source: "lexicon" as const, score: 0.8 },
  { id: "hindi-three", text: "नमस्ते जी", source: "lexicon" as const, score: 0.7 },
  { id: "hindi-four", text: "नमस्कारम्", source: "lexicon" as const, score: 0.6 },
  { id: "hindi-five", text: "नमस्ते सभी को", source: "lexicon" as const, score: 0.5 },
];
const language = StreamLanguage.define({ token(stream) { stream.skipToEnd(); return null; } });
const settings = { ...createDefaultSettings(), candidatePopup: false };
const mode = () => ({ enabled: true, language: "hi" as const });
const engine = {
  suggest() { return candidates; },
  suggestDetailed({ raw }: { raw: string }) {
    return { candidates, literalFallback: { kind: "latin" as const, text: raw }, expansions: 0, ruleCandidates: 0, budgetExhausted: false };
  },
  assessConfidence(_language: string, values: typeof candidates) {
    return { topCandidateId: values[0]?.id ?? null, score: values[0]?.score ?? null, threshold: 1, calibrated: true, canAutoCommit: false };
  },
  canAutoCommit() { return false; },
  canContinueToken() { return true; },
  literalFallback(raw: string) { return { kind: "latin" as const, text: raw }; },
};
const field = createSessionField(mode, mode, () => null, engine);
const controls = mobileControlsExtension(field, {
  enabledLanguages: () => ["hi", "mr", "ta", "bn"],
  indicator: (state, session) => editorIndicator(state, session),
  toggle: () => false,
  setEnglish: () => false,
  setLanguage: () => false,
});

const view = new EditorView({
  parent: document.querySelector<HTMLElement>("#mobile-editor")!,
  state: EditorState.create({
    extensions: [
      field,
      editorSettingsExtension(() => settings),
      markdownContextField,
      language,
      candidateTooltipExtension(field),
      controls,
    ],
  }),
});

for (const character of "namaste") {
  const from = view.state.selection.main.head;
  view.dispatch({
    changes: { from, insert: character },
    selection: { anchor: from + 1 },
    effects: sessionInput.of("letter"),
    annotations: Transaction.userEvent.of("input.type"),
  });
}

function report(results: Record<string, boolean | number | string>) {
  const passed = Object.values(results).every((value) => typeof value !== "boolean" || value);
  const node = document.querySelector<HTMLElement>("#results")!;
  node.textContent = `${passed ? "PASS" : "FAIL"}\n${JSON.stringify(results, null, 2)}`;
  node.dataset.passed = String(passed);
}

async function run() {
  const manuallyOpened = requestCandidatePopup(view, field);
  await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

  const root = document.querySelector<HTMLElement>("#mobile-editor")!;
  const panel = root.querySelector<HTMLElement>(".lipi-mobile-controls");
  const toggle = panel?.querySelector<HTMLElement>(".lipi-mobile-toggle");
  const chooser = panel?.querySelector<HTMLElement>(".lipi-mobile-chooser");
  const tooltip = root.querySelector<HTMLElement>(".lipi-candidate-tooltip");
  const listbox = tooltip?.querySelector<HTMLElement>('[role="listbox"]');
  const options = Array.from(listbox?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
  const option = options[1];
  const viewport = window.visualViewport;
  const rect = tooltip?.getBoundingClientRect();
  const width = viewport?.width ?? document.documentElement.clientWidth;
  const height = viewport?.height ?? document.documentElement.clientHeight;
  const tooltipFits = Boolean(rect && rect.left >= 0 && rect.top >= 0 && rect.right <= width && rect.bottom <= height);
  const stripDirection = listbox ? getComputedStyle(listbox).flexDirection : "missing";
  const stripOverflowX = listbox ? getComputedStyle(listbox).overflowX : "missing";
  const candidateRailCanScroll = Boolean(listbox && listbox.scrollWidth > listbox.clientWidth);
  const touchTargetHeights = options.map((item) => Math.round(item.getBoundingClientRect().height));
  const controlHeights = [toggle, chooser].map((item) => Math.round(item?.getBoundingClientRect().height ?? 0));
  const controlsAtLeast48 = controlHeights.every((value) => value >= 48);

  option?.dispatchEvent(new PointerEvent("pointerdown", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: 0,
    pointerId: 11, clientX: 10, clientY: 10,
  }));
  option?.dispatchEvent(new PointerEvent("pointermove", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: -1,
    pointerId: 11, clientX: 24, clientY: 10,
  }));
  option?.dispatchEvent(new PointerEvent("pointerup", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: 0,
    pointerId: 11, clientX: 24, clientY: 10,
  }));
  option?.dispatchEvent(new PointerEvent("click", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: 0,
    pointerId: 11,
  }));
  const scrollGestureLeavesTokenLiteral = view.state.doc.toString() === "namaste";

  const down = new PointerEvent("pointerdown", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: 0,
    pointerId: 12, clientX: 10, clientY: 10,
  });
  option?.dispatchEvent(down);
  option?.dispatchEvent(new PointerEvent("pointerup", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: 0,
    pointerId: 12, clientX: 10, clientY: 10,
  }));
  option?.dispatchEvent(new PointerEvent("click", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: 0,
    pointerId: 12, clientX: 10, clientY: 10,
  }));

  const result = {
    viewportWidthCssPx: width,
    viewportHeightCssPx: height,
    manualCandidateOpenWorks: manuallyOpened,
    mobileControlsAtEditorBottom: Boolean(panel && panel.parentElement?.classList.contains("cm-panels-bottom")),
    controlsHaveAccessibleNames: Boolean(toggle?.getAttribute("aria-label") && chooser?.getAttribute("aria-label")),
    controlsAtLeast48CssPixels: controlsAtLeast48,
    candidateStripUsesHorizontalScrolling: Boolean(listbox && stripDirection === "row" && stripOverflowX === "auto"),
    candidateRailCanScroll,
    candidateStripDirection: stripDirection,
    candidateStripOverflowX: stripOverflowX,
    mobileBreakpointMatches: matchMedia("(max-width: 42rem)").matches,
    controlHeights: controlHeights.join(","),
    candidateTouchTargetsAtLeast52CssPixels: touchTargetHeights.length > 0 && touchTargetHeights.every((value) => value >= 52),
    stripKeepsListboxSemantics: Boolean(listbox?.getAttribute("role") === "listbox" && options.length === candidates.length + 1),
    candidateTooltipFitsVisualViewport: tooltipFits,
    horizontalScrollGestureDoesNotSelect: scrollGestureLeavesTokenLiteral,
    touchSelectionCommitsWithoutDelimiter: view.state.doc.toString() === candidates[1].text,
    touchSelectionRetainsEditorFocus: document.activeElement === view.contentDOM,
    caretEndsAfterCommittedCandidate: view.state.selection.main.head === candidates[1].text.length,
  };
  view.destroy();
  report(result);
}

void run().catch((error: unknown) => {
  report({ browserProbeCompleted: false, error: String(error) });
});
