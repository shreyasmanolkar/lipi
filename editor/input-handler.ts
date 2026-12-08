import type { EditorState } from "@codemirror/state";
import type { Annotation as AnnotationValue } from "@codemirror/state";
import type { EditorView as CMEditorView, ViewUpdate } from "@codemirror/view";
import { Prec, Transaction } from "./cm-state.ts";
import { EditorView, ViewPlugin, keymap } from "./cm-view.ts";
import { deleteCharBackward, isolateHistory } from "./cm-commands.ts";
import { classifyMarkdownContext } from "./context.ts";
import { settingsFromState } from "./editor-settings.ts";
import type { NativeLanguage } from "../settings.ts";
import type { LocalEngine } from "../engine/types.ts";
import { createLocalEngine } from "../engine/local-engine.ts";
import { hasForeignTooltipOwner } from "./candidate-tooltip.ts";
import { cancelLiveSession, commitExplicitCandidate, dispatchCommit, isBoundaryText, pluginOrigin, revertLastConversion, stageProvisionalPeriod } from "./commit-builder.ts";
import { allowsTransliteration, vimModeForView } from "./vim-mode.ts";
import {
  activeSessionToken,
  automaticCandidate,
  hasWordNeighbor,
  keepLiteral,
  pauseSession,
  provisionalPeriodToken,
  selectedCandidate,
  sessionStamp,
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

function packReady(engine: LocalEngine, language: NativeLanguage): boolean {
  const resourceAware = engine as LocalEngine & {
    status?: (language: NativeLanguage) => { status: string };
    userDataReady?: (language: NativeLanguage) => boolean;
  };
  return resourceAware.userDataReady?.(language) === true ||
    !resourceAware.status || resourceAware.status(language).status === "ready";
}

function exactTypedInsertion(
  view: InputView,
  from: number,
  to: number,
  text: string,
  transaction: Transaction,
): boolean {
  if (transaction.startState !== view.state || transaction.annotation(Transaction.userEvent) !== "input.type" ||
      transaction.startState.readOnly || transaction.effects.length > 0 || transaction.annotation(pluginOrigin) ||
      !/^(?:[A-Za-z]|['-])$/.test(text)) return false;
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

function ownedTransaction(transaction: Transaction, resume: boolean, input: "letter" | "joiner") {
  const time = transaction.annotation(Transaction.time);
  const addToHistory = transaction.annotation(Transaction.addToHistory);
  const annotations = [
    Transaction.userEvent.of("input.type"),
    pluginOrigin.of("owned-input"),
    ...(time === undefined ? [] : [Transaction.time.of(time)]),
    ...(addToHistory === undefined ? [] : [Transaction.addToHistory.of(addToHistory)]),
  ];
  return transaction.startState.update({
    changes: transaction.changes,
    selection: transaction.newSelection,
    effects: [...(resume ? [pauseSession.of(null)] : []), sessionInput.of(input)],
    annotations,
    scrollIntoView: transaction.scrollIntoView,
  });
}

/** Per-view owner for fresh typed input and native composition settlement. */
export class InputOwnership {
  private readonly view: InputView;
  private readonly field: SessionField;
  private readonly engine: LocalEngine;
  private readonly hostApiVersion: string;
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
    engine: LocalEngine = createLocalEngine(),
    hostApiVersion = "",
  ) {
    this.view = view;
    this.field = field;
    this.engine = engine;
    this.hostApiVersion = hostApiVersion;
    this.onCompositionStart = () => this.startComposition();
    this.onCompositionEnd = () => this.endComposition();
    this.onKeyDown = (event) => {
      this.recordFreshKey(event);
      if (event.key === "Escape" && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
        this.handleEscape(event);
      }
      if (event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
        this.handleEnter(event);
      }
    };
    if (listenForDomEvents) {
      view.dom.addEventListener("compositionstart", this.onCompositionStart, true);
      view.dom.addEventListener("compositionend", this.onCompositionEnd, true);
      view.dom.addEventListener("keydown", this.onKeyDown, true);
    }
  }

  startComposition(): void {
    if (this.destroyed || !this.inputAllowed()) return;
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
    if (this.destroyed || !this.inputAllowed() || this.phase !== "settling" || event.isComposing || event.repeat ||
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
    if (this.destroyed || !this.inputAllowed() || this.phase === "composing" || this.view.composing) return false;

    if (!/^(?:[A-Za-z]|['-])$/.test(text)) return false;
    const isLetter = /^[A-Za-z]$/.test(text);
    const current = this.view.state.field(this.field, false);
    if (current?.mode.enabled && !packReady(this.engine, current.mode.language)) return false;
    const currentToken = current ? activeSessionToken(current) : null;
    const joiner = !isLetter && current?.phase === "Collecting" && currentToken !== null &&
      this.engine.canContinueToken(current.mode.language, currentToken.raw + text);
    if (!isLetter && !joiner) return false;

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
    if (session.phase === "ProvisionalPeriod") return false;
    if (!sessionAcceptsTypedInput(session) && !(canResume && sessionCanResumeComposition(session))) {
      if (canResume) this.scheduleResume(false);
      return false;
    }
    if (token && (token.to !== from || token.raw.length !== token.to - token.from ||
        this.view.state.doc.sliceString(token.from, token.to) !== token.raw)) return false;
    if (token && isLetter && session.phase === "Collecting" && (token.raw.includes("-") || token.raw.includes("'"))) {
      if (!this.engine.canContinueToken(session.mode.language, token.raw + text)) return false;
    }
    if (!token && hasWordNeighbor(this.view.state.doc, from)) return false;

    const context = classifyMarkdownContext(this.view.state, {
      from: token?.from ?? from,
      to: from,
      boundary: text,
    });
    if (context.kind !== "prose") {
      if (canResume) this.scheduleResume(false);
      return false;
    }

    if (resume) {
      this.phase = "idle";
      this.freshKey = null;
    }
    this.view.dispatch(ownedTransaction(transaction, resume, joiner ? "joiner" : "letter"));
    return true;
  }

  /** Transform one normal input delimiter while retaining its exact host insertion. */
  handleBoundaryInput(from: number, to: number, text: string, insert: () => Transaction): boolean {
    if (this.destroyed || !this.inputAllowed() || this.phase === "composing" || this.view.composing || !isBoundaryText(text)) return false;
    const state = this.view.state;
    const session = state.field(this.field, false);
    if (!session || (session.phase !== "Collecting" && session.phase !== "ProvisionalPeriod")) return false;
    if (!packReady(this.engine, session.mode.language)) return false;
    const token = session.phase === "Collecting" ? session.token : provisionalPeriodToken(session)!;
    const stamp = sessionStamp(session);
    const expectedCursor = session.phase === "ProvisionalPeriod" ? session.periodAt + 1 : token.to;
    if (!stamp || from !== expectedCursor || to !== expectedCursor || state.readOnly ||
        state.selection.ranges.length !== 1 || !state.selection.main.empty || state.selection.main.head !== expectedCursor ||
        state.doc.sliceString(token.from, token.to) !== token.raw) return false;

    const context = classifyMarkdownContext(state, {
      from: token.from,
      to: token.to,
      ...(session.phase === "Collecting" ? { boundary: text } : {}),
    });
    if (context.kind === "protected" || context.kind === "pause") return false;

    const base = insert();
    if (text === "." && session.phase === "Collecting") {
      if (session.candidateChoiceExplicit && session.candidateId) {
        if (dispatchCommit(this.view, this.field, {
          intent: "explicit", candidateId: session.candidateId, expectedStamp: stamp, base, boundary: text,
        })) return true;
      }
      return stageProvisionalPeriod(this.view, this.field, base, stamp);
    }

    if (dispatchCommit(this.view, this.field, { intent: "automatic", expectedStamp: stamp, base, boundary: text })) return true;
    return false;
  }

  /** Commit before the host's Enter binding runs, then leave that event untouched. */
  handleEnter(event?: KeyboardEvent): boolean {
    if (this.destroyed || !this.inputAllowed() || this.phase === "composing" || this.view.composing ||
        event?.isComposing || event?.keyCode === 229 || event?.defaultPrevented || modified(event) ||
        hasForeignTooltipOwner(this.view.state)) return false;
    const session = this.view.state.field(this.field, false);
    if (!session || (session.phase !== "Collecting" && session.phase !== "Literal" && session.phase !== "ProvisionalPeriod")) return false;
    if ((session.phase === "Collecting" || session.phase === "ProvisionalPeriod") &&
        session.activeCandidateIndex === session.candidates.length) {
      const stamp = sessionStamp(session);
      if (stamp) this.view.dispatch({ effects: keepLiteral.of(stamp) });
      return false;
    }
    if (session.phase === "Literal") {
      cancelLiveSession(this.view, this.field);
      return false;
    }
    const stamp = sessionStamp(session);
    const committed = stamp !== null && dispatchCommit(this.view, this.field, {
      intent: "automatic", expectedStamp: stamp, userEvent: "input.complete",
    });
    if (!committed) cancelLiveSession(this.view, this.field);
    return committed;
  }

  /** Mark the active raw token literal while allowing Escape to reach the host. */
  handleEscape(event?: KeyboardEvent): boolean {
    if (this.destroyed || !this.inputAllowed() || this.phase === "composing" || this.view.composing ||
        event?.isComposing || event?.keyCode === 229 || event?.defaultPrevented || modified(event) ||
        hasForeignTooltipOwner(this.view.state)) return false;
    const session = this.view.state.field(this.field, false);
    if (!session) return false;
    if (session.phase === "ProvisionalPeriod") {
      cancelLiveSession(this.view, this.field);
      return true;
    }
    if (session.phase !== "Collecting") return false;
    const stamp = sessionStamp(session);
    if (!stamp) return false;
    this.view.dispatch({ effects: keepLiteral.of(stamp) });
    return true;
  }

  /** Lowest-priority Tab ownership: a selected visible row commits; hidden mode delegates Tab. */
  handleTab(event?: KeyboardEvent): boolean {
    if (this.destroyed || !this.inputAllowed() || this.phase === "composing" || this.view.composing ||
        modified(event) || event?.isComposing || event?.keyCode === 229 || hasForeignTooltipOwner(this.view.state)) return false;
    const session = this.view.state.field(this.field, false);
    if (!session || (session.phase !== "Collecting" && session.phase !== "ProvisionalPeriod")) return false;
    const popupVisible = settingsFromState(this.view.state).candidatePopup || session.manualPopup;
    if (popupVisible) {
      if (!settingsFromState(this.view.state).candidateNavigationKeys) return false;
      if (session.activeCandidateIndex === session.candidates.length) {
        const stamp = sessionStamp(session);
        if (!stamp) return false;
        this.view.dispatch({ effects: keepLiteral.of(stamp) });
        return true;
      }
      if (!session.candidateChoiceExplicit || !selectedCandidate(session)) return false;
      const stamp = sessionStamp(session);
      return stamp !== null && commitExplicitCandidate(this.view, this.field, session.candidateId!, stamp);
    }
    if (automaticCandidate(session)) {
      // The conversion is isolated, but false delegates Tab to indentation/navigation.
      const stamp = sessionStamp(session);
      if (stamp) dispatchCommit(this.view, this.field, {
        intent: "automatic", expectedStamp: stamp, honorExplicitSelection: false, userEvent: "input.complete",
      });
    }
    return false;
  }

  /** Own only active Latin deletion and a validated smart recovery; otherwise delegate. */
  handleBackspace(): boolean {
    if (this.destroyed || !this.inputAllowed() || this.phase === "composing" || this.view.composing) return false;
    const state = this.view.state;
    const session = state.field(this.field, false);
    if (!session || state.readOnly || state.selection.ranges.length !== 1 || !state.selection.main.empty) return false;
    const cursor = state.selection.main.head;

    if (session.recovery && settingsFromState(state).smartBackspace && cursor === session.recovery.to &&
        session.recovery.cursor === cursor && state.doc.sliceString(session.recovery.from, session.recovery.to) === session.recovery.converted) {
      return revertLastConversion(this.view, this.field, true);
    }

    if ((session.phase === "Collecting" || session.phase === "Literal") && cursor === session.token.to &&
        cursor > session.token.from && state.doc.sliceString(session.token.from, session.token.to) === session.token.raw) {
      return deleteBackwardWithSession(this.view, this.field);
    }

    if (session.phase === "ProvisionalPeriod" && cursor === session.periodAt + 1 &&
        state.doc.sliceString(session.periodAt, session.periodAt + 1) === ".") {
      return deleteBackwardWithSession(this.view, this.field);
    }
    return false;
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
      if (this.destroyed || !this.inputAllowed() || generation !== this.generation || this.phase !== "settling" ||
          this.view.composing || (requireComposition && !this.sawPostEndCompositionTransaction)) return;
      this.phase = "idle";
      this.freshKey = null;
      const session = this.view.state.field(this.field, false);
      if (session?.pauseReason === "composition") {
        this.view.dispatch({ effects: pauseSession.of(this.pauseBeforeComposition) });
      }
    });
  }

  private inputAllowed(): boolean {
    return allowsTransliteration(vimModeForView(this.view as CMEditorView, this.hostApiVersion));
  }
}

function modified(event?: KeyboardEvent): boolean {
  return Boolean(event && (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey));
}

function deleteBackwardWithSession(view: InputView, field: SessionField): boolean {
  const target = new Proxy(view as CMEditorView, {
    get(original, property) {
      if (property === "dispatch") {
        return (transaction: Transaction) => {
          const annotations: AnnotationValue<unknown>[] = [
            Transaction.userEvent.of(transaction.annotation(Transaction.userEvent) ?? "delete.backward"),
            Transaction.addToHistory.of(transaction.annotation(Transaction.addToHistory) ?? true),
            pluginOrigin.of("owned-input"),
          ];
          const time = transaction.annotation(Transaction.time);
          if (time !== undefined) annotations.push(Transaction.time.of(time));
          const remote = transaction.annotation(Transaction.remote);
          if (remote !== undefined) annotations.push(Transaction.remote.of(remote));
          const isolation = transaction.annotation(isolateHistory);
          if (isolation !== undefined) annotations.push(isolateHistory.of(isolation));
          original.dispatch(transaction.startState.update({
            changes: transaction.changes,
            selection: transaction.newSelection,
            effects: [...transaction.effects, sessionInput.of("backspace")],
            annotations,
            scrollIntoView: transaction.scrollIntoView,
          }));
        };
      }
      return Reflect.get(original, property, original);
    },
  });
  return deleteCharBackward(target);
}

export function typedInputExtension(field: SessionField, engine: LocalEngine = createLocalEngine(), hostApiVersion = "") {
  const ownerPlugin = ViewPlugin.define((view) => new InputOwnership(view, field, true, engine, hostApiVersion));
  return [
    ownerPlugin,
    EditorView.inputHandler.of((view, from, to, text, insert) => {
      const owner = view.plugin(ownerPlugin);
      return owner?.handleInput(from, to, text, insert) || owner?.handleBoundaryInput(from, to, text, insert) || false;
    }),
    Prec.lowest(keymap.of([{
      key: "Tab",
      run: (view) => view.plugin(ownerPlugin)?.handleTab() ?? false,
    }])),
    Prec.highest(keymap.of([{
      key: "Backspace",
      run: (view) => view.plugin(ownerPlugin)?.handleBackspace() ?? false,
    }])),
  ];
}

