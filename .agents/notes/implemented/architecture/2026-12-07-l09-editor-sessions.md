# L09 · Editor session and mode ownership

**Status** · implemented

## Problem

Same-note splits and popouts need independent typing state, even when a vault shares language and mode. Document changes can shift UTF-16 offsets and make a candidate or recovery operation stale. See [FR-05/06](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#31-onboarding-language-toggle-and-ownership) and [FR-11/13](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#34-backspace-undo-and-english-preservation).

## Decision

Keep token state in a [CM6 StateField](../../../../editor/session-field.ts). A field instance stamps each request with editor identity, revision, language and exact raw text/range. Map only untouched ranges and recheck the substring after mapping. Owned suffix edits update the token. Literal tokens stay exempt as they shrink and end when the cursor leaves the range. Every token edit invalidates the previous candidate stamp. Keep a single conversion record and discard it on movement, cancellation, history replay or overlapping edits.

Keep one [mode owner](../../../../editor/phonetic-typing-view.ts) per plugin instance. Scope changes cancel pane-local work and use the active Markdown editor's mode as the seed. Pane mode resets to the current new-pane default on file change. Vault mode retains the shared mode on file change, while clearing the changed editor's transient state. With no active editor, entering vault scope uses the configured default and leaving vault scope uses the shared mode. Identify the active pane and file through Obsidian editor metadata. File changes compare file identity so same-file splits and renames preserve pane ownership.

## Consequences

The state reducer consumes typed effects. L14 will connect host input and IME ownership, L15 and L16 will connect conversion and recovery transactions, and L21 will expose mode controls. The current slice makes no text changes on its own.

## Verification

- Locked install, typecheck, unit tests, CM6 integration tests, production bundle audit and diff check passed.
- The [session tests](../../../../tests/integration/session-field.test.mjs) cover UTF-16 mapping, stale candidates, literal boundaries, recovery and history. The [ownership tests](../../../../tests/integration/settings-reconfigure.test.mjs) cover pane scope, vault session isolation, file changes and teardown.
- A headless Chromium smoke test with real CM6 views covered blur, a detached window, scope changes and raw text preservation through disposal. Installed Obsidian split, popout and unload behavior remains for the host matrix.
