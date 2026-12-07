import { createPackRegistry, normalizeNativeCandidate, PackRegistry } from './registry.ts';
import type {
  Candidate,
  CandidateGeneration,
  CandidatePrecedence,
  ConfidenceAssessment,
  LanguageId,
  LocalEngine,
  LiteralFallback,
  RuntimeEntry,
  RuntimeAlias,
  RuntimePack,
  RuntimeRule,
  TokenRequest,
} from './types.ts';

export const LOCAL_ENGINE_LIMITS = Object.freeze({
  nativeCandidates: 5,
  tokenCodePoints: 64,
  fuzzyDistanceThrough16: 2,
  fuzzyDistanceAbove16: 1,
  beamWidth: 32,
  expansions: 512,
});

interface AliasRef {
  readonly key: string;
  readonly entry: RuntimeEntry;
  readonly alias: RuntimeEntry['aliases'][number];
}

interface FuzzyNode {
  readonly children: Map<string, FuzzyNode>;
  readonly aliases: AliasRef[];
}

interface RuleNode {
  readonly children: Map<string, RuleNode>;
  readonly rules: RuntimeRule[];
}

interface RuleState {
  readonly output: string;
  readonly priority: number;
}

interface ExpansionBudget {
  used: number;
  exhausted: boolean;
  consume(): boolean;
}

export interface PackIndexes {
  readonly exact: Map<string, AliasRef[]>;
  readonly aliasPrefixes: Set<string>;
  readonly fuzzy: FuzzyNode;
  readonly romanRules: RuleNode;
  readonly orthographicRules: readonly RuntimeRule[];
}

/** Incrementally build one pack's lookup structures without monopolizing the editor thread. */
export class PackIndexBuilder {
  private readonly pack: RuntimePack;
  private readonly exact = new Map<string, AliasRef[]>();
  private readonly aliasPrefixes = new Set<string>();
  private readonly fuzzy = makeFuzzyNode();
  private readonly romanRules = makeRuleNode();
  private readonly orthographicRules: RuntimeRule[] = [];
  private entryIndex = 0;
  private aliasIndex = 0;
  private ruleIndex = 0;
  private result?: PackIndexes;

  constructor(pack: RuntimePack) { this.pack = pack; }

  get done(): boolean { return this.result !== undefined; }

  /**
   * Process at most `maximumItems` aliases/rules. A single item is bounded by the
   * pack schema's 64 code point alias/rule limits.
   */
  step(maximumItems = 128): boolean {
    if (!Number.isInteger(maximumItems) || maximumItems < 1) throw new RangeError('maximumItems must be a positive integer');
    if (this.result) return true;
    let processed = 0;
    while (processed < maximumItems && this.entryIndex < this.pack.entries.length) {
      const entry = this.pack.entries[this.entryIndex];
      const alias = entry.aliases[this.aliasIndex];
      if (!alias) {
        this.entryIndex += 1;
        this.aliasIndex = 0;
        continue;
      }
      this.addAlias(entry, alias);
      this.aliasIndex += 1;
      processed += 1;
    }
    if (this.entryIndex >= this.pack.entries.length) {
      while (processed < maximumItems && this.ruleIndex < this.pack.rules.length) {
        this.addRule(this.pack.rules[this.ruleIndex]);
        this.ruleIndex += 1;
        processed += 1;
      }
      if (this.ruleIndex >= this.pack.rules.length) this.finish();
    }
    return this.done;
  }

  build(): PackIndexes {
    if (!this.result) throw new Error('pack indexes are not ready');
    return this.result;
  }

  private addAlias(entry: RuntimeEntry, alias: RuntimeAlias): void {
    const ref: AliasRef = { key: alias.normalizedKey, entry, alias };
    const exactItems = this.exact.get(alias.normalizedKey) ?? [];
    exactItems.push(ref);
    this.exact.set(alias.normalizedKey, exactItems);
    for (let end = 1; end <= alias.normalizedKey.length; end += 1) {
      this.aliasPrefixes.add(alias.normalizedKey.slice(0, end));
    }
    let node = this.fuzzy;
    for (const letter of alias.normalizedKey) {
      let child = node.children.get(letter);
      if (!child) {
        child = makeFuzzyNode();
        node.children.set(letter, child);
      }
      node = child;
    }
    node.aliases.push(ref);
  }

  private addRule(rule: RuntimeRule): void {
    if (rule.kind === 'orthographic-map') {
      this.orthographicRules.push(rule);
      return;
    }
    let node = this.romanRules;
    const key = normalizeAscii(rule.from);
    if (!key) return;
    for (const letter of key) {
      let child = node.children.get(letter);
      if (!child) {
        child = makeRuleNode();
        node.children.set(letter, child);
      }
      node = child;
    }
    node.rules.push(rule);
  }

  private finish(): void {
    for (const refs of this.exact.values()) refs.sort(compareAliasRef);
    this.orthographicRules.sort((left, right) => left.priority - right.priority || compareText(left.id, right.id));
    this.result = {
      exact: this.exact,
      aliasPrefixes: this.aliasPrefixes,
      fuzzy: this.fuzzy,
      romanRules: this.romanRules,
      orthographicRules: this.orthographicRules,
    };
  }
}

function makeBudget(): ExpansionBudget {
  return {
    used: 0,
    exhausted: false,
    consume() {
      if (this.used >= LOCAL_ENGINE_LIMITS.expansions) {
        this.exhausted = true;
        return false;
      }
      this.used += 1;
      return true;
    },
  };
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareCandidate(left: Candidate, right: Candidate): number {
  return right.score - left.score || compareText(left.text, right.text) || compareText(left.id, right.id);
}

function makeFuzzyNode(): FuzzyNode {
  return { children: new Map(), aliases: [] };
}

function makeRuleNode(): RuleNode {
  return { children: new Map(), rules: [] };
}

function normalizeAscii(value: string): string | null {
  if (!/^[A-Za-z]{1,64}$/.test(value)) return null;
  return value.replace(/[A-Z]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) + 32));
}

function normalizeAlias(value: string): string | null {
  if ([...value].length > LOCAL_ENGINE_LIMITS.tokenCodePoints || !/^[A-Za-z]+(?:['-][A-Za-z]+)*$/.test(value)) return null;
  return value.replace(/[A-Z]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) + 32));
}

function normalizeAliasPrefix(value: string): string | null {
  if ([...value].length > LOCAL_ENGINE_LIMITS.tokenCodePoints || !/^[A-Za-z]+(?:['-][A-Za-z]*)*$/.test(value)) return null;
  return value.replace(/[A-Z]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) + 32));
}

export function normalizeLookupKey(raw: string, pack: RuntimePack): string | null {
  if (pack.rankingPolicy.aliasNormalization !== 'ascii-lowercase') return null;
  return normalizeAlias(raw);
}

function makeIndexes(pack: RuntimePack): PackIndexes {
  const builder = new PackIndexBuilder(pack);
  while (!builder.step(4096)) { /* synchronous constructor for tests and tooling */ }
  return builder.build();
}

function compareAliasRef(left: AliasRef, right: AliasRef): number {
  return compareText(left.entry.native, right.entry.native) || compareText(left.entry.id, right.entry.id) || compareText(left.alias.text, right.alias.text);
}

function sourcePrior(pack: RuntimePack, source: CandidatePrecedence): number {
  return pack.rankingPolicy.priors.source[source];
}

function scoreAlias(pack: RuntimePack, ref: AliasRef, source: 'exact-alias' | 'fuzzy-alias', distance: number): number {
  const priors = pack.rankingPolicy.priors;
  const commonness = ref.entry.commonness === 'common' ? priors.commonnessBonus : 0;
  const naturalness = ref.alias.naturalness === 'natural' ? priors.naturalnessBonus : 0;
  return Math.max(0, Math.min(1, sourcePrior(pack, source) + commonness + naturalness - priors.editDistancePenalty * distance));
}

function scoreRule(pack: RuntimePack): number {
  return sourcePrior(pack, 'rules');
}

function compareRuleState(left: RuleState, right: RuleState): number {
  return left.priority - right.priority || compareText(left.output, right.output);
}

function insertBeam(beam: RuleState[], state: RuleState): void {
  const existing = beam.findIndex((item) => item.output === state.output);
  if (existing >= 0) {
    if (compareRuleState(state, beam[existing]) < 0) beam[existing] = state;
  } else {
    beam.push(state);
  }
  beam.sort(compareRuleState);
  if (beam.length > LOCAL_ENGINE_LIMITS.beamWidth) beam.length = LOCAL_ENGINE_LIMITS.beamWidth;
}

function matchingRules(root: RuleNode, chars: readonly string[], start: number, budget: ExpansionBudget): readonly { rule: RuntimeRule; end: number }[] {
  const matches: { rule: RuntimeRule; end: number }[] = [];
  let node = root;
  for (let index = start; index < chars.length; index += 1) {
    const child = node.children.get(chars[index]);
    if (!child) break;
    if (!budget.consume()) return matches;
    node = child;
    for (const rule of node.rules) {
      if (!budget.consume()) return matches;
      matches.push({ rule, end: index + 1 });
    }
  }
  return matches.sort((left, right) => left.rule.priority - right.rule.priority || compareText(left.rule.id, right.rule.id));
}

function generateRuleOutputs(
  normalizedKey: string,
  root: RuleNode,
  orthographicRules: readonly RuntimeRule[],
  language: LanguageId,
  budget: ExpansionBudget,
): readonly string[] {
  const chars = [...normalizedKey];
  const beams: RuleState[][] = Array.from({ length: chars.length + 1 }, () => []);
  beams[0].push({ output: '', priority: 0 });
  for (let position = 0; position < chars.length; position += 1) {
    const states = beams[position].sort(compareRuleState).slice(0, LOCAL_ENGINE_LIMITS.beamWidth);
    for (const state of states) {
      const matches = matchingRules(root, chars, position, budget);
      for (const { rule, end } of matches) {
        const nextOutput = `${state.output}${rule.to}`;
        if ([...nextOutput].length > 256) continue;
        insertBeam(beams[end], { output: nextOutput, priority: state.priority + rule.priority });
      }
    }
  }
  const outputs = new Set<string>();
  for (const state of beams[chars.length].sort(compareRuleState)) {
    let output = state.output;
    for (const rule of orthographicRules) {
      if (!budget.consume()) return [...outputs];
      if (!output.includes(rule.from)) continue;
      output = output.split(rule.from).join(rule.to);
      if ([...output].length > 256) break;
    }
    const normalized = normalizeNativeCandidate(output, language);
    if (normalized) outputs.add(normalized);
  }
  return [...outputs].sort(compareText).slice(0, LOCAL_ENGINE_LIMITS.beamWidth);
}

function levenshteinRow(previous: readonly number[], letter: string, query: readonly string[]): number[] {
  const row = [previous[0] + 1];
  for (let index = 1; index <= query.length; index += 1) {
    row[index] = Math.min(
      row[index - 1] + 1,
      previous[index] + 1,
      previous[index - 1] + (query[index - 1] === letter ? 0 : 1),
    );
  }
  return row;
}

function searchFuzzy(
  root: FuzzyNode,
  query: string,
  maxDistance: number,
  budget: ExpansionBudget,
  visit: (ref: AliasRef, distance: number) => void,
): void {
  const queryChars = [...query];
  const initial = Array.from({ length: queryChars.length + 1 }, (_, index) => index);
  const stack: { node: FuzzyNode; row: readonly number[] }[] = [{ node: root, row: initial }];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const ref of current.node.aliases) {
      if (current.row[queryChars.length] > maxDistance) continue;
      if (!budget.consume()) return;
      visit(ref, current.row[queryChars.length]);
    }
    const children = [...current.node.children.entries()].sort(([left], [right]) => compareText(right, left));
    for (const [letter, child] of children) {
      const row = levenshteinRow(current.row, letter, queryChars);
      if (Math.min(...row) > maxDistance) continue;
      if (!budget.consume()) return;
      stack.push({ node: child, row });
    }
  }
}

function validRequest(request: TokenRequest): boolean {
  return Boolean(request && typeof request.raw === 'string' && Number.isInteger(request.limit) && request.limit >= 1 && request.limit <= LOCAL_ENGINE_LIMITS.nativeCandidates && [...request.raw].length <= LOCAL_ENGINE_LIMITS.tokenCodePoints);
}

function isValidCandidate(candidate: Candidate, language: LanguageId): boolean {
  return Boolean(candidate && typeof candidate.id === 'string' && candidate.id.length > 0 && typeof candidate.text === 'string' &&
    normalizeNativeCandidate(candidate.text, language) === candidate.text &&
    (candidate.source === 'override' || candidate.source === 'lexicon' || candidate.source === 'rules') &&
    typeof candidate.score === 'number' && Number.isFinite(candidate.score) && candidate.score >= 0 && candidate.score <= 1);
}

export function assessPackConfidence(pack: RuntimePack, candidates: readonly Candidate[]): ConfidenceAssessment {
  const ranked = candidates.filter((candidate) => isValidCandidate(candidate, pack.language)).slice().sort(compareCandidate).slice(0, LOCAL_ENGINE_LIMITS.nativeCandidates);
  const top = ranked[0];
  const threshold = pack.rankingPolicy.autoCommit.threshold;
  const calibrated = threshold !== null && pack.rankingPolicy.autoCommit.calibrationSetId !== null;
  return Object.freeze({
    topCandidateId: top?.id ?? null,
    score: top?.score ?? null,
    threshold,
    calibrated,
    canAutoCommit: Boolean(top && calibrated && threshold !== null && top.score >= threshold),
  });
}

export function literalFallback(raw: string): LiteralFallback {
  return Object.freeze({ kind: 'latin', text: raw });
}

function collectCandidates(pack: RuntimePack, request: TokenRequest, index: PackIndexes, allowFuzzy = true): CandidateGeneration {
  const fallback = literalFallback(typeof request?.raw === 'string' ? request.raw : '');
  if (!validRequest(request) || request.language !== pack.language) {
    return Object.freeze({ candidates: Object.freeze([]), literalFallback: fallback, expansions: 0, ruleCandidates: 0, budgetExhausted: false });
  }
  const key = normalizeLookupKey(request.raw, pack);
  if (!key) return Object.freeze({ candidates: Object.freeze([]), literalFallback: fallback, expansions: 0, ruleCandidates: 0, budgetExhausted: false });

  const budget = makeBudget();
  const candidateByText = new Map<string, Candidate>();
  const maximum = Math.min(request.limit, LOCAL_ENGINE_LIMITS.nativeCandidates);
  let ruleCandidateCount = 0;
  const addCandidate = (textValue: unknown, source: Candidate['source'], score: number): void => {
    const text = normalizeNativeCandidate(textValue, pack.language);
    if (!text || !budget.consume()) return;
    const candidate: Candidate = Object.freeze({ id: `${pack.id}:${text}`, text, source, score: Math.max(0, Math.min(1, score)) });
    const existing = candidateByText.get(text);
    if (!existing || compareCandidate(candidate, existing) < 0) candidateByText.set(text, candidate);
  };
  const supports = (source: CandidatePrecedence) => pack.rankingPolicy.candidatePrecedence.includes(source);

  if (supports('exact-alias')) {
    const exactRefs = index.exact.get(key) ?? [];
    const exactBudget = allowFuzzy ? LOCAL_ENGINE_LIMITS.expansions : LOCAL_ENGINE_LIMITS.expansions / 2;
    for (let exactIndex = 0; exactIndex < exactRefs.length; exactIndex += 1) {
      if (budget.used >= exactBudget) {
        budget.exhausted = true;
        break;
      }
      const ref = exactRefs[exactIndex];
      addCandidate(ref.entry.native, 'lexicon', scoreAlias(pack, ref, 'exact-alias', 0));
    }
  }

  if (allowFuzzy && supports('fuzzy-alias')) {
    const distance = [...key].length <= 16 ? LOCAL_ENGINE_LIMITS.fuzzyDistanceThrough16 : LOCAL_ENGINE_LIMITS.fuzzyDistanceAbove16;
    searchFuzzy(index.fuzzy, key, distance, budget, (ref, editDistance) => {
      if (ref.key === key) return;
      addCandidate(ref.entry.native, 'lexicon', scoreAlias(pack, ref, 'fuzzy-alias', editDistance));
    });
  }

  if (supports('rules') && budget.used < LOCAL_ENGINE_LIMITS.expansions) {
    const outputs = generateRuleOutputs(key, index.romanRules, index.orthographicRules, pack.language, budget);
    ruleCandidateCount = outputs.length;
    for (const output of outputs) {
      if (budget.used >= LOCAL_ENGINE_LIMITS.expansions) break;
      addCandidate(output, 'rules', scoreRule(pack));
    }
  }

  return Object.freeze({
    candidates: Object.freeze([...candidateByText.values()].sort(compareCandidate).slice(0, maximum)),
    literalFallback: fallback,
    expansions: budget.used,
    ruleCandidates: ruleCandidateCount,
    budgetExhausted: budget.exhausted,
  });
}

function createEngineApi(
  getPack: (language: LanguageId) => RuntimePack | undefined,
  indexes: Map<LanguageId, PackIndexes>,
): LocalEngine {
  const overrunCount = new Map<LanguageId, number>();
  const fuzzyDisabled = new Set<LanguageId>();
  const suggestDetailed = (request: TokenRequest): CandidateGeneration => {
    if (!request || typeof request.language !== 'string') {
      return Object.freeze({ candidates: Object.freeze([]), literalFallback: literalFallback(''), expansions: 0, ruleCandidates: 0, budgetExhausted: false });
    }
    const pack = getPack(request.language);
    const index = indexes.get(request.language);
    if (!pack || !index) return Object.freeze({
      candidates: Object.freeze([]),
      literalFallback: literalFallback(typeof request.raw === 'string' ? request.raw : ''),
      expansions: 0,
      ruleCandidates: 0,
      budgetExhausted: false,
    });
    const result = collectCandidates(pack, request, index, !fuzzyDisabled.has(request.language));
    const count = (overrunCount.get(request.language) ?? 0) + (result.budgetExhausted ? 1 : 0);
    overrunCount.set(request.language, count);
    if (count >= 3 && pack.rankingPolicy.candidatePrecedence.includes('fuzzy-alias')) {
      fuzzyDisabled.add(request.language);
    }
    return result;
  };
  const suggest = (request: TokenRequest): readonly Candidate[] => suggestDetailed(request).candidates;
  return Object.freeze({
    suggest,
    suggestDetailed,
    assessConfidence(language: LanguageId, candidates: readonly Candidate[]): ConfidenceAssessment {
      const pack = getPack(language);
      if (!pack || !Array.isArray(candidates)) {
        return Object.freeze({ topCandidateId: null, score: null, threshold: null, calibrated: false, canAutoCommit: false });
      }
      return assessPackConfidence(pack, candidates);
    },
    canAutoCommit(request: TokenRequest, candidate: Candidate): boolean {
      if (!request || typeof request.language !== 'string' || !getPack(request.language) || !isValidCandidate(candidate, request.language)) return false;
      const candidates = suggest(request);
      const pack = getPack(request.language)!;
      const assessment = assessPackConfidence(pack, candidates);
      const top = candidates[0];
      return Boolean(assessment.canAutoCommit && top && top.id === candidate.id && top.text === candidate.text && top.source === candidate.source && top.score === candidate.score);
    },
    canContinueToken(language: LanguageId, raw: string): boolean {
      const index = indexes.get(language);
      if (!getPack(language) || !index) return false;
      const key = normalizeAliasPrefix(raw);
      if (!key) return false;
      return !/['-]/.test(key) || index.aliasPrefixes.has(key);
    },
    literalFallback,
  });
}

export function createPreparedLocalEngine(pack: RuntimePack, indexes: PackIndexes): LocalEngine {
  return createEngineApi((language) => language === pack.language ? pack : undefined, new Map([[pack.language, indexes]]));
}

export function createLocalEngine(packs: PackRegistry | readonly unknown[] = []): LocalEngine {
  const registry = packs instanceof PackRegistry ? packs : createPackRegistry(packs);
  const indexes = new Map<LanguageId, ReturnType<typeof makeIndexes>>();
  for (const language of registry.languages()) {
    const pack = registry.get(language);
    if (pack) indexes.set(language, makeIndexes(pack));
  }
  return createEngineApi((language) => registry.get(language), indexes);
}

export { PackRegistry, createPackRegistry } from './registry.ts';
export type { Candidate, CandidateGeneration, ConfidenceAssessment, LanguageId, LocalEngine, LiteralFallback, TokenRequest } from './types.ts';
