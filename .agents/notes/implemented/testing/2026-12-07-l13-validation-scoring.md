# L13 · Frozen validation scoring

**Status** · implemented tooling; Hindi and Marathi data packs remain pending

## Problem

L13 requires ranking-policy tuning and recorded common/variant scores before L26's independent holdout sign-off. L11's evaluator scored only the exact-size final holdout; its calibration command proposed an auto-commit threshold but did not report ranking accuracy on the validation corpus.

## Decision

Added a separate validation freeze and scoring path in `scripts/packs/`.

- `freeze-validation.mjs` accepts reviewed calibration cases, requires common and variant native targets, records the canonical corpus hash, and writes an overlap report. Shared training aliases, native targets or equivalence groups block freeze.
- `predict-validation.mjs` runs the local engine for each case and stamps the output with the pack/ranking-policy hash. Mixed code spans preserve their exact Latin text.
- `evaluate-validation.mjs` verifies the corpus hash and rechecks overlap against the current pack, then reports top-1/top-5, correction, Latin fallback, literal preservation and false conversion with denominators. Prediction files carry a pack and ranking-policy hash, which the evaluator checks before scoring. It compares common top-1/top-5 and variant top-5 with the PRD targets, while explicitly setting `finalHoldoutSignOff` to false.
- A frozen validation corpus can be reused while ranking policies are tuned. If the training vocabulary changes, the evaluator rechecks overlap before producing any score.
- Pack manifests now count reviewed natural aliases, entries with multiple natural Roman variants, consonant-distinction/vowel-length/nasalization/conjunct/nukta alias labels, Devanagari nasalization-mark/conjunct/nukta forms and Marathi `ळ` forms.
- `check-l13-packs.mjs` enforces the L13 acceptance minimums for both packs: 5,000 reviewed common entries, two proficient reviewers, natural Roman variants, the named variant classes, nasalization/conjunct/nukta forms, Marathi `ळ`, and separate pack and ranking-policy IDs.
- The readiness report also requires the reviewed PRD starter example for each pack: Hindi `namaste` → `नमस्ते` and Marathi `namaskar` → `नमस्कार`.
- The maintainer approved Dakshina-derived pack assets under CC BY-SA 4.0, separately from MIT plugin code. The official dataset README identifies CC BY-SA 4.0 and notes third-party data is supplied as-is; source-row lineage still needs review. No dataset rows have been imported, and reviewer identities/evidence have not been supplied.

The [pack compiler guide](../../../../docs/pack-compiler.md#freeze-and-score-a-ranking-validation-set) documents the commands and the holdout boundary. The [L13 checklist](../../../../docs/implementation-list.md) remains open until Hindi and Marathi pack inputs and reviewer evidence are compiled and scored.

## Alternatives considered

- Reusing the holdout evaluator would consume L26's final independent sign-off set during tuning.
- Using only `calibrate.mjs` would tune threshold precision without measuring candidate ordering on common and variant targets.
- Binding the validation corpus manifest to one ranking version would require re-freezing identical fixtures after every tuning change, so the evaluator binds scores to the current pack while retaining one corpus hash.

## Consequences and risks

Validation reports are for ranking iteration and do not establish release quality. The evaluator checks that the current pack remains disjoint from the validation corpus, but bulk data review, reviewer attribution, starter-example judgments and validation corpus decisions remain human/source inputs. L26 must still score the independently frozen final holdout.

## Verification

- `pnpm run test:unit` — passed, including synthetic local prediction, freeze, overlap rejection, ranking score, target assessment, corpus-hash mutation, policy-version reuse and L13 readiness checks.
- `pnpm run typecheck` — passed.
- `node --check` for the readiness, freeze, prediction and evaluation CLIs and shared pack modules — passed.
- `git diff --check` — passed.
- No real language corpus was frozen or scored; no pack accuracy claim is made.
