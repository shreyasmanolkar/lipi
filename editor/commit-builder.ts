import type { Annotation as AnnotationValue } from "@codemirror/state";
import type { EditorView as CMEditorView } from "@codemirror/view";
import type { Candidate } from "../engine/types.ts";
import { classifyMarkdownContext } from "./context.ts";
import { isolateHistory } from "./cm-commands.ts";
import { ChangeSet, StateEffect, Transaction, Annotation } from "./cm-state.ts";
import {
  automaticCandidate,
  cancelSession,
  deferPeriod,
  recordConversion,
  restoreLiteral,
  selectedCandidate,
  sessionStamp,
  type RecoveryRecord,
  type SessionStamp,
  type SessionState,
  type createSessionField,
} from "./session-field.ts";

type SessionField = ReturnType<typeof createSessionField>;
type CommitView = Pick<CMEditorView, "state" | "dispatch">;

export const pluginOrigin = Annotation.define<"commit" | "owned-input" | "provisional-period" | "recovery" | "speech">();

const syntaxCancellation = /[`\[\]{}$<>#\\*_~|/@=]/u;

export function isBoundaryText(value: string): boolean {
  if (value === " " || value === "." || value === "'" || value === "-") return true;
  return Array.from(value).length === 1 && /\p{P}/u.test(value) && !syntaxCancellation.test(value);
}

export interface CommitOptions {
  readonly intent: "automatic" | "explicit";
  readonly candidateId?: string;
  readonly expectedStamp?: SessionStamp;
  readonly honorExplicitSelection?: boolean;
  readonly base?: Transaction;
  readonly boundary?: string;
  readonly userEvent?: string;
}

function liveToken(session: SessionState) {
  return session.phase === "Collecting" || session.phase === "ProvisionalPeriod" ? session.token : null;
}

function sameStamp(left: SessionStamp | null, right: SessionStamp): boolean {
  return Boolean(left && left.editor === right.editor && left.revision === right.revision &&
    left.language === right.language && left.from === right.from && left.to === right.to && left.raw === right.raw);
}

function candidateFor(session: SessionState, options: CommitOptions): Candidate | null {
  if (session.phase !== "Collecting" && session.phase !== "ProvisionalPeriod") return null;
  if (options.intent === "explicit") {
    const id = options.candidateId ?? session.candidateId;
    return id === null || id === undefined ? null : session.candidates.find((candidate) => candidate.id === id) ?? null;
  }
  if (options.honorExplicitSelection !== false && session.candidateChoiceExplicit) return selectedCandidate(session);
  return automaticCandidate(session);
}

function exactText(state: Transaction["startState"], from: number, to: number, expected: string): boolean {
  return Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to <= state.doc.length &&
    to > from && to - from === expected.length && state.doc.sliceString(from, to) === expected;
}

function annotationsFor(base: Transaction | undefined, userEvent: string, origin: "commit" | "recovery" = "commit") {
  const annotations: AnnotationValue<unknown>[] = [
    Transaction.userEvent.of(userEvent),
    Transaction.time.of(base?.annotation(Transaction.time) ?? Date.now()),
    Transaction.addToHistory.of(base?.annotation(Transaction.addToHistory) ?? true),
    isolateHistory.of("full"),
    pluginOrigin.of(origin),
  ];
  const remote = base?.annotation(Transaction.remote);
  if (remote !== undefined) annotations.push(Transaction.remote.of(remote));
  return annotations;
}

function validBoundaryInput(base: Transaction, boundary: string, expectedCursor: number): boolean {
  if (!isBoundaryText(boundary) || base.annotation(Transaction.userEvent) !== "input.type" || base.isUserEvent("input.type.compose") ||
      base.startState.readOnly || base.annotation(pluginOrigin) || base.startState.selection.ranges.length !== 1 ||
      !base.startState.selection.main.empty || base.startState.selection.main.head !== expectedCursor ||
      base.newSelection.ranges.length !== 1 || !base.newSelection.main.empty ||
      base.newSelection.main.head !== expectedCursor + boundary.length) return false;
  let count = 0;
  let valid = false;
  base.changes.iterChanges((from, to, fromNew, toNew, inserted) => {
    count += 1;
    valid = from === expectedCursor && to === expectedCursor && fromNew === expectedCursor &&
      toNew === expectedCursor + boundary.length && inserted.toString() === boundary;
  });
  return count === 1 && valid;
}

/** Build the only document rewrite path used for boundary and explicit commits. */
export function buildCommitTransaction(
  view: CommitView,
  field: SessionField,
  options: CommitOptions,
): Transaction | null {
  const state = view.state;
  const session = state.field(field, false);
  if (!session || state.readOnly || (session.phase !== "Collecting" && session.phase !== "ProvisionalPeriod")) return null;
  const token = liveToken(session);
  const stamp = sessionStamp(session);
  const base = options.base;
  const expectedCursor = session.phase === "ProvisionalPeriod" ? session.periodAt + 1 : token!.to;
  if (!token || !stamp || (options.intent === "explicit" && !options.expectedStamp) ||
      (options.expectedStamp && !sameStamp(stamp, options.expectedStamp)) || (base && base.startState !== state) ||
      state.selection.ranges.length !== 1 || !state.selection.main.empty || state.selection.main.head !== expectedCursor ||
      !exactText(state, token.from, token.to, token.raw)) return null;
  if (session.phase === "ProvisionalPeriod" && state.doc.sliceString(session.periodAt, session.periodAt + 1) !== ".") return null;
  if (base && (!options.boundary || !validBoundaryInput(base, options.boundary, expectedCursor))) return null;

  const context = classifyMarkdownContext(state, {
    from: token.from,
    to: token.to,
    ...(session.phase === "Collecting" && options.boundary ? { boundary: options.boundary } : {}),
  });
  if (context.kind === "protected" || context.kind === "pause") return null;
  const candidate = candidateFor(session, options);
  if (!candidate || candidate.text === token.raw) return null;

  const mappedFrom = base ? base.changes.mapPos(token.from, -1) : token.from;
  const mappedTo = base ? base.changes.mapPos(token.to, -1) : token.to;
  const intermediateDoc = base?.newDoc ?? state.doc;
  if (mappedFrom < 0 || mappedTo > intermediateDoc.length || mappedTo <= mappedFrom ||
      intermediateDoc.sliceString(mappedFrom, mappedTo) !== token.raw) return null;

  const replacement = ChangeSet.of({ from: mappedFrom, to: mappedTo, insert: candidate.text }, intermediateDoc.length);
  const changes = base ? base.changes.compose(replacement) : replacement;
  const selection = (base?.newSelection ?? state.selection).map(replacement);
  const effects = [...(base ? StateEffect.mapEffects(base.effects, replacement) : [])];
  const record = {
    raw: token.raw,
    converted: candidate.text,
    from: mappedFrom,
    to: mappedFrom + candidate.text.length,
    cursor: selection.main.head,
  };
  effects.push(recordConversion.of({ stamp, record }));
  const userEvent = base?.annotation(Transaction.userEvent) ?? options.userEvent ?? "input.complete";
  const spec = {
    changes,
    selection,
    effects,
    annotations: annotationsFor(base, userEvent),
    scrollIntoView: base?.scrollIntoView ?? true,
  };
  return (base?.startState ?? state).update(spec);
}

export function dispatchCommit(view: CommitView, field: SessionField, options: CommitOptions): boolean {
  const transaction = buildCommitTransaction(view, field, options);
  if (!transaction) return false;
  view.dispatch(transaction);
  return true;
}

/** A period remains document-backed until a later boundary or explicit choice resolves it. */
export function stageProvisionalPeriod(
  view: CommitView,
  field: SessionField,
  base: Transaction,
  stamp: SessionStamp,
): boolean {
  const state = view.state;
  const session = state.field(field, false);
  if (!session || session.phase !== "Collecting" || base.startState !== state || !sameStamp(sessionStamp(session), stamp) ||
      !validBoundaryInput(base, ".", session.token.to) || !exactText(state, session.token.from, session.token.to, session.token.raw)) return false;
  const context = classifyMarkdownContext(state, { from: session.token.from, to: session.token.to, boundary: "." });
  if (context.kind !== "defer-period") return false;
  const annotations: AnnotationValue<unknown>[] = [
    Transaction.userEvent.of(base.annotation(Transaction.userEvent) ?? "input.type"),
    Transaction.addToHistory.of(base.annotation(Transaction.addToHistory) ?? true),
    pluginOrigin.of("provisional-period"),
  ];
  const remote = base.annotation(Transaction.remote);
  const isolation = base.annotation(isolateHistory);
  annotations.push(Transaction.time.of(base.annotation(Transaction.time) ?? Date.now()));
  if (remote !== undefined) annotations.push(Transaction.remote.of(remote));
  if (isolation !== undefined) annotations.push(isolateHistory.of(isolation));
  view.dispatch(base.startState.update({
    changes: base.changes,
    selection: base.newSelection,
    effects: [...base.effects, deferPeriod.of(stamp)],
    annotations,
    scrollIntoView: base.scrollIntoView,
  }));
  return true;
}

export function commitExplicitCandidate(
  view: CommitView,
  field: SessionField,
  candidateId: string,
  expectedStamp: SessionStamp,
): boolean {
  return dispatchCommit(view, field, { intent: "explicit", candidateId, expectedStamp, userEvent: "input.complete" });
}

function currentRecovery(view: CommitView, field: SessionField): RecoveryRecord | null {
  const state = view.state;
  const session = state.field(field, false);
  const recovery = session?.recovery ?? null;
  if (!recovery || state.readOnly || state.selection.ranges.length !== 1 || !state.selection.main.empty ||
      state.selection.main.head !== recovery.cursor || recovery.cursor < recovery.to ||
      !exactText(state, recovery.from, recovery.to, recovery.converted)) return null;
  return recovery;
}

export function canRevertLastConversion(view: CommitView, field: SessionField): boolean {
  return currentRecovery(view, field) !== null;
}

/** Restore the latest exact Latin spelling and leave it exempt from conversion. */
export function revertLastConversion(
  view: CommitView,
  field: SessionField,
  smartBackspace = false,
): boolean {
  const state = view.state;
  const recovery = currentRecovery(view, field);
  if (!recovery || (smartBackspace && recovery.cursor !== recovery.to)) return false;

  const changes = ChangeSet.of({ from: recovery.from, to: recovery.to, insert: recovery.raw }, state.doc.length);
  const transaction = state.update({
    changes,
    selection: { anchor: recovery.from + recovery.raw.length },
    effects: restoreLiteral.of(recovery),
    annotations: annotationsFor(undefined, "input.complete", "recovery"),
    scrollIntoView: true,
  });
  view.dispatch(transaction);
  return true;
}

export function cancelLiveSession(view: CommitView, field: SessionField): void {
  const session = view.state.field(field, false);
  if (session && (session.phase === "Collecting" || session.phase === "Literal" || session.phase === "ProvisionalPeriod")) {
    view.dispatch({ effects: cancelSession.of(null) });
  }
}
