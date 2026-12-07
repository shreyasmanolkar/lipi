# Tamil pack quality report

**Status:** Not measured; L17 remains open.

## Evidence status

No Tamil pack source, reviewed orthography fixtures, or frozen validation corpus is present in the repository. The corpus plan has no assigned Tamil reviewers, and L13 is still open. Therefore there are no valid Tamil prediction scores to report. Synthetic fixtures used by the pack-tool tests are implementation checks only and are excluded from language-quality evidence.

## Validation targets

The validation report must be generated from a frozen, reviewed Tamil calibration corpus with no overlap against the training pack. The evaluator reports each score with its hit count and denominator.

| Metric | Target | Actual | Status |
| --- | ---: | --- | --- |
| Common top-1 | ≥90% | Not measured | Waiting for reviewed validation corpus and pack |
| Common top-5 | ≥98% | Not measured | Waiting for reviewed validation corpus and pack |
| Variant top-5 | ≥90% | Not measured | Waiting for reviewed ambiguity/variant cases |
| Correction, fallback and literal preservation | Report with denominators | Not measured | Waiting for reviewed validation corpus and pack |
| Mixed prose/code integrity | Report with span denominators | Not measured | Waiting for reviewed mixed-context cases |

## How to produce the report

Start with the [audited Dakshina lexicons](dakshina-audit.md#extracted-lexicons) and the [review pilot](corpus-plan.md#automated-pilot-preparation). Give each Tamil reviewer a copy of the blind prompts before sharing the source aliases. Use the evidence worksheet to record decisions against the original TSV rows. For bulk review, apply the same rubric to training candidates and retain at least 5,000 approved common forms with reviewed aliases. Preserve the source version, member path, line numbers and license notice.

Use development rows and separately cleared reviewer-authored examples to prepare a reviewed calibration corpus. Resolve overlaps with training and reserve the test rows for the L26 holdout workflow. Record Unicode spelling and punctuation judgments in the separate fixture file.

Complete L13 and prepare `ta/pack-source.json`, `ta/orthography-fixtures.json`, and `ta/validation.json`. Then run:

```sh
node scripts/packs/compile.mjs --input ta/pack-source.json --out /tmp/lipi-ta-pack
node scripts/packs/check-l17-pack.mjs \
  --pack ta/pack-source.json \
  --fixtures ta/orthography-fixtures.json \
  --l13-readiness l13-readiness.json \
  --out ta/l17-readiness.json
node scripts/packs/freeze-validation.mjs \
  --pack ta/pack-source.json \
  --corpus ta/validation.json \
  --out ta/validation.manifest.json \
  --overlap-out ta/validation.overlap.json
node --experimental-strip-types scripts/packs/predict-validation.mjs \
  --pack ta/pack-source.json \
  --corpus ta/validation.json \
  --out ta/validation.predictions.json
node scripts/packs/evaluate-validation.mjs \
  --pack ta/pack-source.json \
  --corpus ta/validation.json \
  --manifest ta/validation.manifest.json \
  --predictions ta/validation.predictions.json \
  --out ta/validation.report.json
```

Record the report's pack and ranking-policy hashes, corpus ID/hash, hit counts, denominators, rates, and failed targets here. Validation supports tuning only and must retain `finalHoldoutSignOff: false`. L26 independently evaluates the frozen final holdout and records native approval.
