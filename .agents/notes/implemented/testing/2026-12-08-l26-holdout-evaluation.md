# L26 · Independent holdout evaluation tooling

**Status** · tooling implemented; independent language sign-off pending reviewed artifacts and native approval

## Problem

L26 needs frozen, disjoint holdouts scored offline against the exact packs staged for release. Reports must retain per-word accuracy, confidence abstentions, correction and fallback behavior, mixed Markdown integrity, unknown/literal preservation, source provenance, and class-specific failures for native review. The checkout has none of the reviewed pack, calibration, holdout, or reviewer artifacts needed to make quality claims.

## Decision

Added a dedicated `predict-holdout.mjs` command that accepts only a frozen holdout and uses the same local engine and compiled pack representation as validation prediction. Added the confidence policy to prediction and freeze metadata so the evaluation binds its threshold and calibration set to the pack hash.

Holdout reports now include dataset sources and licenses, reviewer IDs, corpus and pack identity, target assessment, separate slice denominators, literal subtype results, mixed protected-code span/line preservation, confidence score summaries and bands, abstention reasons, and top-1/top-5/correction failure IDs grouped by reviewed spelling class. The multi-language report retains independent denominators and does not claim approval. The release bundle audit reports each bundled pack's language, ID, version, and asset SHA-256 so the evaluated pack can be matched to the build.

The [L26 quality report](../../../../docs/language-quality-report.md) records the current status as not measured. L26 remains open until all four installed pack hashes match, each independent holdout passes the stated thresholds, native reviewers complete class-based failure review, and approval is recorded.

## Alternatives considered

- Reuse validation prediction unchanged: rejected because it refuses holdout corpora and does not report source provenance, confidence abstentions, literal subtypes, or class-specific failures.
- Mark automated target results as final sign-off: rejected because the task also requires native failure review and recorded approval.
- Use synthetic fixtures to fill the report: rejected because they can verify tooling but cannot establish language quality.

## Consequences and risks

Holdout inputs and predictions remain custodian-held evaluation artifacts and must not be used for tuning. Class failure IDs help reviewers find examples without copying raw inputs into summaries. The offline span report does not replace installed Obsidian host/device verification under AT-07 and AT-15.

## Verification

- `node --check scripts/packs/lib.mjs` — passed.
- `node --check scripts/packs/prediction-lib.mjs` — passed.
- `node --check scripts/packs/predict-holdout.mjs` — passed.
- `node --check esbuild.config.mjs` — passed.
- `git diff --check` — passed.
- No L26 holdout run was possible: no `languages/` release assets, reviewed calibration/holdout artifacts, or native reviewer assignments are present. No language-quality result is claimed.
