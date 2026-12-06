import { Transaction } from "@codemirror/state";
import { ViewPlugin, type EditorView, type ViewUpdate } from "@codemirror/view";
import { editorInfoField } from "obsidian";

type Trace = (event: string, detail?: Record<string, unknown>) => void;
type CompositionPhase = "idle" | "composing" | "settling";

function keyClass(key: string): string {
  if (key === "Enter") return "enter";
  if (key === "Backspace") return "backspace";
  if (key === "Dead") return "dead-key";
  if (key === "Process" || key === "Unidentified") return "ime-process-key";
  if (/^[A-Za-z]$/.test(key)) return "ascii-letter";
  if (key.length === 1) return "other-printable";
  return "non-printing";
}

function targetRangeSummary(event: InputEvent): Record<string, unknown> {
  if (typeof event.getTargetRanges !== "function") return { supported: false };
  try {
    const ranges = event.getTargetRanges();
    return {
      supported: true,
      count: ranges.length,
      lengths: ranges.slice(0, 8).map((range) => range.endOffset - range.startOffset),
      omittedCount: Math.max(0, ranges.length - 8),
    };
  } catch {
    return { supported: true, readFailed: true };
  }
}

function fixtureMode(view: EditorView, position: number): "raw" | "fallback" | null {
  if (view.state.field(editorInfoField, false)?.file?.path !== "Host-Probe.md") return null;
  const text = view.state.doc.lineAt(Math.min(position, view.state.doc.length)).text;
  if (text.startsWith("L03 raw ")) return "raw";
  if (text.startsWith("L03 fallback ")) return "fallback";
  return null;
}

function isL03Fixture(view: EditorView): boolean {
  if (view.state.field(editorInfoField, false)?.file?.path !== "Host-Probe.md") return false;
  const position = view.state.selection.main.head;
  return view.state.doc.lineAt(Math.min(position, view.state.doc.length)).text.startsWith("L03 ");
}

function summarizeTransaction(transaction: Transaction): Record<string, unknown> {
  const changes: Array<{ from: number; to: number; insertedLength: number }> = [];
  const insertedParts: string[] = [];
  transaction.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    changes.push({ from, to, insertedLength: inserted.length });
    insertedParts.push(inserted.toString());
  });

  const before = transaction.startState.selection.main;
  const after = transaction.newSelection.main;
  const inputEvent = transaction.annotation(Transaction.userEvent) ?? null;
  const insertedText = insertedParts.join("");
  const eligibleFreshAscii =
    inputEvent === "input.type" &&
    changes.length === 1 &&
    changes[0].from === changes[0].to &&
    /^[A-Za-z]$/.test(insertedText) &&
    transaction.startState.selection.ranges.length === 1 &&
    before.empty && before.head === changes[0].from &&
    after.empty;

  return {
    userEvent: inputEvent,
    changeCount: changes.length,
    changedRanges: changes.map(({ from, to, insertedLength }) => ({
      removedLength: to - from,
      insertedLength,
    })),
    beforeSelectionEmpty: before.empty,
    afterSelectionEmpty: after.empty,
    eligibleFreshAscii,
    classification: transaction.isUserEvent("input.type.compose")
      ? "native-composition"
      : eligibleFreshAscii
        ? "fresh-single-ascii"
        : transaction.docChanged
          ? "uncertain-or-non-eligible"
          : "selection-or-metadata-only",
  };
}

/**
 * L03 is deliberately an observer/classifier, not a transaction mutator.
 * The transaction-fallback predicate is emitted for side-by-side comparison
 * with the raw path. No input is rewritten while device ordering is unknown.
 */
export function createL03CompositionExtension(trace: Trace) {
  return ViewPlugin.fromClass(class {
    private phase: CompositionPhase = "idle";
    private compositionGeneration = 0;
    private compositionTransactionCount = 0;
    private freshKeyStart: { state: EditorView["state"]; letter: string } | null = null;
    private readonly onCompositionStart: (event: CompositionEvent) => void;
    private readonly onCompositionUpdate: (event: CompositionEvent) => void;
    private readonly onCompositionEnd: (event: CompositionEvent) => void;
    private readonly onBeforeInput: EventListener;
    private readonly onInput: EventListener;
    private readonly onKeyDown: (event: KeyboardEvent) => void;
    private readonly onKeyUp: (event: KeyboardEvent) => void;
    private readonly onViewportChange: () => void;

    constructor(private readonly view: EditorView) {
      this.onCompositionStart = (event) => {
        if (!isL03Fixture(this.view)) return;
        this.compositionGeneration += 1;
        this.compositionTransactionCount = 0;
        this.freshKeyStart = null;
        this.phase = "composing";
        trace("l03.dom.compositionstart", {
          generation: this.compositionGeneration,
          dataLength: event.data.length,
          trusted: event.isTrusted,
        });
      };
      this.onCompositionUpdate = (event) => {
        if (!isL03Fixture(this.view)) return;
        trace("l03.dom.compositionupdate", {
          generation: this.compositionGeneration,
          dataLength: event.data.length,
          trusted: event.isTrusted,
        });
      };
      this.onCompositionEnd = (event) => {
        if (!isL03Fixture(this.view)) return;
        this.phase = "settling";
        trace("l03.dom.compositionend", {
          generation: this.compositionGeneration,
          dataLength: event.data.length,
          trusted: event.isTrusted,
          compositionTransactionsBeforeEnd: this.compositionTransactionCount,
          settlingGuard: "awaiting-tagged-transaction-or-distinct-key",
        });
      };
      this.onBeforeInput = (event) => this.recordInputEvent("beforeinput", event as InputEvent);
      this.onInput = (event) => this.recordInputEvent("input", event as InputEvent);
      this.onKeyDown = (event) => this.recordKeyEvent("keydown", event);
      this.onKeyUp = (event) => this.recordKeyEvent("keyup", event);
      this.onViewportChange = () => this.recordViewport("change");

      const ownerWindow = view.dom.ownerDocument.defaultView;
      view.dom.addEventListener("compositionstart", this.onCompositionStart, true);
      view.dom.addEventListener("compositionupdate", this.onCompositionUpdate, true);
      view.dom.addEventListener("compositionend", this.onCompositionEnd, true);
      view.dom.addEventListener("beforeinput", this.onBeforeInput, true);
      view.dom.addEventListener("input", this.onInput, true);
      view.dom.addEventListener("keydown", this.onKeyDown, true);
      view.dom.addEventListener("keyup", this.onKeyUp, true);
      ownerWindow?.visualViewport?.addEventListener("resize", this.onViewportChange);
      ownerWindow?.visualViewport?.addEventListener("scroll", this.onViewportChange);
      ownerWindow?.addEventListener("resize", this.onViewportChange);
      trace("l03.view-probe-created", {
        visualViewportAvailable: Boolean(ownerWindow?.visualViewport),
        coarsePointer: ownerWindow?.matchMedia?.("(pointer: coarse)").matches ?? false,
      });
    }

    update(update: ViewUpdate): void {
      if (!update.docChanged) return;
      for (const transaction of update.transactions) {
        if (!transaction.docChanged) continue;
        const position = transaction.startState.selection.main.head;
        const mode = fixtureMode(update.view, position);
        if (!mode) continue;

        const summary = summarizeTransaction(transaction);
        if (transaction.isUserEvent("input.type.compose")) this.compositionTransactionCount += 1;
        const keyStart = this.freshKeyStart;
        this.freshKeyStart = null;
        const keyMatches = keyStart?.state === transaction.startState &&
          summary.eligibleFreshAscii &&
          transaction.newDoc.sliceString(position, position + 1) === keyStart.letter;
        if (this.phase === "settling" && keyMatches && !update.view.composing) {
          this.phase = "idle";
          trace("l03.settling-guard-observed", {
            generation: this.compositionGeneration,
            resolution: "matching-distinct-ascii-key",
          });
        }
        if (summary.eligibleFreshAscii && (this.phase !== "idle" || update.view.composing)) {
          summary.eligibleFreshAscii = false;
          summary.classification = "composition-settling";
        }
        trace(mode === "raw" ? "l03.raw-transaction" : "l03.fallback-classification", {
          generation: this.compositionGeneration,
          phase: this.phase,
          ...summary,
          fallbackAction: "pass-through",
        });

        // Keep explicitly composition-tagged transactions raw even when they
        // arrive after compositionend; only the probe phase is resolved here.
        if (transaction.isUserEvent("input.type.compose") && this.phase === "settling") {
          this.phase = "idle";
          trace("l03.settling-guard-observed", {
            generation: this.compositionGeneration,
            resolution: "post-composition-compose-transaction",
          });
        }
      }
    }

    destroy(): void {
      const ownerWindow = this.view.dom.ownerDocument.defaultView;
      this.view.dom.removeEventListener("compositionstart", this.onCompositionStart, true);
      this.view.dom.removeEventListener("compositionupdate", this.onCompositionUpdate, true);
      this.view.dom.removeEventListener("compositionend", this.onCompositionEnd, true);
      this.view.dom.removeEventListener("beforeinput", this.onBeforeInput, true);
      this.view.dom.removeEventListener("input", this.onInput, true);
      this.view.dom.removeEventListener("keydown", this.onKeyDown, true);
      this.view.dom.removeEventListener("keyup", this.onKeyUp, true);
      ownerWindow?.visualViewport?.removeEventListener("resize", this.onViewportChange);
      ownerWindow?.visualViewport?.removeEventListener("scroll", this.onViewportChange);
      ownerWindow?.removeEventListener("resize", this.onViewportChange);
      trace("l03.view-probe-destroyed", { generation: this.compositionGeneration });
    }

    private recordInputEvent(name: "beforeinput" | "input", event: InputEvent): void {
      if (!isL03Fixture(this.view)) return;
      if (event.inputType !== "insertText" || event.isComposing) this.freshKeyStart = null;
      trace(`l03.dom.${name}`, {
        generation: this.compositionGeneration,
        phase: this.phase,
        inputType: event.inputType || "unknown",
        isComposing: event.isComposing,
        dataLength: event.data?.length ?? null,
        targetRanges: targetRangeSummary(event),
        trusted: event.isTrusted,
        defaultPrevented: event.defaultPrevented,
      });
    }

    private recordKeyEvent(name: "keydown" | "keyup", event: KeyboardEvent): void {
      this.freshKeyStart = null;
      if (!isL03Fixture(this.view)) return;
      if (name === "keydown" && this.phase === "settling" && /^[A-Za-z]$/.test(event.key) &&
          !event.isComposing && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey &&
          !event.defaultPrevented && !this.view.composing) {
        this.freshKeyStart = { state: this.view.state, letter: event.key };
      }
      if (!["enter", "backspace", "dead-key", "ime-process-key", "ascii-letter"].includes(keyClass(event.key))) return;
      trace(`l03.dom.${name}`, {
        generation: this.compositionGeneration,
        phase: this.phase,
        keyClass: keyClass(event.key),
        isComposing: event.isComposing,
        repeat: event.repeat,
        trusted: event.isTrusted,
        modifiers: {
          shift: event.shiftKey,
          alt: event.altKey,
          ctrl: event.ctrlKey,
          meta: event.metaKey,
        },
      });
    }

    private recordViewport(reason: string): void {
      if (!isL03Fixture(this.view)) return;
      const ownerWindow = this.view.dom.ownerDocument.defaultView;
      const viewport = ownerWindow?.visualViewport;
      trace("l03.viewport", {
        reason,
        width: Math.round(viewport?.width ?? ownerWindow?.innerWidth ?? 0),
        height: Math.round(viewport?.height ?? ownerWindow?.innerHeight ?? 0),
        offsetLeft: Math.round(viewport?.offsetLeft ?? 0),
        offsetTop: Math.round(viewport?.offsetTop ?? 0),
        scale: viewport?.scale ?? 1,
      });
    }
  });
}
