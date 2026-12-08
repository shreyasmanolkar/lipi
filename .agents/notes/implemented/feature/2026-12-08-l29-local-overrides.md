# L29 · Local overrides and validated rules

**Status** · implemented; L28 release and host/device gates remain open

## Problem

The local engine had no persistent user dictionary even though its candidate model reserved an `override` source. Users could not fix a word, add an alternate spelling, protect a literal word, or adjust phonetic mappings. PRD §§2.1, 3.6 and 4.3 call for local personalization without weakening Markdown safety, offline behavior, or transaction history.

## Decision

Add [settings schema v2](../../../../settings.ts) with the separately versioned dictionary validator in [user-dictionary.ts](../../../../engine/user-dictionary.ts). Version-one settings migrate with an empty dictionary and keep their original envelope as a recovery backup. The dictionary groups exact overrides, aliases, literal-word exclusions, and phonetic rules. Complete Latin keys are matched case-insensitively; normalized key collisions across word-entry groups and same-pattern/same-priority rule collisions are rejected.

An exact override or alias returns one deterministic `override` candidate above bundled exact aliases, fuzzy matches, and rules. Since its output is an explicit user choice, it can auto-commit. A literal word returns no native candidates and preserves the raw Latin fallback. User rules accept bounded `roman-map` and `orthographic-map` forms, require valid script fragments and unique IDs, and use distinct priorities for alternatives. Each language is limited to 500 word entries and 128 rules. Evaluation shares the local engine's 512-expansion budget and 32-state beam. Custom rule candidates require explicit selection because bundled confidence calibration does not cover the custom mappings.

The [local engine](../../../../engine/local-engine.ts) and managed runtime apply user entries while a bundled pack is absent, preparing, or failed. Input ownership accepts the local path only when the active language has user data or a ready pack. Existing Markdown classification and transaction construction still decide whether a candidate may change a document. [Settings reconfiguration](../../../../editor/phonetic-typing-view.ts) installs the new dictionary and cancels current token sessions through state effects; it does not edit document text.

The settings tab exposes a validated JSON editor with an example. The dictionary stays in Obsidian plugin data; vault sync and manual export may copy it. It is ordinary user data, not encrypted secret storage, and it is excluded from diagnostics.

## Alternatives considered

- Keeping overrides only in editor memory would lose intentional corrections across restarts and would not meet the settings/storage contract.
- Letting custom rules inherit a bundled pack's confidence threshold would apply calibration to mappings that were not in its calibration set. Custom rule candidates therefore require explicit choice.
- Blocking the entire language until its bundled pack is ready would also block a user's self-contained exact entry or rule. The managed engine keeps the user-data path available independently.

## Consequences and risks

Word overrides are exact-token matches; they do not fuzzy-match or rewrite adjacent text. Literal entries only affect their selected language and normalized complete word. Rule alternatives and orthographic mappings remain subject to existing output normalization and expansion limits. Stored entries may include personal names or other sensitive vocabulary, so users should account for their sync and backup choices.

L28's cleared pack, release, installed Obsidian, and device evidence remains open. This code change does not claim platform support or native-language quality approval.

## Verification

- `pnpm run typecheck` — passed.
- `pnpm run test:unit` — passed, 8 test files. Coverage includes schema migration and backup preservation, input and conflict validation, user override precedence, literal suppression, rule composition and limits, confidence abstention, and packless local lookup.
- `pnpm run test:cm6` — passed, 10 integration files. Coverage includes offline managed-engine typing, protected code, session cancellation without document changes, boundary conversion, undo, and redo.
- `pnpm run build` — passed. Bundle audit reported 193,511 bytes, zero bundled languages, zero remote references, and zero Node/Electron runtime imports. No cleared packs are staged, so built-in candidates remain unavailable.
- `git diff --check` — passed.

Installed Obsidian, mobile/IME, accessibility, offline network-capture, and release verification remain outstanding under L24–L28.
