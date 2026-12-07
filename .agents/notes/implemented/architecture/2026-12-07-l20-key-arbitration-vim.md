# L20 candidate key arbitration and Vim

**Status** · implemented; installed-host acceptance remains

## Problem

Candidate navigation must not steal digits or shortcuts, and editor suggestions and Vim own keys in their modes. The implementation follows [FR-09/10](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#33-candidate-popup-and-key-ownership), the [L04 probe](../../../../probe/L04-RESULTS.md), and [AT-02/03/04/10](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#64-acceptance-and-validation-suite).

## Decision

Candidate Up/Down and number bindings use the lowest CodeMirror keymap precedence. They act only for a live, validated candidate session when navigation keys and the popup are enabled (or manually opened), and yield when another tooltip is active. The candidate tooltip is suppressed when a foreign tooltip was active in the prior editor state. No host DOM classes are inspected.

Number selection is gated by the existing **After candidate navigation** default or the opt-in **Direct 1–5 selection** mode. Digits outside the available candidate range return to the editor unchanged. The existing **Candidate popup** toggle and **Open candidate list for current word** command provide manual opening; **Candidate navigation keys** can be disabled for host completion and snippet conflicts. Hidden-popup Tab keeps the L07/L15 behavior: commit only a confident candidate, then let the host handle the same Tab event.

The production [Vim mode adapter](../../../../editor/vim-mode.ts) follows the L04-tested private `view.cm` signal and is pinned to Obsidian API 1.13.7. It requires the complete Insert state. Normal, Visual, Replace, command-line, unknown and unpinned Vim states fail closed across typed input, boundaries, deletion, candidate keys, explicit popup selection, Enter and Escape. A plain Insert-mode Escape marks the token literal and leaves the event uncancelled so Vim exits Insert on that same press. Mode changes clear the session asynchronously to avoid dispatching during a view update; synchronous input guards cover the transition window.

The host API version comes from Obsidian's `apiVersion` export and is passed to each editor view. This private integration is not treated as support for other Vim host versions.

## Consequences and risks

The common completion path yields through keymap precedence, while active CodeMirror tooltips suppress candidate rendering and input ownership. A host tooltip created in the same transaction as a candidate session may coexist until the next editor-state update; key handlers consult the current tooltip facet and yield immediately. Integrations without a tooltip or higher-precedence keymap can use the explicit candidate-key disable setting.

The L04 disposable-host run proved the private Vim mode signal and first-Escape behavior before production wiring. The production adapter still needs installed-host confirmation with Vim Insert/Normal and competing Obsidian suggestions; these checks are tracked in [the implementation list](../../../../docs/implementation-list.md).

## Verification

- `pnpm run typecheck` — passed.
- `pnpm run test:unit` — passed, including mode classification and fail-closed cases.
- `pnpm run test:cm6` — passed, including gated digits, `version2`, direct selection, unavailable numbers, manual popup, disabled navigation, foreign tooltip ownership, input guards and first-Escape behavior.
- `pnpm run build` — passed; host imports are externalized once and no host modules are bundled.
- Installed production-host checks — pending for this adapter; see L24.
