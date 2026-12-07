# Accessible candidate tooltip

**Status** · implemented; installed-host and assistive-technology checks remain

## Problem

Candidate state must be presented without changing the document or taking editor focus. The popup needs reliable token-end geometry and a usable manual path for screen-reader and compatibility workflows. See [FR-09/10](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#33-candidate-popup-and-key-ownership) and [AT-03/06/12/16](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#64-acceptance-and-validation-suite).

## Decision

The production [candidate tooltip](../../../../editor/candidate-tooltip.ts) projects each live session into CodeMirror's tooltip facet at the exact token end. It constrains placement to the visible editor rectangle, prefers below the caret, and allows CodeMirror to flip above when space is limited. Tooltip DOM is created from the editor's `ownerDocument`; a visual viewport resize or scroll asks CodeMirror to reposition it.

Candidate and Keep-English rows use listbox/option semantics. Candidate text is assigned with `textContent`, the editor content element controls the list and references its active option, and a polite status region announces an intentional arrow-key selection. The session field tracks the active row, including Keep English. The **Open candidate list for current word** command exposes the same popup when automatic display is disabled.

Pointer-down prevents focus transfer. Touch pointer-up commits the selected row before blur; its following click is suppressed. Candidate selection calls the existing validated commit builder without a delimiter. Keep English applies the literal effect and retains the raw spelling. The popup uses Obsidian theme variables, increased-contrast and forced-color rules, reduced-motion rules, wrapping, and 44 CSS-pixel minimum rows.

## Consequences and risks

The browser probe checks behavior in a separate document using an iframe. It establishes owner-document behavior and independent session state, but does not replace an installed Obsidian popout test. Real VoiceOver, NVDA, or TalkBack interaction and physical mobile event ordering remain part of the host/device matrix. Candidate key arbitration, host completion ownership, and the complete Vim policy remain with L20.

## Verification

- `pnpm run typecheck` — passed.
- `pnpm run test` — passed: five unit files and eight CM6 integration files.
- `pnpm run build` — passed; the bundle audit found one external import per host module and no bundled host modules.
- `pnpm run probe:l19-tooltip` — passed typecheck and built the local browser probe.
- Headless Chromium browser probe — passed manual opening, listbox/options, safe rendering, Obsidian theme colors, keyboard selection announcements, 44 CSS-pixel rows, touch scroll cancellation, focus retention, one delimiter-free commit, and iframe owner-document/session isolation.
- `git diff --check` — passed.
- Playwright MCP could not start because its configured Chrome binary is absent. The installed system Chromium ran the local probe instead. Manual assistive-technology and installed Obsidian popout checks remain pending.
