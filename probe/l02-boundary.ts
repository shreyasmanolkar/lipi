import { isolateHistory } from "@codemirror/commands";
import {
  ChangeSet,
  EditorState,
  Prec,
  StateEffect,
  StateField,
  Transaction,
} from "@codemirror/state";
import {
  EditorView,
  ViewPlugin,
  keymap,
} from "@codemirror/view";
import { apiVersion, editorEditorField, editorInfoField } from "obsidian";
import { allowsTransliteration, vimModeForView } from "./l04-vim";

type CandidateSession = {
  from: number;
  to: number;
  raw: string;
  selected: number;
  popupVisible: boolean;
  enterArmed: boolean;
};

type Trace = (event: string, detail?: Record<string, unknown>) => void;

const CANDIDATES = ["नमस्ते", "नमस्कार", "प्रणाम"];
const sessionEffect = StateEffect.define<CandidateSession | null>();
const syntheticHostEnterEffect = StateEffect.define<number>({
  map(position, changes) {
    return changes.mapPos(position, 1);
  },
});

function modeForState(state: EditorState) {
  const view = state.field(editorEditorField, false);
  return view ? vimModeForView(view, apiVersion) : "unknown";
}

function modeForView(view: EditorView) {
  return vimModeForView(view, apiVersion);
}

function canTransliterateInView(view: EditorView): boolean {
  return allowsTransliteration(modeForView(view));
}

const candidateSession = StateField.define<CandidateSession | null>({
  create: () => null,
  update(value, transaction) {
    if (!allowsTransliteration(modeForState(transaction.startState))) return null;

    for (const effect of transaction.effects) {
      if (effect.is(sessionEffect)) return effect.value;
    }

    if (!transaction.docChanged) {
      if (!value) return null;
      const selection = transaction.newSelection.main;
      if (!selection.empty || selection.head !== value.to) return null;
      return value;
    }

    const userEvent = transaction.annotation(Transaction.userEvent) ?? "";
    const ranges: Array<{ from: number; to: number; text: string }> = [];
    transaction.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
      ranges.push({ from, to, text: inserted.toString() });
    });
    const selection = transaction.newSelection.main;
    const oneFreshAsciiLetter =
      transaction.isUserEvent("input.type") &&
      !transaction.isUserEvent("input.type.compose") &&
      ranges.length === 1 &&
      ranges[0].from === ranges[0].to &&
      /^[A-Za-z]$/.test(ranges[0].text) &&
      transaction.startState.selection.ranges.length === 1 &&
      transaction.startState.selection.main.empty &&
      transaction.startState.selection.main.head === ranges[0].from &&
      selection.empty;

    if (!oneFreshAsciiLetter) return null;

    const inserted = ranges[0];
    const state = transaction.startState;
    const line = state.doc.lineAt(inserted.from);
    const l02Fixture = /^(?:- (?:\[ \] )?|\| )?L02 /.test(line.text);
    const l04InsertFixture = /^L04 insert candidate:/.test(line.text);
    const l03TouchFixture = /^L03 touch candidate:/.test(line.text);
    if (
      state.field(editorInfoField, false)?.file?.path !== "Host-Probe.md" ||
      (!l02Fixture && !l03TouchFixture && !l04InsertFixture)
    ) return null;

    const adjacent = value && value.to === inserted.from && value.enterArmed === false;
    const from = adjacent ? value.from : inserted.from;
    const raw = adjacent ? value.raw + inserted.text : inserted.text;
    traceLater("session.typed", {
      rawLength: raw.length,
      inputEvent: userEvent,
      appended: Boolean(adjacent),
    });
    return {
      from,
      to: inserted.from + inserted.text.length,
      raw,
      selected: 0,
      popupVisible: true,
      enterArmed: false,
    };
  },
});

let traceLater: Trace = () => {};
let structuralCommitInProgress = false;

function annotationsFor(
  transaction: Transaction,
  effects: readonly StateEffect<unknown>[],
  extra: StateEffect<CandidateSession | null>,
  isolate: "before" | "after" | "full" | null,
) {
  const annotations = [
    Transaction.userEvent.of(transaction.annotation(Transaction.userEvent) ?? "input.type"),
    Transaction.time.of(transaction.annotation(Transaction.time) ?? Date.now()),
    Transaction.addToHistory.of(transaction.annotation(Transaction.addToHistory) ?? true),
  ];
  const remote = transaction.annotation(Transaction.remote);
  if (remote !== undefined) annotations.push(Transaction.remote.of(remote));
  const priorIsolation = transaction.annotation(isolateHistory);
  const chosenIsolation = isolate ?? priorIsolation;
  if (chosenIsolation) annotations.push(isolateHistory.of(chosenIsolation));
  return { annotations, effects: [...effects, extra] };
}

function chosenText(session: CandidateSession): string {
  return session.selected < CANDIDATES.length && session.raw.toLowerCase() === "namaste"
    ? CANDIDATES[session.selected]
    : session.raw;
}

function clearOrUpdate(
  view: EditorView,
  session: CandidateSession,
  change: Partial<CandidateSession>,
): void {
  view.dispatch({ effects: sessionEffect.of({ ...session, ...change }) });
}

function commitAsOwnTransaction(
  view: EditorView,
  session: CandidateSession,
  trace: Trace,
  reason: "hidden-tab" | "visible-tab" | "structural-enter",
): void {
  const text = chosenText(session);
  const cursor = session.from + text.length;
  if (text === session.raw) {
    view.dispatch({ effects: sessionEffect.of(null) });
  } else {
    structuralCommitInProgress = reason === "structural-enter";
    try {
      view.dispatch({
        changes: { from: session.from, to: session.to, insert: text },
        selection: { anchor: cursor },
        effects: sessionEffect.of(null),
        annotations: [
          Transaction.userEvent.of("input.complete"),
          Transaction.addToHistory.of(true),
          isolateHistory.of("full"),
        ],
        scrollIntoView: true,
      });
    } finally {
      structuralCommitInProgress = false;
    }
  }
  trace("l02.commit-before-host", {
    reason,
    candidateIndex: session.selected,
    committedNative: text !== session.raw,
    isolated: text === session.raw ? null : "full",
    delegatedKey:
      reason === "hidden-tab" ? "Tab" :
        reason === "structural-enter" ? "Enter" : null,
  });
}

function makeBoundaryInputHandler(trace: Trace) {
  return EditorView.inputHandler.of((view, from, to, text, insert) => {
    if (!canTransliterateInView(view)) {
      trace("l04.input-suspended", { mode: modeForView(view), inputPath: "input-handler" });
      return false;
    }

    const session = view.state.field(candidateSession);
    const boundary = text === " " || /^[,;:!?]$/.test(text);
    if (!session || !boundary) return false;
    if (from !== session.to || to !== session.to || !view.state.selection.main.empty) {
      trace("l02.input-fail-open", {
        reason: "boundary-range-or-selection-mismatch",
        boundary,
      });
      return false;
    }

    const host = insert();
    let hostChangeCount = 0;
    host.changes.iterChanges(() => { hostChangeCount += 1; });
    if (
      hostChangeCount !== 1 ||
      host.isUserEvent("input.type.compose") ||
      !host.isUserEvent("input.type")
    ) {
      trace("l02.input-fail-open", {
        reason: host.isUserEvent("input.type.compose")
          ? "composition"
          : !host.isUserEvent("input.type")
            ? "non-typing-default-input"
            : "multi-change-default-input",
        hostChangeCount,
      });
      return false;
    }

    const start = host.changes.mapPos(session.from, -1);
    const end = host.changes.mapPos(session.to, -1);
    if (host.newDoc.sliceString(start, end) !== session.raw) {
      trace("l02.input-fail-open", { reason: "raw-token-no-longer-matches" });
      return false;
    }

    const replacement = ChangeSet.of(
      { from: start, to: end, insert: chosenText(session) },
      host.newDoc.length,
    );
    const changes = host.changes.compose(replacement);
    const selection = host.newSelection.map(replacement);
    const effects = StateEffect.mapEffects(host.effects, replacement);
    const copied = annotationsFor(host, effects, sessionEffect.of(null), "full");
    view.dispatch({
      changes,
      selection,
      effects: copied.effects,
      annotations: copied.annotations,
      scrollIntoView: host.scrollIntoView,
    });
    assertionForLine(view);
    trace("l02.boundary-intercept", {
      boundary: text === " " ? "space" : "punctuation",
      inputHandlerDefaultChangeCount: hostChangeCount,
      mappedSelection: true,
      mappedEffects: host.effects.length,
      historyIsolation: "full",
      literal: chosenText(session) === session.raw,
    });
    return true;
  });
}

function enterTransactionFilter(trace: Trace) {
  return EditorState.transactionFilter.of((transaction) => {
    const session = transaction.startState.field(candidateSession, false);
    if (!session?.enterArmed || !transaction.docChanged ||
        !allowsTransliteration(modeForState(transaction.startState))) return transaction;
    if (transaction.isUserEvent("input.type.compose")) {
      trace("l02.enter-filter-fail-open", { reason: "composition", effectCount: transaction.effects.length });
      return transaction;
    }

    let hasNewlineAtBoundary = false;
    transaction.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
      if (
        fromA === session.to &&
        toA === session.to &&
        transaction.newDoc.sliceString(fromB, toB).startsWith("\n")
      ) hasNewlineAtBoundary = true;
    });
    const mappedFrom = transaction.changes.mapPos(session.from, -1);
    const mappedTo = transaction.changes.mapPos(session.to, -1);
    const rawSurvived = transaction.newDoc.sliceString(mappedFrom, mappedTo) === session.raw;
    if (!hasNewlineAtBoundary || !rawSurvived) {
      trace("l02.enter-filter-fail-open", {
        reason: !hasNewlineAtBoundary ? "no-host-newline-at-token-boundary" : "host-change-touched-token",
        changeCount: countChanges(transaction),
        effectCount: transaction.effects.length,
      });
      return transaction;
    }

    const replacement = ChangeSet.of(
      { from: mappedFrom, to: mappedTo, insert: chosenText(session) },
      transaction.newDoc.length,
    );
    const changes = transaction.changes.compose(replacement);
    const selection = transaction.newSelection.map(replacement);
    const syntheticEffectPositionBefore = transaction.changes.mapPos(session.to, 1);
    // Exercise the same mapping and dispatch as native effects on this fixture.
    const effects = StateEffect.mapEffects(
      [...transaction.effects, syntheticHostEnterEffect.of(syntheticEffectPositionBefore)],
      replacement,
    );
    const mappedSyntheticEffect = effects.find((effect) => effect.is(syntheticHostEnterEffect));
    const copied = annotationsFor(
      transaction,
      effects,
      sessionEffect.of(null),
      "full",
    );
    trace("l02.enter-filter-preserved", {
      hostChangeCount: countChanges(transaction),
      hostEffectCount: transaction.effects.length,
      selectionMapped: true,
      effectsMapped: effects.length,
      syntheticEffectPositionBefore,
      syntheticEffectPositionAfter: mappedSyntheticEffect?.value ?? null,
      syntheticEffectIsMappingProbe: true,
      historyIsolation: "full",
      knownAnnotationsCopied: ["userEvent", "time", "addToHistory", "remote", "isolateHistory"],
      hostAnnotationsEnumerated: false,
    });
    return {
      changes,
      selection,
      effects: copied.effects,
      annotations: copied.annotations,
      scrollIntoView: transaction.scrollIntoView,
    };
  });
}

function countChanges(transaction: Transaction): number {
  let count = 0;
  transaction.changes.iterChanges(() => { count += 1; });
  return count;
}

function l02Keymap(trace: Trace) {
  return Prec.lowest(keymap.of([
    {
      key: "ArrowDown",
      run: (view) => moveCandidate(view, 1, trace),
    },
    {
      key: "ArrowUp",
      run: (view) => moveCandidate(view, -1, trace),
    },
    {
      key: "Tab",
      run: (view) => {
        if (!canTransliterateInView(view)) {
          trace("l04.keymap-passed-through", { keyCategory: "tab", mode: modeForView(view) });
          return false;
        }

        const session = view.state.field(candidateSession);
        if (!session?.popupVisible) return false;
        commitAsOwnTransaction(view, session, trace, "visible-tab");
        trace("l02.keymap", { key: "Tab", popupVisible: true, consumed: true });
        return true;
      },
    },
  ]));
}

function moveCandidate(view: EditorView, direction: number, trace: Trace): boolean {
  if (!canTransliterateInView(view)) {
    trace("l04.keymap-passed-through", {
      keyCategory: direction > 0 ? "down" : "up",
      mode: modeForView(view),
    });
    return false;
  }

  const session = view.state.field(candidateSession);
  if (!session?.popupVisible) return false;
  const max = session.raw.toLowerCase() === "namaste" ? CANDIDATES.length : 0;
  const selected = Math.max(0, Math.min(max, session.selected + direction));
  clearOrUpdate(view, session, { selected });
  trace("l02.keymap", { key: direction > 0 ? "ArrowDown" : "ArrowUp", selected });
  return true;
}

function isStructuralLine(view: EditorView, session: CandidateSession): "list" | "task" | "table" | null {
  const line = view.state.doc.lineAt(session.from).text;
  if (/^\s*\|.*\|\s*$/.test(line) || /^L02 table (?:baseline|Enter):/.test(line)) return "table";
  if (/^\s*(?:[-*+]\s+\[[ xX]\]\s+|\d+[.)]\s+)/.test(line)) return "task";
  if (/^\s*(?:[-*+]\s+|\d+[.)]\s+)/.test(line)) return "list";
  return null;
}

function assertionForLine(view: EditorView): void {
  const selection = view.state.selection.main;
  if (!selection.empty) return;
  const line = view.state.doc.lineAt(selection.head);
  if (line.text.startsWith("L02 space: ") && line.text.endsWith("|")) {
    const expectedText = "L02 space: नमस्कार |";
    const expectedCursor = expectedText.indexOf("|");
    traceLater("assertion", {
      id: "space-exact-text-and-cursor",
      passed: line.text === expectedText && selection.head - line.from === expectedCursor,
      expectedCharactersUtf16: expectedText.length,
      actualCharactersUtf16: line.text.length,
      cursorUtf16: selection.head - line.from,
      expectedCursorUtf16: expectedCursor,
    });
  }
  if (line.text.startsWith("L02 punctuation: ") && line.text.endsWith("|")) {
    const expectedText = "L02 punctuation: नमस्ते,|";
    const expectedCursor = expectedText.indexOf("|");
    traceLater("assertion", {
      id: "punctuation-exact-text-and-cursor",
      passed: line.text === expectedText && selection.head - line.from === expectedCursor,
      expectedCharactersUtf16: expectedText.length,
      actualCharactersUtf16: line.text.length,
      cursorUtf16: selection.head - line.from,
      expectedCursorUtf16: expectedCursor,
    });
  }
  if (line.text.startsWith("L02 literal: ") && line.text.endsWith("|")) {
    const expectedText = "L02 literal: namaste |";
    const expectedCursor = expectedText.indexOf("|");
    traceLater("assertion", {
      id: "keep-english-exact-text-and-cursor",
      passed: line.text === expectedText && selection.head - line.from === expectedCursor,
      expectedCharactersUtf16: expectedText.length,
      actualCharactersUtf16: line.text.length,
      cursorUtf16: selection.head - line.from,
      expectedCursorUtf16: expectedCursor,
    });
  }
}

export function createL02BoundaryExtension(trace: Trace) {
  traceLater = (event, detail) => trace(`l02.${event}`, detail);
  return [
    candidateSession,
    makeBoundaryInputHandler(trace),
    enterTransactionFilter(trace),
    // Live Preview can relay a cell edit synchronously into the parent editor.
    // Some runtimes forward input.complete but omit the cell's isolation annotation.
    EditorState.transactionExtender.of((transaction) => {
      if (
        !structuralCommitInProgress || !transaction.docChanged ||
        !transaction.isUserEvent("input.complete") || transaction.annotation(isolateHistory)
      ) return null;
      trace("l02.relay-history-isolated");
      return { annotations: isolateHistory.of("full") };
    }),
    l02Keymap(trace),
    ViewPlugin.fromClass(class {
      private readonly panel: HTMLDivElement;
      private readonly keydownCapture: (event: KeyboardEvent) => void;
      private readonly keydownBubble: (event: KeyboardEvent) => void;
      private readonly keyup: (event: KeyboardEvent) => void;
      private readonly viewportChange: () => void;

      constructor(private readonly view: EditorView) {
        trace("l02.view-plugin-created", {
          viewDocumentIsTopDocument: view.dom.ownerDocument === document,
          bodyPresent: Boolean(view.dom.ownerDocument.body),
        });
        this.panel = view.dom.ownerDocument.createElement("div");
        this.panel.className = "lipi-l02-candidates";
        this.panel.setAttribute("role", "group");
        this.panel.setAttribute("aria-label", "Lipi touch candidate viewport prototype");
        Object.assign(this.panel.style, {
          position: "fixed",
          zIndex: "9999",
          display: "none",
          padding: "6px",
          borderRadius: "8px",
          background: "var(--background-primary)",
          border: "1px solid var(--background-modifier-border)",
          boxShadow: "0 3px 14px #0004",
          font: "var(--font-ui-small)",
        });
        view.dom.ownerDocument.body?.append(this.panel);
        trace("l02.candidate-panel-created", { attached: this.panel.isConnected });
        this.keydownCapture = (event) => {
          if (
            event.defaultPrevented || event.isComposing || this.view.composing ||
            event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
            this.view.state.readOnly
          ) return;
          if (!canTransliterateInView(this.view)) {
            if (event.key === "Enter" || event.key === "Tab") {
              trace("l04.keydown-passed-through", {
                keyCategory: event.key === "Enter" ? "enter" : "tab",
                mode: modeForView(this.view),
              });
            }
            return;
          }

          const session = this.view.state.field(candidateSession);
          if (!session) return;
          if (event.key === "Enter") {
            const structural = isStructuralLine(this.view, session);
            trace("l02.keydown-capture", {
              key: "Enter",
              popupVisible: session.popupVisible,
              lineKind: structural ?? "prose",
              defaultPreventedAtCapture: event.defaultPrevented,
            });
            if (structural) {
              commitAsOwnTransaction(this.view, session, trace, "structural-enter");
            } else {
              this.view.dispatch({ effects: sessionEffect.of({ ...session, enterArmed: true }) });
            }
            return;
          }
          if (event.key === "Tab" && !session.popupVisible) {
            trace("l02.keydown-capture", {
              key: "Tab",
              popupVisible: false,
              defaultPreventedAtCapture: event.defaultPrevented,
            });
            commitAsOwnTransaction(this.view, session, trace, "hidden-tab");
          }
        };
        this.keydownBubble = (event) => {
          if (event.key === "Enter" || event.key === "Tab") {
            trace("l02.keydown-bubble", {
              key: event.key,
              defaultPrevented: event.defaultPrevented,
              propagationStopped: event.cancelBubble,
            });
          }
        };
        this.keyup = (event) => {
          if (event.key !== "Enter") return;
          const session = this.view.state.field(candidateSession);
          if (session?.enterArmed) {
            trace("l02.enter-filter-fail-open", { reason: "host-produced-no-eligible-enter-transaction" });
            this.view.dispatch({ effects: sessionEffect.of({ ...session, enterArmed: false }) });
          }
        };
        this.viewportChange = () => this.render();
        view.dom.addEventListener("keydown", this.keydownCapture, true);
        view.dom.addEventListener("keydown", this.keydownBubble);
        view.dom.addEventListener("keyup", this.keyup);
        const ownerWindow = view.dom.ownerDocument.defaultView;
        ownerWindow?.visualViewport?.addEventListener("resize", this.viewportChange);
        ownerWindow?.visualViewport?.addEventListener("scroll", this.viewportChange);
        ownerWindow?.addEventListener("resize", this.viewportChange);
      }

      update(): void {
        this.render();
      }

      destroy(): void {
        trace("l02.view-plugin-destroyed", { panelConnected: this.panel.isConnected });
        this.view.dom.removeEventListener("keydown", this.keydownCapture, true);
        this.view.dom.removeEventListener("keydown", this.keydownBubble);
        this.view.dom.removeEventListener("keyup", this.keyup);
        const ownerWindow = this.view.dom.ownerDocument.defaultView;
        ownerWindow?.visualViewport?.removeEventListener("resize", this.viewportChange);
        ownerWindow?.visualViewport?.removeEventListener("scroll", this.viewportChange);
        ownerWindow?.removeEventListener("resize", this.viewportChange);
        this.panel.remove();
      }

      private render(): void {
        const active = this.view.state.field(candidateSession);
        if (!active?.popupVisible) {
          this.panel.style.display = "none";
          return;
        }

        this.view.requestMeasure({
          key: this,
          read: (view) => {
            const session = view.state.field(candidateSession);
            if (!session?.popupVisible) return null;
            const ownerWindow = view.dom.ownerDocument.defaultView;
            const touchMode = ownerWindow?.matchMedia?.("(pointer: coarse)").matches ?? false;
            if (touchMode) return { session, coords: null, touchMode: true };
            try {
              return { session, coords: view.coordsAtPos(session.to), touchMode: false };
            } catch {
              return { session, coords: null, touchMode: false };
            }
          },
          write: (measurement) => {
            if (!measurement || (!measurement.touchMode && !measurement.coords)) {
              this.panel.style.display = "none";
              trace("l02.candidate-panel-hidden", { reason: "missing-cursor-coordinates" });
              return;
            }
            if (!this.panel.isConnected) this.view.dom.ownerDocument.body?.append(this.panel);
            const { session, coords } = measurement;
            const ownerDocument = this.view.dom.ownerDocument;
            const ownerWindow = ownerDocument.defaultView;
            const viewport = ownerWindow?.visualViewport;
            const touchMode = measurement.touchMode;
            this.panel.replaceChildren();
            const options = session.raw.toLowerCase() === "namaste" ? CANDIDATES : [];
            options.forEach((candidate, index) => {
              this.addButton(candidate, index === session.selected, () => {
                clearOrUpdate(this.view, session, { selected: index });
                trace("l02.preview-selection", { optionIndex: index });
              });
            });
            this.addButton("Keep English", session.selected === CANDIDATES.length, () => {
              clearOrUpdate(this.view, session, { selected: CANDIDATES.length });
              trace("l02.preview-selection", { option: "keep-english" });
            });
            const hide = ownerDocument.createElement("button");
            hide.type = "button";
            hide.textContent = "Hide";
            hide.setAttribute("aria-label", "Hide candidate previews");
            hide.addEventListener("mousedown", (event) => event.preventDefault());
            hide.addEventListener("pointerdown", (event) => {
              if (event.pointerType === "touch") event.preventDefault();
            });
            hide.addEventListener("click", () => {
              clearOrUpdate(this.view, session, { popupVisible: false });
              trace("l02.popup", { visible: false });
            });
            this.panel.append(hide);
            this.panel.style.display = "flex";
            this.panel.style.gap = "4px";
            this.panel.style.flexWrap = "nowrap";
            this.panel.style.overflowX = touchMode ? "auto" : "visible";
            this.panel.style.maxWidth = touchMode ? "none" : "calc(100vw - 16px)";
            if (touchMode) {
              const left = viewport?.offsetLeft ?? 0;
              const top = viewport?.offsetTop ?? 0;
              const width = viewport?.width ?? ownerWindow?.innerWidth ?? 0;
              const height = viewport?.height ?? ownerWindow?.innerHeight ?? 0;
              this.panel.style.left = `${left}px`;
              this.panel.style.top = `${Math.max(top, top + height - 68)}px`;
              this.panel.style.width = `${width}px`;
              this.panel.style.height = "68px";
              this.panel.style.boxSizing = "border-box";
              this.panel.style.alignItems = "center";
              this.panel.style.paddingInline = "max(8px, env(safe-area-inset-left)) max(8px, env(safe-area-inset-right))";
              this.panel.style.paddingBlock = "8px";
              this.panel.style.touchAction = "pan-x";
              trace("l03.touch-candidate-viewport", {
                anchoredTo: "visual-viewport-bottom",
                visualViewportAvailable: Boolean(viewport),
                viewportWidth: Math.round(width),
                viewportHeight: Math.round(height),
                viewportOffsetLeft: Math.round(left),
                viewportOffsetTop: Math.round(top),
                controlCount: this.panel.querySelectorAll("button").length,
                minimumControlHeightPx: 48,
              });
            } else {
              this.panel.style.left = `${measurement.coords!.left}px`;
              this.panel.style.top = `${measurement.coords!.bottom + 4}px`;
              this.panel.style.width = "max-content";
              this.panel.style.height = "auto";
              this.panel.style.paddingInline = "6px";
              this.panel.style.paddingBlock = "6px";
            }
            trace("l02.candidate-panel-rendered", {
              visible: this.panel.isConnected && this.panel.style.display !== "none",
              buttonCount: this.panel.querySelectorAll("button").length,
              cursorPosition: session.to,
            });
          },
        });
      }

      private addButton(label: string, selected: boolean, onClick: () => void): void {
        const button = this.view.dom.ownerDocument.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.setAttribute("aria-pressed", String(selected));
        button.style.border = selected ? "2px solid var(--interactive-accent)" : "1px solid var(--background-modifier-border)";
        button.style.borderRadius = "5px";
        button.style.padding = "4px 10px";
        button.style.minHeight = "48px";
        button.style.flex = "0 0 auto";
        button.addEventListener("mousedown", (event) => event.preventDefault());
        button.addEventListener("pointerdown", (event) => {
          if (event.pointerType === "touch") event.preventDefault();
        });
        button.addEventListener("click", onClick);
        this.panel.append(button);
      }
    }),
  ];
}

export function clearL02CandidateSession(view: EditorView): void {
  if (view.state.field(candidateSession, false)) {
    view.dispatch({ effects: sessionEffect.of(null) });
  }
}

export function dismissL02CandidateSession(view: EditorView): boolean {
  const session = view.state.field(candidateSession, false);
  if (!session || !session.popupVisible) return false;
  view.dispatch({
    effects: sessionEffect.of({
      ...session,
      selected: CANDIDATES.length,
      popupVisible: false,
    }),
  });
  return true;
}
