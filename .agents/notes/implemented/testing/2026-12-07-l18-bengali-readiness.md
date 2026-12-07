# L18 · Bengali pack readiness tooling

**Status** · implemented tooling; Bengali pack data and validation remain pending

## Problem

The shared compiler supports Bengali script, but the language-specific readiness evidence needed for L18 was not encoded. L18 also depends on L13, whose reviewed Hindi and Marathi packs remain open.

## Decision

Added `reportL18PackReadiness` and `check-l18-pack.mjs`. The gate compiles the Bengali pack source, requires a passed L13 readiness report, and checks the reviewed common-word minimum, two proficient Bengali reviewers, natural Roman variation, vowel-spelling and conjunct alias classes, and actual Bengali-script virama conjuncts.

Bengali orthography fixtures now require two proficient approvals and provenance for each Unicode spelling, Bengali danda punctuation and literal-name preservation case. The compiler reports language-specific conjunct counts and recognizes the `vowel-spelling` alias class. The pack compiler guide documents the inputs and commands; the Bengali quality report records the targets and current evidence gap.

## Alternatives considered

- Reuse the Tamil readiness gate: rejected because it does not check Bengali vowel-spelling aliases, Bengali virama forms, danda punctuation or literal-name preservation.
- Mark synthetic fixtures as pack evidence: rejected because they only exercise the gate and cannot establish Bengali quality.
- Claim validation scores without a reviewed corpus: rejected because no calibrated Bengali cases or reviewed pack are present.

## Consequences and risks

The gate is ready to evaluate supplied Bengali artifacts, but no production pack, reviewed fixtures, validation score or L26 sign-off exists. L18 remains open until L13, source-row clearance, Bengali reviewer ownership, fixture review and calibration scoring are complete.

## Verification

- `node --experimental-strip-types tests/unit/pack-tools.test.mjs` — passed, 14 tests. L18 coverage uses synthetic Bengali values to verify readiness and rejection cases only.
- `node --check scripts/packs/lib.mjs` and `node --check scripts/packs/check-l18-pack.mjs` — passed.
- `git diff --check` — passed after the final documentation updates.
- New documentation links and anchors were checked manually; their target files and headings exist. `python3 scripts/verify_docs.py` was unavailable because that script is not present in this checkout.
- No Bengali corpus has been compiled or scored.
