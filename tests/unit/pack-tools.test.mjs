import test from 'node:test';
import assert from 'node:assert/strict';
import { predictCorpus } from '../../scripts/packs/prediction-lib.mjs';
import {
  auditOverlap,
  auditValidationOverlap,
  calibrateThreshold,
  combineEvaluationReports,
  compilePack,
  evaluateCorpus,
  evaluateValidationCorpus,
  freezeManifest,
  freezeValidationManifest,
  predictionPackMetadata,
  reportL17PackReadiness,
  reportL18PackReadiness,
  reportL13PackReadiness,
} from '../../scripts/packs/lib.mjs';

const source = {
  id: 'synthetic-fixture',
  kind: 'project',
  name: 'Synthetic test fixture',
  version: '1',
  sha256: 'a'.repeat(64),
  uri: 'https://example.invalid/synthetic-fixture',
  licenseId: 'CC0-1.0',
  licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  attribution: 'Synthetic test data; no external source.',
  notice: 'Test only; not pack data.',
  redistribution: 'Synthetic fixture may be copied inside tests.',
  derivativeTerms: 'Not representative of any real dataset terms.',
};
const reviewer = { id: 'synthetic-reviewer', proficiency: 'proficient', languages: ['hi'] };
const sourceRef = (rowId) => [{ sourceId: source.id, rowId }];
const approved = { reviewers: [{ reviewerId: reviewer.id, decision: 'approve', reviewedAt: '2026-12-07T00:00:00Z' }] };

function buildPack() {
  return {
    schemaVersion: 1,
    id: 'hi-synthetic-test',
    language: 'hi',
    packVersion: '0.0.0-test',
    sources: [source],
    reviewers: [reviewer],
    rankingPolicy: {
      id: 'synthetic-rank',
      version: '1',
      scoreScale: '0..1',
      candidatePrecedence: ['exact-alias', 'fuzzy-alias', 'rules'],
      tieBreak: ['score-desc', 'candidate-nfc-lexical'],
      aliasNormalization: 'ascii-lowercase',
      priors: {
        source: { override: 0.99, 'exact-alias': 0.94, 'fuzzy-alias': 0.72, rules: 0.55 },
        commonnessBonus: 0.02,
        naturalnessBonus: 0.01,
        editDistancePenalty: 0.08,
        review: structuredClone(approved),
      },
      autoCommit: { confidenceMetric: 'top1-score', targetPrecision: 0.95, threshold: null, calibrationSetId: null, approval: null },
    },
    entries: [{
      id: 'synthetic-train-entry',
      native: 'प्रशिक्षण',
      groupId: 'synthetic-training-group',
      commonness: 'common',
      provenance: sourceRef('train-row-1'),
      review: structuredClone(approved),
      aliases: [{
        text: 'xtrain',
        normalizedKey: 'xtrain',
        naturalness: 'natural',
        attestationCount: 2,
        variantType: 'nukta',
        ambiguity: 'unambiguous',
        provenance: sourceRef('train-row-1'),
        review: structuredClone(approved),
      }],
    }],
    rules: [],
    notices: [],
  };
}

function buildL13ReadyPack(language) {
  const pack = buildPack();
  pack.id = `${language}-synthetic-review-ready`;
  pack.language = language;
  pack.reviewers = [
    { id: reviewer.id, proficiency: 'proficient', languages: [language] },
    { id: `${language}-independent-reviewer`, proficiency: 'proficient', languages: [language] },
  ];
  const variants = ['consonant-distinction', 'vowel-length', 'nasalization', 'conjunct', 'nukta'];
  pack.entries = [{
    id: `${language}-reviewed-form`,
    native: (language === 'mr' ? 'क़ंक्लळ' : 'क़ंक्ल').normalize('NFC'),
    commonness: 'common',
    provenance: sourceRef(`${language}-source-form`),
    review: structuredClone(approved),
    aliases: variants.map((variantType, index) => {
      const text = `alias${String.fromCharCode(97 + index)}`;
      return {
        text,
        normalizedKey: text,
        naturalness: 'natural',
        variantType,
        ambiguity: 'unambiguous',
        provenance: sourceRef(`${language}-source-alias-${index}`),
        review: structuredClone(approved),
      };
    }),
  }];
  const example = language === 'hi' ? { input: 'namaste', native: 'नमस्ते' } : { input: 'namaskar', native: 'नमस्कार' };
  pack.entries.push({
    id: `${language}-prd-starter-example`,
    native: example.native,
    commonness: 'common',
    provenance: sourceRef(`${language}-prd-starter-source`),
    review: structuredClone(approved),
    aliases: [{
      text: example.input,
      normalizedKey: example.input,
      naturalness: 'natural',
      ambiguity: 'unambiguous',
      provenance: sourceRef(`${language}-prd-starter-source`),
      review: structuredClone(approved),
    }],
  });
  return pack;
}

function buildL17ReadyPack() {
  const pack = buildPack();
  pack.id = 'ta-synthetic-review-ready';
  pack.language = 'ta';
  const reviewers = [
    { id: 'ta-reviewer-a', proficiency: 'proficient', languages: ['ta'] },
    { id: 'ta-reviewer-b', proficiency: 'proficient', languages: ['ta'] },
  ];
  const review = { reviewers: reviewers.map((item) => ({ reviewerId: item.id, decision: 'approve', reviewedAt: '2026-12-07T00:00:00Z' })) };
  const alias = (text, variantType, ambiguity = 'unambiguous') => ({
    text,
    normalizedKey: text,
    naturalness: 'natural',
    variantType,
    ambiguity,
    ...(ambiguity === 'ambiguous' ? { ambiguityGroup: 'synthetic-ta-collision' } : {}),
    provenance: sourceRef(`ta-${text}`),
    review: structuredClone(review),
  });
  pack.reviewers = reviewers;
  pack.rankingPolicy.priors.review = structuredClone(review);
  pack.entries = [
    {
      id: 'ta-synthetic-form-a',
      native: 'கல்',
      commonness: 'common',
      provenance: sourceRef('ta-form-a'),
      review: structuredClone(review),
      aliases: [alias('kal', 'consonant-distinction', 'ambiguous'), alias('kall', 'gemination'), alias('kaal', 'vowel-length')],
    },
    {
      id: 'ta-synthetic-form-b',
      native: 'கால்',
      commonness: 'common',
      provenance: sourceRef('ta-form-b'),
      review: structuredClone(review),
      aliases: [alias('kal', 'consonant-distinction', 'ambiguous')],
    },
  ];
  return { pack, reviewers, review };
}

function buildTamilFixtures(reviewers, review) {
  return {
    schemaVersion: 1,
    id: 'ta-synthetic-orthography-fixtures',
    language: 'ta',
    sources: [source],
    reviewers,
    fixtures: [
      { id: 'ta-unicode-synthetic', kind: 'unicode-spelling', input: 'தமிழ்', expected: 'தமிழ்', provenance: sourceRef('ta-unicode-fixture'), review: structuredClone(review) },
      { id: 'ta-punctuation-synthetic', kind: 'punctuation', input: 'vanakkam,', expected: 'வணக்கம்,', provenance: sourceRef('ta-punctuation-fixture'), review: structuredClone(review) },
    ],
  };
}

function buildL18ReadyPack() {
  const pack = buildPack();
  const reviewers = [
    { id: 'bn-reviewer-a', proficiency: 'proficient', languages: ['bn'] },
    { id: 'bn-reviewer-b', proficiency: 'proficient', languages: ['bn'] },
  ];
  const review = { reviewers: reviewers.map((item) => ({ reviewerId: item.id, decision: 'approve', reviewedAt: '2026-12-07T00:00:00Z' })) };
  pack.id = 'bn-synthetic-review-ready';
  pack.language = 'bn';
  pack.reviewers = reviewers;
  pack.rankingPolicy.priors.review = structuredClone(review);
  pack.entries = [{
    id: 'bn-synthetic-word',
    native: 'বন্ধু',
    commonness: 'common',
    provenance: sourceRef('bn-word'),
    review: structuredClone(review),
    aliases: [
      { text: 'bondhu', normalizedKey: 'bondhu', naturalness: 'natural', variantType: 'conjunct', ambiguity: 'unambiguous', provenance: sourceRef('bn-conjunct-alias'), review: structuredClone(review) },
      { text: 'baandhu', normalizedKey: 'baandhu', naturalness: 'natural', variantType: 'vowel-spelling', ambiguity: 'unambiguous', provenance: sourceRef('bn-vowel-alias'), review: structuredClone(review) },
    ],
  }];
  return { pack, reviewers, review };
}

function buildBengaliFixtures(reviewers, review) {
  return {
    schemaVersion: 1,
    id: 'bn-synthetic-orthography-fixtures',
    language: 'bn',
    sources: [source],
    reviewers,
    fixtures: [
      { id: 'bn-unicode-synthetic', kind: 'unicode-spelling', input: 'বন্ধু', expected: 'বন্ধু', provenance: sourceRef('bn-unicode-fixture'), review: structuredClone(review) },
      { id: 'bn-punctuation-synthetic', kind: 'punctuation', input: 'nomoshkar।', expected: 'নমস্কার।', provenance: sourceRef('bn-punctuation-fixture'), review: structuredClone(review) },
      { id: 'bn-literal-name-synthetic', kind: 'literal-name', input: 'Rabindranath Tagore', expected: 'Rabindranath Tagore', provenance: sourceRef('bn-literal-name-fixture'), review: structuredClone(review) },
    ],
  };
}

function letters(index) {
  let value = '';
  let remaining = index;
  do {
    value = String.fromCharCode(97 + (remaining % 26)) + value;
    remaining = Math.floor(remaining / 26) - 1;
  } while (remaining >= 0);
  return value;
}

function indicWord(prefix, index) {
  const alphabet = [...'कखगघचछजझटठडढतथदधनपफबभमयरलवशषसह'];
  let suffix = '';
  let remaining = index;
  do {
    suffix = alphabet[remaining % alphabet.length] + suffix;
    remaining = Math.floor(remaining / alphabet.length) - 1;
  } while (remaining >= 0);
  return `${prefix}${suffix}`;
}

function makeCase(id, slice, input, expected, extras = {}) {
  return {
    id,
    slice,
    input,
    ...extras,
    expected: { ...expected, review: structuredClone(approved) },
    provenance: sourceRef(`review-${id}`),
  };
}

function makeHoldout() {
  const cases = [];
  for (let index = 0; index < 1000; index += 1) {
    cases.push(makeCase(`common-${index}`, 'common', `c${letters(index)}`, { kind: 'native', accepted: [indicWord('अ', index)] }));
  }
  for (let index = 0; index < 300; index += 1) {
    cases.push(makeCase(`variant-${index}`, 'variant', `v${letters(index)}`, { kind: 'native', accepted: [indicWord('आ', index)] }));
  }
  for (let index = 0; index < 100; index += 1) {
    const input = `m${letters(index)}`;
    const codeInput = `q${letters(index)}`;
    const text = `x ${input} \`${codeInput}\``;
    const codeFrom = text.indexOf(codeInput);
    const context = { lineId: `line-${index}`, text, protectedRanges: [{ from: codeFrom, to: codeFrom + codeInput.length, kind: 'code' }] };
    cases.push(makeCase(`mixed-prose-${index}`, 'mixed', input, { kind: 'native', accepted: [indicWord('इ', index)] }, {
      region: 'prose', context: { ...context, from: 2, to: 2 + input.length },
    }));
    cases.push(makeCase(`mixed-code-${index}`, 'mixed', codeInput, { kind: 'latin' }, {
      region: 'code', context: { ...context, from: codeFrom, to: codeFrom + codeInput.length },
    }));
  }
  for (let index = 0; index < 100; index += 1) {
    const kinds = ['name', 'english', 'unknown'];
    cases.push(makeCase(`literal-${index}`, 'literal', `l${letters(index)}`, { kind: 'latin' }, { literalKind: kinds[index % kinds.length] }));
  }
  return {
    schemaVersion: 1,
    id: 'hi-synthetic-holdout',
    language: 'hi',
    split: 'holdout',
    frozenAt: '2026-12-07',
    sources: [source],
    reviewers: [reviewer],
    cases,
  };
}

function makeCalibration() {
  return {
    schemaVersion: 1,
    id: 'hi-synthetic-calibration',
    language: 'hi',
    split: 'calibration',
    sources: [source],
    reviewers: [reviewer],
    cases: [
      makeCase('cal-native', 'common', 'calibrate', { kind: 'native', accepted: ['मापन'] }),
      makeCase('cal-variant', 'variant', 'variantinput', { kind: 'native', accepted: ['परिवर्तन'] }),
      makeCase('cal-literal', 'literal', 'keepenglish', { kind: 'latin' }, { literalKind: 'english' }),
    ],
  };
}

test('pack compiler is deterministic and carries review and provenance into the asset', () => {
  const pack = buildPack();
  const first = compilePack(pack);
  const second = compilePack({ ...pack, entries: [...pack.entries], sources: [...pack.sources] });
  assert.equal(first.assetText, second.assetText);
  assert.equal(first.manifestText, second.manifestText);
  assert.equal(first.manifest.counts.entries, 1);
  assert.equal(first.manifest.counts.aliases, 1);
  assert.equal(first.manifest.counts.reviewedNaturalAliases, 1);
  assert.equal(first.manifest.counts.entriesWithNaturalRomanVariants, 0);
  assert.equal(first.manifest.counts.variantAliases.nukta, 1);
  assert.match(first.assetText, /synthetic-fixture/);
  assert.match(first.noticeText, /CC0-1.0/);

  const ordered = buildPack();
  ordered.reviewers.push({ id: 'synthetic-reviewer-2', proficiency: 'proficient', languages: ['hi'] });
  ordered.rankingPolicy.priors.review.reviewers.push({ reviewerId: 'synthetic-reviewer-2', decision: 'approve', reviewedAt: '2026-12-07T00:00:00Z' });
  const shuffled = structuredClone(ordered);
  shuffled.reviewers.reverse();
  shuffled.rankingPolicy.priors.review.reviewers.reverse();
  assert.equal(compilePack(ordered).assetText, compilePack(shuffled).assetText);
});

test('pack aliases permit only reviewed internal apostrophe and hyphen separators', () => {
  const sourcePack = buildPack();
  sourcePack.entries[0].aliases[0].text = "k'ya";
  sourcePack.entries[0].aliases[0].normalizedKey = "k'ya";
  assert.equal(compilePack(sourcePack).pack.entries[0].aliases[0].normalizedKey, "k'ya");

  const malformed = buildPack();
  malformed.entries[0].aliases[0].text = 'k--ya';
  malformed.entries[0].aliases[0].normalizedKey = 'k--ya';
  assert.throws(() => compilePack(malformed), /internal apostrophes or hyphens/);
});

test('pack compiler rejects unresolved reviewer disagreement and dangling provenance', () => {
  const disagreement = buildPack();
  disagreement.reviewers.push({ id: 'synthetic-reviewer-2', proficiency: 'proficient', languages: ['hi'] });
  disagreement.entries[0].aliases[0].review.reviewers.push({ reviewerId: 'synthetic-reviewer-2', decision: 'dispute', reviewedAt: '2026-12-07T00:00:00Z' });
  assert.throws(() => compilePack(disagreement), /without two-reviewer adjudication/);

  const dangling = buildPack();
  dangling.entries[0].aliases[0].provenance[0].sourceId = 'missing-source';
  assert.throws(() => compilePack(dangling), /unknown source/);
});

test('ranking priors and calibrated thresholds require reviewed policy evidence', () => {
  const unreviewedPriors = buildPack();
  delete unreviewedPriors.rankingPolicy.priors.review;
  assert.throws(() => compilePack(unreviewedPriors), /rankingPolicy\.priors\.review/);

  const unapprovedThreshold = buildPack();
  unapprovedThreshold.rankingPolicy.autoCommit.threshold = 0.9;
  unapprovedThreshold.rankingPolicy.autoCommit.calibrationSetId = 'synthetic-cal-v1';
  assert.throws(() => compilePack(unapprovedThreshold), /autoCommit\.approval/);
});

test('ambiguous aliases require every reviewed native target in one ambiguity group', () => {
  const pack = buildPack();
  pack.entries[0].aliases[0].ambiguity = 'ambiguous';
  pack.entries[0].aliases[0].ambiguityGroup = 'xtrain-group';
  pack.entries.push({
    id: 'synthetic-other-entry',
    native: 'अन्य',
    commonness: 'common',
    provenance: sourceRef('train-row-2'),
    review: structuredClone(approved),
    aliases: [{
      text: 'xtrain', normalizedKey: 'xtrain', naturalness: 'natural', ambiguity: 'ambiguous',
      ambiguityGroup: 'xtrain-group', provenance: sourceRef('train-row-2'), review: structuredClone(approved),
    }],
  });
  assert.equal(compilePack(pack).manifest.counts.ambiguousAliases, 2);

  const incomplete = buildPack();
  incomplete.entries[0].aliases[0].ambiguity = 'ambiguous';
  incomplete.entries[0].aliases[0].ambiguityGroup = 'missing-target';
  assert.throws(() => compilePack(incomplete), /without multiple reviewed native targets/);
});

test('freeze audit blocks overlap and binds the cleared corpus to deterministic counts', () => {
  const pack = compilePack(buildPack()).pack;
  const calibration = makeCalibration();
  const holdout = makeHoldout();
  const audit = auditOverlap(pack, calibration, holdout);
  assert.equal(audit.passed, true);
  assert.equal(freezeManifest(pack, calibration, holdout).counts.totalScoredCases, 1600);

  const overlapping = structuredClone(holdout);
  overlapping.cases[0].input = 'xtrain';
  const failed = auditOverlap(pack, calibration, overlapping);
  assert.equal(failed.passed, false);
  assert.equal(JSON.stringify(failed).includes('xtrain'), false, 'audit examples identify rows without exposing token text');
  assert.throws(() => freezeManifest(pack, calibration, overlapping), /overlap audit/);
});

test('holdout report separates top-k, correction, fallback and literal denominators', () => {
  const pack = compilePack(buildPack()).pack;
  const calibration = makeCalibration();
  const holdout = makeHoldout();
  const manifest = freezeManifest(pack, calibration, holdout);
  const predictions = {
    schemaVersion: 1,
    corpusId: holdout.id,
    pack: predictionPackMetadata(pack),
    rows: holdout.cases.map((item) => item.expected.kind === 'native'
      ? { caseId: item.id, candidates: [{ text: item.expected.accepted[0], score: 0.99 }], automatic: { kind: 'native', text: item.expected.accepted[0] } }
      : { caseId: item.id, candidates: [], automatic: { kind: 'latin', text: item.input } }),
  };
  const report = evaluateCorpus(holdout, manifest, predictions);
  assert.deepEqual(report.slices.common.top1, { hits: 1000, denominator: 1000, rate: 1 });
  assert.deepEqual(report.slices.variant.top5, { hits: 300, denominator: 300, rate: 1 });
  assert.deepEqual(report.slices.mixed.correction, { hits: 100, denominator: 100, rate: 1 });
  assert.deepEqual(report.slices.mixed.latinFallback, { hits: 100, denominator: 200, rate: 0.5 });
  assert.deepEqual(report.slices.literal.literalPreservation, { hits: 100, denominator: 100, rate: 1 });
  assert.deepEqual(report.slices.all.latinFallback, { hits: 200, denominator: 1600, rate: 0.125 });
  assert.match(report.denominatorDefinitions.mixed, /annotated span/);
});

test('threshold calibration includes literal cases when measuring precision', () => {
  const corpus = makeCalibration();
  const report = calibrateThreshold(corpus, {
    schemaVersion: 1,
    corpusId: corpus.id,
    rows: [
      { caseId: 'cal-native', candidates: [{ text: 'मापन', score: 0.9 }] },
      { caseId: 'cal-variant', candidates: [{ text: 'परिवर्तन', score: 0.95 }] },
      { caseId: 'cal-literal', candidates: [{ text: 'कीप', score: 0.8 }] },
    ],
  }, 0.95);
  assert.equal(report.result.threshold, 0.9);
  assert.equal(report.result.precision, 1);
  assert.equal(report.result.coverage, 2 / 3);
});

test('frozen validation reports rank common and variant cases without using the final holdout', () => {
  const pack = buildPack();
  const corpus = makeCalibration();
  const overlap = auditValidationOverlap(pack, corpus);
  assert.equal(overlap.passed, true);
  const manifest = freezeValidationManifest(pack, corpus);
  assert.equal(manifest.counts.common.nativeTargets, 1);
  assert.equal(manifest.counts.variant.nativeTargets, 1);
  const predictions = {
    schemaVersion: 1,
    corpusId: corpus.id,
    pack: predictionPackMetadata(pack),
    rows: corpus.cases.map((item) => item.expected.kind === 'native'
      ? { caseId: item.id, candidates: [{ text: item.expected.accepted[0], score: 0.99 }], automatic: { kind: 'native', text: item.expected.accepted[0] } }
      : { caseId: item.id, candidates: [], automatic: { kind: 'latin', text: item.input } }),
  };
  const report = evaluateValidationCorpus(pack, corpus, manifest, predictions);
  assert.equal(report.finalHoldoutSignOff, false);
  assert.deepEqual(report.slices.common.top1, { hits: 1, denominator: 1, rate: 1 });
  assert.deepEqual(report.slices.variant.top5, { hits: 1, denominator: 1, rate: 1 });
  assert.equal(report.targetAssessment.allTargetsPassed, true);

  const retuned = structuredClone(pack);
  retuned.rankingPolicy.version = '2';
  const retunedPredictions = { ...predictions, pack: predictionPackMetadata(retuned) };
  const retunedReport = evaluateValidationCorpus(retuned, corpus, manifest, retunedPredictions);
  assert.equal(retunedReport.rankingPolicy.version, '2', 'a frozen corpus can be reused while ranking policy is tuned');
  assert.throws(() => evaluateValidationCorpus(retuned, corpus, manifest, predictions), /different pack or ranking policy/);

  const changed = structuredClone(corpus);
  changed.cases[0].input = 'changedcase';
  assert.throws(() => evaluateValidationCorpus(pack, changed, manifest, predictions), /frozen manifest hash/);

  const overlapping = structuredClone(corpus);
  overlapping.cases[0].input = 'xtrain';
  assert.equal(auditValidationOverlap(pack, overlapping).passed, false);
  assert.throws(() => freezeValidationManifest(pack, overlapping), /training overlap audit/);
});

test('offline validation prediction generation uses the local engine and stamps the pack policy', () => {
  const pack = buildPack();
  const corpus = makeCalibration();
  const predictions = predictCorpus(pack, corpus);
  assert.equal(predictions.corpusId, corpus.id);
  assert.deepEqual(predictions.pack, predictionPackMetadata(pack));
  assert.equal(predictions.rows.length, corpus.cases.length);
  assert.ok(predictions.rows.every((row) => row.automatic.kind === 'latin'));
});

test('L13 readiness requires reviewed volume, independent reviewers and orthographic coverage', () => {
  const hindi = reportL13PackReadiness(buildL13ReadyPack('hi'), { minimumCommonForms: 1 });
  const marathi = reportL13PackReadiness(buildL13ReadyPack('mr'), { minimumCommonForms: 1 });
  assert.equal(hindi.ready, true);
  assert.equal(hindi.coverage.nuktaForms.actual, 1);
  assert.equal(hindi.coverage.nasalizationForms.actual, 1);
  assert.ok(hindi.coverage.conjunctForms.actual >= 1);
  assert.equal(marathi.ready, true);
  assert.equal(marathi.coverage.marathiLlaForms.actual, 1);

  const incomplete = reportL13PackReadiness(buildPack());
  assert.equal(incomplete.ready, false);
  assert.match(incomplete.failures.join(' '), /minimumReviewedCommonForms/);
  assert.match(incomplete.failures.join(' '), /proficientReviewers/);
  assert.match(incomplete.failures.join(' '), /vowel-length/);
});

test('L17 readiness requires Tamil variant coverage, lexical ambiguity and reviewed orthography fixtures', () => {
  const { pack, reviewers, review } = buildL17ReadyPack();
  const l13Readiness = {
    schemaVersion: 1,
    ready: true,
    packs: { hi: { ready: true }, mr: { ready: true } },
    separatePackIdentities: { passed: true },
    separateRankingPolicies: { passed: true },
  };
  const report = reportL17PackReadiness(pack, buildTamilFixtures(reviewers, review), l13Readiness, { minimumCommonForms: 1 });
  assert.equal(report.ready, true);
  assert.equal(report.coverage.geminationAliases.actual, 1);
  assert.equal(report.coverage.vowelLengthAliases.actual, 1);
  assert.equal(report.coverage.lexicalConsonantAmbiguity.actual, 1);
  assert.deepEqual(report.coverage.reviewedOrthographyFixtures, {
    id: 'ta-synthetic-orthography-fixtures',
    unicodeSpelling: 1,
    punctuation: 1,
    requiredEach: 1,
    passed: true,
  });

  const missingPunctuation = buildTamilFixtures(reviewers, review);
  missingPunctuation.fixtures = missingPunctuation.fixtures.filter((item) => item.kind !== 'punctuation');
  assert.throws(() => reportL17PackReadiness(pack, missingPunctuation, l13Readiness, { minimumCommonForms: 1 }), /punctuation fixture/);

  const latinInExpected = buildTamilFixtures(reviewers, review);
  latinInExpected.fixtures[1].expected = 'helloவணக்கம்,';
  assert.throws(() => reportL17PackReadiness(pack, latinInExpected, l13Readiness, { minimumCommonForms: 1 }), /non-Tamil text/);

  const unresolvedConsonants = structuredClone(pack);
  unresolvedConsonants.entries[0].aliases[0].variantType = 'gemination';
  unresolvedConsonants.entries[1].aliases[0].variantType = 'gemination';
  const blocked = reportL17PackReadiness(unresolvedConsonants, buildTamilFixtures(reviewers, review), l13Readiness, { minimumCommonForms: 1 });
  assert.equal(blocked.ready, false);
  assert.match(blocked.failures.join(' '), /lexicalConsonantAmbiguity/);

  const l13Blocked = reportL17PackReadiness(pack, buildTamilFixtures(reviewers, review), { schemaVersion: 1, ready: false }, { minimumCommonForms: 1 });
  assert.equal(l13Blocked.ready, false);
  assert.match(l13Blocked.failures.join(' '), /L13 Hindi\/Marathi readiness prerequisite/);
});

test('L18 readiness requires Bengali vowel variants, conjuncts and reviewed spelling, punctuation and name fixtures', () => {
  const { pack, reviewers, review } = buildL18ReadyPack();
  const l13Readiness = {
    schemaVersion: 1,
    ready: true,
    packs: { hi: { ready: true }, mr: { ready: true } },
    separatePackIdentities: { passed: true },
    separateRankingPolicies: { passed: true },
  };
  const fixtures = buildBengaliFixtures(reviewers, review);
  const report = reportL18PackReadiness(pack, fixtures, l13Readiness, { minimumCommonForms: 1 });
  assert.equal(report.ready, true, report.failures.join('; '));
  assert.equal(report.coverage.vowelSpellingAliases.actual, 1);
  assert.equal(report.coverage.conjunctAliases.actual, 1);
  assert.equal(report.coverage.bengaliConjunctForms.actual, 1);
  assert.deepEqual(report.coverage.reviewedOrthographyFixtures, {
    id: 'bn-synthetic-orthography-fixtures',
    unicodeSpelling: 1,
    punctuation: 1,
    literalName: 1,
    requiredEach: 1,
    passed: true,
  });

  const changedName = buildBengaliFixtures(reviewers, review);
  changedName.fixtures[2].expected = 'রবীন্দ্রনাথ ঠাকুর';
  assert.throws(() => reportL18PackReadiness(pack, changedName, l13Readiness, { minimumCommonForms: 1 }), /preserve the Roman name exactly/);

  const punctuationWithoutDanda = buildBengaliFixtures(reviewers, review);
  punctuationWithoutDanda.fixtures[1].input = 'nomoshkar,';
  punctuationWithoutDanda.fixtures[1].expected = 'নমস্কার,';
  assert.throws(() => reportL18PackReadiness(pack, punctuationWithoutDanda, l13Readiness, { minimumCommonForms: 1 }), /Bengali danda punctuation/);

  const missingVowelVariant = structuredClone(pack);
  missingVowelVariant.entries[0].aliases[1].variantType = 'other';
  const blocked = reportL18PackReadiness(missingVowelVariant, fixtures, l13Readiness, { minimumCommonForms: 1 });
  assert.equal(blocked.ready, false);
  assert.match(blocked.failures.join(' '), /vowelSpellingAliases/);

  const l13Blocked = reportL18PackReadiness(pack, fixtures, { schemaVersion: 1, ready: false }, { minimumCommonForms: 1 });
  assert.equal(l13Blocked.ready, false);
  assert.match(l13Blocked.failures.join(' '), /L13 Hindi\/Marathi readiness prerequisite/);
});

test('batch evaluation assembles all four language reports without merging denominators', () => {
  const languages = ['hi', 'mr', 'ta', 'bn'];
  const reports = languages.map((language) => ({
    language,
    corpusId: `${language}-holdout`,
    corpusSha256: 'b'.repeat(64),
    rankingPolicy: { id: `${language}-rank`, version: '1' },
    denominatorDefinitions: { top1: 'native target cases only' },
    slices: { common: { top1: { hits: 1, denominator: 2, rate: 0.5 } } },
  }));
  const combined = combineEvaluationReports(reports);
  assert.deepEqual(Object.keys(combined.languages), ['bn', 'hi', 'mr', 'ta']);
  assert.deepEqual(combined.languages.mr.slices.common.top1, { hits: 1, denominator: 2, rate: 0.5 });
  assert.throws(() => combineEvaluationReports(reports.slice(0, 3)), /missing evaluation report for/);
});
