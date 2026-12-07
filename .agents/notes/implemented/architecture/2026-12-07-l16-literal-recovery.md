# L16 · Literal controls and recovery

**Status** · implemented; installed-host deletion and command-palette checks remain in later verification

## Problem

L09 defined literal and recovery state, but L15 did not connect those intents to Backspace or a restoration transaction. FR-11–13 require exact raw spelling recovery, explicit English preservation and deterministic history without taking over ordinary grapheme deletion. See [FR-11–13](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#34-backspace-undo-and-english-preservation) and [AT-04/05/08](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#64-acceptance-and-validation-suite).

## Decision

The per-editor session field remains the owner of one latest recovery record. A later validated conversion replaces it; blur, file change, cursor movement, undo/redo and overlapping edits clear it. Non-overlapping edits map the recorded range while the cursor still follows the mapped recovery point.

Backspace during an active Latin token runs CM6's normal grapheme deletion command through a dispatch adapter that adds the session input effect. This lets the session reducer shorten the exact raw token and refresh candidates. For a committed token, Backspace delegates while a suffix delimiter remains. At the exact converted-word end, enabled smart Backspace sends an isolated recovery transaction that restores the recorded Latin spelling and marks it Literal. Explicit Revert uses the same validated transaction and leaves any suffix delimiter in place. Disabled and stale recovery paths return false to the host keymap.

Keep-English/Esc marks the active candidate token Literal without swallowing Escape. Literal-next persists an intent until the next newly typed token, then clears it. `EditorSessions` now routes Keep-English, Literal-next and Revert actions to the active Markdown editor; command-palette and mobile presentation remain in L21.

## Consequences and risks

The controlled CM6 fixtures cover collection deletion and candidate refresh, period deletion, Keep-English/Esc, Literal-next, exact recovery text and cursor, explicit Revert, Enter recovery, candidate selection history, and undo/redo sequences. Recovery data remains ephemeral in each editor state and never attempts reverse transliteration.

The production host and physical-device Backspace/IME behavior still need verification. Obsidian command-palette registration and mobile controls are owned by L21. The repository still has no reviewed production packs or auto-commit thresholds, so fixtures use synthetic candidates.

## Verification

- `pnpm run test` — passed: 5 unit test files and 7 CM6 integration test files.
- `pnpm run build` — passed; host bundle audit found one import per host module and no bundled host modules.
- `git diff --check` — passed; note links to the PRD and implementation files were checked.

The repository does not contain `scripts/verify_docs.py`; the note links were checked directly. Installed-host and physical-device checks remain open.
