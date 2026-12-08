# L34 · Mobile candidate ergonomics and accessibility

**Status** · implemented prototype; physical-device and assistive-technology acceptance remains open

## Problem

The Phase 1 candidate popup and mobile language controls work in the editor, but a vertical candidate list and controls above the editing surface are awkward to reach on a phone. L34 calls for a candidate strip, thumb-first controls, and verified caret/viewport behavior. See [PRD §§2.1 and 4.4](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#44-cross-platform-architecture), [AT-12/16](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#64-acceptance-and-validation-suite), and the [L24 matrix](../../../../docs/l24-host-device-matrix.md).

## Decision

At narrow viewport widths (42rem and below), candidate options render as a horizontally scrollable listbox rail. Each row is at least 52 CSS pixels tall, with the existing Keep-English option kept in the same rail. Selection continues to use the existing pointer-down focus guard and pointer-up transaction, preserving the editor-owned candidate session and delimiter-free commit behavior.

The per-editor language toggle and chooser now render in the CodeMirror bottom panel, with at least 48 CSS-pixel controls and safe-area padding. Candidate tooltip geometry remains tied to the token end and retains its owner-document visual-viewport resize/scroll reposition listeners. The change does not alter input ownership, candidate key handling, or document transactions.

## Consequences and risks

The strip reduces vertical space use and lets users swipe through alternatives. The controls sit at the lower edge of each editor view, closer to the software keyboard. Narrow windows use the same strip layout, which keeps the behavior tied to available width.

Browser simulation confirms layout and synthetic touch ordering, but does not establish native keyboard resizing, composition ordering, VoiceOver/TalkBack behavior, or how Obsidian places its editor above a mobile keyboard. L28 and Phase 3 kickoff are still open; no mobile release support is claimed.

## Verification

- `pnpm run probe:l34-mobile` — passed TypeScript checking and built the browser probe.
- Headless Chromium 151.0.7922.137 — all L34 browser assertions passed at the reported 500 × 701 CSS-pixel viewport: bottom control panel, accessible control names, 48-pixel controls, horizontally scrollable rail, 52-pixel options, listbox semantics, tooltip inside the visual viewport, a horizontal swipe that does not select, one delimiter-free touch commit, editor focus retained, and caret after the selected candidate.
- Playwright MCP could not initialize because `/opt/google/chrome/chrome` is absent. The system Chromium run used the local executable instead.
- `pnpm run test:cm6` — all 11 integration test files passed.
- `pnpm run build` — passed; bundle audit found no bundled host modules, Node/Electron runtime imports, or remote resources. Reviewed language packs remain unavailable in this checkout.
- `git diff --check` — passed.
- Physical iOS/iPadOS/Android keyboard, viewport, and screen-reader runs — pending; record them in the [L24 matrix](../../../../docs/l24-host-device-matrix.md) using the [mobile procedure](../../../../docs/mobile-testing.md).
