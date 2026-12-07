# L15 · Boundary decisions and validated commits

**Status** · implemented; installed-host boundary verification remains part of the release matrix

## Problem

L09 sessions and the L12 engine were not connected to boundary input. A commit must use current session candidates and preserve the exact host delimiter, selection, mapped effects, Markdown context and undo behavior. Periods need an explicit pending state because a sentence end and the start of a domain share the same prefix. See [FR-07/08/12/14](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#32-typing-candidates-and-boundary-commits), [§4.2](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#42-input-and-transaction-pipeline), and [AT-01/02/04/07](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#64-acceptance-and-validation-suite).

## Decision

The session reducer now snapshots up to five synchronous local candidates after each owned letter and records the separately validated auto-commit candidate. An explicit candidate ID remains independently committable when confidence abstains.

[commit-builder.ts](../../../../editor/commit-builder.ts) is the single replacement path. It rechecks the live editor/session stamp, exact raw substring, collapsed selection and Markdown classification. For Space and punctuation it composes the candidate replacement after the default CM6 input transaction, maps the host selection and effects, preserves the exact delimiter and known host annotations, adds a plugin-origin annotation, and isolates the history event. Explicit choices use the same builder without inserting a delimiter.

Enter commits synchronously before the original host command runs. Tab is registered at lowest keymap precedence: a selected visible candidate commits without a tab, while hidden-popup automatic conversion leaves Tab available to Obsidian. Punctuation remains byte-for-byte/code-point-for-code-point as typed. Syntax delimiters, digits, paste, unsupported input and uncertain context are passed through with raw text intact.

A typed period enters `ProvisionalPeriod` while retaining the raw token and period in the document. A later whitespace, Enter or unambiguous punctuation commits the word when a candidate is selected or calibrated confidence allows it. A letter, cursor move or blur keeps the full Latin text. An explicit candidate can resolve the period immediately while retaining it. URL, email, path, domain and version fragments stay literal under the context guards.

Reviewed pack aliases may contain internal straight apostrophes or hyphens between ASCII letter groups. The engine consumes one only while the complete active prefix exists in a reviewed alias; otherwise the character is a normal boundary. This preserves the PRD's pack-aware exception without treating arbitrary punctuation as part of a token.

## Consequences and risks

CM6 fixtures now cover exact documents, selections, mapped effects, origin and history annotations, automatic abstention, explicit choice, host Enter delegation, Tab behavior, syntax cancellation, punctuation, internal aliases, digits, and provisional period resolution. The fixtures use synthetic candidate data and do not establish language quality.

The repository still has no bundled production language packs or reviewed auto-commit thresholds. Obsidian's installed Enter behavior, especially Live Preview list/table relays, and the L03 physical iOS/Android input scenarios remain host/device verification work. The L02 probe establishes the fallback transaction strategy on its tested host versions, but this production path has not yet been exercised in those installed builds.

## Verification

- `pnpm run typecheck` — passed.
- `pnpm run test` — passed: 5 unit test files and 6 CM6 integration test files, including 11 controlled boundary scenarios.
- `pnpm run build` — passed; production bundle audit found one external import per host CM6 module and no bundled host modules.
- `git diff --check` — passed.

Required remaining evidence: installed-host Source/Live Preview Enter, Undo/Redo and Tab checks; physical mobile punctuation and period typing; release matrix coverage under L24.
