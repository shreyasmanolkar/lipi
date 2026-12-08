import { PackRegistryBuilder } from "./registry.ts";
import { createPreparedLocalEngine, createUserDictionaryEngine, PackIndexBuilder } from "./local-engine.ts";
import { LocalDiagnostics, monotonicNow } from "./diagnostics.ts";
import { literalFallback } from "./local-engine.ts";
import type { Candidate, CandidateGeneration, ConfidenceAssessment, LanguageId, LocalEngine, RuntimePack, TokenRequest } from "./types.ts";
import { createEmptyUserDictionary, normalizeUserDictionary } from "./user-dictionary.ts";
import type { UserDictionary } from "./user-dictionary.ts";

export type PackRuntimeStatus = "unavailable" | "idle" | "preparing" | "ready" | "failed";

export interface PackStatus {
  readonly language: LanguageId;
  readonly status: PackRuntimeStatus;
  readonly errorCode: "pack-initialization-failed" | null;
}

export interface ManagedLocalEngine extends LocalEngine {
  readonly diagnostics: LocalDiagnostics;
  status(language: LanguageId): PackStatus;
  userDataReady(language: LanguageId): boolean;
  setOwner(owner: object, language: LanguageId | null): void;
  retry(language: LanguageId): boolean;
  onStatusChange(callback: () => void): () => void;
  setDiagnosticsEnabled(enabled: boolean): void;
  clearDiagnostics(): void;
  diagnosticsPreview(): string;
  setUserDictionary(dictionary: UserDictionary): void;
  dispose(): void;
}

export interface PackRuntimeOptions {
  schedule?: (callback: () => void) => unknown;
  cancel?: (handle: unknown) => void;
  itemsPerChunk?: number;
  engineFactory?: (pack: RuntimePack, builder: PackIndexBuilder) => LocalEngine;
}

interface PackState {
  status: PackRuntimeStatus;
  generation: number;
  timer: unknown;
  allowUnowned?: boolean;
  validator?: PackRegistryBuilder;
  builder?: PackIndexBuilder;
  pack?: RuntimePack;
  engine?: LocalEngine;
}

const LANGUAGES: readonly LanguageId[] = ["hi", "mr", "ta", "bn"];
const DEFAULT_CHUNK_ITEMS = 128;

function languageOf(source: unknown): LanguageId | null {
  if (!source || typeof source !== "object" || Array.isArray(source)) return null;
  const language = (source as Record<string, unknown>).language;
  return typeof language === "string" && LANGUAGES.includes(language as LanguageId) ? language as LanguageId : null;
}

export function createManagedLocalEngine(
  sources: readonly unknown[] = [],
  diagnostics = new LocalDiagnostics(),
  options: PackRuntimeOptions = {},
): ManagedLocalEngine {
  const byLanguage = new Map<LanguageId, unknown>();
  for (const source of sources) {
    const language = languageOf(source);
    if (language && !byLanguage.has(language)) byLanguage.set(language, source);
  }
  const schedule = options.schedule ?? ((callback: () => void) => setTimeout(callback, 0));
  const cancel = options.cancel ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  const itemsPerChunk = options.itemsPerChunk ?? DEFAULT_CHUNK_ITEMS;
  if (!Number.isInteger(itemsPerChunk) || itemsPerChunk < 1) throw new RangeError("itemsPerChunk must be a positive integer");
  const states = new Map<LanguageId, PackState>(LANGUAGES.map((language) => [language, {
    status: byLanguage.has(language) ? "idle" : "unavailable",
    generation: 0,
    timer: null,
  }]));
  const owners = new Map<object, LanguageId>();
  const observers = new Set<() => void>();
  let userDictionary = createEmptyUserDictionary();
  let userEngines = new Map<LanguageId, LocalEngine>();
  let userDataLanguages = new Set<LanguageId>();
  const rebuildUserEngines = (): void => {
    userEngines = new Map(LANGUAGES.map((language) => [language, createUserDictionaryEngine(language, userDictionary)]));
    userDataLanguages = new Set([
      ...userDictionary.exactOverrides.map((item) => item.language),
      ...userDictionary.aliases.map((item) => item.language),
      ...userDictionary.literalWords.map((item) => item.language),
      ...userDictionary.rules.map((item) => item.language),
    ]);
  };
  rebuildUserEngines();
  let disposed = false;

  const notify = (): void => {
    queueMicrotask(() => {
      for (const observer of observers) {
        try { observer(); } catch { /* observers cannot affect editor safety */ }
      }
    });
  };
  const setStatus = (language: LanguageId, status: PackRuntimeStatus): void => {
    const state = states.get(language)!;
    if (state.status === status) return;
    state.status = status;
    notify();
  };
  const activeOwners = (language: LanguageId): number => {
    let count = 0;
    for (const owned of owners.values()) if (owned === language) count += 1;
    return count;
  };

  const fail = (language: LanguageId, generation: number): void => {
    const state = states.get(language)!;
    if (disposed || state.generation !== generation) return;
    if (state.timer !== null) cancel(state.timer);
    state.timer = null;
    state.validator = undefined;
    state.builder = undefined;
    state.pack = undefined;
    state.engine = undefined;
    state.allowUnowned = false;
    diagnostics.record("pack-failure");
    setStatus(language, "failed");
  };

  const begin = (language: LanguageId): void => {
    const source = byLanguage.get(language);
    const state = states.get(language)!;
    if (disposed || !source || state.status === "preparing" || state.status === "ready" || state.status === "failed") return;
    const generation = ++state.generation;
    setStatus(language, "preparing");
    const prepare = (): void => {
      state.timer = null;
      if (disposed || state.generation !== generation || (activeOwners(language) === 0 && !state.allowUnowned)) return;
      const started = monotonicNow();
      try {
        if (!state.builder) {
          if (!state.validator) state.validator = new PackRegistryBuilder(source);
          if (!state.validator.step(itemsPerChunk)) {
            diagnostics.record("pack-prepare-chunk", monotonicNow() - started);
            if (disposed || state.generation !== generation || (activeOwners(language) === 0 && !state.allowUnowned)) return;
            state.timer = schedule(prepare);
            return;
          }
          const pack = state.validator.build();
          state.validator = undefined;
          state.pack = pack;
          state.builder = new PackIndexBuilder(pack);
        }
        const done = state.builder.step(itemsPerChunk);
        diagnostics.record("pack-prepare-chunk", monotonicNow() - started);
        if (disposed || state.generation !== generation || (activeOwners(language) === 0 && !state.allowUnowned)) return;
        if (done) {
          const engine = options.engineFactory
            ? options.engineFactory(state.pack!, state.builder)
            : createPreparedLocalEngine(state.pack!, state.builder.build());
          if (disposed || state.generation !== generation || (activeOwners(language) === 0 && !state.allowUnowned)) return;
          engine.configureUserDictionary?.(userDictionary);
          state.engine = engine;
          state.builder = undefined;
          state.allowUnowned = false;
          diagnostics.record("pack-ready");
          setStatus(language, "ready");
          return;
        }
        state.timer = schedule(prepare);
      } catch {
        fail(language, generation);
      }
    };
    state.timer = schedule(prepare);
  };

  const setOwner = (owner: object, language: LanguageId | null): void => {
    if (disposed) return;
    const previous = owners.get(owner);
    if (previous === language) return;
    if (previous) {
      owners.delete(owner);
      if (activeOwners(previous) === 0) {
        const previousState = states.get(previous)!;
        previousState.generation += 1;
        if (previousState.timer !== null) cancel(previousState.timer);
        previousState.timer = null;
        previousState.validator = undefined;
        previousState.builder = undefined;
        previousState.pack = undefined;
        previousState.engine = undefined;
        previousState.allowUnowned = false;
        if (previousState.status === "preparing" || previousState.status === "ready") setStatus(previous, "idle");
      }
    }
    if (language === null) return;
    owners.set(owner, language);
    begin(language);
  };

  const status = (language: LanguageId): PackStatus => {
    const state = states.get(language)!;
    return Object.freeze({
      language,
      status: state.status,
      errorCode: state.status === "failed" ? "pack-initialization-failed" : null,
    });
  };

  const readyEngine = (language: LanguageId): LocalEngine | undefined => states.get(language)?.engine ?? userEngines.get(language);
  const userDataReady = (language: LanguageId): boolean => userDataLanguages.has(language);
  const runLookup = (request: TokenRequest, operation: (engine: LocalEngine) => CandidateGeneration): CandidateGeneration => {
    const fallback = literalFallback(typeof request?.raw === "string" ? request.raw : "");
    const engine = request ? readyEngine(request.language) : undefined;
    if (!engine) return Object.freeze({ candidates: Object.freeze([]), literalFallback: fallback, expansions: 0, ruleCandidates: 0, budgetExhausted: false });
    const started = monotonicNow();
    try {
      const result = operation(engine);
      diagnostics.record("lookup", monotonicNow() - started);
      if (result.budgetExhausted) diagnostics.record("lookup-overrun");
      return result;
    } catch {
      fail(request.language, states.get(request.language)!.generation);
      return Object.freeze({ candidates: Object.freeze([]), literalFallback: fallback, expansions: 0, ruleCandidates: 0, budgetExhausted: false });
    }
  };

  const api: ManagedLocalEngine = {
    diagnostics,
    status,
    userDataReady,
    setOwner,
    retry(language) {
      const state = states.get(language)!;
      if (disposed || !byLanguage.has(language) || state.status !== "failed") return false;
      state.generation += 1;
      state.validator = undefined;
      state.builder = undefined;
      state.pack = undefined;
      state.engine = undefined;
      state.allowUnowned = true;
      setStatus(language, "idle");
      diagnostics.record("pack-retry");
      begin(language);
      return true;
    },
    onStatusChange(callback) {
      observers.add(callback);
      return () => observers.delete(callback);
    },
    setDiagnosticsEnabled(enabled) { diagnostics.setEnabled(enabled); },
    setUserDictionary(dictionary) {
      userDictionary = normalizeUserDictionary(dictionary);
      rebuildUserEngines();
      for (const state of states.values()) state.engine?.configureUserDictionary?.(userDictionary);
    },
    configureUserDictionary(dictionary) { api.setUserDictionary(dictionary); },
    clearDiagnostics() { diagnostics.clear(); },
    diagnosticsPreview() { return diagnostics.preview(); },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const [language, state] of states) {
        state.generation += 1;
        if (state.timer !== null) cancel(state.timer);
        state.timer = null;
        state.validator = undefined;
        state.builder = undefined;
        state.pack = undefined;
        state.engine = undefined;
        state.allowUnowned = false;
        state.status = byLanguage.has(language) ? "idle" : "unavailable";
      }
      owners.clear();
      observers.clear();
    },
    suggest(request) { return api.suggestDetailed(request).candidates; },
    suggestDetailed(request) { return runLookup(request, (engine) => engine.suggestDetailed(request)); },
    assessConfidence(language, candidates): ConfidenceAssessment {
      try {
        return readyEngine(language)?.assessConfidence(language, candidates) ?? Object.freeze({ topCandidateId: null, score: null, threshold: null, calibrated: false, canAutoCommit: false });
      } catch {
        fail(language, states.get(language)!.generation);
        return Object.freeze({ topCandidateId: null, score: null, threshold: null, calibrated: false, canAutoCommit: false });
      }
    },
    canAutoCommit(request, candidate) {
      const engine = readyEngine(request.language);
      if (!engine) return false;
      const result = runLookup(request, (ready) => ready.suggestDetailed(request));
      try {
        const assessment = engine.assessConfidence(request.language, result.candidates);
        const top = result.candidates[0];
        return Boolean(assessment.canAutoCommit && top && top.id === candidate.id && top.text === candidate.text &&
          top.source === candidate.source && top.score === candidate.score);
      } catch {
        fail(request.language, states.get(request.language)!.generation);
        return false;
      }
    },
    canContinueToken(language, raw) {
      try { return readyEngine(language)?.canContinueToken(language, raw) ?? false; }
      catch {
        fail(language, states.get(language)!.generation);
        return false;
      }
    },
    literalFallback,
  };
  return api;
}
