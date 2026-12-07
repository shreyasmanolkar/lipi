# L14 · Typed-input ownership and IME pause

**Status** · implemented; physical-device validation pending

## Problem

L09 provides document-backed per-editor sessions and L10 classifies Markdown context, but no production entry point decides which editor input may start or extend a token. Composition, replacements, paste/drop, history and programmatic changes must leave their exact text to CM6. See [FR-06/07](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#32-typing-candidates-and-boundary-commits), [§4.2](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#42-input-and-transaction-pipeline), and [AT-08/09/12](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#64-acceptance-and-validation-suite).

## Decision

Install a per-view CM6 input owner in [input-handler.ts](../../../../editor/input-handler.ts). It inspects the default input transaction and claims only one inserted ASCII letter with the exact `input.type` event, one collapsed selection, a single insertion matching the callback range, no foreign transaction effects, an enabled session, an exact current token range (when extending), no old-word neighbor (when starting), and a prose classification. It dispatches the same document changes and selection with the event annotation, timestamp, history annotation and a `sessionInput` effect. Unsupported input returns to the host unchanged.

Native composition pauses the session at `compositionstart`. The owner leaves all composition and uncertain input transactions untouched. A composition-tagged transaction observed before `compositionend` is not treated as final. It exits settlement after a post-end `input.type.compose` transaction, or accepts a subsequent fresh letter only when a trusted, non-composing ASCII key event matches the exact ordinary input transaction and its starting state. There is no time-based guess. Multi-character insertion is not claimed because L03 has not proved a supported sequence. The session reducer also invalidates on tagged composition and rejects any `sessionInput` effect that attempts to claim multiple characters.

## Consequences and risks

Typed input remains document-backed and normal CM6 history remains active. Paste/drop, history, programmatic changes, multicursor edits, old-word edits, protected Markdown and uncertain replacements cannot start a token through this owner. A software keyboard that supplies neither a tagged final composition transaction nor a distinct matching key event remains safely paused after composition; exact input is preserved, but automatic typing does not resume until a supported signal arrives.

The L03 physical iOS and Android matrix is still open. Browser simulations and CM6 transaction tests do not establish native keyboard ordering, autocorrect, dictation, or real-device resumption. Keep L14 unchecked until the production build passes those scenarios on both platforms.

## Verification

- `pnpm run test` — passed; unit suite 5/5 files and CM6 suite 5/5 files, including typed-input ownership, composition settlement, exact invalidation, history, and multicursor cases.
- `pnpm run build` — passed; the production bundle audit found one external import per host CM6 module and no bundled host modules.
- `pnpm run probe:simulate` — built the scripted browser simulation. Playwright inspection could not launch because the configured Chromium binary is absent (`/opt/google/chrome/chrome`); the simulation was not browser-run in this turn.
- Device discovery — `adb` is unavailable and `idevice_id -l` returned no device list.
- Physical iOS/Android production-probe runs — pending; see [L03 results](../../../../probe/L03-RESULTS.md).
