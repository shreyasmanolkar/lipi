import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const LANGUAGES = new Set(['hi', 'mr', 'ta', 'bn']);
const SLICES = new Set(['common', 'variant', 'mixed', 'literal']);
const LITERAL_KINDS = new Set(['name', 'english', 'unknown']);
const SPELLING_CLASSES = new Set(['consonant-distinction', 'vowel-length', 'vowel-spelling', 'nasalization', 'conjunct', 'nukta', 'gemination', 'aspiration', 'other']);
const SCRIPT_PATTERNS = {
  hi: /\p{Script_Extensions=Devanagari}/u,
  mr: /\p{Script_Extensions=Devanagari}/u,
  ta: /\p{Script_Extensions=Tamil}/u,
  bn: /\p{Script_Extensions=Bengali}/u,
};
const VIRAMA_BY_LANGUAGE = { hi: '\u094d', mr: '\u094d', ta: '\u0bcd', bn: '\u09cd' };

export function fail(message) {
  throw new Error(message);
}

function record(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`);
  return value;
}

function exactKeys(value, allowed, label) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) fail(`${label} has unknown field ${key}`);
  }
}

function string(value, label, { empty = false } = {}) {
  if (typeof value !== 'string' || (!empty && value.trim() === '')) fail(`${label} must be a non-empty string`);
  if (hasUnpairedSurrogate(value)) fail(`${label} contains malformed Unicode`);
  return value;
}

function integer(value, label, min = 0) {
  if (!Number.isSafeInteger(value) || value < min) fail(`${label} must be an integer >= ${min}`);
  return value;
}

function number(value, label, min = 0, max = 1) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    fail(`${label} must be a finite number between ${min} and ${max}`);
  }
  return value;
}

function utcDateTime(value, label) {
  string(value, label);
  const date = new Date(value);
  const canonical = Number.isNaN(date.valueOf()) ? '' : date.toISOString();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) || (value !== canonical && value !== canonical.replace('.000Z', 'Z'))) {
    fail(`${label} must be a valid UTC timestamp such as 2026-12-07T12:00:00Z`);
  }
}

function array(value, label, { min = 0 } = {}) {
  if (!Array.isArray(value) || value.length < min) fail(`${label} must be an array with at least ${min} item(s)`);
  return value;
}

function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function uniqueBy(items, keyOf, label) {
  const seen = new Set();
  for (const item of items) {
    const key = keyOf(item);
    if (seen.has(key)) fail(`${label} contains duplicate ${key}`);
    seen.add(key);
  }
}

function hasUnpairedSurrogate(value) {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
}

function normalizedNative(value, label, language) {
  string(value, label);
  if (value !== value.normalize('NFC')) fail(`${label} must be NFC normalized`);
  if (!/\p{L}/u.test(value)) fail(`${label} must contain at least one letter`);
  const script = SCRIPT_PATTERNS[language];
  if (!script) fail(`${label} cannot be checked against an unsupported language script`);
  let hasLanguageLetter = false;
  for (const character of value) {
    if (script.test(character) && /\p{L}/u.test(character)) hasLanguageLetter = true;
    if (!script.test(character) && !/\p{M}/u.test(character) && !/[\u200c\u200d]/u.test(character)) {
      fail(`${label} contains a character outside the ${language} script`);
    }
  }
  if (!hasLanguageLetter) fail(`${label} must contain a letter in the ${language} script`);
  return value;
}

function nativeFragment(value, label, language) {
  string(value, label);
  if (value !== value.normalize('NFC')) fail(`${label} must be NFC normalized`);
  if ([...value].length > 64) fail(`${label} exceeds 64 code points`);
  const script = SCRIPT_PATTERNS[language];
  if (!script) fail(`${label} cannot be checked against an unsupported language script`);
  let hasNativeCharacter = false;
  for (const character of value) {
    if (script.test(character) || /\p{M}/u.test(character)) {
      hasNativeCharacter = true;
      continue;
    }
    if (/^[\u200c\u200d]$/u.test(character)) continue;
    fail(`${label} contains a character outside the ${language} script`);
  }
  if (!hasNativeCharacter) fail(`${label} must contain a native-script character or mark`);
  return value;
}

function validateProvenanceRefs(refs, sourceIds, label) {
  array(refs, label, { min: 1 });
  for (const [index, refValue] of refs.entries()) {
    const ref = record(refValue, `${label}[${index}]`);
    exactKeys(ref, ['sourceId', 'rowId'], `${label}[${index}]`);
    if (!sourceIds.has(string(ref.sourceId, `${label}[${index}].sourceId`))) fail(`${label}[${index}] refers to unknown source ${ref.sourceId}`);
    string(ref.rowId, `${label}[${index}].rowId`);
  }
  uniqueBy(refs, (ref) => `${ref.sourceId}\u0000${ref.rowId}`, label);
}

function validateSources(sources, label = 'sources') {
  array(sources, label, { min: 1 });
  const ids = new Set();
  for (const [index, itemValue] of sources.entries()) {
    const item = record(itemValue, `${label}[${index}]`);
    exactKeys(item, ['id', 'kind', 'name', 'version', 'sha256', 'uri', 'licenseId', 'licenseUrl', 'attribution', 'notice', 'redistribution', 'derivativeTerms'], `${label}[${index}]`);
    const id = string(item.id, `${label}[${index}].id`);
    if (ids.has(id)) fail(`${label} contains duplicate source ${id}`);
    ids.add(id);
    if (!['dataset', 'reviewer-authored', 'project'].includes(item.kind)) fail(`${label}[${index}].kind is unsupported`);
    for (const key of ['name', 'version', 'uri', 'licenseId', 'licenseUrl', 'attribution', 'notice', 'redistribution', 'derivativeTerms']) string(item[key], `${label}[${index}].${key}`);
    if (!/^[a-f\d]{64}$/i.test(string(item.sha256, `${label}[${index}].sha256`))) fail(`${label}[${index}].sha256 must be a SHA-256 hex digest`);
  }
  return ids;
}

function validateReviewers(reviewers, language, label = 'reviewers') {
  array(reviewers, label, { min: 1 });
  const byId = new Map();
  for (const [index, reviewerValue] of reviewers.entries()) {
    const reviewer = record(reviewerValue, `${label}[${index}]`);
    exactKeys(reviewer, ['id', 'proficiency', 'languages'], `${label}[${index}]`);
    const id = string(reviewer.id, `${label}[${index}].id`);
    if (byId.has(id)) fail(`${label} contains duplicate reviewer ${id}`);
    if (reviewer.proficiency !== 'proficient') fail(`${label}[${index}] must document proficient review`);
    const languages = array(reviewer.languages, `${label}[${index}].languages`, { min: 1 });
    for (const reviewedLanguage of languages) {
      if (!LANGUAGES.has(reviewedLanguage)) fail(`${label}[${index}] has unsupported language ${reviewedLanguage}`);
    }
    if (!languages.includes(language)) fail(`${label}[${index}] is not qualified for ${language}`);
    byId.set(id, reviewer);
  }
  return byId;
}

function validateReview(reviewValue, reviewerById, label) {
  const review = record(reviewValue, label);
  exactKeys(review, ['reviewers', 'adjudication'], label);
  const decisions = array(review.reviewers, `${label}.reviewers`, { min: 1 });
  uniqueBy(decisions, (decision) => decision.reviewerId, `${label}.reviewers`);
  for (const [index, decisionValue] of decisions.entries()) {
    const decision = record(decisionValue, `${label}.reviewers[${index}]`);
    exactKeys(decision, ['reviewerId', 'decision', 'reviewedAt'], `${label}.reviewers[${index}]`);
    const reviewerId = string(decision.reviewerId, `${label}.reviewers[${index}].reviewerId`);
    if (!reviewerById.has(reviewerId)) fail(`${label} references unknown reviewer ${reviewerId}`);
    if (!['approve', 'reject', 'dispute'].includes(decision.decision)) fail(`${label} has invalid decision ${decision.decision}`);
    utcDateTime(decision.reviewedAt, `${label}.reviewers[${index}].reviewedAt`);
  }
  const disputed = decisions.some((decision) => decision.decision !== 'approve');
  if (disputed && !review.adjudication) fail(`${label} has a disputed/rejected decision without two-reviewer adjudication`);
  if (review.adjudication) {
    const adjudication = record(review.adjudication, `${label}.adjudication`);
    exactKeys(adjudication, ['reviewerIds', 'outcome', 'rationale', 'reviewedAt'], `${label}.adjudication`);
    const adjudicators = array(adjudication.reviewerIds, `${label}.adjudication.reviewerIds`, { min: 2 });
    uniqueBy(adjudicators, (id) => id, `${label}.adjudication.reviewerIds`);
    for (const reviewerId of adjudicators) {
      string(reviewerId, `${label}.adjudication.reviewerIds[]`);
      if (!reviewerById.has(reviewerId)) fail(`${label}.adjudication references unknown reviewer ${reviewerId}`);
    }
    if (adjudicators.length !== 2) fail(`${label}.adjudication must name exactly two proficient reviewers`);
    if (!['approve', 'reject'].includes(adjudication.outcome)) fail(`${label}.adjudication.outcome must be approve or reject`);
    string(adjudication.rationale, `${label}.adjudication.rationale`);
    utcDateTime(adjudication.reviewedAt, `${label}.adjudication.reviewedAt`);
    if (adjudication.outcome !== 'approve') fail(`${label} was rejected during adjudication`);
  }
  if (decisions.every((decision) => decision.decision === 'reject')) fail(`${label} was rejected by all reviewers`);
}

function validatePack(input) {
  const pack = record(input, 'pack');
  exactKeys(pack, ['schemaVersion', 'id', 'language', 'packVersion', 'sources', 'reviewers', 'rankingPolicy', 'entries', 'rules', 'notices'], 'pack');
  if (pack.schemaVersion !== 1) fail('pack.schemaVersion must be 1');
  string(pack.id, 'pack.id');
  if (!LANGUAGES.has(pack.language)) fail(`unsupported language ${pack.language}`);
  string(pack.packVersion, 'pack.packVersion');
  const sourceIds = validateSources(pack.sources);
  const reviewerById = validateReviewers(pack.reviewers, pack.language);

  const policy = record(pack.rankingPolicy, 'pack.rankingPolicy');
  exactKeys(policy, ['id', 'version', 'scoreScale', 'candidatePrecedence', 'tieBreak', 'aliasNormalization', 'priors', 'autoCommit'], 'pack.rankingPolicy');
  string(policy.id, 'pack.rankingPolicy.id');
  string(policy.version, 'pack.rankingPolicy.version');
  if (policy.scoreScale !== '0..1') fail('pack.rankingPolicy.scoreScale must be 0..1');
  const precedence = array(policy.candidatePrecedence, 'pack.rankingPolicy.candidatePrecedence', { min: 1 });
  for (const value of precedence) if (!['override', 'exact-alias', 'fuzzy-alias', 'rules'].includes(value)) fail(`unsupported candidate precedence ${value}`);
  uniqueBy(precedence, (value) => value, 'pack.rankingPolicy.candidatePrecedence');
  const canonicalPrecedence = ['override', 'exact-alias', 'fuzzy-alias', 'rules'].filter((value) => precedence.includes(value));
  if (!precedence.includes('exact-alias') || precedence.some((value, index) => value !== canonicalPrecedence[index])) {
    fail('candidatePrecedence must include exact-alias and follow override/exact/fuzzy/rules order');
  }
  const tieBreak = array(policy.tieBreak, 'pack.rankingPolicy.tieBreak', { min: 1 });
  for (const value of tieBreak) if (!['score-desc', 'candidate-nfc-lexical', 'entry-id-lexical'].includes(value)) fail(`unsupported tie break ${value}`);
  if (tieBreak.length !== 2 || tieBreak[0] !== 'score-desc' || tieBreak[1] !== 'candidate-nfc-lexical') {
    fail('ranking tieBreak must be score-desc followed by candidate-nfc-lexical');
  }
  if (policy.aliasNormalization !== 'ascii-lowercase') fail('pack.rankingPolicy.aliasNormalization must be ascii-lowercase');
  const priors = record(policy.priors, 'pack.rankingPolicy.priors');
  exactKeys(priors, ['source', 'commonnessBonus', 'naturalnessBonus', 'editDistancePenalty', 'review'], 'pack.rankingPolicy.priors');
  validateReview(priors.review, reviewerById, 'pack.rankingPolicy.priors.review');
  const sourcePriors = record(priors.source, 'pack.rankingPolicy.priors.source');
  exactKeys(sourcePriors, ['override', 'exact-alias', 'fuzzy-alias', 'rules'], 'pack.rankingPolicy.priors.source');
  for (const source of ['override', 'exact-alias', 'fuzzy-alias', 'rules']) {
    number(sourcePriors[source], `pack.rankingPolicy.priors.source.${source}`);
  }
  for (const key of ['commonnessBonus', 'naturalnessBonus', 'editDistancePenalty']) {
    number(priors[key], `pack.rankingPolicy.priors.${key}`);
  }
  const maxAliasBonus = priors.commonnessBonus + priors.naturalnessBonus;
  const sourceFloor = (name) => Math.max(0, sourcePriors[name] - (name === 'fuzzy-alias' ? 2 * priors.editDistancePenalty : 0));
  const sourceCeiling = (name) => Math.min(1, sourcePriors[name] + (name === 'exact-alias' || name === 'fuzzy-alias' ? maxAliasBonus : 0));
  for (let index = 1; index < precedence.length; index += 1) {
    if (sourceFloor(precedence[index - 1]) <= sourceCeiling(precedence[index])) {
      fail('pack ranking source priors must preserve candidatePrecedence across score bounds');
    }
  }
  const autoCommit = record(policy.autoCommit, 'pack.rankingPolicy.autoCommit');
  exactKeys(autoCommit, ['confidenceMetric', 'targetPrecision', 'threshold', 'calibrationSetId', 'approval'], 'pack.rankingPolicy.autoCommit');
  if (autoCommit.confidenceMetric !== 'top1-score') fail('autoCommit.confidenceMetric must be top1-score');
  number(autoCommit.targetPrecision, 'autoCommit.targetPrecision', 0, 1);
  if (autoCommit.threshold !== null) number(autoCommit.threshold, 'autoCommit.threshold', 0, 1);
  if (autoCommit.calibrationSetId !== null) string(autoCommit.calibrationSetId, 'autoCommit.calibrationSetId');
  if ((autoCommit.threshold === null) !== (autoCommit.calibrationSetId === null)) {
    fail('autoCommit.threshold and calibrationSetId must both be null or both be set');
  }
  if (autoCommit.threshold === null) {
    if (autoCommit.approval !== null) fail('uncalibrated autoCommit policy cannot have an approval');
  } else {
    validateReview(autoCommit.approval, reviewerById, 'pack.rankingPolicy.autoCommit.approval');
  }

  const entries = array(pack.entries, 'pack.entries', { min: 1 });
  uniqueBy(entries, (entry) => entry.id, 'pack.entries');
  uniqueBy(entries, (entry) => entry.native, 'pack.entries native forms');
  const aliasByKey = new Map();
  for (const [index, entryValue] of entries.entries()) {
    const entry = record(entryValue, `pack.entries[${index}]`);
    exactKeys(entry, ['id', 'native', 'groupId', 'commonness', 'provenance', 'review', 'aliases'], `pack.entries[${index}]`);
    string(entry.id, `pack.entries[${index}].id`);
    normalizedNative(entry.native, `pack.entries[${index}].native`, pack.language);
    if (entry.groupId !== undefined) string(entry.groupId, `pack.entries[${index}].groupId`);
    if (!['common', 'other'].includes(entry.commonness)) fail(`pack.entries[${index}].commonness must be common or other`);
    validateProvenanceRefs(entry.provenance, sourceIds, `pack.entries[${index}].provenance`);
    validateReview(entry.review, reviewerById, `pack.entries[${index}].review`);
    const aliases = array(entry.aliases, `pack.entries[${index}].aliases`, { min: 1 });
    uniqueBy(aliases, (alias) => alias.normalizedKey, `pack.entries[${index}].aliases`);
    for (const [aliasIndex, aliasValue] of aliases.entries()) {
      const alias = record(aliasValue, `pack.entries[${index}].aliases[${aliasIndex}]`);
      exactKeys(alias, ['text', 'normalizedKey', 'naturalness', 'attestationCount', 'variantType', 'ambiguity', 'ambiguityGroup', 'provenance', 'review'], `pack.entries[${index}].aliases[${aliasIndex}]`);
      const text = string(alias.text, `pack.entries[${index}].aliases[${aliasIndex}].text`);
      if ([...text].length > 64 || !/^[A-Za-z]+(?:['-][A-Za-z]+)*$/.test(text)) {
        fail(`alias ${text} must contain ASCII letter groups with only internal apostrophes or hyphens`);
      }
      const key = text.toLowerCase();
      if (alias.normalizedKey !== key) fail(`alias ${text} normalizedKey must be ${key}`);
      if (!['natural', 'acceptable'].includes(alias.naturalness)) fail(`alias ${text} needs a reviewed naturalness decision`);
      if (alias.attestationCount !== undefined) integer(alias.attestationCount, `alias ${text}.attestationCount`, 1);
      if (alias.variantType !== undefined && !['vowel-length', 'vowel-spelling', 'aspiration', 'nasalization', 'conjunct', 'gemination', 'consonant-distinction', 'nukta', 'other'].includes(alias.variantType)) {
        fail(`alias ${text}.variantType is unsupported`);
      }
      if (!['unambiguous', 'ambiguous'].includes(alias.ambiguity)) fail(`alias ${text} has invalid ambiguity state`);
      if (alias.ambiguity === 'ambiguous') string(alias.ambiguityGroup, `alias ${text}.ambiguityGroup`);
      else if (alias.ambiguityGroup !== undefined) fail(`alias ${text} cannot have ambiguityGroup unless ambiguous`);
      validateProvenanceRefs(alias.provenance, sourceIds, `alias ${text}.provenance`);
      validateReview(alias.review, reviewerById, `alias ${text}.review`);
      const mapped = aliasByKey.get(key) ?? [];
      mapped.push({ native: entry.native, ambiguity: alias.ambiguity, group: alias.ambiguityGroup, label: text });
      aliasByKey.set(key, mapped);
    }
  }
  for (const [key, mappings] of aliasByKey) {
    const targets = new Set(mappings.map((mapping) => mapping.native));
    if (mappings.some((mapping) => mapping.ambiguity === 'ambiguous') && targets.size < 2) {
      fail(`alias key ${key} is marked ambiguous without multiple reviewed native targets`);
    }
    if (targets.size > 1) {
      const groups = new Set(mappings.map((mapping) => mapping.group));
      if (mappings.some((mapping) => mapping.ambiguity !== 'ambiguous') || groups.size !== 1 || groups.has(undefined)) {
        fail(`alias key ${key} maps to multiple words without one reviewed ambiguity group`);
      }
    }
  }

  const rules = array(pack.rules, 'pack.rules');
  uniqueBy(rules, (rule) => rule.id, 'pack.rules');
  for (const [index, ruleValue] of rules.entries()) {
    const rule = record(ruleValue, `pack.rules[${index}]`);
    exactKeys(rule, ['id', 'kind', 'from', 'to', 'priority', 'provenance', 'review'], `pack.rules[${index}]`);
    string(rule.id, `pack.rules[${index}].id`);
    if (!['roman-map', 'orthographic-map'].includes(rule.kind)) fail(`pack.rules[${index}].kind is unsupported`);
    string(rule.from, `pack.rules[${index}].from`);
    string(rule.to, `pack.rules[${index}].to`);
    if ([...rule.from].length > 64 || [...rule.to].length > 64) fail(`pack.rules[${index}] exceeds the 64-code-point rule bound`);
    if (rule.from === rule.to) fail(`pack.rules[${index}] is a no-op`);
    integer(rule.priority, `pack.rules[${index}].priority`);
    if (rule.kind === 'roman-map') {
      if (!/^[A-Za-z]+$/.test(rule.from)) fail(`pack.rules[${index}].from must be ASCII letters for roman-map`);
      nativeFragment(rule.to, `pack.rules[${index}].to`, pack.language);
    } else {
      nativeFragment(rule.from, `pack.rules[${index}].from`, pack.language);
      nativeFragment(rule.to, `pack.rules[${index}].to`, pack.language);
    }
    validateProvenanceRefs(rule.provenance, sourceIds, `pack.rules[${index}].provenance`);
    validateReview(rule.review, reviewerById, `pack.rules[${index}].review`);
  }
  const notices = array(pack.notices, 'pack.notices');
  for (const [index, notice] of notices.entries()) string(notice, `pack.notices[${index}]`);
  uniqueBy(notices, (notice) => notice, 'pack.notices');
  return pack;
}

function canonicalValue(value) {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalValue(value[key])]));
}

export function canonicalStringify(value) {
  return JSON.stringify(canonicalValue(value));
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function sortRefs(refs) {
  return [...refs].sort((a, b) => compareText(a.sourceId, b.sourceId) || compareText(a.rowId, b.rowId));
}

function sortReview(review) {
  return {
    reviewers: [...review.reviewers].sort((a, b) => compareText(a.reviewerId, b.reviewerId)),
    ...(review.adjudication ? { adjudication: { ...review.adjudication, reviewerIds: [...review.adjudication.reviewerIds].sort() } } : {}),
  };
}

function canonicalPack(pack) {
  const sorted = structuredClone(pack);
  sorted.sources.sort((a, b) => compareText(a.id, b.id));
  sorted.reviewers.sort((a, b) => compareText(a.id, b.id));
  for (const reviewer of sorted.reviewers) reviewer.languages.sort(compareText);
  sorted.rankingPolicy.priors.review = sortReview(sorted.rankingPolicy.priors.review);
  if (sorted.rankingPolicy.autoCommit.approval) sorted.rankingPolicy.autoCommit.approval = sortReview(sorted.rankingPolicy.autoCommit.approval);
  sorted.entries.sort((a, b) => compareText(a.native, b.native) || compareText(a.id, b.id));
  for (const entry of sorted.entries) {
    entry.provenance = sortRefs(entry.provenance);
    entry.review = sortReview(entry.review);
    entry.aliases.sort((a, b) => compareText(a.normalizedKey, b.normalizedKey) || compareText(a.text, b.text));
    for (const alias of entry.aliases) {
      alias.provenance = sortRefs(alias.provenance);
      alias.review = sortReview(alias.review);
    }
  }
  sorted.rules.sort((a, b) => a.priority - b.priority || compareText(a.id, b.id));
  for (const rule of sorted.rules) {
    rule.provenance = sortRefs(rule.provenance);
    rule.review = sortReview(rule.review);
  }
  sorted.notices.sort();
  return sorted;
}

export function compilePack(input) {
  validatePack(input);
  const pack = canonicalPack(input);
  const assetText = `${canonicalStringify(pack)}\n`;
  const sources = pack.sources.map((source) => ({
    sourceId: source.id,
    name: source.name,
    licenseId: source.licenseId,
    licenseUrl: source.licenseUrl,
    attribution: source.attribution,
    notice: source.notice,
    redistribution: source.redistribution,
    derivativeTerms: source.derivativeTerms,
  }));
  const aliasCount = pack.entries.reduce((sum, entry) => sum + entry.aliases.length, 0);
  const variantAliases = Object.fromEntries(
    ['consonant-distinction', 'vowel-length', 'vowel-spelling', 'nasalization', 'conjunct', 'nukta', 'gemination', 'aspiration'].map((type) => [
      type,
      pack.entries.reduce((sum, entry) => sum + entry.aliases.filter((alias) => alias.variantType === type).length, 0),
    ]),
  );
  const manifest = {
    schemaVersion: 1,
    packId: pack.id,
    language: pack.language,
    packVersion: pack.packVersion,
    rankingPolicy: { id: pack.rankingPolicy.id, version: pack.rankingPolicy.version },
    asset: { file: 'pack.json', sha256: sha256(assetText), bytes: Buffer.byteLength(assetText) },
    counts: {
      sources: pack.sources.length,
      entries: pack.entries.length,
      commonForms: pack.entries.filter((entry) => entry.commonness === 'common').length,
      otherForms: pack.entries.filter((entry) => entry.commonness === 'other').length,
      aliases: aliasCount,
      reviewedNaturalAliases: pack.entries.reduce((sum, entry) => sum + entry.aliases.filter((alias) => alias.naturalness === 'natural').length, 0),
      entriesWithNaturalRomanVariants: pack.entries.filter((entry) => entry.aliases.filter((alias) => alias.naturalness === 'natural').length > 1).length,
      attestedAliases: pack.entries.reduce((sum, entry) => sum + entry.aliases.filter((alias) => alias.attestationCount !== undefined).length, 0),
      sourceAttestations: pack.entries.reduce((sum, entry) => sum + entry.aliases.reduce((aliasSum, alias) => aliasSum + (alias.attestationCount ?? 0), 0), 0),
      ambiguousAliases: pack.entries.reduce((sum, entry) => sum + entry.aliases.filter((alias) => alias.ambiguity === 'ambiguous').length, 0),
      variantAliases,
      nuktaForms: pack.entries.filter((entry) => entry.native.normalize('NFD').includes('\u093c')).length,
      nasalizationForms: pack.entries.filter((entry) => /[\u0901\u0902]/u.test(entry.native.normalize('NFD'))).length,
      conjunctForms: pack.entries.filter((entry) => entry.native.includes(VIRAMA_BY_LANGUAGE[pack.language])).length,
      marathiLlaForms: pack.language === 'mr' ? pack.entries.filter((entry) => entry.native.includes('ळ')).length : 0,
      rules: pack.rules.length,
      reviewers: pack.reviewers.length,
      provenanceRefs: pack.entries.reduce((sum, entry) => sum + entry.provenance.length + entry.aliases.reduce((aliasSum, alias) => aliasSum + alias.provenance.length, 0), 0) + pack.rules.reduce((sum, rule) => sum + rule.provenance.length, 0),
      adjudications: pack.entries.reduce((sum, entry) => sum + entry.aliases.filter((alias) => alias.review.adjudication).length, 0) + pack.rules.filter((rule) => rule.review.adjudication).length,
    },
    notices: sources,
    packNotices: pack.notices,
  };
  const noticeText = [
    `Lipi pack ${pack.id} ${pack.packVersion}`,
    `Language: ${pack.language}`,
    ...sources.flatMap((source) => [
      '',
      `Source: ${source.name} (${source.sourceId})`,
      `License: ${source.licenseId} — ${source.licenseUrl}`,
      `Attribution: ${source.attribution}`,
      `Redistribution: ${source.redistribution}`,
      `Derivative terms: ${source.derivativeTerms}`,
      `Notice: ${source.notice}`,
    ]),
    ...pack.notices.map((notice) => `Notice: ${notice}`),
    '',
  ].join('\n');
  return { pack, assetText, manifest, manifestText: `${canonicalStringify(manifest)}\n`, noticeText };
}

export function reportL13PackReadiness(packInput, { minimumCommonForms = 5000 } = {}) {
  integer(minimumCommonForms, 'minimumCommonForms', 1);
  const compiled = compilePack(packInput);
  const { pack, manifest } = compiled;
  if (!['hi', 'mr'].includes(pack.language)) fail(`L13 readiness supports Hindi and Marathi, not ${pack.language}`);
  const counts = manifest.counts;
  const requiredVariants = ['consonant-distinction', 'vowel-length', 'nasalization', 'conjunct', 'nukta'];
  const starterExample = pack.language === 'hi'
    ? { input: 'namaste', native: 'नमस्ते' }
    : { input: 'namaskar', native: 'नमस्कार' };
  const reviewedStarterExample = pack.entries.some((entry) => entry.commonness === 'common'
    && entry.native === starterExample.native
    && entry.aliases.some((alias) => alias.normalizedKey === starterExample.input));
  const coverage = {
    minimumReviewedCommonForms: { required: minimumCommonForms, actual: counts.commonForms, passed: counts.commonForms >= minimumCommonForms },
    proficientReviewers: { required: 2, actual: pack.reviewers.length, reviewerIds: pack.reviewers.map((item) => item.id), passed: pack.reviewers.length >= 2 },
    naturalRomanVariation: { required: 1, actual: counts.entriesWithNaturalRomanVariants, passed: counts.entriesWithNaturalRomanVariants >= 1 },
    reviewedPrdStarterExample: { input: starterExample.input, native: starterExample.native, passed: reviewedStarterExample },
    variantAliases: Object.fromEntries(requiredVariants.map((type) => [type, { required: 1, actual: counts.variantAliases[type], passed: counts.variantAliases[type] >= 1 }])),
    nuktaForms: { required: 1, actual: counts.nuktaForms, passed: counts.nuktaForms >= 1 },
    nasalizationForms: { required: 1, actual: counts.nasalizationForms, passed: counts.nasalizationForms >= 1 },
    conjunctForms: { required: 1, actual: counts.conjunctForms, passed: counts.conjunctForms >= 1 },
    marathiLlaForms: pack.language === 'mr'
      ? { required: 1, actual: counts.marathiLlaForms, passed: counts.marathiLlaForms >= 1 }
      : { required: 0, actual: 0, passed: true },
  };
  const failures = [];
  for (const [key, check] of Object.entries(coverage)) {
    if (key === 'variantAliases') {
      for (const [type, variantCheck] of Object.entries(check)) if (!variantCheck.passed) failures.push(`missing reviewed ${type} alias case`);
    } else if (key === 'reviewedPrdStarterExample') {
      if (!check.passed) failures.push(`missing reviewed PRD starter example ${check.input} → ${check.native}`);
    } else if (!check.passed) failures.push(`${key} has ${check.actual}; requires ${check.required}`);
  }
  return {
    schemaVersion: 1,
    language: pack.language,
    packId: pack.id,
    packVersion: pack.packVersion,
    rankingPolicy: { id: pack.rankingPolicy.id, version: pack.rankingPolicy.version },
    counts,
    coverage,
    ready: failures.length === 0,
    failures,
  };
}

function validateTamilOrthographyFixtures(input) {
  const fixtures = record(input, 'Tamil orthography fixtures');
  exactKeys(fixtures, ['schemaVersion', 'id', 'language', 'sources', 'reviewers', 'fixtures'], 'Tamil orthography fixtures');
  if (fixtures.schemaVersion !== 1) fail('Tamil orthography fixtures.schemaVersion must be 1');
  string(fixtures.id, 'Tamil orthography fixtures.id');
  if (fixtures.language !== 'ta') fail('Tamil orthography fixtures.language must be ta');
  const sourceIds = validateSources(fixtures.sources, 'Tamil orthography fixtures.sources');
  const reviewerById = validateReviewers(fixtures.reviewers, 'ta', 'Tamil orthography fixtures.reviewers');
  const items = array(fixtures.fixtures, 'Tamil orthography fixtures.fixtures', { min: 1 });
  uniqueBy(items, (item) => item.id, 'Tamil orthography fixtures.fixtures');

  const punctuation = (value) => [...value].filter((character) => /\p{P}/u.test(character)).join('');
  const counts = { unicodeSpelling: 0, punctuation: 0 };
  for (const [index, itemValue] of items.entries()) {
    const item = record(itemValue, `Tamil orthography fixtures.fixtures[${index}]`);
    exactKeys(item, ['id', 'kind', 'input', 'expected', 'provenance', 'review'], `Tamil orthography fixtures.fixtures[${index}]`);
    string(item.id, `Tamil orthography fixtures.fixtures[${index}].id`);
    const inputText = string(item.input, `Tamil orthography fixtures.fixtures[${index}].input`);
    const expected = string(item.expected, `Tamil orthography fixtures.fixtures[${index}].expected`);
    validateProvenanceRefs(item.provenance, sourceIds, `Tamil orthography fixtures.fixtures[${index}].provenance`);
    validateReview(item.review, reviewerById, `Tamil orthography fixtures.fixtures[${index}].review`);
    const approvals = item.review.reviewers.filter((decision) => decision.decision === 'approve').length;
    if (approvals < 2) fail(`Tamil orthography fixture ${item.id} needs approval from two proficient reviewers`);

    if (item.kind === 'unicode-spelling') {
      normalizedNative(expected, `Tamil orthography fixture ${item.id}.expected`, 'ta');
      normalizedNative(inputText.normalize('NFC'), `Tamil orthography fixture ${item.id}.input`, 'ta');
      if (inputText.normalize('NFC') !== expected) fail(`Tamil orthography fixture ${item.id} input and expected must be canonically equivalent`);
      counts.unicodeSpelling += 1;
    } else if (item.kind === 'punctuation') {
      if (!/[A-Za-z]/.test(inputText)) fail(`Tamil punctuation fixture ${item.id}.input must include a Roman token`);
      const tamilText = [...expected].filter((character) => /\p{Script_Extensions=Tamil}/u.test(character) || /\p{M}/u.test(character)).join('');
      normalizedNative(tamilText, `Tamil punctuation fixture ${item.id}.expected`, 'ta');
      for (const character of expected) {
        if (!/\p{Script_Extensions=Tamil}/u.test(character) && !/\p{M}/u.test(character) && !/\p{P}/u.test(character) && !/\s/u.test(character) && !/[\u200c\u200d]/u.test(character)) {
          fail(`Tamil punctuation fixture ${item.id}.expected contains non-Tamil text`);
        }
      }
      const inputPunctuation = punctuation(inputText);
      if (!inputPunctuation || punctuation(expected) !== inputPunctuation) {
        fail(`Tamil punctuation fixture ${item.id} must preserve its punctuation sequence exactly`);
      }
      counts.punctuation += 1;
    } else {
      fail(`Tamil orthography fixture ${item.id}.kind must be unicode-spelling or punctuation`);
    }
  }
  if (!counts.unicodeSpelling) fail('Tamil orthography fixtures need at least one unicode-spelling fixture');
  if (!counts.punctuation) fail('Tamil orthography fixtures need at least one punctuation fixture');
  return { id: fixtures.id, counts, reviewers: reviewerById.size, fixtureCount: items.length };
}

export function reportL17PackReadiness(packInput, fixturesInput, l13Readiness, { minimumCommonForms = 5000 } = {}) {
  integer(minimumCommonForms, 'minimumCommonForms', 1);
  const compiled = compilePack(packInput);
  const { pack, manifest } = compiled;
  if (pack.language !== 'ta') fail(`L17 readiness supports Tamil only, not ${pack.language}`);
  const fixtures = validateTamilOrthographyFixtures(fixturesInput);
  const counts = manifest.counts;
  const ambiguousConsonantKeys = new Set();
  const targetsByAlias = new Map();
  for (const entry of pack.entries) {
    for (const alias of entry.aliases) {
      if (alias.ambiguity !== 'ambiguous' || alias.variantType !== 'consonant-distinction') continue;
      const targets = targetsByAlias.get(alias.normalizedKey) ?? new Set();
      targets.add(entry.native);
      targetsByAlias.set(alias.normalizedKey, targets);
    }
  }
  for (const [key, targets] of targetsByAlias) if (targets.size > 1) ambiguousConsonantKeys.add(key);
  const l13Passed = l13Readiness?.schemaVersion === 1
    && l13Readiness.ready === true
    && l13Readiness.packs?.hi?.ready === true
    && l13Readiness.packs?.mr?.ready === true
    && l13Readiness.separatePackIdentities?.passed === true
    && l13Readiness.separateRankingPolicies?.passed === true;

  const coverage = {
    l13Prerequisite: { required: 'passed Hindi and Marathi readiness report', passed: l13Passed },
    minimumReviewedCommonForms: { required: minimumCommonForms, actual: counts.commonForms, passed: counts.commonForms >= minimumCommonForms },
    proficientReviewers: { required: 2, actual: pack.reviewers.length, reviewerIds: pack.reviewers.map((item) => item.id), passed: pack.reviewers.length >= 2 },
    naturalRomanVariation: { required: 1, actual: counts.entriesWithNaturalRomanVariants, passed: counts.entriesWithNaturalRomanVariants >= 1 },
    geminationAliases: { required: 1, actual: counts.variantAliases.gemination, passed: counts.variantAliases.gemination >= 1 },
    vowelLengthAliases: { required: 1, actual: counts.variantAliases['vowel-length'], passed: counts.variantAliases['vowel-length'] >= 1 },
    consonantDistinctionAliases: { required: 1, actual: counts.variantAliases['consonant-distinction'], passed: counts.variantAliases['consonant-distinction'] >= 1 },
    lexicalConsonantAmbiguity: { required: 1, actual: ambiguousConsonantKeys.size, passed: ambiguousConsonantKeys.size >= 1 },
    reviewedOrthographyFixtures: {
      id: fixtures.id,
      unicodeSpelling: fixtures.counts.unicodeSpelling,
      punctuation: fixtures.counts.punctuation,
      requiredEach: 1,
      passed: fixtures.counts.unicodeSpelling >= 1 && fixtures.counts.punctuation >= 1,
    },
  };
  const failures = [];
  for (const [key, check] of Object.entries(coverage)) {
    if (key === 'l13Prerequisite') {
      if (!check.passed) failures.push('L13 Hindi/Marathi readiness prerequisite is not complete');
    } else if (key === 'reviewedOrthographyFixtures') {
      if (!check.passed) failures.push('missing reviewed Tamil Unicode spelling or punctuation fixtures');
    } else if (!check.passed) failures.push(`${key} has ${check.actual}; requires ${check.required}`);
  }
  return {
    schemaVersion: 1,
    language: pack.language,
    packId: pack.id,
    packVersion: pack.packVersion,
    rankingPolicy: { id: pack.rankingPolicy.id, version: pack.rankingPolicy.version },
    counts,
    coverage,
    ready: failures.length === 0,
    failures,
  };
}

function validateBengaliOrthographyFixtures(input) {
  const fixtures = record(input, 'Bengali orthography fixtures');
  exactKeys(fixtures, ['schemaVersion', 'id', 'language', 'sources', 'reviewers', 'fixtures'], 'Bengali orthography fixtures');
  if (fixtures.schemaVersion !== 1) fail('Bengali orthography fixtures.schemaVersion must be 1');
  string(fixtures.id, 'Bengali orthography fixtures.id');
  if (fixtures.language !== 'bn') fail('Bengali orthography fixtures.language must be bn');
  const sourceIds = validateSources(fixtures.sources, 'Bengali orthography fixtures.sources');
  const reviewerById = validateReviewers(fixtures.reviewers, 'bn', 'Bengali orthography fixtures.reviewers');
  const items = array(fixtures.fixtures, 'Bengali orthography fixtures.fixtures', { min: 1 });
  uniqueBy(items, (item) => item.id, 'Bengali orthography fixtures.fixtures');

  const punctuation = (value) => [...value].filter((character) => /\p{P}/u.test(character)).join('');
  const counts = { unicodeSpelling: 0, punctuation: 0, literalName: 0 };
  for (const [index, itemValue] of items.entries()) {
    const item = record(itemValue, `Bengali orthography fixtures.fixtures[${index}]`);
    exactKeys(item, ['id', 'kind', 'input', 'expected', 'provenance', 'review'], `Bengali orthography fixtures.fixtures[${index}]`);
    string(item.id, `Bengali orthography fixtures.fixtures[${index}].id`);
    const inputText = string(item.input, `Bengali orthography fixtures.fixtures[${index}].input`);
    const expected = string(item.expected, `Bengali orthography fixtures.fixtures[${index}].expected`);
    validateProvenanceRefs(item.provenance, sourceIds, `Bengali orthography fixtures.fixtures[${index}].provenance`);
    validateReview(item.review, reviewerById, `Bengali orthography fixtures.fixtures[${index}].review`);
    const approvals = item.review.reviewers.filter((decision) => decision.decision === 'approve').length;
    if (approvals < 2) fail(`Bengali orthography fixture ${item.id} needs approval from two proficient reviewers`);

    if (item.kind === 'unicode-spelling') {
      normalizedNative(expected, `Bengali orthography fixture ${item.id}.expected`, 'bn');
      normalizedNative(inputText.normalize('NFC'), `Bengali orthography fixture ${item.id}.input`, 'bn');
      if (inputText.normalize('NFC') !== expected) fail(`Bengali orthography fixture ${item.id} input and expected must be canonically equivalent`);
      counts.unicodeSpelling += 1;
    } else if (item.kind === 'punctuation') {
      if (!/[A-Za-z]/.test(inputText)) fail(`Bengali punctuation fixture ${item.id}.input must include a Roman token`);
      const bengaliText = [...expected].filter((character) => /\p{Script_Extensions=Bengali}/u.test(character) || /\p{M}/u.test(character)).join('');
      normalizedNative(bengaliText, `Bengali punctuation fixture ${item.id}.expected`, 'bn');
      for (const character of expected) {
        if (!/\p{Script_Extensions=Bengali}/u.test(character) && !/\p{M}/u.test(character) && !/\p{P}/u.test(character) && !/\s/u.test(character) && !/[\u200c\u200d]/u.test(character)) {
          fail(`Bengali punctuation fixture ${item.id}.expected contains non-Bengali text`);
        }
      }
      const inputPunctuation = punctuation(inputText);
      if (!/[\u0964\u0965]/u.test(inputPunctuation) || punctuation(expected) !== inputPunctuation) {
        fail(`Bengali punctuation fixture ${item.id} must preserve its Bengali danda punctuation sequence exactly`);
      }
      counts.punctuation += 1;
    } else if (item.kind === 'literal-name') {
      if (!/^[A-Za-z]+(?:[ '-][A-Za-z]+)*$/.test(inputText)) fail(`Bengali literal-name fixture ${item.id}.input must be a Roman name`);
      if (expected !== inputText) fail(`Bengali literal-name fixture ${item.id} must preserve the Roman name exactly`);
      counts.literalName += 1;
    } else {
      fail(`Bengali orthography fixture ${item.id}.kind must be unicode-spelling, punctuation, or literal-name`);
    }
  }
  if (!counts.unicodeSpelling) fail('Bengali orthography fixtures need at least one unicode-spelling fixture');
  if (!counts.punctuation) fail('Bengali orthography fixtures need at least one Bengali punctuation fixture');
  if (!counts.literalName) fail('Bengali orthography fixtures need at least one literal-name preservation fixture');
  if (reviewerById.size < 2) fail('Bengali orthography fixtures need two proficient reviewers');
  return { id: fixtures.id, counts, reviewers: reviewerById.size, fixtureCount: items.length };
}

export function reportL18PackReadiness(packInput, fixturesInput, l13Readiness, { minimumCommonForms = 5000 } = {}) {
  integer(minimumCommonForms, 'minimumCommonForms', 1);
  const compiled = compilePack(packInput);
  const { pack, manifest } = compiled;
  if (pack.language !== 'bn') fail(`L18 readiness supports Bengali only, not ${pack.language}`);
  const fixtures = validateBengaliOrthographyFixtures(fixturesInput);
  const counts = manifest.counts;
  const l13Passed = l13Readiness?.schemaVersion === 1
    && l13Readiness.ready === true
    && l13Readiness.packs?.hi?.ready === true
    && l13Readiness.packs?.mr?.ready === true
    && l13Readiness.separatePackIdentities?.passed === true
    && l13Readiness.separateRankingPolicies?.passed === true;
  const coverage = {
    l13Prerequisite: { required: 'passed Hindi and Marathi readiness report', passed: l13Passed },
    minimumReviewedCommonForms: { required: minimumCommonForms, actual: counts.commonForms, passed: counts.commonForms >= minimumCommonForms },
    proficientReviewers: { required: 2, actual: pack.reviewers.length, reviewerIds: pack.reviewers.map((item) => item.id), passed: pack.reviewers.length >= 2 },
    naturalRomanVariation: { required: 1, actual: counts.entriesWithNaturalRomanVariants, passed: counts.entriesWithNaturalRomanVariants >= 1 },
    vowelSpellingAliases: { required: 1, actual: counts.variantAliases['vowel-spelling'], passed: counts.variantAliases['vowel-spelling'] >= 1 },
    conjunctAliases: { required: 1, actual: counts.variantAliases.conjunct, passed: counts.variantAliases.conjunct >= 1 },
    bengaliConjunctForms: { required: 1, actual: counts.conjunctForms, passed: counts.conjunctForms >= 1 },
    reviewedOrthographyFixtures: {
      id: fixtures.id,
      unicodeSpelling: fixtures.counts.unicodeSpelling,
      punctuation: fixtures.counts.punctuation,
      literalName: fixtures.counts.literalName,
      requiredEach: 1,
      passed: fixtures.counts.unicodeSpelling >= 1 && fixtures.counts.punctuation >= 1 && fixtures.counts.literalName >= 1,
    },
  };
  const failures = [];
  for (const [key, check] of Object.entries(coverage)) {
    if (key === 'l13Prerequisite') {
      if (!check.passed) failures.push('L13 Hindi/Marathi readiness prerequisite is not complete');
    } else if (key === 'reviewedOrthographyFixtures') {
      if (!check.passed) failures.push('missing reviewed Bengali Unicode spelling, punctuation, or literal-name fixtures');
    } else if (!check.passed) failures.push(`${key} has ${check.actual}; requires ${check.required}`);
  }
  return {
    schemaVersion: 1,
    language: pack.language,
    packId: pack.id,
    packVersion: pack.packVersion,
    rankingPolicy: { id: pack.rankingPolicy.id, version: pack.rankingPolicy.version },
    counts,
    coverage,
    ready: failures.length === 0,
    failures,
  };
}

export function predictionPackMetadata(packInput) {
  const pack = compilePack(packInput).pack;
  return {
    id: pack.id,
    version: pack.packVersion,
    sha256: sha256(`${canonicalStringify(pack)}\n`),
    rankingPolicy: { id: pack.rankingPolicy.id, version: pack.rankingPolicy.version },
    confidencePolicy: {
      metric: pack.rankingPolicy.autoCommit.confidenceMetric,
      targetPrecision: pack.rankingPolicy.autoCommit.targetPrecision,
      threshold: pack.rankingPolicy.autoCommit.threshold,
      calibrationSetId: pack.rankingPolicy.autoCommit.calibrationSetId,
    },
  };
}

export async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

export async function writeCompiledPack(result, outDir) {
  await mkdir(outDir, { recursive: true });
  await Promise.all([
    writeFile(join(outDir, 'pack.json'), result.assetText),
    writeFile(join(outDir, 'manifest.json'), result.manifestText),
    writeFile(join(outDir, 'NOTICE.txt'), result.noticeText),
  ]);
}

function validateEvalCorpus(input, { requireHoldoutCounts = false } = {}) {
  const corpus = record(input, 'corpus');
  exactKeys(corpus, ['schemaVersion', 'id', 'language', 'split', 'frozenAt', 'sources', 'reviewers', 'cases'], 'corpus');
  if (corpus.schemaVersion !== 1) fail('corpus.schemaVersion must be 1');
  string(corpus.id, 'corpus.id');
  if (!LANGUAGES.has(corpus.language)) fail(`unsupported corpus language ${corpus.language}`);
  if (!['train', 'calibration', 'holdout'].includes(corpus.split)) fail(`unsupported corpus split ${corpus.split}`);
  if (corpus.split === 'holdout') {
    string(corpus.frozenAt, 'corpus.frozenAt');
    const parsedDate = new Date(`${corpus.frozenAt}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(corpus.frozenAt) || Number.isNaN(parsedDate.valueOf()) || parsedDate.toISOString().slice(0, 10) !== corpus.frozenAt) {
      fail('corpus.frozenAt must be a valid YYYY-MM-DD date');
    }
  } else if (corpus.frozenAt !== undefined) fail('only holdout corpora may set frozenAt');
  const sourceIds = validateSources(corpus.sources, 'corpus.sources');
  const reviewerById = validateReviewers(corpus.reviewers, corpus.language, 'corpus.reviewers');
  const cases = array(corpus.cases, 'corpus.cases', { min: 1 });
  uniqueBy(cases, (item) => item.id, 'corpus.cases');
  for (const [index, caseValue] of cases.entries()) {
    const item = record(caseValue, `corpus.cases[${index}]`);
    exactKeys(item, ['id', 'slice', 'input', 'groupId', 'literalKind', 'region', 'context', 'spellingClasses', 'expected', 'provenance'], `corpus.cases[${index}]`);
    string(item.id, `corpus.cases[${index}].id`);
    if (!SLICES.has(item.slice)) fail(`corpus.cases[${index}].slice is invalid`);
    const inputText = string(item.input, `corpus.cases[${index}].input`);
    if ([...inputText].length > 64 || !/^[A-Za-z]+(?:['-][A-Za-z]+)*$/.test(inputText)) {
      fail(`corpus.cases[${index}].input must contain ASCII letter groups with only internal apostrophes or hyphens`);
    }
    if (item.groupId !== undefined) string(item.groupId, `corpus.cases[${index}].groupId`);
    if (item.spellingClasses !== undefined) {
      const classes = array(item.spellingClasses, `corpus.cases[${index}].spellingClasses`, { min: 1 });
      for (const spellingClass of classes) {
        if (!SPELLING_CLASSES.has(spellingClass)) fail(`corpus.cases[${index}] has unsupported spelling class ${spellingClass}`);
      }
      uniqueBy(classes, (spellingClass) => spellingClass, `corpus.cases[${index}].spellingClasses`);
    }
    if (item.slice === 'literal') {
      if (!LITERAL_KINDS.has(item.literalKind)) fail(`corpus.cases[${index}].literalKind must be name, english, or unknown`);
      if (item.expected?.kind !== 'latin') fail(`corpus.cases[${index}] literal cases must be expected to remain Latin`);
    } else if (['common', 'variant'].includes(item.slice) && item.expected?.kind !== 'native') {
      fail(`corpus.cases[${index}] ${item.slice} cases must have native expected targets`);
    } else if (item.literalKind !== undefined && !LITERAL_KINDS.has(item.literalKind)) fail(`corpus.cases[${index}].literalKind is invalid`);
    validateProvenanceRefs(item.provenance, sourceIds, `corpus.cases[${index}].provenance`);
    if (item.slice === 'mixed') {
      if (!['prose', 'code'].includes(item.region)) fail(`corpus.cases[${index}].region must be prose or code`);
      const context = record(item.context, `corpus.cases[${index}].context`);
      exactKeys(context, ['lineId', 'text', 'from', 'to', 'protectedRanges'], `corpus.cases[${index}].context`);
      string(context.lineId, `corpus.cases[${index}].context.lineId`);
      const line = string(context.text, `corpus.cases[${index}].context.text`, { empty: true });
      integer(context.from, `corpus.cases[${index}].context.from`);
      integer(context.to, `corpus.cases[${index}].context.to`, 1);
      if (context.to <= context.from || line.slice(context.from, context.to) !== inputText) fail(`corpus.cases[${index}] mixed span does not match its line`);
      const protectedRanges = array(context.protectedRanges, `corpus.cases[${index}].context.protectedRanges`, { min: 1 });
      for (const [rangeIndex, rangeValue] of protectedRanges.entries()) {
        const range = record(rangeValue, `corpus.cases[${index}].context.protectedRanges[${rangeIndex}]`);
        exactKeys(range, ['from', 'to', 'kind'], `corpus.cases[${index}].context.protectedRanges[${rangeIndex}]`);
        integer(range.from, `corpus.cases[${index}].context.protectedRanges[${rangeIndex}].from`);
        integer(range.to, `corpus.cases[${index}].context.protectedRanges[${rangeIndex}].to`, 1);
        if (range.to <= range.from || range.to > line.length) fail(`corpus.cases[${index}] has an invalid protected range`);
        if (range.kind !== 'code') fail(`corpus.cases[${index}] protected ranges must be code`);
      }
      const orderedRanges = [...protectedRanges].sort((a, b) => a.from - b.from);
      for (let rangeIndex = 1; rangeIndex < orderedRanges.length; rangeIndex += 1) {
        if (orderedRanges[rangeIndex].from < orderedRanges[rangeIndex - 1].to) fail(`corpus.cases[${index}] has overlapping protected ranges`);
      }
      const inProtectedCode = protectedRanges.some((range) => context.from >= range.from && context.to <= range.to);
      const overlapsProtectedCode = protectedRanges.some((range) => context.from < range.to && context.to > range.from);
      if (item.region === 'code' && (!inProtectedCode || item.expected?.kind !== 'latin')) fail(`corpus.cases[${index}] code spans must be protected and expected to remain Latin`);
      if (item.region === 'prose' && overlapsProtectedCode) fail(`corpus.cases[${index}] prose span overlaps a protected code range`);
    } else {
      if (item.context !== undefined || item.region !== undefined) fail(`corpus.cases[${index}] context and region are only valid for mixed lines`);
    }
    const expected = record(item.expected, `corpus.cases[${index}].expected`);
    exactKeys(expected, ['kind', 'accepted', 'review'], `corpus.cases[${index}].expected`);
    if (!['native', 'latin'].includes(expected.kind)) fail(`corpus.cases[${index}].expected.kind is invalid`);
    if (expected.kind === 'native') {
      const accepted = array(expected.accepted, `corpus.cases[${index}].expected.accepted`, { min: 1 });
      for (const [acceptedIndex, target] of accepted.entries()) normalizedNative(target, `corpus.cases[${index}].expected.accepted[${acceptedIndex}]`, corpus.language);
      uniqueBy(accepted, (target) => target, `corpus.cases[${index}].expected.accepted`);
    } else if (expected.accepted !== undefined) fail(`corpus.cases[${index}] literal expectation cannot list native forms`);
    validateReview(expected.review, reviewerById, `corpus.cases[${index}].expected.review`);
  }
  if (requireHoldoutCounts) {
    if (corpus.split !== 'holdout') fail('only a holdout corpus can be frozen');
    const count = (slice) => cases.filter((item) => item.slice === slice).length;
    if (count('common') !== 1000) fail(`holdout common-token count must be 1000, got ${count('common')}`);
    if (count('variant') !== 300) fail(`holdout variant count must be 300, got ${count('variant')}`);
    if (count('literal') !== 100) fail(`holdout literal count must be 100, got ${count('literal')}`);
    const lineIds = new Set(cases.filter((item) => item.slice === 'mixed').map((item) => item.context.lineId));
    if (lineIds.size !== 100) fail(`holdout must contain exactly 100 distinct mixed prose/code lines, got ${lineIds.size}`);
    for (const kind of LITERAL_KINDS) if (!cases.some((item) => item.literalKind === kind)) fail(`holdout literal slice must include at least one ${kind}`);
    for (const lineId of lineIds) {
      const lineCases = cases.filter((item) => item.slice === 'mixed' && item.context.lineId === lineId);
      const contextSignature = canonicalStringify({ text: lineCases[0].context.text, protectedRanges: lineCases[0].context.protectedRanges });
      if (lineCases.some((item) => canonicalStringify({ text: item.context.text, protectedRanges: item.context.protectedRanges }) !== contextSignature)) {
        fail(`mixed line ${lineId} has inconsistent source text or protected code ranges`);
      }
      if (!lineCases.some((item) => item.region === 'prose' && item.expected.kind === 'native')) fail(`mixed line ${lineId} needs a convertible prose span`);
      if (!lineCases.some((item) => item.region === 'code' && item.expected.kind === 'latin')) fail(`mixed line ${lineId} needs a protected code span`);
      const spans = lineCases.map((item) => `${item.context.from}:${item.context.to}`);
      uniqueBy(spans, (span) => span, `mixed line ${lineId} spans`);
    }
  }
  return corpus;
}

function canonicalCorpus(corpus) {
  const sorted = structuredClone(corpus);
  sorted.sources.sort((a, b) => compareText(a.id, b.id));
  sorted.reviewers.sort((a, b) => compareText(a.id, b.id));
  for (const reviewer of sorted.reviewers) reviewer.languages.sort(compareText);
  sorted.cases.sort((a, b) => compareText(a.id, b.id));
  for (const item of sorted.cases) {
    item.provenance = sortRefs(item.provenance);
    if (item.spellingClasses) item.spellingClasses.sort(compareText);
    if (item.context) item.context.protectedRanges.sort((a, b) => a.from - b.from || a.to - b.to);
    if (item.expected.accepted) item.expected.accepted.sort();
    item.expected.review = sortReview(item.expected.review);
  }
  return sorted;
}

export function normalizeCorpus(input, options) {
  validateEvalCorpus(input, options);
  return canonicalCorpus(input);
}

function packVocabulary(pack) {
  const aliases = new Map();
  const natives = new Map();
  const groups = new Map();
  const add = (map, key, id) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(id);
  };
  for (const entry of pack.entries) {
    add(natives, entry.native, entry.id);
    if (entry.groupId) add(groups, entry.groupId, entry.id);
    for (const alias of entry.aliases) add(aliases, alias.normalizedKey, entry.id);
  }
  return { aliases, natives, groups };
}

function corpusVocabulary(corpus) {
  const aliases = new Map();
  const natives = new Map();
  const groups = new Map();
  for (const item of corpus.cases) {
    const key = item.input.toLowerCase();
    if (!aliases.has(key)) aliases.set(key, new Set());
    aliases.get(key).add(item.id);
    if (item.groupId) {
      if (!groups.has(item.groupId)) groups.set(item.groupId, new Set());
      groups.get(item.groupId).add(item.id);
    }
    for (const target of item.expected.accepted ?? []) {
      if (!natives.has(target)) natives.set(target, new Set());
      natives.get(target).add(item.id);
    }
  }
  return { aliases, natives, groups };
}

export function auditOverlap(pack, calibrationInput, holdoutInput) {
  const calibration = normalizeCorpus(calibrationInput);
  const holdout = normalizeCorpus(holdoutInput, { requireHoldoutCounts: true });
  if (pack.language !== calibration.language || pack.language !== holdout.language) fail('pack, calibration, and holdout languages must match');
  if (calibration.split !== 'calibration' || holdout.split !== 'holdout') fail('overlap audit needs calibration and holdout corpora');
  const train = packVocabulary(pack);
  const calibrationKeys = corpusVocabulary(calibration);
  const holdoutKeys = corpusVocabulary(holdout);
  const intersectionCount = (left, right) => {
    const overlap = [];
    for (const [key, ids] of left) if (right.has(key)) overlap.push({ leftIds: [...ids].sort(compareText), rightIds: [...right.get(key)].sort(compareText) });
    return { count: overlap.length, examples: overlap.slice(0, 10) };
  };
  const calibrationAliasOverlap = intersectionCount(train.aliases, calibrationKeys.aliases);
  const holdoutAliasOverlap = intersectionCount(train.aliases, holdoutKeys.aliases);
  const calibrationNativeOverlap = intersectionCount(train.natives, calibrationKeys.natives);
  const holdoutNativeOverlap = intersectionCount(train.natives, holdoutKeys.natives);
  const calibrationGroupOverlap = intersectionCount(train.groups, calibrationKeys.groups);
  const holdoutGroupOverlap = intersectionCount(train.groups, holdoutKeys.groups);
  const calibrationHoldoutAliasOverlap = intersectionCount(calibrationKeys.aliases, holdoutKeys.aliases);
  const calibrationHoldoutNativeOverlap = intersectionCount(calibrationKeys.natives, holdoutKeys.natives);
  const calibrationHoldoutGroupOverlap = intersectionCount(calibrationKeys.groups, holdoutKeys.groups);
  const report = {
    language: pack.language,
    calibrationSetId: calibration.id,
    holdoutSetId: holdout.id,
    overlaps: {
      trainingCalibration: { aliases: calibrationAliasOverlap, nativeForms: calibrationNativeOverlap, equivalenceGroups: calibrationGroupOverlap },
      trainingHoldout: { aliases: holdoutAliasOverlap, nativeForms: holdoutNativeOverlap, equivalenceGroups: holdoutGroupOverlap },
      calibrationHoldout: { aliases: calibrationHoldoutAliasOverlap, nativeForms: calibrationHoldoutNativeOverlap, equivalenceGroups: calibrationHoldoutGroupOverlap },
    },
  };
  const totals = [calibrationAliasOverlap, holdoutAliasOverlap, calibrationNativeOverlap, holdoutNativeOverlap, calibrationGroupOverlap, holdoutGroupOverlap, calibrationHoldoutAliasOverlap, calibrationHoldoutNativeOverlap, calibrationHoldoutGroupOverlap];
  report.passed = totals.every((item) => item.count === 0);
  return report;
}

export function auditValidationOverlap(packInput, validationInput) {
  const pack = compilePack(packInput).pack;
  const validation = normalizeCorpus(validationInput);
  if (validation.split !== 'calibration') fail('validation overlap audit requires a calibration corpus');
  if (pack.language !== validation.language) fail('pack and validation languages must match');
  const training = packVocabulary(pack);
  const validationKeys = corpusVocabulary(validation);
  const intersectionCount = (left, right) => {
    const examples = [];
    for (const [key, ids] of left) {
      if (right.has(key)) examples.push({ trainingIds: [...ids].sort(compareText), validationIds: [...right.get(key)].sort(compareText) });
    }
    return { count: examples.length, examples: examples.slice(0, 10) };
  };
  const overlaps = {
    aliases: intersectionCount(training.aliases, validationKeys.aliases),
    nativeForms: intersectionCount(training.natives, validationKeys.natives),
    equivalenceGroups: intersectionCount(training.groups, validationKeys.groups),
  };
  return {
    language: pack.language,
    validationSetId: validation.id,
    overlaps,
    passed: Object.values(overlaps).every((overlap) => overlap.count === 0),
  };
}

export function freezeValidationManifest(packInput, validationInput) {
  const pack = compilePack(packInput).pack;
  const validation = normalizeCorpus(validationInput);
  if (validation.split !== 'calibration') fail('validation freeze requires a calibration corpus');
  if (pack.language !== validation.language) fail('pack and validation languages must match');
  const overlapAudit = auditValidationOverlap(pack, validation);
  if (!overlapAudit.passed) fail('cannot freeze validation set: training overlap audit found shared keys');
  const counts = Object.fromEntries([...SLICES].sort().map((slice) => {
    const items = validation.cases.filter((item) => item.slice === slice);
    return [slice, { cases: items.length, nativeTargets: items.filter((item) => item.expected.kind === 'native').length }];
  }));
  if (!counts.common.nativeTargets || !counts.variant.nativeTargets) {
    fail('validation freeze requires at least one reviewed common and one reviewed variant native target');
  }
  return {
    schemaVersion: 1,
    kind: 'validation',
    language: validation.language,
    validationSetId: validation.id,
    validationSetSha256: sha256(`${canonicalStringify(validation)}\n`),
    counts: { ...counts, totalCases: validation.cases.length },
    sources: validation.sources.map((item) => ({ ...item })),
    reviewerIds: validation.reviewers.map((item) => item.id),
    initiallyAuditedAgainst: { packId: pack.id, packVersion: pack.packVersion, rankingPolicy: { id: pack.rankingPolicy.id, version: pack.rankingPolicy.version } },
    overlapAudit,
  };
}

function validatePredictionFile(input, corpus, { requireDecision = true, expectedPack = null } = {}) {
  const predictions = record(input, 'predictions');
  exactKeys(predictions, ['schemaVersion', 'corpusId', 'pack', 'rows'], 'predictions');
  if (predictions.schemaVersion !== 1) fail('predictions.schemaVersion must be 1');
  if (predictions.corpusId !== corpus.id) fail(`predictions.corpusId must be ${corpus.id}`);
  if (expectedPack && predictions.pack === undefined) fail('predictions.pack metadata is required for scored pack reports');
  if (predictions.pack !== undefined) {
    const pack = record(predictions.pack, 'predictions.pack');
    exactKeys(pack, ['id', 'version', 'sha256', 'rankingPolicy', 'confidencePolicy'], 'predictions.pack');
    string(pack.id, 'predictions.pack.id');
    string(pack.version, 'predictions.pack.version');
    if (!/^[a-f\d]{64}$/i.test(string(pack.sha256, 'predictions.pack.sha256'))) fail('predictions.pack.sha256 must be a SHA-256 hex digest');
    const rankingPolicy = record(pack.rankingPolicy, 'predictions.pack.rankingPolicy');
    exactKeys(rankingPolicy, ['id', 'version'], 'predictions.pack.rankingPolicy');
    string(rankingPolicy.id, 'predictions.pack.rankingPolicy.id');
    string(rankingPolicy.version, 'predictions.pack.rankingPolicy.version');
    const confidencePolicy = record(pack.confidencePolicy, 'predictions.pack.confidencePolicy');
    exactKeys(confidencePolicy, ['metric', 'targetPrecision', 'threshold', 'calibrationSetId'], 'predictions.pack.confidencePolicy');
    if (confidencePolicy.metric !== 'top1-score') fail('predictions.pack.confidencePolicy.metric must be top1-score');
    number(confidencePolicy.targetPrecision, 'predictions.pack.confidencePolicy.targetPrecision');
    if (confidencePolicy.threshold !== null) number(confidencePolicy.threshold, 'predictions.pack.confidencePolicy.threshold');
    if (confidencePolicy.calibrationSetId !== null) string(confidencePolicy.calibrationSetId, 'predictions.pack.confidencePolicy.calibrationSetId');
    if ((confidencePolicy.threshold === null) !== (confidencePolicy.calibrationSetId === null)) fail('predictions.pack.confidencePolicy threshold and calibrationSetId must both be null or set');
    if (expectedPack && canonicalStringify(pack) !== canonicalStringify(expectedPack)) {
      fail('predictions were generated with a different pack or ranking policy');
    }
  }
  const rows = array(predictions.rows, 'predictions.rows');
  uniqueBy(rows, (row) => row.caseId, 'predictions.rows');
  const byId = new Map();
  for (const [index, rowValue] of rows.entries()) {
    const row = record(rowValue, `predictions.rows[${index}]`);
    exactKeys(row, ['caseId', 'candidates', 'automatic'], `predictions.rows[${index}]`);
    string(row.caseId, `predictions.rows[${index}].caseId`);
    const candidates = array(row.candidates, `predictions.rows[${index}].candidates`);
    if (candidates.length > 5) fail(`predictions.rows[${index}] has more than five candidates`);
    const seenText = new Set();
    let previousScore = Infinity;
    let previousText = '';
    for (const [candidateIndex, candidateValue] of candidates.entries()) {
      const candidate = record(candidateValue, `predictions.rows[${index}].candidates[${candidateIndex}]`);
      exactKeys(candidate, ['text', 'score'], `predictions.rows[${index}].candidates[${candidateIndex}]`);
      normalizedNative(candidate.text, `predictions.rows[${index}].candidates[${candidateIndex}].text`, corpus.language);
      number(candidate.score, `predictions.rows[${index}].candidates[${candidateIndex}].score`);
      if (seenText.has(candidate.text)) fail(`prediction ${row.caseId} has duplicate candidate ${candidate.text}`);
      if (candidate.score > previousScore || (candidate.score === previousScore && previousText && compareText(candidate.text, previousText) < 0)) {
        fail(`prediction ${row.caseId} candidates are not in score-descending, NFC-lexical order`);
      }
      seenText.add(candidate.text);
      previousScore = candidate.score;
      previousText = candidate.text;
    }
    if (requireDecision && !row.automatic) fail(`prediction ${row.caseId} is missing automatic decision`);
    if (row.automatic) {
      const automatic = record(row.automatic, `predictions.rows[${index}].automatic`);
      exactKeys(automatic, ['kind', 'text'], `predictions.rows[${index}].automatic`);
      if (!['native', 'latin'].includes(automatic.kind)) fail(`prediction ${row.caseId} has invalid automatic kind`);
      string(automatic.text, `prediction ${row.caseId} automatic.text`);
      if (automatic.kind === 'native') normalizedNative(automatic.text, `prediction ${row.caseId} automatic.text`, corpus.language);
    }
    byId.set(row.caseId, row);
  }
  const expectedIds = new Set(corpus.cases.map((item) => item.id));
  for (const id of expectedIds) if (!byId.has(id)) fail(`predictions missing case ${id}`);
  for (const id of byId.keys()) if (!expectedIds.has(id)) fail(`predictions contain unknown case ${id}`);
  return byId;
}

function rate(hits, denominator) {
  return { hits, denominator, rate: denominator === 0 ? null : hits / denominator };
}

function percentile(sorted, fraction) {
  if (!sorted.length) return null;
  return sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)];
}

function scoreConfidence(cases, predictions, policy) {
  const nativeCases = cases.filter((item) => item.expected.kind === 'native');
  const scores = nativeCases.map((item) => predictions.get(item.id).candidates[0]?.score).filter((score) => score !== undefined).sort((left, right) => left - right);
  const scoreBands = [
    { label: '[0, 0.5)', min: 0, max: 0.5 },
    { label: '[0.5, 0.75)', min: 0.5, max: 0.75 },
    { label: '[0.75, 0.9)', min: 0.75, max: 0.9 },
    { label: '[0.9, 1]', min: 0.9, max: 1.000001 },
  ].map((band) => {
    const matching = nativeCases.filter((item) => {
      const score = predictions.get(item.id).candidates[0]?.score;
      return score !== undefined && score >= band.min && score < band.max;
    });
    const top1Hits = matching.filter((item) => item.expected.accepted.includes(predictions.get(item.id).candidates[0]?.text)).length;
    const top5Hits = matching.filter((item) => predictions.get(item.id).candidates.slice(0, 5).some((candidate) => item.expected.accepted.includes(candidate.text))).length;
    return { band: band.label, cases: matching.length, top1: rate(top1Hits, matching.length), top5: rate(top5Hits, matching.length) };
  });
  let abstained = 0;
  let policyDecisionMismatches = 0;
  let nonExactLatinFallbacks = 0;
  const abstentionReasons = { noCandidate: 0, uncalibrated: 0, belowThreshold: 0, decisionMismatch: 0 };
  for (const item of nativeCases) {
    const prediction = predictions.get(item.id);
    const score = prediction.candidates[0]?.score;
    const eligible = score !== undefined && policy.threshold !== null && score >= policy.threshold;
    const followsPolicy = eligible
      ? prediction.automatic.kind === 'native' && prediction.automatic.text === prediction.candidates[0].text
      : prediction.automatic.kind === 'latin' && prediction.automatic.text === item.input;
    if (!followsPolicy) policyDecisionMismatches += 1;
    if (prediction.automatic.kind !== 'latin') continue;
    if (prediction.automatic.text !== item.input) {
      nonExactLatinFallbacks += 1;
      continue;
    }
    abstained += 1;
    if (score === undefined) abstentionReasons.noCandidate += 1;
    else if (policy.threshold === null) abstentionReasons.uncalibrated += 1;
    else if (score < policy.threshold) abstentionReasons.belowThreshold += 1;
    else abstentionReasons.decisionMismatch += 1;
  }
  return {
    metric: policy.metric,
    threshold: policy.threshold,
    calibrationSetId: policy.calibrationSetId,
    scores: {
      denominator: nativeCases.length,
      candidateCases: scores.length,
      noCandidateCases: nativeCases.length - scores.length,
      min: scores.length ? scores[0] : null,
      mean: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null,
      p50: percentile(scores, 0.5),
      p90: percentile(scores, 0.9),
      max: scores.length ? scores.at(-1) : null,
      bands: scoreBands,
    },
    abstentions: {
      count: abstained,
      denominator: nativeCases.length,
      rate: nativeCases.length === 0 ? null : abstained / nativeCases.length,
      reasons: abstentionReasons,
    },
    policyDecisionMismatches,
    nonExactLatinFallbacks,
  };
}

function scoreSlice(cases, predictions, confidencePolicy) {
  let nativeCount = 0;
  let top1Hits = 0;
  let top5Hits = 0;
  let correctionHits = 0;
  let fallbackHits = 0;
  let literalCount = 0;
  let literalPreserved = 0;
  let falseConversions = 0;
  for (const item of cases) {
    const prediction = predictions.get(item.id);
    const top = prediction.candidates;
    const automatic = prediction.automatic;
    const matchesNative = item.expected.kind === 'native' && item.expected.accepted.includes(automatic?.text) && automatic?.kind === 'native';
    if (item.expected.kind === 'native') {
      nativeCount += 1;
      if (item.expected.accepted.includes(top[0]?.text)) top1Hits += 1;
      if (top.slice(0, 5).some((candidate) => item.expected.accepted.includes(candidate.text))) top5Hits += 1;
      if (matchesNative) correctionHits += 1;
    } else {
      literalCount += 1;
      if (automatic?.kind === 'native') falseConversions += 1;
      if (automatic?.kind === 'latin' && automatic.text === item.input) literalPreserved += 1;
    }
    if (automatic?.kind === 'latin' && automatic.text === item.input) fallbackHits += 1;
  }
  return {
    cases: cases.length,
    nativeTargets: nativeCount,
    literalTargets: literalCount,
    top1: rate(top1Hits, nativeCount),
    top5: rate(top5Hits, nativeCount),
    correction: rate(correctionHits, nativeCount),
    latinFallback: rate(fallbackHits, cases.length),
    literalPreservation: rate(literalPreserved, literalCount),
    falseConversions: rate(falseConversions, literalCount),
    confidence: scoreConfidence(cases, predictions, confidencePolicy),
  };
}

function scoreSpellingClasses(cases, predictions, confidencePolicy) {
  const byClass = new Map([...SPELLING_CLASSES].sort().map((spellingClass) => [spellingClass, []]));
  byClass.set('unclassified', []);
  for (const item of cases) {
    const classes = item.spellingClasses?.length ? item.spellingClasses : ['unclassified'];
    for (const spellingClass of classes) byClass.get(spellingClass).push(item);
  }
  return Object.fromEntries([...byClass.entries()].map(([spellingClass, items]) => {
    const scored = scoreSlice(items, predictions, confidencePolicy);
    const top1Misses = items.filter((item) => item.expected.kind === 'native' && !item.expected.accepted.includes(predictions.get(item.id).candidates[0]?.text));
    const top5Misses = items.filter((item) => item.expected.kind === 'native' && !predictions.get(item.id).candidates.slice(0, 5).some((candidate) => item.expected.accepted.includes(candidate.text)));
    const correctionMisses = items.filter((item) => item.expected.kind === 'native' && !(predictions.get(item.id).automatic.kind === 'native' && item.expected.accepted.includes(predictions.get(item.id).automatic.text)));
    return [spellingClass, {
      ...scored,
      failureCaseIds: {
        top1: top1Misses.map((item) => item.id).sort(compareText),
        top5: top5Misses.map((item) => item.id).sort(compareText),
        correction: correctionMisses.map((item) => item.id).sort(compareText),
      },
    }];
  }));
}

function scoreMixedIntegrity(corpus, predictions) {
  const mixedCases = corpus.cases.filter((item) => item.slice === 'mixed');
  const lines = new Map();
  for (const item of mixedCases) {
    const lineId = item.context.lineId;
    if (!lines.has(lineId)) lines.set(lineId, []);
    lines.get(lineId).push(item);
  }
  const codeCases = mixedCases.filter((item) => item.region === 'code');
  const exactCodeCases = codeCases.filter((item) => {
    const automatic = predictions.get(item.id).automatic;
    return automatic.kind === 'latin' && automatic.text === item.input;
  });
  const failedCodeCaseIds = codeCases.filter((item) => !exactCodeCases.includes(item)).map((item) => item.id).sort(compareText);
  const exactLines = [...lines.values()].filter((items) => items.filter((item) => item.region === 'code').every((item) => exactCodeCases.includes(item))).length;
  return {
    lines: lines.size,
    protectedCodeSpans: codeCases.length,
    exactlyPreservedCodeSpans: exactCodeCases.length,
    codeSpanPreservation: rate(exactCodeCases.length, codeCases.length),
    linesWithAllAnnotatedCodeSpansPreserved: rate(exactLines, lines.size),
    failedCodeCaseIds,
    note: 'Checks the annotated protected spans represented by the offline corpus; host Markdown classification remains covered by AT-07/AT-15 host verification.',
  };
}

export function evaluateCorpus(corpusInput, manifest, predictionInput) {
  const corpus = normalizeCorpus(corpusInput, { requireHoldoutCounts: true });
  if (manifest.schemaVersion !== 1 || manifest.language !== corpus.language || manifest.holdoutSetId !== corpus.id || manifest.overlapAudit?.passed !== true) fail('frozen manifest does not match an overlap-cleared evaluation corpus');
  const corpusDigest = sha256(`${canonicalStringify(corpus)}\n`);
  if (manifest.corpusSha256 !== corpusDigest) fail('corpus content does not match frozen manifest hash');
  const predictions = validatePredictionFile(predictionInput, corpus, {
    expectedPack: {
      id: manifest.trainingPackId,
      version: manifest.trainingPackVersion,
      sha256: manifest.trainingPackSha256,
      rankingPolicy: manifest.rankingPolicy,
      confidencePolicy: manifest.confidencePolicy,
    },
  });
  const confidencePolicy = manifest.confidencePolicy ?? { metric: 'top1-score', threshold: null, calibrationSetId: null };
  const pack = {
    id: manifest.trainingPackId,
    version: manifest.trainingPackVersion,
    sha256: manifest.trainingPackSha256,
  };
  const slices = {};
  for (const slice of [...SLICES].sort()) slices[slice] = scoreSlice(corpus.cases.filter((item) => item.slice === slice), predictions, confidencePolicy);
  slices.all = scoreSlice(corpus.cases, predictions, confidencePolicy);
  const literalCases = corpus.cases.filter((item) => item.slice === 'literal');
  slices.literal.byKind = Object.fromEntries([...LITERAL_KINDS].sort().map((kind) => [kind,
    scoreSlice(literalCases.filter((item) => item.literalKind === kind), predictions, confidencePolicy),
  ]));
  slices.spellingClasses = scoreSpellingClasses(corpus.cases, predictions, confidencePolicy);
  const targets = {
    commonTop1: { target: 0.9, actual: slices.common.top1.rate },
    commonTop5: { target: 0.98, actual: slices.common.top5.rate },
    variantTop5: { target: 0.9, actual: slices.variant.top5.rate },
  };
  for (const target of Object.values(targets)) target.passed = target.actual !== null && target.actual >= target.target;
  const targetsPassed = Object.values(targets).every((target) => target.passed);
  return {
    schemaVersion: 1,
    reportKind: 'independent-holdout-evaluation',
    language: corpus.language,
    corpusId: corpus.id,
    corpusSha256: corpusDigest,
    frozenAt: manifest.frozenAt,
    pack,
    rankingPolicy: manifest.rankingPolicy,
    confidencePolicy,
    datasetProvenance: {
      split: corpus.split,
      sources: manifest.sources,
      reviewerIds: manifest.reviewerIds,
      counts: manifest.counts,
      overlapAuditPassed: manifest.overlapAudit.passed,
      overlapAudit: manifest.overlapAudit,
    },
    aggregation: 'Unweighted per-word accuracy: each common or variant case contributes one equally weighted word. Mixed results use one annotated span per case and also report protected-span integrity by line.',
    targetAssessment: { targets, allTargetsPassed: targetsPassed },
    nativeReviewerApproval: { status: 'pending', reviewers: [], reviewedAt: null, spellingClassesReviewed: [] },
    finalHoldoutSignOff: false,
    denominatorDefinitions: {
      top1: 'Cases with at least one accepted native target; hit when the first ranked candidate exactly matches an accepted NFC target.',
      top5: 'Same denominator as top1; hit when any of the first five ranked candidates exactly matches an accepted NFC target.',
      correction: 'Cases whose adjudicated expected action is a native conversion; hit when the automatic decision is an accepted NFC native target.',
      latinFallback: 'All scored cases in the slice; hit when the automatic decision preserves the exact original Roman input as Latin.',
      literalPreservation: 'Cases whose adjudicated expected action is Latin; hit when the automatic decision preserves the exact original Roman input.',
      falseConversions: 'Cases whose adjudicated expected action is Latin; hit when the automatic decision is native text.',
      mixed: 'One scored case per annotated span; distinct source-line count is reported in the corpus manifest.',
      confidenceAbstentions: 'Native-target cases whose automatic outcome remains exact Latin. Reasons distinguish missing candidates, an uncalibrated threshold, a below-threshold score, and an automatic-decision mismatch.',
    },
    mixedContextIntegrity: scoreMixedIntegrity(corpus, predictions),
    slices,
  };
}

export function evaluateValidationCorpus(packInput, corpusInput, manifest, predictionInput) {
  const pack = compilePack(packInput).pack;
  const corpus = normalizeCorpus(corpusInput);
  if (corpus.split !== 'calibration') fail('validation scoring requires a calibration corpus');
  if (manifest.schemaVersion !== 1 || manifest.kind !== 'validation' || manifest.language !== corpus.language || manifest.validationSetId !== corpus.id) {
    fail('frozen validation manifest does not match the validation corpus');
  }
  if (pack.language !== corpus.language) fail('pack and validation languages must match');
  const corpusDigest = sha256(`${canonicalStringify(corpus)}\n`);
  const packDigest = sha256(`${canonicalStringify(pack)}\n`);
  if (manifest.validationSetSha256 !== corpusDigest) fail('validation corpus content does not match frozen manifest hash');
  const overlapAudit = auditValidationOverlap(pack, corpus);
  if (!overlapAudit.passed) fail('validation corpus overlaps the current training pack');
  const predictions = validatePredictionFile(predictionInput, corpus, { expectedPack: predictionPackMetadata(pack) });
  const confidencePolicy = {
    metric: pack.rankingPolicy.autoCommit.confidenceMetric,
    targetPrecision: pack.rankingPolicy.autoCommit.targetPrecision,
    threshold: pack.rankingPolicy.autoCommit.threshold,
    calibrationSetId: pack.rankingPolicy.autoCommit.calibrationSetId,
  };
  const slices = {};
  for (const slice of [...SLICES].sort()) slices[slice] = scoreSlice(corpus.cases.filter((item) => item.slice === slice), predictions, confidencePolicy);
  slices.all = scoreSlice(corpus.cases, predictions, confidencePolicy);
  const targets = {
    commonTop1: { target: 0.9, actual: slices.common.top1.rate },
    commonTop5: { target: 0.98, actual: slices.common.top5.rate },
    variantTop5: { target: 0.9, actual: slices.variant.top5.rate },
  };
  for (const target of Object.values(targets)) target.passed = target.actual !== null && target.actual >= target.target;
  return {
    schemaVersion: 1,
    reportKind: 'validation-ranking',
    language: corpus.language,
    validationSetId: corpus.id,
    validationSetSha256: corpusDigest,
    packId: pack.id,
    packVersion: pack.packVersion,
    packSha256: packDigest,
    rankingPolicy: { id: pack.rankingPolicy.id, version: pack.rankingPolicy.version },
    confidencePolicy,
    finalHoldoutSignOff: false,
    targetAssessment: { targets, allTargetsPassed: Object.values(targets).every((target) => target.passed) },
    denominatorDefinitions: {
      top1: 'Cases with an adjudicated native target; hit when the first ranked candidate exactly matches an accepted NFC target.',
      top5: 'Same denominator as top1; hit when any of the first five ranked candidates exactly matches an accepted NFC target.',
      correction: 'Cases whose adjudicated expected action is a native conversion; hit when the automatic decision is an accepted NFC native target.',
      latinFallback: 'All scored cases in the slice; hit when the automatic decision preserves the exact original Roman input as Latin.',
      literalPreservation: 'Cases whose adjudicated expected action is Latin; hit when the automatic decision preserves the exact original input.',
      falseConversions: 'Cases whose adjudicated expected action is Latin; hit when the automatic decision is native text.',
    },
    slices,
  };
}

export function combineEvaluationReports(reports) {
  array(reports, 'evaluation reports', { min: 1 });
  const byLanguage = new Map();
  for (const report of reports) {
    if (!LANGUAGES.has(report.language)) fail(`evaluation report has unsupported language ${report.language}`);
    if (byLanguage.has(report.language)) fail(`duplicate evaluation report for ${report.language}`);
    byLanguage.set(report.language, report);
  }
  for (const language of LANGUAGES) if (!byLanguage.has(language)) fail(`missing evaluation report for ${language}`);
  const languages = Object.fromEntries([...byLanguage.entries()].sort(([left], [right]) => compareText(left, right)).map(([language, report]) => [language, {
    corpusId: report.corpusId,
    corpusSha256: report.corpusSha256,
    frozenAt: report.frozenAt,
    pack: report.pack,
    rankingPolicy: report.rankingPolicy,
    confidencePolicy: report.confidencePolicy,
    datasetProvenance: report.datasetProvenance,
    targetAssessment: report.targetAssessment,
    nativeReviewerApproval: report.nativeReviewerApproval ?? { status: 'pending', reviewers: [], reviewedAt: null, spellingClassesReviewed: [] },
    slices: report.slices,
  }]));
  const denominatorDefinitions = byLanguage.values().next().value.denominatorDefinitions;
  const reportsWithTargets = [...byLanguage.values()].filter((report) => report.targetAssessment);
  return {
    schemaVersion: 1,
    reportKind: 'independent-holdout-evaluation',
    finalHoldoutSignOff: false,
    targetAssessment: {
      measuredLanguages: reportsWithTargets.length,
      totalLanguages: LANGUAGES.size,
      allLanguageTargetsPassed: reportsWithTargets.length === LANGUAGES.size && reportsWithTargets.every((report) => report.targetAssessment.allTargetsPassed),
    },
    nativeReviewerApproval: 'pending for all languages until failure review is recorded',
    denominatorDefinitions,
    languages,
  };
}

export function calibrateThreshold(corpusInput, predictionInput, targetPrecision, packInput = null) {
  const corpus = normalizeCorpus(corpusInput);
  if (corpus.split !== 'calibration') fail('threshold calibration requires a calibration corpus');
  number(targetPrecision, 'targetPrecision', 0, 1);
  const rows = validatePredictionFile(predictionInput, corpus, {
    requireDecision: false,
    ...(packInput ? { expectedPack: predictionPackMetadata(packInput) } : {}),
  });
  const candidates = [...new Set([...rows.values()].filter((row) => row.candidates.length).map((row) => row.candidates[0].score))].sort((a, b) => a - b);
  let selected = null;
  for (const threshold of candidates) {
    const included = corpus.cases.filter((item) => (rows.get(item.id).candidates[0]?.score ?? -1) >= threshold);
    const correct = included.filter((item) => item.expected.kind === 'native' && item.expected.accepted.includes(rows.get(item.id).candidates[0].text)).length;
    const precision = included.length ? correct / included.length : null;
    if (precision !== null && precision >= targetPrecision) {
      selected = { threshold, automaticCases: included.length, correct, precision, coverage: included.length / corpus.cases.length };
      break;
    }
  }
  return {
    schemaVersion: 1,
    language: corpus.language,
    calibrationSetId: corpus.id,
    calibrationSetSha256: sha256(`${canonicalStringify(corpus)}\n`),
    ...(packInput ? { pack: predictionPackMetadata(packInput) } : {}),
    targetPrecision,
    confidenceMetric: 'top1-score',
    denominatorDefinitions: {
      precision: 'Correct top-ranked native predictions at or above threshold divided by all cases at or above threshold, including expected Latin literals.',
      coverage: 'Cases at or above threshold divided by every scored case in the calibration corpus.',
    },
    result: selected ? { status: 'candidate-threshold', ...selected } : { status: 'no-threshold-meets-target', threshold: null, automaticCases: 0, correct: 0, precision: null, coverage: 0 },
  };
}

export async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${canonicalStringify(value)}\n`);
}

export function freezeManifest(pack, calibrationInput, holdoutInput) {
  const calibration = normalizeCorpus(calibrationInput);
  const holdout = normalizeCorpus(holdoutInput, { requireHoldoutCounts: true });
  const overlap = auditOverlap(pack, calibration, holdout);
  if (!overlap.passed) fail('cannot freeze holdout: overlap audit found shared training/calibration/test keys');
  const canonical = canonicalCorpus(holdout);
  return {
    schemaVersion: 1,
    language: holdout.language,
    holdoutSetId: holdout.id,
    frozenAt: holdout.frozenAt,
    corpusSha256: sha256(`${canonicalStringify(canonical)}\n`),
    counts: {
      commonTokens: canonical.cases.filter((item) => item.slice === 'common').length,
      variants: canonical.cases.filter((item) => item.slice === 'variant').length,
      mixedLines: new Set(canonical.cases.filter((item) => item.slice === 'mixed').map((item) => item.context.lineId)).size,
      mixedScoredSpans: canonical.cases.filter((item) => item.slice === 'mixed').length,
      literalCases: canonical.cases.filter((item) => item.slice === 'literal').length,
      literalKinds: Object.fromEntries([...LITERAL_KINDS].sort().map((kind) => [kind, canonical.cases.filter((item) => item.literalKind === kind).length])),
      spellingClasses: Object.fromEntries([...SPELLING_CLASSES].sort().map((spellingClass) => [spellingClass, canonical.cases.filter((item) => item.spellingClasses?.includes(spellingClass)).length])),
      totalScoredCases: canonical.cases.length,
    },
    calibrationSetId: calibration.id,
    calibrationSetSha256: sha256(`${canonicalStringify(calibration)}\n`),
    trainingPackId: pack.id,
    trainingPackVersion: pack.packVersion,
    trainingPackSha256: sha256(`${canonicalStringify(canonicalPack(pack))}\n`),
    rankingPolicy: { id: pack.rankingPolicy.id, version: pack.rankingPolicy.version },
    confidencePolicy: {
      metric: pack.rankingPolicy.autoCommit.confidenceMetric,
      targetPrecision: pack.rankingPolicy.autoCommit.targetPrecision,
      threshold: pack.rankingPolicy.autoCommit.threshold,
      calibrationSetId: pack.rankingPolicy.autoCommit.calibrationSetId,
    },
    sources: canonical.sources.map((item) => ({ ...item })),
    reviewerIds: canonical.reviewers.map((item) => item.id),
    overlapAudit: overlap,
  };
}

