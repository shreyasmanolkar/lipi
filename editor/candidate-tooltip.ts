import { Prec, StateField } from "./cm-state.ts";
import { EditorView, keymap, repositionTooltips, showTooltip, tooltips, type Tooltip } from "./cm-view.ts";
import type { EditorState } from "@codemirror/state";
import type { EditorView as CMEditorView } from "@codemirror/view";
import { commitExplicitCandidate } from "./commit-builder.ts";
import { settingsFromState } from "./editor-settings.ts";
import { allowsTransliteration, vimModeForView } from "./vim-mode.ts";
import {
  keepLiteral,
  openCandidatePopup,
  selectCandidateRow,
  sessionStamp,
  type SessionState,
  type createSessionField,
} from "./session-field.ts";

type SessionField = ReturnType<typeof createSessionField>;
type CandidateView = Pick<EditorView, "state" | "dispatch">;

const LANGUAGE_NAMES = {
  hi: "Hindi",
  mr: "Marathi",
  ta: "Tamil",
  bn: "Bengali",
} as const;
const LANGUAGE_TAGS = {
  hi: "hi",
  mr: "mr",
  ta: "ta",
  bn: "bn",
} as const;

let tooltipSequence = 0;
const ownedTooltips = new WeakSet<object>();

function isLiveSession(session: SessionState | undefined): session is Extract<SessionState, { phase: "Collecting" | "ProvisionalPeriod" }> {
  return session?.phase === "Collecting" || session?.phase === "ProvisionalPeriod";
}

export function candidatePopupVisible(session: SessionState | undefined, enabled: boolean): boolean {
  return isLiveSession(session) && (enabled || session.manualPopup);
}

export function hasForeignTooltipOwner(state: EditorState): boolean {
  return state.facet(showTooltip).some((tooltip) => tooltip !== null && !ownedTooltips.has(tooltip));
}

function unmodified(event: KeyboardEvent): boolean {
  return !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.isComposing && event.keyCode !== 229;
}

function navigateCandidateSelection(
  view: CandidateView,
  field: SessionField,
  delta: -1 | 1,
  hostApiVersion: string,
): boolean {
  if (!allowsTransliteration(vimModeForView(view as CMEditorView, hostApiVersion))) return false;
  const state = view.state;
  const session = state.field(field, false);
  const settings = settingsFromState(state);
  if (!isLiveSession(session) || !settings.candidateNavigationKeys ||
      !candidatePopupVisible(session, settings.candidatePopup) || state.readOnly || hasForeignTooltipOwner(state)) return false;

  const stamp = sessionStamp(session);
  if (!stamp) return false;
  const lastIndex = session.candidates.length;
  const current = session.activeCandidateIndex;
  const index = current === null
    ? (delta > 0 ? 0 : session.candidates.length > 0 ? session.candidates.length - 1 : lastIndex)
    : Math.max(0, Math.min(lastIndex, current + delta));
  if (index === current) return true;
  view.dispatch({ effects: selectCandidateRow.of({ stamp, index }) });
  return true;
}

export function moveCandidateSelection(
  view: CandidateView,
  field: SessionField,
  delta: -1 | 1,
  event: KeyboardEvent,
  hostApiVersion = "",
): boolean {
  if (!unmodified(event)) return false;
  return navigateCandidateSelection(view, field, delta, hostApiVersion);
}

function selectCandidateIndex(
  view: CandidateView,
  field: SessionField,
  index: number,
  hostApiVersion: string,
): boolean {
  if (!allowsTransliteration(vimModeForView(view as CMEditorView, hostApiVersion))) return false;
  const state = view.state;
  const session = state.field(field, false);
  const settings = settingsFromState(state);
  if (!isLiveSession(session) || state.readOnly || !settings.candidateNavigationKeys ||
      !candidatePopupVisible(session, settings.candidatePopup) || hasForeignTooltipOwner(state)) return false;
  if (settings.candidateNumberMode !== "direct" && session.activeCandidateIndex === null) return false;
  if (index >= session.candidates.length) return false;
  return chooseCandidateRow(view, field, index);
}

export function selectCandidateNumber(
  view: CandidateView,
  field: SessionField,
  event: KeyboardEvent,
  hostApiVersion = "",
): boolean {
  if (!unmodified(event) || !/^[1-5]$/.test(event.key)) return false;
  return selectCandidateIndex(view, field, Number(event.key) - 1, hostApiVersion);
}

export function candidateKeymapExtension(field: SessionField, hostApiVersion = "") {
  return Prec.lowest(keymap.of([
    { key: "ArrowDown", run: (view) => navigateCandidateSelection(view, field, 1, hostApiVersion) },
    { key: "ArrowUp", run: (view) => navigateCandidateSelection(view, field, -1, hostApiVersion) },
    ...["1", "2", "3", "4", "5"].map((key) => ({
      key,
      run: (view: CMEditorView) => selectCandidateIndex(view, field, Number(key) - 1, hostApiVersion),
    })),
  ]));
}

function renderTooltip(field: SessionField, listbox: HTMLElement, liveRegion: HTMLElement,
  optionIds: string[], state: EditorState): void {
  const session = state.field(field, false);
  if (!isLiveSession(session)) return;

  const language = session.mode.language;
  const languageName = LANGUAGE_NAMES[language];
  const settings = settingsFromState(state);
  listbox.setAttribute("aria-label", `${languageName} candidates`);
  listbox.replaceChildren();

  session.candidates.forEach((candidate, index) => {
    const option = listbox.ownerDocument.createElement("div");
    option.className = "lipi-candidate-option";
    option.id = optionIds[index];
    option.setAttribute("role", "option");
    option.setAttribute("aria-label", `${languageName} candidate ${index + 1}: ${candidate.text}`);
    option.setAttribute("aria-selected", String(session.activeCandidateIndex === index));
    option.setAttribute("data-lipi-option", String(index));
    option.setAttribute("lang", LANGUAGE_TAGS[language]);
    option.setAttribute("dir", "auto");

    if (settings.candidateNumberMode === "direct") {
      const number = listbox.ownerDocument.createElement("span");
      number.className = "lipi-candidate-number";
      number.setAttribute("aria-hidden", "true");
      number.textContent = String(index + 1);
      option.append(number);
    }
    const text = listbox.ownerDocument.createElement("span");
    text.className = "lipi-candidate-text";
    text.textContent = candidate.text;
    option.append(text);
    listbox.append(option);
  });

  const keepIndex = session.candidates.length;
  const keepOption = listbox.ownerDocument.createElement("div");
  keepOption.className = "lipi-candidate-option lipi-candidate-keep-english";
  keepOption.id = optionIds[keepIndex];
  keepOption.setAttribute("role", "option");
  keepOption.setAttribute("aria-label", `Keep English text: ${session.token.raw}`);
  keepOption.setAttribute("aria-selected", String(session.activeCandidateIndex === keepIndex));
  keepOption.setAttribute("data-lipi-option", String(keepIndex));
  keepOption.setAttribute("lang", "en");
  keepOption.setAttribute("dir", "auto");
  const keepLabel = listbox.ownerDocument.createElement("span");
  keepLabel.className = "lipi-candidate-keep-label";
  keepLabel.textContent = "Keep English";
  const raw = listbox.ownerDocument.createElement("span");
  raw.className = "lipi-candidate-raw";
  raw.textContent = session.token.raw;
  keepOption.append(keepLabel, raw);
  listbox.append(keepOption);

  const activeId = session.activeCandidateIndex === null ? null : optionIds[session.activeCandidateIndex] ?? null;
  if (activeId) listbox.setAttribute("aria-activedescendant", activeId);
  else listbox.removeAttribute("aria-activedescendant");

  let announcement = "";
  if (session.activeCandidateIndex === keepIndex) {
    announcement = `Keep English text selected: ${session.token.raw}`;
  } else if (session.activeCandidateIndex !== null && session.candidates[session.activeCandidateIndex]) {
    const candidate = session.candidates[session.activeCandidateIndex];
    announcement = `${languageName} candidate ${session.activeCandidateIndex + 1} of ${session.candidates.length} selected: ${candidate.text}`;
  }
  if (liveRegion.textContent !== announcement) liveRegion.textContent = announcement;
}

function makeTooltip(
  state: EditorState,
  field: SessionField,
  create: Tooltip["create"],
  foreignTooltipActive = false,
): Tooltip | null {
  const session = state.field(field, false);
  if (!isLiveSession(session) || !candidatePopupVisible(session, settingsFromState(state).candidatePopup) ||
      foreignTooltipActive) return null;
  const tooltip: Tooltip = {
    pos: session.token.to,
    end: session.token.to,
    create,
    // Prefer below; CodeMirror flips above when there isn't enough room below.
    above: false,
    strictSide: false,
    arrow: false,
    clip: true,
  };
  ownedTooltips.add(tooltip);
  return tooltip;
}

export function candidateTooltipExtension(field: SessionField, hostApiVersion = "") {
  const create: Tooltip["create"] = (view) => {
    const document = view.dom.ownerDocument;
    const sequence = ++tooltipSequence;
    const listboxId = `lipi-candidate-list-${sequence}`;
    const dom = document.createElement("div");
    dom.className = "lipi-candidate-tooltip";
    dom.setAttribute("data-lipi-candidates", "");

    const listbox = document.createElement("div");
    listbox.id = listboxId;
    listbox.className = "lipi-candidate-listbox";
    listbox.setAttribute("role", "listbox");
    const liveRegion = document.createElement("div");
    liveRegion.className = "lipi-candidate-announcement";
    liveRegion.setAttribute("role", "status");
    liveRegion.setAttribute("aria-live", "polite");
    liveRegion.setAttribute("aria-atomic", "true");
    dom.append(listbox, liveRegion);

    const optionIds: string[] = [];
    let savedControls: string | null = null;
    let savedActiveDescendant: string | null = null;
    let lastControls: string | null = null;
    let lastActiveDescendant: string | null = null;
    let mounted = false;
    let suppressClick = false;
    let pendingTouch: { pointerId: number; x: number; y: number } | null = null;
    let visualViewport: VisualViewport | null = null;
    const reposition = () => repositionTooltips(view);

    const writeAttribute = (name: string, value: string | null) => {
      if (value === null) view.contentDOM.removeAttribute(name);
      else view.contentDOM.setAttribute(name, value);
      return value;
    };

    const render = (state = view.state) => {
      const session = state.field(field, false);
      if (!isLiveSession(session)) return;
      while (optionIds.length < session.candidates.length + 1) {
        optionIds.push(`${listboxId}-option-${optionIds.length}`);
      }
      renderTooltip(field, listbox, liveRegion, optionIds, state);
      if (mounted) {
        lastControls = writeAttribute("aria-controls", listboxId);
        const activeId = session.activeCandidateIndex === null ? null : optionIds[session.activeCandidateIndex] ?? null;
        lastActiveDescendant = writeAttribute("aria-activedescendant", activeId);
      }
    };

    const activate = (target: EventTarget | null) => {
      const ElementType = document.defaultView?.Element;
      const element = ElementType && target instanceof ElementType ? target : null;
      const option = element?.closest<HTMLElement>("[data-lipi-option]");
      if (!option || !listbox.contains(option)) return false;
      const index = Number(option.dataset.lipiOption);
      const selected = chooseCandidateRow(view, field, index, hostApiVersion);
      if (selected) view.focus();
      return selected;
    };

    dom.addEventListener("pointerdown", (event) => {
      const pointer = event as PointerEvent;
      if (pointer.isPrimary && pointer.button === 0 && (pointer.target as Element | null)?.closest?.("[data-lipi-option]")) {
        // Keep focus and the live session in the editor until pointerup commits the row.
        pointer.preventDefault();
        if (pointer.pointerType === "touch") {
          suppressClick = false;
          pendingTouch = { pointerId: pointer.pointerId, x: pointer.clientX, y: pointer.clientY };
        } else {
          pendingTouch = null;
        }
      }
    });
    dom.addEventListener("pointermove", (event) => {
      const pointer = event as PointerEvent;
      if (pendingTouch?.pointerId !== pointer.pointerId) return;
      if (Math.hypot(pointer.clientX - pendingTouch.x, pointer.clientY - pendingTouch.y) > 8) {
        pendingTouch = null;
        suppressClick = true;
      }
    });
    dom.addEventListener("pointercancel", (event) => {
      if (pendingTouch?.pointerId === (event as PointerEvent).pointerId) pendingTouch = null;
    });
    dom.addEventListener("pointerup", (event) => {
      const pointer = event as PointerEvent;
      if (pointer.pointerType !== "touch" || !pointer.isPrimary || pointer.button !== 0 ||
          pendingTouch?.pointerId !== pointer.pointerId) return;
      pendingTouch = null;
      if (!activate(pointer.target)) return;
      pointer.preventDefault();
      suppressClick = true;
    });
    dom.addEventListener("click", (event) => {
      const touchClick = "pointerType" in event && (event as PointerEvent).pointerType === "touch";
      if (suppressClick && touchClick) {
        suppressClick = false;
        event.preventDefault();
        return;
      }
      if (activate(event.target)) event.preventDefault();
    });

    render();
    return {
      dom,
      mount() {
        savedControls = view.contentDOM.getAttribute("aria-controls");
        savedActiveDescendant = view.contentDOM.getAttribute("aria-activedescendant");
        mounted = true;
        render();
        visualViewport = document.defaultView?.visualViewport ?? null;
        visualViewport?.addEventListener("resize", reposition, { passive: true });
        visualViewport?.addEventListener("scroll", reposition, { passive: true });
      },
      update(update) {
        render(update.state);
      },
      destroy() {
        visualViewport?.removeEventListener("resize", reposition);
        visualViewport?.removeEventListener("scroll", reposition);
        if (view.contentDOM.getAttribute("aria-controls") === lastControls) {
          if (savedControls === null) view.contentDOM.removeAttribute("aria-controls");
          else view.contentDOM.setAttribute("aria-controls", savedControls);
        }
        if (view.contentDOM.getAttribute("aria-activedescendant") === lastActiveDescendant) {
          if (savedActiveDescendant === null) view.contentDOM.removeAttribute("aria-activedescendant");
          else view.contentDOM.setAttribute("aria-activedescendant", savedActiveDescendant);
        }
      },
    };
  };

  const tooltipField = StateField.define<Tooltip | null>({
    create: (state) => makeTooltip(state, field, create),
    update: (_tooltip, transaction) => makeTooltip(
      transaction.state,
      field,
      create,
      hasForeignTooltipOwner(transaction.startState),
    ),
    provide: (fieldValue) => showTooltip.from(fieldValue),
  });

  return [
    tooltipField,
    tooltips({ tooltipSpace: (view) => view.dom.getBoundingClientRect() }),
    candidateKeymapExtension(field, hostApiVersion),
  ];
}

export function chooseCandidateRow(
  view: Pick<EditorView, "state" | "dispatch">,
  field: SessionField,
  index: number,
  hostApiVersion = "",
): boolean {
  const session = view.state.field(field, false);
  if (!isLiveSession(session) || !candidatePopupVisible(session, settingsFromState(view.state).candidatePopup) ||
      hasForeignTooltipOwner(view.state) || !allowsTransliteration(vimModeForView(view as CMEditorView, hostApiVersion)) ||
      !Number.isInteger(index) || index < 0 || index > session.candidates.length) return false;
  const stamp = sessionStamp(session);
  if (!stamp) return false;
  if (index === session.candidates.length) {
    view.dispatch({ effects: keepLiteral.of(stamp) });
    return true;
  }
  const candidate = session.candidates[index];
  return Boolean(candidate && commitExplicitCandidate(view, field, candidate.id, stamp));
}

export function requestCandidatePopup(
  view: Pick<EditorView, "state" | "dispatch">,
  field: SessionField,
  hostApiVersion = "",
): boolean {
  const session = view.state.field(field, false);
  if (!isLiveSession(session) || hasForeignTooltipOwner(view.state) ||
      !allowsTransliteration(vimModeForView(view as CMEditorView, hostApiVersion))) return false;
  const stamp = sessionStamp(session);
  if (!stamp) return false;
  view.dispatch({ effects: openCandidatePopup.of(stamp) });
  return true;
}
