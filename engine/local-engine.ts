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
import {
  createEmptyUserDictionary,
  normalizeUserDictionary,
} from './user-dictionary.ts';
import type { UserDictionary } from './user-dictionary.ts';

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

interface UserIndexes {
  readonly overrides: ReadonlyMap<string, { readonly id: string; readonly native: string }>;
  readonly literalWords: ReadonlySet<string>;
  readonly aliasPrefixes: ReadonlySet<string>;
  readonly romanRules: RuleNode;
  readonly orthographicRules: readonly RuntimeRule[];
  readonly hasRules: boolean;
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

function emptyIndexes(): PackIndexes {
  return {
    exact: new Map(),
    aliasPrefixes: new Set(),
    fuzzy: makeFuzzyNode(),
    romanRules: makeRuleNode(),
    orthographicRules: [],
  };
}

function buildUserIndexes(dictionary: UserDictionary, language: LanguageId): UserIndexes {
  const overrides = new Map<string, { id: string; native: string }>();
  const literalWords = new Set<string>();
  const aliasPrefixes = new Set<string>();
  const romanRules = makeRuleNode();
  const orthographicRules: RuntimeRule[] = [];
  const addWord = (raw: string): string => {
    const key = raw.toLowerCase();
    for (let end = 1; end <= key.length; end += 1) aliasPrefixes.add(key.slice(0, end));
    return key;
  };

  for (const override of dictionary.exactOverrides) {
    if (override.language === language) overrides.set(addWord(override.raw), override);
  }
  for (const alias of dictionary.aliases) {
    if (alias.language === language) overrides.set(addWord(alias.alias), alias);
  }
  for (const literal of dictionary.literalWords) {
    if (literal.language === language) literalWords.add(addWord(literal.raw));
  }
  for (const rule of dictionary.rules) {
    if (rule.language !== language) continue;
    const runtimeRule: RuntimeRule = {
      id: `user:${rule.id}`,
      kind: rule.kind,
      from: rule.from,
      to: rule.to,
      priority: rule.priority,
    };
    if (runtimeRule.kind === 'orthographic-map') {
      orthographicRules.push(runtimeRule);
      continue;
    }
    let node = romanRules;
    for (const letter of runtimeRule.from) {
      let child = node.children.get(letter);
      if (!child) {
        child = makeRuleNode();
        node.children.set(letter, child);
      }
      node = child;
    }
    node.rules.push(runtimeRule);
  }
  orthographicRules.sort((left, right) => left.priority - right.priority || compareText(left.id, right.id));
  return { overrides, literalWords, aliasPrefixes, romanRules, orthographicRules, hasRules: dictionary.rules.some((rule) => rule.language === language) };
}

function mergeRuleNodes(left: RuleNode, right: RuleNode): RuleNode {
  const children = new Map<string, RuleNode>();
  for (const key of new Set([...left.children.keys(), ...right.children.keys()])) {
    const leftChild = left.children.get(key);
    const rightChild = right.children.get(key);
    children.set(key, leftChild && rightChild
      ? mergeRuleNodes(leftChild, rightChild)
      : leftChild ?? rightChild!);
  }
  return {
    children,
    rules: [...left.rules, ...right.rules].sort((a, b) => a.priority - b.priority || compareText(a.id, b.id)),
  };
}

function mergeIndexes(pack: PackIndexes, user: UserIndexes): PackIndexes {
  if (!user.hasRules) {
    return { ...pack, aliasPrefixes: user.aliasPrefixes.size === 0
      ? pack.aliasPrefixes
      : new Set([...pack.aliasPrefixes, ...user.aliasPrefixes]) };
  }
  return {
    ...pack,
    aliasPrefixes: new Set([...pack.aliasPrefixes, ...user.aliasPrefixes]),
    romanRules: mergeRuleNodes(pack.romanRules, user.romanRules),
    orthographicRules: [...pack.orthographicRules, ...user.orthographicRules]
      .sort((left, right) => left.priority - right.priority || compareText(left.id, right.id)),
  };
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
  if (top?.source === 'override') {
    return Object.freeze({
      topCandidateId: top.id,
      score: top.score,
      threshold: null,
      calibrated: false,
      canAutoCommit: true,
    });
  }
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

function collectCandidates(pack: RuntimePack, request: TokenRequest, index: PackIndexes, user: UserIndexes, allowFuzzy = true): CandidateGeneration {
  const fallback = literalFallback(typeof request?.raw === 'string' ? request.raw : '');
  if (!validRequest(request) || request.language !== pack.language) {
    return Object.freeze({ candidates: Object.freeze([]), literalFallback: fallback, expansions: 0, ruleCandidates: 0, budgetExhausted: false });
  }
  const key = normalizeLookupKey(request.raw, pack);
  if (!key) return Object.freeze({ candidates: Object.freeze([]), literalFallback: fallback, expansions: 0, ruleCandidates: 0, budgetExhausted: false });

  if (user.literalWords.has(key)) {
    return Object.freeze({ candidates: Object.freeze([]), literalFallback: fallback, expansions: 0, ruleCandidates: 0, budgetExhausted: false });
  }
  const override = user.overrides.get(key);
  if (override) {
    const candidate: Candidate = Object.freeze({
      id: `user:${pack.language}:${override.id}`,
      text: override.native,
      source: 'override',
      score: 1,
    });
    return Object.freeze({ candidates: Object.freeze([candidate].slice(0, request.limit)), literalFallback: fallback, expansions: 1, ruleCandidates: 0, budgetExhausted: false });
  }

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
  baseIndexes: Map<LanguageId, PackIndexes>,
  initialUserDictionary: UserDictionary = createEmptyUserDictionary(),
): LocalEngine {
  const overrunCount = new Map<LanguageId, number>();
  const fuzzyDisabled = new Set<LanguageId>();
  let userDictionary = normalizeUserDictionary(initialUserDictionary);
  let userIndexes = new Map<LanguageId, UserIndexes>();
  let indexes = new Map<LanguageId, PackIndexes>();
  const configureUserDictionary = (dictionary: UserDictionary): void => {
    userDictionary = normalizeUserDictionary(dictionary);
    userIndexes = new Map([...baseIndexes.keys()]
      .map((language) => [language, buildUserIndexes(userDictionary, language)]));
    indexes = new Map([...baseIndexes].map(([language, packIndex]) => [
      language,
      mergeIndexes(packIndex, userIndexes.get(language) ?? buildUserIndexes(userDictionary, language)),
    ]));
  };
  configureUserDictionary(userDictionary);
  const assessForLanguage = (language: LanguageId, pack: RuntimePack, candidates: readonly Candidate[]): ConfidenceAssessment => {
    const assessment = assessPackConfidence(pack, candidates);
    const top = candidates.find((candidate) => candidate.id === assessment.topCandidateId);
    if (assessment.canAutoCommit && top?.source === 'rules' && userIndexes.get(language)?.hasRules) {
      return Object.freeze({ ...assessment, canAutoCommit: false });
    }
    return assessment;
  };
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
    const result = collectCandidates(pack, request, index, userIndexes.get(request.language)!, !fuzzyDisabled.has(request.language));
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
      return assessForLanguage(language, pack, candidates);
    },
    canAutoCommit(request: TokenRequest, candidate: Candidate): boolean {
      if (!request || typeof request.language !== 'string' || !getPack(request.language) || !isValidCandidate(candidate, request.language)) return false;
      const candidates = suggest(request);
      const pack = getPack(request.language)!;
      const assessment = assessForLanguage(request.language, pack, candidates);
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
    configureUserDictionary,
    literalFallback,
  });
}

export function createPreparedLocalEngine(pack: RuntimePack, indexes: PackIndexes, userDictionary: UserDictionary = createEmptyUserDictionary()): LocalEngine {
  return createEngineApi((language) => language === pack.language ? pack : undefined, new Map([[pack.language, indexes]]), userDictionary);
}

function emptyUserPack(language: LanguageId): RuntimePack {
  return {
    schemaVersion: 1,
    id: `user-data-${language}`,
    language,
    packVersion: 'user-data-v1',
    rankingPolicy: {
      id: `user-data-${language}`,
      version: '1',
      scoreScale: '0..1',
      candidatePrecedence: ['override', 'rules'],
      tieBreak: ['score-desc', 'candidate-nfc-lexical'],
      aliasNormalization: 'ascii-lowercase',
      priors: {
        source: { override: 1, 'exact-alias': 0, 'fuzzy-alias': 0, rules: 0.6 },
        commonnessBonus: 0,
        naturalnessBonus: 0,
        editDistancePenalty: 0,
      },
      autoCommit: { confidenceMetric: 'top1-score', targetPrecision: 0.95, threshold: null, calibrationSetId: null },
    },
    entries: [],
    rules: [],
  };
}

export function createUserDictionaryEngine(language: LanguageId, dictionary: UserDictionary = createEmptyUserDictionary()): LocalEngine {
  const pack = emptyUserPack(language);
  return createEngineApi((candidateLanguage) => candidateLanguage === language ? pack : undefined,
    new Map([[language, emptyIndexes()]]), dictionary);
}

export function createLocalEngine(packs: PackRegistry | readonly unknown[] = [], userDictionary: UserDictionary = createEmptyUserDictionary()): LocalEngine {
  const registry = packs instanceof PackRegistry ? packs : createPackRegistry(packs);
  const indexes = new Map<LanguageId, ReturnType<typeof makeIndexes>>();
  const userOnlyPacks = new Map<LanguageId, RuntimePack>();
  for (const language of registry.languages()) {
    const pack = registry.get(language);
    if (pack) indexes.set(language, makeIndexes(pack));
  }
  const normalizedDictionary = normalizeUserDictionary(userDictionary);
  for (const language of ['hi', 'mr', 'ta', 'bn'] as const) {
    if (registry.get(language)) continue;
    userOnlyPacks.set(language, emptyUserPack(language));
    indexes.set(language, emptyIndexes());
  }
  return createEngineApi((language) => registry.get(language) ?? userOnlyPacks.get(language), indexes, normalizedDictionary);
}

export { PackRegistry, createPackRegistry } from './registry.ts';
export type { Candidate, CandidateGeneration, ConfidenceAssessment, LanguageId, LocalEngine, LiteralFallback, TokenRequest } from './types.ts';
