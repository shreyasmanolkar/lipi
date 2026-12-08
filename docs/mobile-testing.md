# Mobile verification procedure

**Status:** Procedure only. No physical-device run in this document is evidence of mobile support. Record results in the [L24 matrix](l24-host-device-matrix.md).

## Devices and setup

Run the same candidate build on the oldest intended supported iPhone/iOS and iPadOS classes, current iPhone/iPadOS, an oldest intended Android class, a midrange Android phone, and a current Android device. Record Obsidian version/channel, OS version, device model, keyboard app/version, plugin commit/version, artifact hashes, network state, theme, orientation, and editor mode. Use an isolated copy of the synthetic fixture vault; do not use a personal vault for acceptance runs.

Install from a clean plugin folder, then repeat as an upgrade from the exact previous candidate. Test once with networking available and once blocked. Keep the test artifact and settings backup so rollback can be checked.

## Input and composition

For each software keyboard, and a hardware keyboard where available:

1. Test Latin typing, a native Indic IME, autocorrect/replacement, dead/accent keys where available, multi-character input, OS dictation, Space, punctuation, Enter, Backspace, and selection.
2. Begin and end composition while a candidate is visible. Confirm composed text remains exact, is not converted twice, and ordinary eligible typing resumes only after the final native input settles.
3. Exercise candidate preview, explicit choice, Keep English, EN toggle, Revert, Undo, and Redo. Compare the full synthetic document and caret with the expected result after each action.
4. Change language or editor while pack preparation is pending. Confirm all warm-up input remains literal and stale work cannot alter the document.

## Touch, viewport, and lifecycle

- Open controls with the software keyboard visible. Select a candidate without losing the caret or dismissing input prematurely.
- Check the L34 candidate rail with the software keyboard visible: swipe horizontally through candidates, select an option and Keep English, and verify the caret, editor focus and keyboard remain where expected. Check the bottom control panel, 48 CSS-pixel controls, 52 CSS-pixel candidate rows, focus visibility, screen-reader labels/announcements, keyboard navigation, reduced motion, light/dark themes, zoom, portrait/landscape rotation, split view where applicable, and viewport changes as the keyboard opens/closes.
- Switch notes and panes, background/resume the app, disable/re-enable the plugin, and close the final editor view. Confirm no stale session or event handler changes text afterward.
- Repeat protected Markdown, links, code, tables, lists, and literal English fixtures in Source and Live Preview where available.

The browser-only L34 prototype is `pnpm run probe:l34-mobile`. Open `probe/dist/l34-mobile.html` at 390 × 844 and 320 × 700 CSS pixels with touch emulation. It checks horizontal listbox layout, touch target sizes, lower-panel placement, viewport fit, delimiter-free candidate selection, focus retention and caret placement. Browser emulation does not establish software-keyboard viewport behavior or assistive-technology output; record those only from physical-device runs in the L24 matrix.

On 2026-12-08, headless Chromium passed the L34 probe at its reported 500 × 701 CSS-pixel viewport. This validates browser layout and synthetic touch ordering only. The configured Playwright MCP browser could not start because `/opt/google/chrome/chrome` was absent; system Chromium ran the local file probe instead. Physical mobile keyboard, viewport, and screen-reader results remain unrecorded.

## Result recording and stop condition

Use the [L24 per-run template](l24-host-device-matrix.md#per-run-record-template). Record only synthetic text and redacted metadata. Any text loss, composition corruption, Markdown damage, unexpected request, or broken undo is a P0: stop the run, disable the plugin, preserve the synthetic reproduction, and do not continue participant testing. A device/browser simulation does not close a physical-device row.
