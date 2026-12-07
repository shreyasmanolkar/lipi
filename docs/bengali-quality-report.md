# Bengali pack quality report

**Status:** Not measured; L18 remains open.

## Evidence status

The repository has an audited Dakshina Bengali candidate pool, but no imported Bengali pack source, reviewed orthography fixtures, or frozen calibration corpus. Bengali reviewers remain unassigned in the [L05 corpus plan](corpus-plan.md#review-ownership-and-pilot), and L13 is still open. Therefore no pack readiness result or Bengali prediction score is claimed. Synthetic fixtures in unit tests verify the gate only and are not language-quality evidence.

The [archive audit](dakshina-audit.md#candidate-training-coverage) estimates 23,899 training forms remain after exact development/test split exclusions. This is mechanical candidate volume; it does not mean those forms are common, reviewed, rights-cleared or suitable for release.

## Validation targets

Generate scores from a frozen, reviewed Bengali calibration corpus with no overlap against the training pack. The evaluator reports hit counts, denominators and rates.

| Metric | Target | Actual | Status |
| --- | ---: | --- | --- |
| Common top-1 | ≥90% | Not measured | Waiting for reviewed pack and calibration corpus |
| Common top-5 | ≥98% | Not measured | Waiting for reviewed pack and calibration corpus |
| Variant top-5 | ≥90% | Not measured | Waiting for reviewed vowel/conjunct cases |
| Correction, fallback and literal preservation | Report with denominators | Not measured | Waiting for reviewed calibration cases |
| Mixed prose/code integrity | Report with span denominators | Not measured | Waiting for reviewed mixed-context cases |

## How to produce the report

After L13 is complete, review Bengali training candidates against the original Dakshina rows. Keep at least 5,000 approved common forms with source version, member path, line numbers, attribution and license lineage. Two proficient Bengali reviewers must approve pack entries, alternate Roman vowel spellings, conjunct aliases, Unicode spelling fixtures, Bengali punctuation fixtures and exact literal-name preservation fixtures.

Prepare `bn/pack-source.json`, `bn/orthography-fixtures.json`, and a disjoint reviewed `bn/validation.json`. Use the validation corpus to tune ranking only; reserve the final holdout for L26.

```sh
node scripts/packs/compile.mjs --input bn/pack-source.json --out /tmp/lipi-bn-pack
node scripts/packs/check-l18-pack.mjs \
  --pack bn/pack-source.json \
  --fixtures bn/orthography-fixtures.json \
  --l13-readiness l13-readiness.json \
  --out bn/l18-readiness.json
node scripts/packs/freeze-validation.mjs \
  --pack bn/pack-source.json \
  --corpus bn/validation.json \
  --out bn/validation.manifest.json \
  --overlap-out bn/validation.overlap.json
node --experimental-strip-types scripts/packs/predict-validation.mjs \
  --pack bn/pack-source.json \
  --corpus bn/validation.json \
  --out bn/validation.predictions.json
node scripts/packs/evaluate-validation.mjs \
  --pack bn/pack-source.json \
  --corpus bn/validation.json \
  --manifest bn/validation.manifest.json \
  --predictions bn/validation.predictions.json \
  --out bn/validation.report.json
```

Record pack and ranking-policy hashes, corpus ID/hash, hit counts, denominators, rates and failed targets here. Validation tuning must retain `finalHoldoutSignOff: false`. L26 independently scores the frozen final holdout and records native approval.
