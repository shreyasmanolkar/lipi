# L12 · Bounded local candidates and confidence

**Status** · implemented; real pack priors and calibration remain gated by L05/L11 data review

## Problem

FR-06/07 and PRD §4.3 require deterministic local candidate generation, bounded work, and confidence-based abstention outside the Obsidian editor. L11 had compiler and evaluation tooling, but its ranking policy did not yet carry numeric, reviewer-approved scoring priors. No cleared language corpus or validation threshold exists in this worktree.

## Decision

Implemented the engine in [local-engine.ts](../../../../engine/local-engine.ts) and pack validation/indexing in [registry.ts](../../../../engine/registry.ts). The engine preserves the raw token for its separate literal fallback, uses each pack's declared ASCII lowercase normalization for lookup, returns deduplicated NFC native candidates, and sorts by policy score then candidate text.

Exact aliases, bounded Levenshtein trie search and reviewed Roman/orthographic rules run within limits of five native candidates, 64 token code points, edit distance two through 16 letters and one above, a beam width of 32, and 512 request expansions. Candidate scores combine source priors with reviewed commonness/naturalness bonuses and fuzzy distance penalties. Source priors must retain enough separation for bonuses not to overturn the declared precedence. Attestation counts are not used as frequency.

The pack compiler now requires reviewer approval for numeric priors. A non-null auto-commit threshold must carry a calibration-set ID and reviewer approval; an uncalibrated policy must keep both null. The engine never invents thresholds. The compiler guide documents this contract and the engine API.

## Alternatives considered

Ranking only by candidate-source order would not provide scores for L11's threshold calibration. Hard-coded default thresholds would imply language quality evidence that does not exist. Both were excluded; policy scores and calibration approval travel with each versioned pack.

## Consequences and risks

Candidate generation and confidence can be tested without Obsidian. Real source priors and auto-commit thresholds cannot be released until L05 supplies reviewed corpus data and calibration sets. Synthetic fixture values demonstrate schema and algorithm behavior only; they are not language-quality evidence. The engine is not yet connected to editor commits, which are handled in L15 after pack work.

## Verification

- `pnpm run typecheck` — passed.
- `pnpm run test:unit` — passed, including local-engine and pack-policy tests.
- `git diff --check` — passed.
