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
| `rankingPolicy` | Policy ID/version, score scale, candidate-source precedence, deterministic tie order, alias normalization, and auto-commit target precision plus optional calibrated threshold/set ID. |
| `entries` | NFC native word, equivalence group, reviewed commonness, dated review evidence, source row references, and reviewed aliases. Alias keys use ASCII lowercase only. |
| `rules` | Reviewed `roman-map` or `orthographic-map` records with literal `from`/`to`, priority, source row references and review evidence. No executable regular expressions are accepted. |
| `notices` | Additional pack-level redistribution notices. |

Each source reference is `{ "sourceId": "…", "rowId": "…" }`. Entries record `commonness` as `common` or `other`. Each alias has its original reviewed `text`, ASCII-lowercase `normalizedKey`, reviewer-confirmed `naturalness` (`natural` or `acceptable`), optional source `attestationCount`, ambiguity label/group, source references, and a `review` record. Review decisions include reviewer ID, decision and UTC timestamp. A disagreement also needs an approving adjudication naming exactly two proficient reviewers, a UTC timestamp and rationale. A disputed/rejected item without that adjudication is rejected by the compiler. Native targets must already be NFC and contain letters from the pack's language script (Devanagari for Hindi/Marathi, Tamil for Tamil, Bengali for Bengali), with only script characters, marks or reviewed joiners. Aliases are 1–64 ASCII letters, matching the current typed-token contract. Attestation counts are retained as source evidence and must not be interpreted as real-world usage frequency.

The ranking policy must name its version and order. `autoCommit.targetPrecision` is a reviewed policy goal, not a compiler default. Until calibration is reviewed, `threshold` and `calibrationSetId` are both `null`. Calibration tooling proposes a threshold; it does not silently change a pack policy.

The compiler canonicalizes ordering, emits minified UTF-8 `pack.json`, a SHA-256 manifest with counts and per-source notices, and `NOTICE.txt`. It omits build timestamps. Recompiling the same cleared input yields identical bytes. It rejects duplicate IDs/keys, dangling provenance, invalid Unicode, unresolved ambiguity, unreviewed rules, malformed scores, and unknown fields.

```sh
node scripts/packs/compile.mjs --input pack-source.json --out /tmp/lipi-pack
```

The output directory contains only generated pack artifacts; do not place source archives or private review ledgers in the repository. Provenance references preserve source-row lineage in the emitted pack while the manifest carries licensing and attribution notices.

## Evaluation corpus schema v1

Each language and split is a separate JSON document (`split`: `train`, `calibration`, or `holdout`) with its own sources, proficient reviewers and scored cases. A case includes:

- stable `id`, `slice` (`common`, `variant`, `mixed`, or `literal`), Roman `input`, optional equivalence `groupId`, and one or more source-row references;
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

## Prediction input and score denominators

Predictions use `{ "schemaVersion": 1, "corpusId": "…", "rows": [...] }`. Each case ID appears once. `candidates` are NFC native strings with confidence scores in `[0,1]`, at most five, sorted by score descending and then candidate text in Unicode code-point order. Evaluation rows also contain `automatic: { "kind": "native" | "latin", "text": "…" }`. Latin output must preserve the original input exactly to count as fallback.

The report is grouped by language and each corpus slice. It gives hit counts, denominators and rates:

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

## Current evidence and gate

L05 remains open: named reviewers, reviewed/redistribution-cleared records and final frozen evaluation cases are not present. Consequently the repository has no pack assets, no language accuracy score, no threshold approval, and no adjudicated output evidence. The compiler rejects placeholder or pending records. The unit suite exercises only explicitly synthetic in-memory data to verify schema rejection, determinism, audit, calibration and denominator behavior.
