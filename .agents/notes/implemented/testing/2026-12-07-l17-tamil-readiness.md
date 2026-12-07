# L17 · Tamil pack readiness tooling

**Status** · implemented tooling; Tamil pack data and validation remain pending

## Problem

The pack compiler already handled Tamil script and the general validation schema, but there was no L17 gate for Tamil-specific variant coverage, lexical Roman ambiguity, or reviewed Unicode and punctuation fixtures. L17 also depends on L13, whose reviewed Hindi and Marathi packs and evidence remain open.

## Decision

Added `reportL17PackReadiness` and `check-l17-pack.mjs`. The gate requires a passed L13 readiness report, compiles the supplied Tamil source through the shared compiler, then checks 5,000 reviewed common forms, two proficient reviewers, natural Roman variation, gemination/vowel-length/consonant-distinction aliases, a shared-key ambiguous alias across multiple Tamil targets, and reviewed orthography fixtures.

The fixture artifact requires provenance and two proficient Tamil approvals per case. Unicode spelling fixtures require canonical Tamil spelling; punctuation fixtures require a Roman input and Tamil output with the punctuation sequence preserved. The manifest now counts gemination and aspiration aliases alongside existing named variant classes.

Added the invocation and review contract to the [pack compiler guide](../../../../docs/pack-compiler.md#tamil-pack-and-reviewed-orthography-fixtures), and a [Tamil quality report](../../../../docs/tamil-quality-report.md) that records targets and current evidence status. The report deliberately leaves every actual score as not measured.

## Alternatives considered

- Reuse only `reportL13PackReadiness`: rejected because its required Devanagari-specific checks do not express Tamil gemination, consonant ambiguity, or Tamil orthography fixture coverage.
- Treat synthetic fixtures as readiness evidence: rejected because the corpus contract forbids synthetic language-quality claims.
- Mark L17 complete without real rows and reviewers: rejected because L13 is still open and the pack/license/review gates have not passed.

## Consequences and risks

The gate is ready to evaluate supplied artifacts, but no production Tamil pack, fixture set, validation score, or L26 sign-off exists yet. L17 stays open until the L13 prerequisite is met, source-row lineage is cleared, reviewers approve the pack and fixtures, and a frozen calibration corpus is scored.

## Verification

- `pnpm run test:unit` — passed; the L17 checks use explicitly synthetic test records only.
- `pnpm run typecheck` — passed.
- `node --check scripts/packs/lib.mjs` and `node --check scripts/packs/check-l17-pack.mjs` — passed.
- `git diff --check` — passed.
- No real Tamil corpus was compiled or scored. The user indicated they will provide the source/review artifacts and reviewers; none are present in this worktree yet.
