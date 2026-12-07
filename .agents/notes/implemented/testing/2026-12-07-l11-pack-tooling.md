# L11 · Pack compiler and evaluation tooling

**Status** · implemented tooling; language corpus and reviewer evidence remain open

## Problem

L11 needs reproducible pack compilation and held-out evaluation under PRD §§4.3 and 6.4. L05 has not assigned language reviewers or cleared rows for redistribution, so real packs and frozen language evidence cannot yet be produced.

## Decision

Added the versioned pack and corpus contracts in [the pack compiler guide](../../../../docs/pack-compiler.md) and implementation in `scripts/packs/`.

- Pack compilation validates immutable source/licensing records, source-row references, language-script NFC forms, commonness and alias naturalness decisions, reviewer timestamps, adjudication, ambiguity groups, literal reviewed rules, and versioned ranking policy. It emits deterministic minified assets, a digest/count/notice manifest, and `NOTICE.txt`.
- Corpus freezing requires 1,000 common tokens, 300 variants, 100 literal cases covering names/English/unknowns, and 100 mixed lines with convertible prose and protected code spans. It compares training, calibration and holdout aliases, native forms and equivalence groups. The overlap report contains row IDs but not token text.
- Calibration proposes the most covered confidence threshold meeting the policy target, counting expected Latin cases when measuring precision. It never edits the ranking policy.
- Evaluation validates the frozen corpus digest and reports top-1, top-5, correction, Latin fallback, literal preservation and false conversion with explicit denominators. The four-language runner keeps language and slice rates separate.
- Unit tests use synthetic in-memory records only. No source archive, private review ledger, pack data or purported language-quality result was added.

L11 remains open until L05 supplies cleared corpus records, named proficient reviewers, completed adjudications and frozen per-language sets. The tooling validates that evidence but does not replace it.

## Alternatives considered

Generating placeholder packs or evaluation sets would make the tooling look complete while fabricating review and accuracy evidence. Kept data generation behind explicit licensed, reviewed inputs and made the holdout freeze fail closed instead.

## Consequences and risks

The compiler/evaluator is independent of the future local candidate engine; engine output is supplied through a stable prediction JSON format. Threshold reports are proposals that require human approval in a new ranking-policy version. L05 reviewer assignment, redistribution clearance and real holdout freeze remain release gates.

## Verification

- `node --experimental-strip-types tests/unit/pack-tools.test.mjs` — passed (7 checks).
- `pnpm run typecheck` — passed.
- `pnpm run test:unit` — passed.
- `pnpm run test:cm6` — passed.
- `pnpm run build` — passed; production bundle audit passed.
- `node --check` for all pack compiler/evaluation modules — passed.
- `git diff --check` — passed.

No licensed pack was compiled and no real evaluation report could be scored because the L05 data and reviewer gates are still open.
