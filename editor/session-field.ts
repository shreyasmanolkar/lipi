import type { ChangeDesc, EditorState, Text } from "@codemirror/state";
import { StateEffect, StateField, Transaction } from "./cm-state.ts";
import type { NativeLanguage, PluginSettings } from "../settings.ts";
import type { Candidate, LocalEngine } from "../engine/types.ts";
import { createLocalEngine } from "../engine/local-engine.ts";

export interface EditorMode {
  readonly enabled: boolean;
  readonly language: NativeLanguage;
}

export interface SessionToken {
  readonly from: number;
  readonly to: number;
  readonly raw: string;
}

export interface SessionStamp extends SessionToken {
  readonly editor: symbol;
  readonly revision: number;
  readonly language: NativeLanguage;
}

export interface RecoveryRecord extends SessionToken {
  readonly converted: string;
  readonly cursor: number;
}

interface CandidateSnapshot {
  readonly candidates: readonly Candidate[];
  readonly candidateId: string | null;
  readonly candidateChoiceExplicit: boolean;
  readonly activeCandidateIndex: number | null;
  readonly autoCommitCandidateId: string | null;
}

type Phase =
  | { readonly phase: "EN" | "Ready" }
  | { readonly phase: "Paused"; readonly reason: string }
  | ({ readonly phase: "Collecting"; readonly token: SessionToken } & CandidateSnapshot)
  | ({ readonly phase: "ProvisionalPeriod"; readonly token: SessionToken; readonly periodAt: number } & CandidateSnapshot)
  | { readonly phase: "Literal"; readonly token: SessionToken };

export type SessionState = Phase & {
  readonly mode: EditorMode;
  readonly editor: symbol;
  readonly file: object | null;
  readonly revision: number;
  readonly pauseReason: string | null;
  readonly literalNext: boolean;
  readonly manualPopup: boolean;
  readonly recovery: RecoveryRecord | null;
};
type Session = SessionState;

export const setEditorMode = StateEffect.define<EditorMode>();
export const cancelSession = StateEffect.define<null>();
export const pauseSession = StateEffect.define<string | null>();
// The input owner attaches this only to validated typing or backward deletion.
export const sessionInput = StateEffect.define<OwnedInput>();
export const keepLiteral = StateEffect.define<SessionStamp>();
export const keepNextLiteral = StateEffect.define<null>();
export const restoreLiteral = StateEffect.define<RecoveryRecord>();
export const selectCandidate = StateEffect.define<{ stamp: SessionStamp; id: string | null }>();
export const selectCandidateRow = StateEffect.define<{ stamp: SessionStamp; index: number | null }>();
export const openCandidatePopup = StateEffect.define<SessionStamp>();
export const deferPeriod = StateEffect.define<SessionStamp>();
// Recovery coordinates describe the document after the conversion transaction.
export const recordConversion = StateEffect.define<{ stamp: SessionStamp; record: RecoveryRecord }>();

export function defaultMode(settings: PluginSettings): EditorMode {
  return { enabled: settings.newPaneMode === "native", language: settings.defaultLanguage };
}

export function allowedMode(mode: EditorMode, settings: PluginSettings): EditorMode {
  return settings.enabledLanguages.includes(mode.language)
    ? mode
    : { enabled: false, language: settings.defaultLanguage };
}

export function tokenLength(raw: string): number {
  return Array.from(raw).length;
}

function idle(session: SessionState): SessionState {
  // Build from common fields so dropped tokens and candidate IDs are released.
  const { mode, editor, file, revision, pauseReason, literalNext, recovery } = session;
  const common = { mode, editor, file, revision, pauseReason, literalNext, manualPopup: false, recovery };
  if (!mode.enabled) return { ...common, phase: "EN" };
  if (pauseReason !== null) return { ...common, phase: "Paused", reason: pauseReason };
  return { ...common, phase: "Ready" };
}

export function sessionStamp(session: Session): SessionStamp | null {
  if (session.phase !== "Collecting" && session.phase !== "ProvisionalPeriod") return null;
  return { ...session.token, editor: session.editor, revision: session.revision, language: session.mode.language };
}

/** Expose only a document-backed token that may accept another fresh letter. */
export function activeSessionToken(session: Session): SessionToken | null {
  return session.phase === "Collecting" || session.phase === "Literal" ? session.token : null;
}

export function provisionalPeriodToken(session: SessionState): SessionToken | null {
  return session.phase === "ProvisionalPeriod" ? session.token : null;
}

export function selectedCandidate(session: SessionState): Candidate | null {
  if (session.phase !== "Collecting" && session.phase !== "ProvisionalPeriod") return null;
  return session.candidateId === null ? null : session.candidates.find((candidate) => candidate.id === session.candidateId) ?? null;
}

export function automaticCandidate(session: SessionState): Candidate | null {
  if (session.phase !== "Collecting" && session.phase !== "ProvisionalPeriod") return null;
  return session.autoCommitCandidateId === null
    ? null
    : session.candidates.find((candidate) => candidate.id === session.autoCommitCandidateId) ?? null;
}

export function sessionAcceptsTypedInput(session: Session): boolean {
  return session.mode.enabled && session.pauseReason === null &&
    (session.phase === "Ready" || session.phase === "Collecting" || session.phase === "Literal");
}

export function sessionCanResumeComposition(session: Session): boolean {
  return session.mode.enabled && session.pauseReason === "composition";
}

export function hasWordNeighbor(doc: Text, from: number, to = from): boolean {
  const left = doc.sliceString(Math.max(0, from - 2), from);
  const right = doc.sliceString(to, to + 2);
  return /[\p{L}\p{M}\p{N}_]$/u.test(left) || /^[\p{L}\p{M}\p{N}_]/u.test(right);
}

function matches(session: SessionState, stamp: SessionStamp): boolean {
  return (session.phase === "Collecting" || session.phase === "ProvisionalPeriod") &&
    session.editor === stamp.editor && session.revision === stamp.revision &&
    session.mode.language === stamp.language && session.token.raw === stamp.raw &&
    session.token.from === stamp.from && session.token.to === stamp.to;
}

function exactText(doc: Text, from: number, to: number, text: string): boolean {
  return Number.isInteger(from) && Number.isInteger(to) && from >= 0 &&
    to <= doc.length && to - from === text.length && from < to &&
    doc.sliceString(from, to) === text;
}

function mapRange(range: { from: number; to: number }, changes: ChangeDesc) {
  let touched = false;
  changes.iterChangedRanges((from, to) => {
    if (from < range.to && to > range.from) touched = true;
  });
  if (touched) return null;
  return { from: changes.mapPos(range.from, 1), to: changes.mapPos(range.to, -1) };
}

function replacedToken(tr: Transaction, token: SessionToken, record: RecoveryRecord): boolean {
  let replaced = false;
  tr.changes.iterChangedRanges((from, to, fromNew, toNew) => {
    if (from === token.from && to >= token.to && fromNew === record.from && toNew >= record.to) {
      replaced = true;
    }
  });
  return replaced && exactText(tr.newDoc, record.from, record.to, record.converted);
}

function restoredToken(tr: Transaction, record: RecoveryRecord): boolean {
  let restored = false;
  let count = 0;
  tr.changes.iterChanges((from, to, fromNew, toNew, inserted) => {
    count += 1;
    restored = from === record.from && to === record.to && fromNew === record.from &&
      toNew === record.from + record.raw.length && inserted.toString() === record.raw;
  });
  return count === 1 && restored && exactText(tr.newDoc, record.from, record.from + record.raw.length, record.raw);
}

function sameRecovery(left: RecoveryRecord | null, right: RecoveryRecord): boolean {
  return Boolean(left && left.from === right.from && left.to === right.to && left.raw === right.raw &&
    left.converted === right.converted && left.cursor === right.cursor);
}

function deletedExactRange(tr: Transaction, from: number, to: number): boolean {
  let count = 0;
  let deleted = false;
  tr.changes.iterChanges((changeFrom, changeTo, _fromNew, _toNew, inserted) => {
    count += 1;
    deleted = changeFrom === from && changeTo === to && inserted.length === 0;
  });
  return count === 1 && deleted;
}

type OwnedInput = "letter" | "joiner" | "backspace";

function updateToken(
  tr: Transaction,
  existing: SessionToken | null,
  input: OwnedInput | undefined,
  engine: LocalEngine,
  language: NativeLanguage,
): SessionToken | null {
  const cursor = tr.newSelection.main.head;
  if (input && tr.startState.selection.ranges.length === 1 && tr.startState.selection.main.empty) {
    const oldCursor = tr.startState.selection.main.head;
    let token: SessionToken | null = null;
    let count = 0;
    tr.changes.iterChanges((from, to, fromNew, toNew, inserted) => {
      count += 1;
      if ((input === "letter" || input === "joiner") && from === to && from === oldCursor && cursor === toNew) {
        const letters = inserted.toString();
        if (input === "letter" && !/^[A-Za-z]$/.test(letters)) return;
        if (input === "joiner" && !/^['-]$/.test(letters)) return;
        if (existing && from === existing.to) {
          const raw = existing.raw + letters;
          if ((input === "joiner" || /['-]/.test(raw)) && !engine.canContinueToken(language, raw)) return;
          token = { from: existing.from, to: toNew, raw };
        } else if (input === "letter" && !existing && !hasWordNeighbor(tr.startState.doc, from)) {
          token = { from: fromNew, to: toNew, raw: letters };
        }
      }
      if (input === "backspace" && existing && to === existing.to && to === oldCursor &&
          from > existing.from && from < to && fromNew === toNew && cursor === toNew) {
        token = { from: existing.from, to: toNew, raw: existing.raw.slice(0, from - existing.from) };
      }
    });
    if (count === 1 && token) return token;
  }
  if (!existing) return null;
  const mapped = mapRange(existing, tr.changes);
  if (!mapped || cursor !== mapped.to || hasWordNeighbor(tr.newDoc, mapped.from, mapped.to)) return null;
  return exactText(tr.newDoc, mapped.from, mapped.to, existing.raw) ? { ...existing, ...mapped } : null;
}

export function createSessionField(
  initialMode: () => EditorMode,
  modeForFileChange: () => EditorMode,
  fileOf: (state: EditorState) => object | null,
  engine: LocalEngine = createLocalEngine(),
) {
  function candidates(language: NativeLanguage, raw: string): CandidateSnapshot {
    try {
      const request = { language, raw, limit: 5 };
      const values = engine.suggest(request).slice(0, 5);
      const assessment = engine.assessConfidence(language, values);
      const top = values.find((candidate) => candidate.id === assessment.topCandidateId);
      const automaticId = assessment.canAutoCommit && top && values[0]?.id === top.id ? top.id : null;
      return {
        candidates: values,
        candidateId: null,
        candidateChoiceExplicit: false,
        activeCandidateIndex: null,
        autoCommitCandidateId: automaticId,
      };
    } catch {
      return {
        candidates: [],
        candidateId: null,
        candidateChoiceExplicit: false,
        activeCandidateIndex: null,
        autoCommitCandidateId: null,
      };
    }
  }

  return StateField.define<SessionState>({
    create: (state) => idle({
      phase: "EN", mode: initialMode(), editor: Symbol(), file: fileOf(state),
      revision: 0, pauseReason: null, literalNext: false, manualPopup: false, recovery: null,
    }),
    update(previous, tr) {
      const file = fileOf(tr.startState);
      let session = previous;
      let cancel = file !== previous.file || tr.isUserEvent("undo") || tr.isUserEvent("redo") ||
        tr.annotation(Transaction.userEvent) === "input.type.compose";
      if (file !== previous.file) {
        session = { ...session, file, mode: modeForFileChange(), pauseReason: null };
      }

      let input: OwnedInput | undefined;
      let periodStamp: SessionStamp | undefined;
      for (const effect of tr.effects) {
        if (effect.is(cancelSession)) cancel = true;
        if (effect.is(setEditorMode)) {
          session = { ...session, mode: effect.value };
          cancel = true;
        }
        if (effect.is(pauseSession) && effect.value !== session.pauseReason) {
          if (effect.value === null) {
            // Clearing a pause resumes fresh input in the same transaction.
            session = idle({ ...session, pauseReason: null });
          } else {
            session = { ...session, pauseReason: effect.value };
            cancel = true;
          }
        }
        if (effect.is(sessionInput)) input = effect.value;
        if (effect.is(deferPeriod)) periodStamp = effect.value;
      }

      const selection = tr.newSelection;
      if (cancel || selection.ranges.length !== 1 || !selection.main.empty) {
        const cleared = idle({ ...session, revision: session.revision + 1, recovery: null, literalNext: false });
        if (cleared.phase === "Ready" && (selection.ranges.length !== 1 || !selection.main.empty)) {
          return { ...cleared, phase: "Paused", reason: "selection" };
        }
        return cleared;
      }
      const cursor = selection.main.head;
      const oldCursor = tr.startState.selection.main.head;
      const moved = cursor !== tr.changes.mapPos(oldCursor);

      for (const effect of tr.effects) {
        if (effect.is(restoreLiteral) && tr.docChanged && sameRecovery(session.recovery, effect.value) &&
            restoredToken(tr, effect.value) && cursor === effect.value.from + effect.value.raw.length) {
          const token = { from: effect.value.from, to: effect.value.from + effect.value.raw.length, raw: effect.value.raw };
          return { ...idle({ ...session, revision: session.revision + 1, recovery: null, literalNext: false }),
            phase: "Literal", token };
        }
      }

      if (periodStamp && session.phase === "Collecting" && matches(session, periodStamp) &&
          tr.annotation(Transaction.userEvent) === "input.type" && !tr.isUserEvent("input.type.compose")) {
        const token = session.token;
        let validPeriod = false;
        let count = 0;
        tr.changes.iterChanges((from, to, fromNew, toNew, inserted) => {
          count += 1;
          validPeriod = from === token.to && to === token.to &&
            fromNew === token.to && toNew === token.to + 1 && inserted.toString() === ".";
        });
        if (count === 1 && validPeriod && selection.main.head === token.to + 1 &&
            exactText(tr.newDoc, token.from, token.to, token.raw)) {
          return { ...session, phase: "ProvisionalPeriod", periodAt: token.to,
            revision: session.revision + 1 };
        }
      }

      if (session.phase === "ProvisionalPeriod") {
        // A pending period has one legal continuation: a validated commit. Any other
        // document or selection change resolves it as literal text without guessing.
        for (const effect of tr.effects) {
          if (effect.is(keepLiteral) && matches(session, effect.value)) {
            return { ...idle({ ...session, revision: session.revision + 1 }), phase: "Literal", token: session.token };
          }
          if (effect.is(recordConversion) && tr.docChanged && matches(session, effect.value.stamp)) {
            const record = effect.value.record;
            if (record.raw === effect.value.stamp.raw && record.cursor === cursor && cursor >= record.to &&
                replacedToken(tr, effect.value.stamp, record)) {
              return idle({ ...session, revision: session.revision + 1, recovery: record });
            }
          }
        }
        if (tr.docChanged && input === "backspace" && !moved && cursor === session.token.to &&
            deletedExactRange(tr, session.periodAt, session.periodAt + 1) &&
            exactText(tr.newDoc, session.token.from, session.token.to, session.token.raw)) {
          return { ...session, phase: "Collecting", revision: session.revision + 1 };
        }
        if (tr.docChanged || moved) return idle({ ...session, revision: session.revision + 1, recovery: null, literalNext: false });
        for (const effect of tr.effects) {
          if (effect.is(keepNextLiteral)) return { ...session, literalNext: true };
          if (effect.is(selectCandidate) && matches(session, effect.value.stamp) &&
              (effect.value.id === null || session.candidates.some((candidate) => candidate.id === effect.value.id))) {
            const index = effect.value.id === null
              ? null
              : session.candidates.findIndex((candidate) => candidate.id === effect.value.id);
            return {
              ...session,
              candidateId: effect.value.id,
              candidateChoiceExplicit: effect.value.id !== null,
              activeCandidateIndex: index !== null && index >= 0 ? index : null,
            };
          }
          if (effect.is(selectCandidateRow) && matches(session, effect.value.stamp) &&
              (effect.value.index === null || (effect.value.index >= 0 && effect.value.index <= session.candidates.length))) {
            const index = effect.value.index;
            const candidate = index === null || index === session.candidates.length ? null : session.candidates[index];
            return {
              ...session,
              candidateId: candidate?.id ?? null,
              candidateChoiceExplicit: candidate !== null,
              activeCandidateIndex: index,
            };
          }
          if (effect.is(openCandidatePopup) && matches(session, effect.value)) {
            return { ...session, manualPopup: true };
          }
        }
        return session;
      }
      if (session.phase === "Paused" && session.reason === "selection") session = idle(session);
      if (session.phase === "EN" || session.phase === "Paused") return session;

      let recovery = session.recovery;
      let literalNext = session.literalNext && (!moved || tr.docChanged);
      if (recovery && (tr.docChanged || tr.selection)) {
        const mapped = mapRange(recovery, tr.changes);
        const expected = tr.changes.mapPos(recovery.cursor);
        const backspace = input === "backspace" || tr.isUserEvent("delete.backward");
        recovery = mapped && exactText(tr.newDoc, mapped.from, mapped.to, recovery.converted) &&
          (cursor === expected || (backspace && cursor === mapped.to && oldCursor === recovery.cursor))
          ? { ...recovery, ...mapped, cursor }
          : null;
      }

      for (const effect of tr.effects) {
        if (effect.is(keepNextLiteral)) literalNext = true;
        if (effect.is(recordConversion) && tr.docChanged && matches(session, effect.value.stamp)) {
          const record = effect.value.record;
          if (record.raw === effect.value.stamp.raw && record.cursor === cursor && cursor >= record.to &&
              replacedToken(tr, effect.value.stamp, record)) {
            return idle({ ...session, revision: session.revision + 1, recovery: record, literalNext });
          }
        }
      }

      if (tr.docChanged) {
        const existing = session.phase === "Collecting" || session.phase === "Literal" ? session.token : null;
        const token = updateToken(tr, existing, input, engine, session.mode.language);
        const next = idle({ ...session, revision: session.revision + 1, recovery, literalNext: token ? false : literalNext });
        if (!token || !exactText(tr.newDoc, token.from, token.to, token.raw)) return next;
        return session.phase === "Literal" || session.literalNext || tokenLength(token.raw) > 64
          ? { ...next, phase: "Literal", token }
          : { ...next, phase: "Collecting", token, ...candidates(session.mode.language, token.raw) };
      }

      if (moved) return idle({ ...session, revision: session.revision + 1, recovery, literalNext });
      if (recovery !== session.recovery || literalNext !== session.literalNext) {
        session = { ...session, recovery, literalNext };
      }
      for (const effect of tr.effects) {
        if (effect.is(keepLiteral) && matches(session, effect.value) && session.phase === "Collecting") {
          return { ...idle({ ...session, revision: session.revision + 1 }), phase: "Literal", token: session.token };
        }
        if (effect.is(selectCandidate) && matches(session, effect.value.stamp) && session.phase === "Collecting" &&
            (effect.value.id === null || session.candidates.some((candidate) => candidate.id === effect.value.id))) {
          const index: number | null = effect.value.id === null
            ? null
            : session.candidates.findIndex((candidate) => candidate.id === effect.value.id);
          session = {
            ...session,
            candidateId: effect.value.id,
            candidateChoiceExplicit: effect.value.id !== null,
            activeCandidateIndex: index !== null && index >= 0 ? index : null,
          };
        }
        if (effect.is(selectCandidateRow) && matches(session, effect.value.stamp) && session.phase === "Collecting" &&
            (effect.value.index === null || (effect.value.index >= 0 && effect.value.index <= session.candidates.length))) {
          const index: number | null = effect.value.index;
          const candidate: Candidate | null = index === null || index === session.candidates.length
            ? null
            : session.candidates[index];
          session = {
            ...session,
            candidateId: candidate?.id ?? null,
            candidateChoiceExplicit: candidate !== null,
            activeCandidateIndex: index,
          };
        }
        if (effect.is(openCandidatePopup) && matches(session, effect.value)) {
          session = { ...session, manualPopup: true };
        }
      }
      return session;
    },
  });
}
