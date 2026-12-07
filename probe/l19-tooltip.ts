import { StreamLanguage } from "@codemirror/language";
import { EditorState, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { candidateTooltipExtension, chooseCandidateRow, requestCandidatePopup } from "../editor/candidate-tooltip.ts";
import { markdownContextField } from "../editor/context.ts";
import { editorSettingsExtension } from "../editor/editor-settings.ts";
import { createSessionField, sessionInput } from "../editor/session-field.ts";
import { createDefaultSettings } from "../settings.ts";

const candidateValues = [
  { id: "hindi-one", text: "नमस्ते", source: "lexicon" as const, score: 0.9 },
  { id: "hindi-two", text: '<img src=x onerror="window.__l19Injected=true">', source: "lexicon" as const, score: 0.8 },
];
const language = StreamLanguage.define({ token(stream) { stream.skipToEnd(); return null; } });

function makeEngine() {
  return {
    suggest() { return candidateValues; },
    suggestDetailed({ raw }: { raw: string }) {
      return { candidates: candidateValues, literalFallback: { kind: "latin" as const, text: raw }, expansions: 0, ruleCandidates: 0, budgetExhausted: false };
    },
    assessConfidence(_language: string, candidates: typeof candidateValues) {
      return {
        topCandidateId: candidates[0]?.id ?? null,
        score: candidates[0]?.score ?? null,
        threshold: 1,
        calibrated: true,
        canAutoCommit: false,
      };
    },
    canAutoCommit() { return false; },
    canContinueToken() { return true; },
    literalFallback(raw: string) { return { kind: "latin" as const, text: raw }; },
  };
}

const settings = { ...createDefaultSettings(), candidatePopup: false };
const mode = () => ({ enabled: true, language: "hi" as const });
const field = createSessionField(mode, mode, () => null, makeEngine());
const extensions = [
  field,
  editorSettingsExtension(() => settings),
  markdownContextField,
  language,
  candidateTooltipExtension(field),
];

function mount(parent: HTMLElement) {
  const view = new EditorView({
    parent,
    state: EditorState.create({
      extensions,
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
  return { field, view };
}

function report(results: Record<string, boolean | string | number>) {
  const passed = Object.values(results).every((value) => value === true);
  const node = document.querySelector<HTMLElement>("#results")!;
  node.textContent = `${passed ? "PASS" : "FAIL"}\n${JSON.stringify(results, null, 2)}`;
  node.dataset.passed = String(passed);
}

async function run() {
  const main = mount(document.querySelector<HTMLElement>("#editor-main")!);
  const editorDocument = document;
  const openedManually = requestCandidatePopup(main.view, main.field);
  const iframe = document.querySelector<HTMLIFrameElement>("#detached-editor")!;
  const frameMarkup = `<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="${document.querySelector<HTMLLinkElement>('link[rel="stylesheet"]')!.href}"></head><body><div id="editor"></div></body></html>`;
  const detachedDocument = iframe.contentDocument!;
  detachedDocument.open();
  detachedDocument.write(frameMarkup);
  detachedDocument.close();
  const detached = mount(detachedDocument.querySelector<HTMLElement>("#editor")!);
  const detachedOpenedManually = requestCandidatePopup(detached.view, detached.field);
  await new Promise<void>((resolve) => setTimeout(resolve, 100));

  const tooltip = editorDocument.querySelector<HTMLElement>("#editor-main .lipi-candidate-tooltip");
  const listbox = tooltip?.querySelector<HTMLElement>('[role="listbox"]') ?? null;
  const options = listbox?.querySelectorAll<HTMLElement>('[role="option"]') ?? [];
  const typedTextWasSafe = !editorDocument.querySelector("img") && !iframe.contentDocument!.querySelector("img");
  const rowHeight = options[0]?.getBoundingClientRect().height ?? 0;
  const themeStylesApplied = Boolean(tooltip &&
    getComputedStyle(tooltip).backgroundColor === "rgb(16, 24, 32)" &&
    getComputedStyle(tooltip).color === "rgb(241, 244, 248)");
  const keepEnglishName = options[candidateValues.length]?.getAttribute("aria-label") === "Keep English text: namaste";
  const typingDoesNotAnnounce = tooltip?.querySelector<HTMLElement>('[aria-live="polite"]')?.textContent === "";

  main.view.focus();
  main.view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", {
    key: "ArrowDown", bubbles: true, cancelable: true,
  }));
  const selectedOption = listbox?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') ?? null;
  const ariaLinked = main.view.contentDOM.getAttribute("aria-controls") === listbox?.id &&
    main.view.contentDOM.getAttribute("aria-activedescendant") === selectedOption?.id;
  const announced = tooltip?.querySelector<HTMLElement>('[aria-live="polite"]')?.textContent?.includes("Hindi candidate 1 of 2 selected") ?? false;

  let blurCount = 0;
  main.view.contentDOM.addEventListener("blur", () => { blurCount += 1; }, true);
  const touchRow = listbox?.querySelector<HTMLElement>('[data-lipi-option="1"]');
  const down = new PointerEvent("pointerdown", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: 0,
  });
  touchRow?.dispatchEvent(down);
  const up = new PointerEvent("pointerup", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: 0,
  });
  touchRow?.dispatchEvent(up);
  touchRow?.dispatchEvent(new PointerEvent("click", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: 0,
  }));
  const committedWithoutDelimiter = main.view.state.doc.toString() === candidateValues[1].text;
  const focusStayedInEditor = blurCount === 0 && editorDocument.activeElement === main.view.contentDOM;

  const detachedTooltip = iframe.contentDocument!.querySelector<HTMLElement>(".lipi-candidate-tooltip");
  const detachedOwnerDocument = detachedTooltip?.ownerDocument === iframe.contentDocument;
  const detachedRow = detachedTooltip?.querySelector<HTMLElement>('[data-lipi-option="0"]');
  detachedRow?.dispatchEvent(new PointerEvent("pointerdown", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: 0,
    pointerId: 41, clientX: 10, clientY: 10,
  }));
  detachedRow?.dispatchEvent(new PointerEvent("pointermove", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: -1,
    pointerId: 41, clientX: 22, clientY: 10,
  }));
  detachedRow?.dispatchEvent(new PointerEvent("pointerup", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: 0,
    pointerId: 41, clientX: 22, clientY: 10,
  }));
  detachedRow?.dispatchEvent(new PointerEvent("click", {
    bubbles: true, cancelable: true, pointerType: "touch", isPrimary: true, button: 0, pointerId: 41,
  }));
  const touchScrollDoesNotSelect = detached.view.state.doc.toString() === "namaste";
  const detachedSessionStayedIndependent = detached.view.state.doc.toString() === "namaste" &&
    main.view.state.doc.toString() !== detached.view.state.doc.toString();
  report({
    manualOpenWhenAutomaticPopupDisabled: openedManually,
    manualOpenWorksInDetachedEditor: detachedOpenedManually,
    listboxAndOptionsRendered: Boolean(listbox && options.length === candidateValues.length + 1),
    candidateTextRenderedSafely: typedTextWasSafe,
    themeColorsApplied: themeStylesApplied,
    keepEnglishRowHasAccessibleName: keepEnglishName,
    candidateTypingDoesNotAnnounceEachCharacter: typingDoesNotAnnounce,
    touchRowsAtLeast44CssPixels: rowHeight >= 44,
    keyboardSelectionLinksAndAnnounces: Boolean(selectedOption && ariaLinked && announced),
    touchSelectionCommitsExactlyOnceWithoutDelimiter: committedWithoutDelimiter,
    editorFocusSurvivesTouchSelection: focusStayedInEditor,
    detachedDocumentOwnsItsTooltip: Boolean(detachedOwnerDocument),
    touchScrollDoesNotSelectCandidate: touchScrollDoesNotSelect,
    detachedEditorSessionRemainsIndependent: detachedSessionStayedIndependent,
  });

  main.view.destroy();
  detached.view.destroy();
}

void run().catch((error: unknown) => {
  report({ browserProbeCompleted: false, error: String(error) });
});
