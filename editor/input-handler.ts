import type { EditorState, StateField } from "@codemirror/state";
import type { EditorView as CMEditorView, ViewUpdate } from "@codemirror/view";
import { Transaction } from "./cm-state.ts";
import { EditorView, ViewPlugin } from "./cm-view.ts";
import { classifyMarkdownContext } from "./context.ts";
import {
  activeSessionToken,
  hasWordNeighbor,
  pauseSession,
  sessionAcceptsTypedInput,
  sessionCanResumeComposition,
  sessionInput,
  type createSessionField,
} from "./session-field.ts";

type SessionField = ReturnType<typeof createSessionField>;
type GuardPhase = "idle" | "composing" | "settling";

interface FreshKey {
  readonly state: EditorState;
  readonly letter: string;
}

type InputView = Pick<CMEditorView, "state" | "dispatch" | "composing" | "dom">;

function exactTypedInsertion(
  view: InputView,
  from: number,
  to: number,
  text: string,
  transaction: Transaction,
): boolean {
  if (transaction.startState !== view.state || transaction.annotation(Transaction.userEvent) !== "input.type" ||
      transaction.startState.readOnly || transaction.effects.length > 0 || !/^[A-Za-z]$/.test(text)) return false;
  const before = transaction.startState.selection;
  const after = transaction.newSelection;
  if (before.ranges.length !== 1 || !before.main.empty || before.main.head !== from || from !== to ||
      after.ranges.length !== 1 || !after.main.empty) return false;

  let count = 0;
  let matches = false;
  transaction.changes.iterChanges((changeFrom, changeTo, newFrom, newTo, inserted) => {
    count += 1;
    matches = changeFrom === from && changeTo === to && newFrom === from && newTo === from + 1 &&
      inserted.toString() === text;
  });
  return count === 1 && matches && after.main.head === from + 1;
}

function ownedTransaction(transaction: Transaction, resume: boolean) {
  const time = transaction.annotation(Transaction.time);
  const addToHistory = transaction.annotation(Transaction.addToHistory);
  const annotations = [
    Transaction.userEvent.of("input.type"),
    ...(time === undefined ? [] : [Transaction.time.of(time)]),
    ...(addToHistory === undefined ? [] : [Transaction.addToHistory.of(addToHistory)]),
  ];
  return transaction.startState.update({
    changes: transaction.changes,
    selection: transaction.newSelection,
    effects: [...(resume ? [pauseSession.of(null)] : []), sessionInput.of("letter")],
    annotations,
    scrollIntoView: transaction.scrollIntoView,
  });
}

/** Per-view owner for fresh typed input and native composition settlement. */
export class InputOwnership {
  private readonly view: InputView;
  private readonly field: SessionField;
  private phase: GuardPhase = "idle";
  private sawPostEndCompositionTransaction = false;
  private pauseBeforeComposition: string | null = null;
  private freshKey: FreshKey | null = null;
  private generation = 0;
  private destroyed = false;
  private readonly onCompositionStart: () => void;
  private readonly onCompositionEnd: () => void;
  private readonly onKeyDown: (event: KeyboardEvent) => void;

  constructor(
    view: InputView,
    field: SessionField,
    listenForDomEvents = true,
  ) {
    this.view = view;
    this.field = field;
    this.onCompositionStart = () => this.startComposition();
    this.onCompositionEnd = () => this.endComposition();
    this.onKeyDown = (event) => this.recordFreshKey(event);
    if (listenForDomEvents) {
      view.dom.addEventListener("compositionstart", this.onCompositionStart, true);
      view.dom.addEventListener("compositionend", this.onCompositionEnd, true);
      view.dom.addEventListener("keydown", this.onKeyDown, true);
    }
  }

  startComposition(): void {
    if (this.destroyed) return;
    const session = this.view.state.field(this.field, false);
    this.pauseBeforeComposition = session?.pauseReason === "composition" ? null : session?.pauseReason ?? null;
    this.generation += 1;
    this.phase = "composing";
    this.sawPostEndCompositionTransaction = false;
    this.freshKey = null;
    this.view.dispatch({ effects: pauseSession.of("composition") });
  }

  endComposition(): void {
    if (this.destroyed || this.phase !== "composing") return;
    this.phase = "settling";
    this.freshKey = null;
  }

  recordFreshKey(event: KeyboardEvent): void {
    this.freshKey = null;
    if (this.destroyed || this.phase !== "settling" || event.isComposing || event.repeat ||
        !event.isTrusted || event.ctrlKey || event.metaKey || event.altKey || !/^[A-Za-z]$/.test(event.key)) return;
    const target = event.target;
    if (target && !this.view.dom.contains(target as Node)) return;
    this.freshKey = { state: this.view.state, letter: event.key };
  }

  update(update: ViewUpdate): void {
    if (this.destroyed) return;
    for (const transaction of update.transactions) {
      const userEvent = transaction.annotation(Transaction.userEvent);
      if (userEvent === "input.type.compose") {
        if (this.phase === "settling") {
          this.sawPostEndCompositionTransaction = true;
          this.freshKey = null;
          this.scheduleResume();
        }
      } else if (transaction.docChanged && this.phase === "settling") {
        this.freshKey = null;
      }
    }
  }

  handleInput(from: number, to: number, text: string, insert: () => Transaction): boolean {
    if (this.destroyed || this.phase === "composing" || this.view.composing) return false;

    const transaction = insert();
    const resume = this.phase === "settling";
    const key = this.freshKey;
    const canResume = resume && this.pauseBeforeComposition === null && key !== null &&
      key.state === this.view.state && key.letter === text;
    if (resume && !canResume) {
      if (key && transaction.startState === key.state) {
        this.freshKey = null;
        if (this.pauseBeforeComposition !== null) this.scheduleResume(false);
      }
      return false;
    }

    if (!exactTypedInsertion(this.view, from, to, text, transaction)) {
      if (resume) this.freshKey = null;
      return false;
    }

    const session = this.view.state.field(this.field, false);
    if (!session) return false;
    const token = activeSessionToken(session);
    if (!sessionAcceptsTypedInput(session) && !(canResume && sessionCanResumeComposition(session))) {
      if (canResume) this.scheduleResume(false);
      return false;
    }
    if (token && (token.to !== from || token.raw.length !== token.to - token.from ||
        this.view.state.doc.sliceString(token.from, token.to) !== token.raw)) return false;
    if (!token && hasWordNeighbor(this.view.state.doc, from)) return false;

    const context = classifyMarkdownContext(this.view.state, {
      from: token?.from ?? from,
      to: from,
    });
    if (context.kind !== "prose") {
      if (canResume) this.scheduleResume(false);
      return false;
    }

    if (resume) {
      this.phase = "idle";
      this.freshKey = null;
    }
    this.view.dispatch(ownedTransaction(transaction, resume));
    return true;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.generation += 1;
    this.view.dom.removeEventListener("compositionstart", this.onCompositionStart, true);
    this.view.dom.removeEventListener("compositionend", this.onCompositionEnd, true);
    this.view.dom.removeEventListener("keydown", this.onKeyDown, true);
  }

  private scheduleResume(requireComposition = true): void {
    const generation = this.generation;
    queueMicrotask(() => {
      if (this.destroyed || generation !== this.generation || this.phase !== "settling" ||
          this.view.composing || (requireComposition && !this.sawPostEndCompositionTransaction)) return;
      this.phase = "idle";
      this.freshKey = null;
      const session = this.view.state.field(this.field, false);
      if (session?.pauseReason === "composition") {
        this.view.dispatch({ effects: pauseSession.of(this.pauseBeforeComposition) });
      }
    });
  }
}

export function typedInputExtension(field: SessionField) {
  const ownerPlugin = ViewPlugin.define((view) => new InputOwnership(view, field));
  return [
    ownerPlugin,
    EditorView.inputHandler.of((view, from, to, text, insert) =>
      view.plugin(ownerPlugin)?.handleInput(from, to, text, insert) ?? false),
  ];
}

