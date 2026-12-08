import type {
  CandidatePrecedence,
  LanguageId,
  RankingPriors,
  RuntimeAlias,
  RuntimeEntry,
  RuntimePack,
  RuntimeRule,
} from './types.ts';

const LANGUAGES = new Set<LanguageId>(['hi', 'mr', 'ta', 'bn']);
const PRECEDENCE = new Set<CandidatePrecedence>(['override', 'exact-alias', 'fuzzy-alias', 'rules']);
const SOURCE_PRIOR_KEYS: readonly CandidatePrecedence[] = ['override', 'exact-alias', 'fuzzy-alias', 'rules'];
const SCRIPT: Record<LanguageId, RegExp> = {
  hi: /\p{Script_Extensions=Devanagari}/u,
  mr: /\p{Script_Extensions=Devanagari}/u,
  ta: /\p{Script_Extensions=Tamil}/u,
  bn: /\p{Script_Extensions=Bengali}/u,
};
const MARK = /\p{Mark}/u;
const LETTER = /\p{Letter}/u;
const MAX_PACK_TEXT_CODE_POINTS = 256;
const MAX_RULE_TEXT_CODE_POINTS = 64;
const ALIAS_PATTERN = /^[A-Za-z]+(?:['-][A-Za-z]+)*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '' && !hasUnpairedSurrogate(value);
}

function hasUnpairedSurrogate(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function isNumber(value: unknown, min = 0, max = 1): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isApprovedReview(value: unknown): boolean {
  if (!isRecord(value) || !Array.isArray(value.reviewers) || value.reviewers.length === 0) return false;
  const reviewerApproval = value.reviewers.some((decision) => isRecord(decision) && decision.decision === 'approve');
  const adjudication = value.adjudication;
  const adjudicatedApproval = isRecord(adjudication) && adjudication.outcome === 'approve' && Array.isArray(adjudication.reviewerIds) && adjudication.reviewerIds.length === 2;
  return reviewerApproval || adjudicatedApproval;
}

function isLanguage(value: unknown): value is LanguageId {
  return typeof value === 'string' && LANGUAGES.has(value as LanguageId);
}

function validNativeFragment(value: string, language: LanguageId, maxCodePoints = MAX_RULE_TEXT_CODE_POINTS): boolean {
  if (value.length === 0 || hasUnpairedSurrogate(value) || [...value].length > maxCodePoints) return false;
  for (const character of value) {
    if (SCRIPT[language].test(character)) continue;
    if (MARK.test(character) || character === '\u200c' || character === '\u200d') continue;
    return false;
  }
  return true;
}

export function normalizeNativeRuleFragment(value: unknown, language: LanguageId): string | null {
  if (typeof value !== 'string' || hasUnpairedSurrogate(value)) return null;
  const normalized = value.normalize('NFC');
  return validNativeFragment(normalized, language) ? normalized : null;
}

function validNativeText(value: string, language: LanguageId): boolean {
  if (value.length === 0 || hasUnpairedSurrogate(value) || [...value].length > MAX_PACK_TEXT_CODE_POINTS) return false;
  if (!validNativeFragment(value, language, MAX_PACK_TEXT_CODE_POINTS)) return false;
  return [...value].some((character) => SCRIPT[language].test(character) && LETTER.test(character));
}

export function normalizeNativeCandidate(value: unknown, language: LanguageId): string | null {
  if (typeof value !== 'string' || hasUnpairedSurrogate(value)) return null;
  const normalized = value.normalize('NFC');
  return validNativeText(normalized, language) ? normalized : null;
}

function validatePriors(value: unknown, precedence: readonly CandidatePrecedence[]): RankingPriors {
  if (!isRecord(value)) throw new Error('pack rankingPolicy.priors must be an object');
  const keys = Object.keys(value).sort();
  if (keys.join('|') !== ['commonnessBonus', 'editDistancePenalty', 'naturalnessBonus', 'review', 'source'].sort().join('|')) {
    throw new Error('pack rankingPolicy.priors has unknown or missing fields');
  }
  if (!isApprovedReview(value.review)) throw new Error('pack rankingPolicy.priors must have reviewer approval');
  const source = value.source;
  if (!isRecord(source) || Object.keys(source).sort().join('|') !== [...SOURCE_PRIOR_KEYS].sort().join('|')) {
    throw new Error('pack rankingPolicy.priors.source must define every candidate source');
  }
  const sourceValues = {} as Record<CandidatePrecedence, number>;
  for (const key of SOURCE_PRIOR_KEYS) {
    if (!isNumber(source[key])) throw new Error(`pack rankingPolicy.priors.source.${key} must be between 0 and 1`);
    sourceValues[key] = source[key];
  }
  for (const key of ['commonnessBonus', 'naturalnessBonus', 'editDistancePenalty'] as const) {
    if (!isNumber(value[key])) throw new Error(`pack rankingPolicy.priors.${key} must be between 0 and 1`);
  }
  const maxAliasBonus = (value.commonnessBonus as number) + (value.naturalnessBonus as number);
  const sourceFloor = (name: CandidatePrecedence) => Math.max(0, sourceValues[name] - (name === 'fuzzy-alias' ? 2 * (value.editDistancePenalty as number) : 0));
  const sourceCeiling = (name: CandidatePrecedence) => Math.min(1, sourceValues[name] + (name === 'exact-alias' || name === 'fuzzy-alias' ? maxAliasBonus : 0));
  for (let index = 1; index < precedence.length; index += 1) {
    if (sourceFloor(precedence[index - 1]) <= sourceCeiling(precedence[index])) {
      throw new Error('pack source priors must preserve candidatePrecedence across score bounds');
    }
  }
  return Object.freeze({
    source: Object.freeze(sourceValues),
    commonnessBonus: value.commonnessBonus as number,
    naturalnessBonus: value.naturalnessBonus as number,
    editDistancePenalty: value.editDistancePenalty as number,
  });
}

function* parsePackWork(input: unknown): Generator<void, RuntimePack> {
  if (!isRecord(input) || input.schemaVersion !== 1 || !isString(input.id) || !isLanguage(input.language) || !isString(input.packVersion)) {
    throw new Error('pack identity or schema is malformed');
  }
  const language = input.language;
  const policy = input.rankingPolicy;
  if (!isRecord(policy) || !isString(policy.id) || !isString(policy.version) || policy.scoreScale !== '0..1' || policy.aliasNormalization !== 'ascii-lowercase') {
    throw new Error(`pack ${input.id} ranking policy is malformed`);
  }
  if (!Array.isArray(policy.candidatePrecedence) || policy.candidatePrecedence.length === 0 || !policy.candidatePrecedence.every((item) => typeof item === 'string' && PRECEDENCE.has(item as CandidatePrecedence))) {
    throw new Error(`pack ${input.id} candidate precedence is malformed`);
  }
  const precedence = policy.candidatePrecedence as CandidatePrecedence[];
  if (new Set(precedence).size !== precedence.length) throw new Error(`pack ${input.id} candidate precedence has duplicates`);
  const canonicalPrecedence = SOURCE_PRIOR_KEYS.filter((item) => precedence.includes(item));
  if (!precedence.includes('exact-alias') || precedence.some((item, index) => item !== canonicalPrecedence[index])) {
    throw new Error(`pack ${input.id} candidate precedence must include exact-alias and follow override/exact/fuzzy/rules order`);
  }
  if (!Array.isArray(policy.tieBreak) || policy.tieBreak.length !== 2 || policy.tieBreak[0] !== 'score-desc' || policy.tieBreak[1] !== 'candidate-nfc-lexical') {
    throw new Error(`pack ${input.id} tie break is unsupported`);
  }
  const priors = validatePriors(policy.priors, precedence);
  const autoCommit = policy.autoCommit;
  if (!isRecord(autoCommit) || autoCommit.confidenceMetric !== 'top1-score' || !isNumber(autoCommit.targetPrecision)) {
    throw new Error(`pack ${input.id} auto-commit policy is malformed`);
  }
  const threshold = autoCommit.threshold;
  const calibrationSetId = autoCommit.calibrationSetId;
  if ((threshold !== null && !isNumber(threshold)) || (calibrationSetId !== null && !isString(calibrationSetId)) || ((threshold === null) !== (calibrationSetId === null))) {
    throw new Error(`pack ${input.id} calibration threshold is malformed`);
  }
  if ((threshold === null && autoCommit.approval !== null) || (threshold !== null && !isApprovedReview(autoCommit.approval))) {
    throw new Error(`pack ${input.id} calibration approval is malformed`);
  }
  if (!Array.isArray(input.entries) || input.entries.length === 0 || !Array.isArray(input.rules)) {
    throw new Error(`pack ${input.id} entries or rules are malformed`);
  }

  const entryIds = new Set<string>();
  const nativeForms = new Set<string>();
  const entries: RuntimeEntry[] = [];
  for (const [entryIndex, entryValue] of input.entries.entries()) {
    if (!isRecord(entryValue) || !isString(entryValue.id) || !isString(entryValue.native) || !validNativeText(entryValue.native, language) || entryValue.native.normalize('NFC') !== entryValue.native) {
      throw new Error(`pack ${input.id} entry ${entryIndex} has malformed native output`);
    }
    if (entryIds.has(entryValue.id) || nativeForms.has(entryValue.native)) throw new Error(`pack ${input.id} has duplicate entry identity or native form`);
    entryIds.add(entryValue.id);
    nativeForms.add(entryValue.native);
    if (entryValue.commonness !== 'common' && entryValue.commonness !== 'other') throw new Error(`pack ${input.id} entry ${entryIndex} commonness is malformed`);
    if (!Array.isArray(entryValue.aliases) || entryValue.aliases.length === 0) throw new Error(`pack ${input.id} entry ${entryIndex} aliases are malformed`);
    const aliasKeys = new Set<string>();
    const aliases: RuntimeAlias[] = [];
    for (const [aliasIndex, aliasValue] of entryValue.aliases.entries()) {
      if (!isRecord(aliasValue) || !isString(aliasValue.text) || [...aliasValue.text].length > 64 || !ALIAS_PATTERN.test(aliasValue.text) || aliasValue.normalizedKey !== aliasValue.text.toLowerCase() || (aliasValue.naturalness !== 'natural' && aliasValue.naturalness !== 'acceptable')) {
        throw new Error(`pack ${input.id} entry ${entryIndex} alias ${aliasIndex} is malformed`);
      }
      if (aliasKeys.has(aliasValue.normalizedKey)) throw new Error(`pack ${input.id} has duplicate aliases in one entry`);
      aliasKeys.add(aliasValue.normalizedKey);
      aliases.push(Object.freeze({ text: aliasValue.text, normalizedKey: aliasValue.normalizedKey, naturalness: aliasValue.naturalness }));
      yield;
    }
    aliases.sort((left, right) => compareText(left.normalizedKey, right.normalizedKey) || compareText(left.text, right.text));
    entries.push(Object.freeze({ id: entryValue.id, native: entryValue.native, commonness: entryValue.commonness, aliases: Object.freeze(aliases) }));
    yield;
  }
  entries.sort((left, right) => compareText(left.native, right.native) || compareText(left.id, right.id));

  const ruleIds = new Set<string>();
  const rules: RuntimeRule[] = [];
  for (const [ruleIndex, ruleValue] of input.rules.entries()) {
    if (!isRecord(ruleValue) || !isString(ruleValue.id) || (ruleValue.kind !== 'roman-map' && ruleValue.kind !== 'orthographic-map') || !isString(ruleValue.from) || !isString(ruleValue.to) || !Number.isSafeInteger(ruleValue.priority)) {
      throw new Error(`pack ${input.id} rule ${ruleIndex} is malformed`);
    }
    if (ruleIds.has(ruleValue.id)) throw new Error(`pack ${input.id} has duplicate rule ids`);
    ruleIds.add(ruleValue.id);
    if ([...ruleValue.from].length > MAX_RULE_TEXT_CODE_POINTS || [...ruleValue.to].length > MAX_RULE_TEXT_CODE_POINTS) throw new Error(`pack ${input.id} rule ${ruleIndex} exceeds the rule text bound`);
    if (ruleValue.kind === 'roman-map') {
      const nativeOutput = normalizeNativeRuleFragment(ruleValue.to, language);
      if (!/^[A-Za-z]+$/.test(ruleValue.from) || nativeOutput === null) throw new Error(`pack ${input.id} roman rule ${ruleIndex} has malformed output`);
      rules.push(Object.freeze({ id: ruleValue.id, kind: ruleValue.kind, from: ruleValue.from, to: nativeOutput, priority: ruleValue.priority as number }));
      yield;
      continue;
    }
    const nativeFrom = normalizeNativeRuleFragment(ruleValue.from, language);
    const nativeTo = normalizeNativeRuleFragment(ruleValue.to, language);
    if (nativeFrom === null || nativeTo === null) {
      throw new Error(`pack ${input.id} orthographic rule ${ruleIndex} has malformed output`);
    }
    rules.push(Object.freeze({
      id: ruleValue.id,
      kind: ruleValue.kind,
      from: nativeFrom,
      to: nativeTo,
      priority: ruleValue.priority as number,
    }));
    yield;
  }
  rules.sort((left, right) => left.priority - right.priority || compareText(left.id, right.id));

  const normalizedPolicy = Object.freeze({
    id: policy.id,
    version: policy.version,
    scoreScale: '0..1' as const,
    candidatePrecedence: Object.freeze([...precedence]),
    tieBreak: Object.freeze(['score-desc', 'candidate-nfc-lexical'] as const),
    aliasNormalization: 'ascii-lowercase' as const,
    priors,
    autoCommit: Object.freeze({
      confidenceMetric: 'top1-score' as const,
      targetPrecision: autoCommit.targetPrecision,
      threshold: threshold as number | null,
      calibrationSetId: calibrationSetId as string | null,
    }),
  });
  return Object.freeze({
    schemaVersion: 1 as const,
    id: input.id,
    language,
    packVersion: input.packVersion,
    rankingPolicy: normalizedPolicy,
    entries: Object.freeze(entries),
    rules: Object.freeze(rules),
  });
}

export class PackRegistryBuilder {
  private readonly work: Generator<void, RuntimePack>;
  private result?: RuntimePack;

  constructor(input: unknown) {
    this.work = parsePackWork(input);
  }

  get done(): boolean { return this.result !== undefined; }

  step(maximumItems = 128): boolean {
    if (!Number.isInteger(maximumItems) || maximumItems < 1) throw new RangeError('maximumItems must be a positive integer');
    if (this.result) return true;
    for (let index = 0; index < maximumItems; index += 1) {
      const next = this.work.next();
      if (next.done) {
        this.result = next.value;
        return true;
      }
    }
    return false;
  }

  build(): RuntimePack {
    if (!this.result) throw new Error('pack validation is not ready');
    return this.result;
  }
}

function parsePack(input: unknown): RuntimePack {
  const builder = new PackRegistryBuilder(input);
  while (!builder.step(4096)) { /* synchronous registry API for tooling and focused tests */ }
  return builder.build();
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export class PackRegistry {
  readonly #byLanguage = new Map<LanguageId, RuntimePack>();
  readonly #packIds = new Set<string>();

  constructor(packs: readonly unknown[] = []) {
    for (const pack of packs) this.register(pack);
  }

  register(input: unknown): RuntimePack {
    const pack = parsePack(input);
    if (this.#byLanguage.has(pack.language)) throw new Error(`a pack is already registered for ${pack.language}`);
    if (this.#packIds.has(pack.id)) throw new Error(`pack id ${pack.id} is already registered`);
    this.#byLanguage.set(pack.language, pack);
    this.#packIds.add(pack.id);
    return pack;
  }

  get(language: LanguageId): RuntimePack | undefined {
    return this.#byLanguage.get(language);
  }

  languages(): readonly LanguageId[] {
    return Object.freeze([...this.#byLanguage.keys()].sort(compareText));
  }
}

export function createPackRegistry(packs: readonly unknown[] = []): PackRegistry {
  return new PackRegistry(packs);
}
