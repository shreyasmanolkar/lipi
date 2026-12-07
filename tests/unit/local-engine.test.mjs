import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assessPackConfidence,
  createLocalEngine,
  createPackRegistry,
  LOCAL_ENGINE_LIMITS,
} from '../../engine/local-engine.ts';

const REVIEW = {
  reviewers: [{ reviewerId: 'synthetic-reviewer', decision: 'approve', reviewedAt: '2026-12-07T00:00:00Z' }],
};

const PRIORS = {
  source: { override: 0.99, 'exact-alias': 0.94, 'fuzzy-alias': 0.72, rules: 0.55 },
  commonnessBonus: 0.02,
  naturalnessBonus: 0.01,
  editDistancePenalty: 0.08,
  review: REVIEW,
};

function alias(text, naturalness = 'natural') {
  return { text, normalizedKey: text.toLowerCase(), naturalness };
}

function entry(id, native, aliases, commonness = 'common') {
  return { id, native, commonness, aliases };
}

function buildPack({
  id = 'hi-test', language = 'hi', entries = [entry('namaste', 'नमस्ते', [alias('namaste')])],
  rules = [], threshold = null, calibrationSetId = null, precedence = ['exact-alias', 'fuzzy-alias', 'rules'],
  priors = PRIORS,
} = {}) {
  return {
    schemaVersion: 1,
    id,
    language,
    packVersion: '1-test',
    rankingPolicy: {
      id: `${id}-rank`,
      version: '1',
      scoreScale: '0..1',
      candidatePrecedence: precedence,
      tieBreak: ['score-desc', 'candidate-nfc-lexical'],
      aliasNormalization: 'ascii-lowercase',
      priors,
      autoCommit: { confidenceMetric: 'top1-score', targetPrecision: 0.95, threshold, calibrationSetId, approval: threshold === null ? null : REVIEW },
    },
    entries,
    rules,
  };
}

function token(raw, language = 'hi', limit = 5) {
  return { raw, language, limit };
}

function indicCode(value) {
  const letters = [...'कखगघचछजझटठडढतथदधनपफबभमयरलवशषसह'];
  let number = value;
  let result = '';
  do {
    result = letters[number % letters.length] + result;
    number = Math.floor(number / letters.length) - 1;
  } while (number >= 0);
  return result;
}

test('pack registry validates policies, snapshots fields and rejects duplicate languages', () => {
  const source = buildPack();
  const registry = createPackRegistry([source]);
  source.entries[0].native = 'क';
  assert.equal(registry.get('hi').entries[0].native, 'नमस्ते');
  assert.deepEqual(registry.languages(), ['hi']);
  assert.throws(() => registry.register(buildPack({ id: 'hi-test-2' })), /already registered for hi/);
  assert.throws(() => createPackRegistry([buildPack({ priors: { ...PRIORS, source: { ...PRIORS.source, rules: 0.98 } } })]), /source priors must preserve/);
  assert.throws(() => createPackRegistry([buildPack({ precedence: ['fuzzy-alias', 'exact-alias', 'rules'] })]), /must include exact-alias and follow/);
});

test('exact aliases preserve raw case separately and rank deterministic NFC candidates', () => {
  const entries = [
    entry('zeta', 'गग', [alias('NAMASTE')]),
    entry('alpha', 'कक', [alias('namaste')]),
    entry('beta', 'खख', [alias('Namaste')]),
  ];
  const engine = createLocalEngine([buildPack({ entries })]);
  const detailed = engine.suggestDetailed(token('NaMaStE'));
  assert.equal(detailed.literalFallback.text, 'NaMaStE');
  assert.deepEqual(detailed.candidates.map((candidate) => candidate.text), ['कक', 'खख', 'गग']);
  assert.equal(detailed.candidates.every((candidate) => candidate.text === candidate.text.normalize('NFC')), true);
  assert.equal(new Set(detailed.candidates.map((candidate) => candidate.text)).size, detailed.candidates.length);
  assert.equal(detailed.candidates[0].score, 0.97);
});

test('reviewed internal apostrophe and hyphen aliases gate token continuation', () => {
  const engine = createLocalEngine([buildPack({ entries: [
    entry('apostrophe-form', 'क्य', [alias("k'ya")]),
    entry('hyphen-form', 'क्यक', [alias('foo-bar')]),
  ] })]);

  assert.equal(engine.canContinueToken('hi', "k'"), true);
  assert.equal(engine.canContinueToken('hi', "K'Y"), true);
  assert.equal(engine.canContinueToken('hi', "k'-"), false);
  assert.equal(engine.canContinueToken('hi', 'foo-'), true);
  assert.equal(engine.canContinueToken('hi', 'foo-x'), false);
  assert.deepEqual(engine.suggest(token("K'ya")).map((candidate) => candidate.text), ['क्य']);
  assert.deepEqual(engine.suggest(token('foo-bar')).map((candidate) => candidate.text), ['क्यक']);
  assert.deepEqual(engine.suggest(token("k'")), []);
});

test('fuzzy aliases use two edits through 16 letters and one edit above 16', () => {
  const engine = createLocalEngine([buildPack({ entries: [
    entry('one-edit', 'एक', [alias('namaste')]),
    entry('two-edit', 'द्वि', [alias('namxste')]),
    entry('long', 'लंबा', [alias('abcdefghijklmnopq')]),
  ] })]);
  assert.deepEqual(engine.suggest(token('namast')).map((candidate) => candidate.text), ['एक', 'द्वि']);
  assert.deepEqual(engine.suggest(token('abcdefghijklmnxxq')).map((candidate) => candidate.text), []);
});

test('rules use bounded beam generation, normalize Unicode and deduplicate with aliases', () => {
  const pack = buildPack({
    language: 'bn',
    entries: [entry('rule-match', 'ড়', [alias('x')])],
    rules: [{ id: 'x-rule', kind: 'roman-map', from: 'x', to: 'ড\u09bc', priority: 1 }],
  });
  const engine = createLocalEngine([pack]);
  const candidates = engine.suggest(token('X', 'bn'));
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].text, 'ড়');
  assert.equal(candidates[0].text, candidates[0].text.normalize('NFC'));
  assert.equal(candidates[0].source, 'lexicon');
});

test('phonetic rule beam retains at most 32 deterministic states', () => {
  const rules = Array.from({ length: 40 }, (_, index) => ({
    id: `rule-${String(index).padStart(2, '0')}`,
    kind: 'roman-map',
    from: 'x',
    to: indicCode(index),
    priority: 1,
  }));
  const engine = createLocalEngine([buildPack({ rules })]);
  const result = engine.suggestDetailed(token('x'));
  assert.equal(result.ruleCandidates, LOCAL_ENGINE_LIMITS.beamWidth);
  assert.equal(result.candidates.length, LOCAL_ENGINE_LIMITS.nativeCandidates);
  assert.equal(result.expansions <= LOCAL_ENGINE_LIMITS.expansions, true);
});

test('phonetic rules may join consonants and dependent vowel marks into one native candidate', () => {
  const engine = createLocalEngine([buildPack({ rules: [
    { id: 'k', kind: 'roman-map', from: 'k', to: 'क', priority: 1 },
    { id: 'a', kind: 'roman-map', from: 'a', to: 'ा', priority: 1 },
  ] })]);
  const result = engine.suggest(token('ka'));
  assert.equal(result[0].text, 'का');
  assert.equal(result[0].source, 'rules');
});

test('native candidate output rejects malformed pack rules and malformed candidate values', () => {
  assert.throws(() => createLocalEngine([buildPack({ rules: [
    { id: 'broken', kind: 'roman-map', from: 'x', to: '<script>', priority: 1 },
  ] })]), /malformed output/);
  const pack = createPackRegistry([buildPack()]).get('hi');
  const result = assessPackConfidence(pack, [
    { id: 'bad', text: 'latin', source: 'rules', score: 1 },
    { id: 'bad-score', text: 'क', source: 'rules', score: Number.NaN },
  ]);
  assert.equal(result.topCandidateId, null);
  assert.equal(result.canAutoCommit, false);
});

test('confidence abstains until a calibrated threshold exists, then accepts only the top candidate', () => {
  const uncalibrated = createLocalEngine([buildPack()]);
  const [candidate] = uncalibrated.suggest(token('namaste'));
  const assessment = uncalibrated.assessConfidence('hi', [candidate]);
  assert.equal(assessment.calibrated, false);
  assert.equal(assessment.canAutoCommit, false);
  assert.equal(uncalibrated.canAutoCommit(token('namaste'), candidate), false);

  const calibrated = createLocalEngine([buildPack({ threshold: 0.95, calibrationSetId: 'hi-cal-v1' })]);
  const ranked = calibrated.suggest(token('namaste'));
  assert.equal(calibrated.canAutoCommit(token('namaste'), ranked[0]), true);
  assert.equal(calibrated.canAutoCommit(token('namaste'), { ...ranked[0], id: 'stale-candidate' }), false);
  assert.equal(calibrated.canAutoCommit(token('namaste'), { ...ranked[0], text: 'क' }), false);
  assert.deepEqual(calibrated.literalFallback('NAMASTE'), { kind: 'latin', text: 'NAMASTE' });
});

test('native candidates cap at five with stable lexical ties', () => {
  const forms = ['गग', 'घघ', 'कक', 'खख', 'चच', 'छछ', 'जज'];
  const entries = forms.map((native, index) => entry(`entry-${index}`, native, [alias('same') ]));
  const engine = createLocalEngine([buildPack({ entries })]);
  const candidates = engine.suggest(token('same', 'hi', 5));
  assert.equal(candidates.length, LOCAL_ENGINE_LIMITS.nativeCandidates);
  assert.deepEqual(candidates.map((candidate) => candidate.text), [...forms].sort().slice(0, 5));
});

test('expansion budget stops large ambiguous lookups and reports exhaustion', () => {
  const entries = Array.from({ length: 900 }, (_, index) => entry(`entry-${index}`, `क${indicCode(index)}`, [alias('shared')]));
  const engine = createLocalEngine([buildPack({ entries })]);
  const result = engine.suggestDetailed(token('shared'));
  assert.equal(result.expansions, LOCAL_ENGINE_LIMITS.expansions);
  assert.equal(result.budgetExhausted, true);
  assert.equal(result.candidates.length, LOCAL_ENGINE_LIMITS.nativeCandidates);
});

test('repeated fuzzy budget overruns retain exact lookup and phonetic rules', () => {
  const entries = Array.from({ length: 900 }, (_, index) => entry(`entry-${index}`, `क${indicCode(index)}`, [alias('shared')]));
  const engine = createLocalEngine([buildPack({
    entries,
    rules: [{ id: 'sharee-rule', kind: 'roman-map', from: 'sharee', to: 'श्री', priority: 1 }],
  })]);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    assert.equal(engine.suggestDetailed(token('sharee')).budgetExhausted, true);
  }
  const degraded = engine.suggestDetailed(token('sharee'));
  assert.equal(degraded.budgetExhausted, false);
  assert.equal(degraded.candidates.some((candidate) => candidate.text === 'श्री' && candidate.source === 'rules'), true);
});

test('degraded exact lookup reserves bounded work for phonetic rules', () => {
  const entries = Array.from({ length: 300 }, (_, index) => entry(`entry-${index}`, `क${indicCode(index)}`, [alias('namaste')]));
  const engine = createLocalEngine([buildPack({
    entries,
    rules: [{ id: 'namaste-rule', kind: 'roman-map', from: 'namaste', to: 'श्री', priority: 1 }],
  })]);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    assert.equal(engine.suggestDetailed(token('namaste')).budgetExhausted, true);
  }
  const degraded = engine.suggestDetailed(token('namaste'));
  assert.equal(degraded.candidates.length, LOCAL_ENGINE_LIMITS.nativeCandidates);
  assert.equal(degraded.ruleCandidates, 1);
});

test('token bound counts Unicode code points and keeps overlong or non-ASCII input literal', () => {
  const engine = createLocalEngine([buildPack()]);
  const overlong = `${'a'.repeat(64)}😀`;
  const detailed = engine.suggestDetailed(token(overlong));
  assert.deepEqual(detailed.candidates, []);
  assert.equal(detailed.literalFallback.text, overlong);
  assert.deepEqual(engine.suggest(token(`${'a'.repeat(63)}é`)), []);

  const maximumToken = 'a'.repeat(64);
  const boundaryEngine = createLocalEngine([buildPack({ entries: [entry('max-token', 'अधिकतम', [alias(maximumToken)])] })]);
  assert.equal(boundaryEngine.suggest(token(maximumToken))[0].text, 'अधिकतम');
});

