# Pack compiler and evaluation data contract

This document defines the L11 tooling for PRD §§4.3 and 6.4. It describes infrastructure only: there are no cleared language packs or frozen release evaluation sets in the repository. Use the schema with licensed, reviewed inputs after the L05 source and reviewer gates are closed. Test-only examples must remain synthetic and must never be scored as language-quality evidence.

## Pack source schema v1

A pack source is UTF-8 JSON with these top-level fields:

| Field | Contract |
| --- | --- |
| `schemaVersion` | Integer `1`. Unknown fields and versions are rejected. |
| `id`, `language`, `packVersion` | Stable pack identity; language is `hi`, `mr`, `ta`, or `bn`. Hindi and Marathi are separate packs. |
| `sources` | Non-empty provenance records with immutable source ID/version/SHA-256, URI, license ID/link, attribution, redistribution terms, derivative terms and notice. |
| `reviewers` | Reviewer IDs with `proficient` language qualifications. Names remain in the private review ledger; the pack references stable IDs. |
| `rankingPolicy` | Policy ID/version, score scale, candidate-source precedence, deterministic tie order, alias normalization, reviewer-approved source/commonness/naturalness/edit-distance priors, and auto-commit target precision plus an optionally calibrated and reviewed threshold/set ID. |
| `entries` | NFC native word, equivalence group, reviewed commonness, dated review evidence, source row references, and reviewed aliases. Alias keys use ASCII lowercase only; reviewed aliases may contain apostrophes or hyphens only between ASCII letter groups. |
| `rules` | Reviewed `roman-map` or `orthographic-map` records with literal `from`/`to`, priority, source row references and review evidence. No executable regular expressions are accepted. |
| `notices` | Additional pack-level redistribution notices. |

Each source reference is `{ "sourceId": "…", "rowId": "…" }`. Entries record `commonness` as `common` or `other`. Each alias has its original reviewed `text`, ASCII-lowercase `normalizedKey`, reviewer-confirmed `naturalness` (`natural` or `acceptable`), optional source `attestationCount`, ambiguity label/group, source references, and a `review` record. Review decisions include reviewer ID, decision and UTC timestamp. A disagreement also needs an approving adjudication naming exactly two proficient reviewers, a UTC timestamp and rationale. A disputed/rejected item without that adjudication is rejected by the compiler. Native targets must already be NFC and contain letters from the pack's language script (Devanagari for Hindi/Marathi, Tamil for Tamil, Bengali for Bengali), with only script characters, marks or reviewed joiners. Roman-map sources are 1–64 ASCII letters and map to reviewed native fragments; fragments may be dependent vowel signs or other marks, while completed candidates must contain a language-script letter. Orthographic-map inputs and outputs are reviewed native fragments. Rule fragments are capped at 64 code points. Aliases use one or more ASCII-letter groups separated by a single internal apostrophe or hyphen when the entire spelling has been reviewed as a phonetic form. Such separators are consumed only while the active token remains a prefix of that exact reviewed alias; otherwise apostrophe and hyphen are ordinary boundaries. Attestation counts are retained as source evidence and must not be interpreted as real-world usage frequency.

The ranking policy must name its version, source order, and numeric priors. Candidate precedence must include exact aliases and follow the order override, exact alias, fuzzy alias, then rules; a pack may omit unsupported sources. Source priors are in `[0,1]` and must leave enough separation for commonness/naturalness bonuses and the maximum fuzzy edit penalty to preserve candidate-source precedence across score bounds. Commonness and naturalness bonuses and the fuzzy edit-distance penalty are explicit `[0,1]` policy values. A proficient reviewer decision is required for those priors. The runtime uses reviewed `commonness` and alias `naturalness` labels; attestation counts are never treated as frequency. `autoCommit.targetPrecision` is a reviewed policy goal, not a compiler default. Until calibration is reviewed, `threshold`, `calibrationSetId`, and `autoCommit.approval` are all `null`. Calibration tooling proposes a threshold; a proficient reviewer must approve the threshold and calibration set in the pack policy before release.

`priors.source` has exactly four keys: `override`, `exact-alias`, `fuzzy-alias`, and `rules`. `priors.review` and a calibrated `autoCommit.approval` use the same reviewer-decision shape as entry reviews. A calibrated threshold requires a non-null `calibrationSetId` and approval; an uncalibrated policy requires all three calibration fields to be `null`.

The compiler canonicalizes ordering, emits minified UTF-8 `pack.json`, a SHA-256 manifest with counts and per-source notices, and `NOTICE.txt`. It omits build timestamps. Recompiling the same cleared input yields identical bytes. It rejects duplicate IDs/keys, dangling provenance, invalid Unicode, unresolved ambiguity, unreviewed rules, malformed scores, and unknown fields.

## Release packaging

Stage each cleared compiled release pack and its generated notice at `languages/<language>/pack.json` and `languages/<language>/NOTICE.txt` (`hi`, `mr`, `ta`, `bn`). The standard build embeds both into `main.js`; Obsidian installations need no sidecar pack files and the runtime makes no fetches. The build audit reports bundled language IDs and input asset bytes, rejects a pack whose declared language does not match its directory, requires the corresponding notice, and enforces the PRD's 8 MiB unpacked `main.js` target. Keep generated readiness reports, source archives and private review ledgers out of the installation bundle.

The runtime validates a pack when its language becomes active, then builds its lookup structures in scheduled chunks. Bundled candidates remain unavailable during preparation; matching local user overrides and rules can still operate. Leaving a language, destroying its last owning view or unloading the plugin invalidates unfinished work; a failed pack remains disabled until a user retries it in settings. The settings view shows preparation and failure state, exposes retry, and displays embedded attribution notices.

This repository currently contains no cleared release pack artifacts. The bundle path and runtime lifecycle are implemented, but the build will report bundled candidates as unavailable for each language until its data review gate is complete.

```sh
node scripts/packs/compile.mjs --input pack-source.json --out /tmp/lipi-pack
```

The output directory contains only generated pack artifacts; do not place source archives or private review ledgers in the repository. Provenance references preserve source-row lineage in the emitted pack while the manifest carries licensing and attribution notices.

Reviewed aliases may declare `variantType` as `consonant-distinction`, `vowel-length`, `vowel-spelling`, `nasalization`, `conjunct`, `nukta`, `gemination`, `aspiration`, or `other`. The compiled manifest reports natural aliases and entries with multiple natural Roman variants, counts for these named alias classes, and language-specific virama conjuncts. It also counts Devanagari nasalization marks, nukta and Marathi `ळ`.

Run the L13 pair readiness gate with the reviewed Hindi and Marathi pack-source JSONs. It compiles and checks both inputs, requiring at least 5,000 reviewed common entries, two proficient reviewers in each pack, the native-reviewed PRD starter example for each language, natural Roman variation, all named alias review classes, actual nasalization, conjunct and nukta forms, Marathi `ळ` coverage and separate pack and ranking-policy IDs.

```sh
node scripts/packs/check-l13-packs.mjs \
  --hi hi/pack-source.json \
  --mr mr/pack-source.json \
  --out l13-readiness.json
```

## Tamil pack and reviewed orthography fixtures

L17 uses the same pack source/compiler contract. Tamil entries retain their row provenance and reviewer decisions; aliases should label reviewed gemination and vowel-length variants. `consonant-distinction` aliases that share a Roman key across multiple reviewed Tamil targets must use one ambiguity group. The local engine keeps all reviewed lexical targets available for ranking, and auto-commit stays disabled until a validation set and reviewer-approved threshold are recorded.

Tamil's Unicode and punctuation examples are stored in a separate `orthography-fixtures.json` review artifact. Its schema is `{ "schemaVersion": 1, "id": "…", "language": "ta", "sources": [...], "reviewers": [...], "fixtures": [...] }`. Each fixture has an `id`, `kind` (`unicode-spelling` or `punctuation`), `input`, `expected`, source-row `provenance`, and `review`. A spelling fixture must be Tamil-script text canonically equivalent to its NFC expected form. A punctuation fixture pairs a Roman input line with its reviewed Tamil output and must preserve the full punctuation sequence. Every fixture needs approvals from two proficient Tamil reviewers; pending, synthetic, or unreviewed fixtures cannot establish readiness.

Run the Tamil readiness gate after compiling the reviewed source and fixtures. It requires at least 5,000 reviewed common entries, two proficient reviewers, natural Roman variation, at least one reviewed alias each for gemination, vowel length and consonant distinction, a shared-key lexical ambiguity example, and both fixture types.

```sh
node scripts/packs/compile.mjs --input ta/pack-source.json --out /tmp/lipi-ta-pack
node scripts/packs/check-l17-pack.mjs \
  --pack ta/pack-source.json \
  --fixtures ta/orthography-fixtures.json \
  --l13-readiness l13-readiness.json \
  --out ta/l17-readiness.json
```

Freeze and score Tamil's separate `calibration` corpus with the validation commands below. Report common top-1/top-5 and variant top-5 against ≥90%, ≥98%, and ≥90% targets respectively, with denominators and all other slices retained. The validation report must say `finalHoldoutSignOff: false`; L26 owns independent holdout sign-off. The readiness gate requires a passed L13 report with distinct Hindi/Marathi pack and ranking-policy identities. It does not establish source-row clearance, reviewer ownership, or final holdout quality.

## Bengali pack and reviewed orthography fixtures

L18 uses the shared pack-source contract. Mark reviewed alternate Roman vowel spellings with `variantType: "vowel-spelling"` and conjunct spellings with `variantType: "conjunct"`; preserve each source row and reviewer decision. The compiler's `conjunctForms` count uses the pack's own script virama, including Bengali U+09CD.

Bengali orthography fixtures are stored in `bn/orthography-fixtures.json` with the same top-level schema as Tamil fixtures: `{ "schemaVersion": 1, "id": "…", "language": "bn", "sources": [...], "reviewers": [...], "fixtures": [...] }`. Each fixture has an `id`, `kind`, `input`, `expected`, source-row `provenance`, and `review`. The required kinds are:

- `unicode-spelling`: Bengali-script text canonically equivalent to its NFC `expected` spelling;
- `punctuation`: a Roman input line and reviewed Bengali output with the exact punctuation sequence preserved, including Bengali danda (`।` or `॥`);
- `literal-name`: a Roman name whose expected output is byte-for-byte the original input, proving that names remain literal.

Each fixture requires approvals from two proficient Bengali reviewers. Synthetic or pending fixtures cannot establish readiness. The L18 readiness gate checks at least 5,000 reviewed common entries, two proficient reviewers, natural Roman variation, vowel-spelling and conjunct aliases, actual Bengali virama conjunct forms, all three reviewed fixture kinds, and a passed L13 report.

```sh
node scripts/packs/compile.mjs --input bn/pack-source.json --out /tmp/lipi-bn-pack
node scripts/packs/check-l18-pack.mjs \
  --pack bn/pack-source.json \
  --fixtures bn/orthography-fixtures.json \
  --l13-readiness l13-readiness.json \
  --out bn/l18-readiness.json
```

Freeze and score Bengali's separate reviewed `calibration` corpus using the validation commands below with `bn/pack-source.json` and `bn/validation.json`. Report common top-1/top-5 and variant top-5 against ≥90%, ≥98%, and ≥90%, respectively, with hit counts, denominators, correction/fallback/literal rates, and all other slices. A validation report must retain `finalHoldoutSignOff: false`; L26 owns the independent holdout sign-off. The readiness report does not establish source-row clearance or final quality.

## Evaluation corpus schema v1

Each language and split is a separate JSON document (`split`: `train`, `calibration`, or `holdout`) with its own sources, proficient reviewers and scored cases. A case includes:

- stable `id`, `slice` (`common`, `variant`, `mixed`, or `literal`), Roman `input` (ASCII letter groups with only internal apostrophes or hyphens), optional equivalence `groupId`, and one or more source-row references;
- optional `spellingClasses`, a non-empty list drawn from `consonant-distinction`, `vowel-length`, `vowel-spelling`, `nasalization`, `conjunct`, `nukta`, `gemination`, `aspiration`, or `other`. Cases may carry multiple classes; class-specific denominators therefore overlap and must not be summed as corpus totals;
- `expected.kind`: `native` with one or more accepted NFC targets, or `latin` for exact preservation;
- review decisions and the same two-reviewer adjudication rule for disputed expected outputs;
- `literalKind` (`name`, `english`, `unknown`) for the literal slice;
- for `mixed`, a `region` (`prose` or `code`), the complete synthetic prose/code line, UTF-16 `from`/`to` span offsets matching the input, and explicit protected code ranges. Each line must include at least one native-target prose span and one protected code span expected to remain Latin. Each scored span is one evaluation case; multiple cases may reference one line.

A holdout corpus also records `frozenAt` as a date. The freeze command requires exactly 1,000 common-token cases, 300 variant cases, 100 literal cases, and 100 distinct mixed lines. Each mixed line needs at least one reviewed prose conversion span and one protected code span expected to remain Latin. The literal set must cover names, English literals and unknowns. The harness reports its actual subtype counts rather than requiring an invented allocation among those subtypes.

Freeze only after review and the overlap audit. Training overlap compares ASCII-lowercase Roman lookup keys, NFC native targets and declared equivalence groups. It checks training/validation, training/holdout and validation/holdout; any shared key blocks freeze. The report lists counts and at most ten example IDs per overlap type. Replenish exclusions from the same slice and repeat the audit before freezing.

```sh
node scripts/packs/freeze.mjs \
  --pack /tmp/lipi-pack/pack.json \
  --calibration calibration-hi.json \
  --holdout holdout-hi.json \
  --out holdout-hi.manifest.json \
  --overlap-out holdout-hi.overlap.json
```

The manifest binds the canonical corpus SHA-256, freeze date, exact slice counts and passed overlap audit. Evaluation verifies that hash before scoring, so post-freeze edits require a new review and freeze. Keep prompts and unreleased targets with the designated holdout custodian until candidate predictions are submitted.

### Freeze and score a ranking-validation set

L13 tuning uses a reviewed `calibration` corpus, separate from L26's final holdout. Freeze it before comparing ranking-policy versions; the command records its canonical SHA-256 and checks its aliases, native targets and equivalence groups against the current training pack. Any overlap blocks the freeze. A frozen validation corpus may be reused while ranking priors are tuned, provided the current pack still passes the overlap check. The report states the PRD common and variant targets and marks `finalHoldoutSignOff: false`.

```sh
node scripts/packs/freeze-validation.mjs \
  --pack hi/pack-source.json \
  --corpus hi/validation.json \
  --out hi/validation.manifest.json \
  --overlap-out hi/validation.overlap.json
node --experimental-strip-types scripts/packs/predict-validation.mjs \
  --pack hi/pack-source.json \
  --corpus hi/validation.json \
  --out hi/validation.predictions.json
node scripts/packs/evaluate-validation.mjs \
  --pack hi/pack-source.json \
  --corpus hi/validation.json \
  --manifest hi/validation.manifest.json \
  --predictions hi/validation.predictions.json \
  --out hi/validation.report.json
```

`predict-validation.mjs` generates candidates and automatic decisions directly from the local engine; it contains no network client. Pack metadata in the prediction file is checked against the selected pack during scoring. The report includes common top-1/top-5, variant top-5, correction, fallback and literal-preservation rates with explicit denominators. Retune only against this validation report; L26 independently evaluates the final frozen holdout. Ranking-policy changes do not alter the frozen corpus hash, but any newly introduced training alias or target is checked for overlap again during scoring.

## Prediction input and score denominators

Predictions use `{ "schemaVersion": 1, "corpusId": "…", "pack": { "id": "…", "version": "…", "sha256": "…", "rankingPolicy": { "id": "…", "version": "…" }, "confidencePolicy": { "metric": "top1-score", "targetPrecision": 0.95, "threshold": 0.8, "calibrationSetId": "…" } }, "rows": [...] }`. Use `predictionPackMetadata(packSource)` from `scripts/packs/lib.mjs` to create the descriptor. Evaluators reject a score file whose pack, ranking-policy, or confidence-policy identity does not match the frozen evaluation. Each case ID appears once. `candidates` are NFC native strings with confidence scores in `[0,1]`, at most five, sorted by score descending and then candidate text in Unicode code-point order. Evaluation rows also contain `automatic: { "kind": "native" | "latin", "text": "…" }`. Latin output must preserve the original input exactly to count as fallback.

The report is grouped by language and each corpus slice. Common and variant scores are unweighted per-word accuracies: every case contributes one equally weighted word, rather than weighting by document or language. It gives hit counts, denominators and rates:

| Metric | Denominator |
| --- | --- |
| Top-1 | Cases with an adjudicated native target. A hit is an exact accepted target in rank 1. |
| Top-5 | Same cases as top-1. A hit is any accepted target in ranks 1–5. |
| Correction | Cases whose expected action is native conversion. A hit is an automatic native output matching an accepted target. |
| Latin fallback | Every scored case in that slice. A hit is an automatic Latin output exactly equal to the original Roman input. |
| Literal preservation | Cases whose expected action is Latin. A hit preserves the exact original input. |
| False conversion | Cases expected to remain Latin that receive an automatic native output. |

For mixed lines, denominators count annotated spans, not lines; the manifest separately reports the 100 distinct line count. This keeps line coverage and token-level prediction accuracy distinguishable. Rates with zero denominators are `null`, never omitted or treated as 100%.

```sh
node scripts/packs/calibrate.mjs --pack /tmp/lipi-pack/pack.json \
  --corpus calibration-hi.json --predictions calibration-hi.predictions.json \
  --out calibration-hi.report.json
node scripts/packs/evaluate.mjs --corpus holdout-hi.json \
  --manifest holdout-hi.manifest.json --predictions holdout-hi.predictions.json \
  --out holdout-hi.report.json
```

For the release table grouped by all four languages and corpus slices, use a run list whose artifact paths are relative to that list:

```json
{
  "schemaVersion": 1,
  "runs": [
    { "language": "hi", "corpusFile": "hi/holdout.json", "manifestFile": "hi/manifest.json", "predictionsFile": "hi/predictions.json" },
    { "language": "mr", "corpusFile": "mr/holdout.json", "manifestFile": "mr/manifest.json", "predictionsFile": "mr/predictions.json" },
    { "language": "ta", "corpusFile": "ta/holdout.json", "manifestFile": "ta/manifest.json", "predictionsFile": "ta/predictions.json" },
    { "language": "bn", "corpusFile": "bn/holdout.json", "manifestFile": "bn/manifest.json", "predictionsFile": "bn/predictions.json" }
  ]
}
```

```sh
node scripts/packs/evaluate-all.mjs --runs evaluation-runs.json --out report.json
```

The combined report keeps one denominator set per language and corpus slice; it does not average language rates together.

Calibration precision uses all calibration cases above a proposed threshold, including expected Latin literals in the denominator. Coverage is selected cases divided by all calibration cases. The result is a candidate threshold only; a reviewer must record the approved threshold and calibration corpus ID in a new ranking-policy version before pack release. Holdout data is for final reporting and must not tune that threshold.

## L26 · Independent final holdout evaluation

L26 consumes a separate frozen `holdout` corpus after the pack and ranking policy are frozen. Use the canonical compiled `pack.json` staged for the standard install; its version and SHA-256 are recorded with predictions and reports. Retain the release build audit's `bundledPacks` entry and confirm its language, version, and SHA-256 match the evaluated pack. Run the evaluator offline. Keep the sealed holdout and generated predictions with the custodian's evaluation artifacts, not in training or validation inputs.

```sh
node scripts/packs/freeze.mjs \
  --pack languages/hi/pack.json \
  --calibration /secure/l26/hi/calibration.json \
  --holdout /secure/l26/hi/holdout.json \
  --out /secure/l26/hi/holdout.manifest.json
pnpm run pack:predict-holdout -- \
  --pack languages/hi/pack.json \
  --corpus /secure/l26/hi/holdout.json \
  --out /secure/l26/hi/holdout.predictions.json
node scripts/packs/evaluate.mjs \
  --corpus /secure/l26/hi/holdout.json \
  --manifest /secure/l26/hi/holdout.manifest.json \
  --predictions /secure/l26/hi/holdout.predictions.json \
  --out /secure/l26/hi/holdout.report.json
```

Repeat with the exact installed pack asset and independent holdout for `mr`, `ta`, and `bn`, then combine the four reports with `evaluate-all.mjs`. The frozen manifest must have a passed training/calibration/holdout overlap audit. Reports retain dataset sources and licenses, corpus and pack hashes, reviewer IDs, slice denominators, named spelling-class breakdowns, and target assessment. `literal.byKind` separates names, English literals, and unknown spellings. Mixed results include annotated protected-code span and line counts. Each slice also includes top-candidate score summaries and score bands alongside abstention counts and reasons (no candidate, uncalibrated, below threshold, or decision mismatch).

Review top-1/top-5 and correction failures by spelling class with proficient native reviewers. The report provides failure case IDs so the custodian can locate examples without placing raw inputs in a summary. Record reviewer IDs, date, classes reviewed, decisions, and rationale in the language quality report. This review explains failures; do not tune against the holdout. Any pack change must be developed and calibrated on separate data, and a changed pack requires a newly commissioned independent holdout. Passing automated targets is necessary but does not set `finalHoldoutSignOff` to true; native reviewer approval and installed-host evidence remain separate release gates.

## Local candidate engine

The Obsidian-independent engine lives in `engine/local-engine.ts`; `engine/registry.ts` validates and snapshots compiled pack fields for the runtime. Import `createPackRegistry` and `createLocalEngine` from the engine module. `suggest()` returns native candidates only. `suggestDetailed()` exposes the same candidates plus the exact Latin fallback and bounded-work counters for focused engine tests and diagnostics. The fallback never occupies a native candidate slot.

The registry requires the L11 ranking-policy `priors` object. Candidate scores combine the pack prior for the match source with reviewed commonness/naturalness bonuses and the configured fuzzy edit-distance penalty, clamped to `[0,1]`. The order is score descending, then NFC text lexical. Auto-commit remains disabled unless the pack has a threshold and matching calibration-set ID; no threshold is invented for synthetic or uncalibrated packs.

Per request, input is limited to 64 Unicode code points, native suggestions to five, fuzzy distance to two through 16 ASCII letters and one above 16, rule beam width to 32, and total fuzzy/rule/candidate expansions to 512. Lookup normalization follows the pack's declared `ascii-lowercase` policy without changing the raw token. Candidate text is NFC-normalized, script-checked, deduplicated and sorted. `pnpm run typecheck` and `pnpm run test:unit` cover this layer without loading Obsidian.

## Current evidence and gate

L05 remains open: named reviewers, reviewed/redistribution-cleared records and final frozen evaluation cases are not present. Consequently the repository has no pack assets, no language accuracy score, no threshold approval, and no adjudicated output evidence. The compiler rejects placeholder or pending records. The unit suite exercises only explicitly synthetic in-memory data to verify schema rejection, determinism, audit, calibration and denominator behavior.
