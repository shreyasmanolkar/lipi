# L03 composition and mobile input results

**Status:** Instrumentation and touch viewport prototype are ready. L03 remains open pending physical iOS and Android traces.

## Probe build and privacy

The disposable probe now emits trace format version 2. Each event has a sequence number and monotonic timestamp. It records composition start/update/end, `beforeinput`, `input`, Enter/Backspace/dead/process key classes, CM6 `view.composing` state, view updates and transactions, range lengths, selection shape, and visual viewport geometry. It does not record text, composition data, key values, note paths, or audio.

The paired `L03 raw ...` and `L03 fallback ...` fixtures support side-by-side runs. The raw path only observes. The fallback classifier labels as `fresh-single-ascii` only one ordinary `input.type` transaction that inserts exactly one ASCII letter at a collapsed single cursor. Composition, replacement, multi-range, multi-character, and other transactions pass through as uncertain. Both paths are observational in this probe: neither changes the editor transaction or text. The separate touch-candidate fixture uses the existing synthetic L02 candidate behavior so the viewport strip can be exercised.

The provisional guard enters settlement on every `compositionend`. A tagged post-end composition transaction stays literal and clears settlement for subsequent input. A new non-composing ASCII keydown can also clear settlement when its letter and starting editor state match the next eligible insertion. An intermediate transaction alone cannot establish that an untagged edit after the end event is fresh. Software typing without a settlement signal remains literal. The device traces must establish when software typing can safely resume.

The pending guard rationale is recorded in the [L03 engineering note](../.agents/notes/proposed/testing/2026-12-06-l03-ime-settling.md).

Context7's CodeMirror View reference was served from 6.40.0, the closest indexed release to this repository's 6.38.6. Its changelog notes that the last composition change receives the `input.type.compose` user event even when `compositionend` fires before the change is applied ([CodeMirror View changelog](https://github.com/codemirror/view/blob/6.40.0/CHANGELOG.md)). This is a library lead, not a device observation or an Obsidian runtime guarantee.

## Physical device run ledger

Add one row per device/keyboard/editor-mode combination. Use the sanitized trace and visually verify the actual synthetic fixture text on-device. “Supported” means the text was exact and event order was understood; “uncertain” means the fallback left it untouched without claiming it is safe to transform.

| OS/device/build | Obsidian build/API | Keyboard and language | Input path | Scenario | Text exact? | Trace classification | Fresh typing resumes? | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Pending physical device run | — | — | Software | Latin, autocorrect off/on | — | — | — | Pending |
| Pending physical device run | — | — | Software | Native Indic IME | — | — | — | Pending |
| Pending physical device run | — | — | Software | Accent/dead key and multi-character replacement | — | — | — | Pending |
| Pending physical device run | — | — | Software | OS dictation with synthetic phrase | — | — | — | Pending |
| Pending physical device run | — | — | Software | Enter and Backspace during/after composition | — | — | — | Pending |
| Pending physical device run | — | — | Hardware | Latin, Indic IME, Enter, Backspace | — | — | — | Pending |

No physical iOS or Android result is claimed yet. The L01/L02 desktop Chromium runs do not satisfy L03's native device gate. Keep the implementation checklist item unchecked until both platforms have versioned evidence and the settling behavior is verified.

## Verification performed in this workspace

- `pnpm run probe:build` — passed TypeScript checking and produced the host probe bundle with the expected four external host imports.
- `git diff --check` — passed.
- Device discovery found no attached Android device (`adb` is unavailable) and no attached iOS device (`idevice_id -l` returned no device list).

## Browser simulation

All fourteen scripted replays passed in Chromium at both 390 × 844 and 412 × 915 CSS pixels. They covered Latin final input before the end event, Indic final input after it, an untagged final Latin edit after an intermediate composition transaction, software input without a settlement signal, autocorrect and dictation shaped edits, and hardware key events for dead keys, Backspace and Enter. Both fixture paths preserved exact text and caret position and produced the expected classifications. With touch emulation enabled, shrinking each viewport moved the strip to the new bottom edge, and tapping the second candidate selected it while retaining editor focus.

The replay supplies the transaction order and user event annotations as scenario inputs. Run the simulation and export its versioned report using the [browser instructions](README.md#l03-browser-simulation).

## Touch candidate viewport prototype

The disposable candidate panel now has a coarse-pointer mode. It positions a horizontally scrollable strip against the bottom edge of the owning window's `visualViewport`, which is the visible region above the software keyboard when the host reports it. Candidate controls have a 48 CSS-pixel minimum height, and pointer-down preserves editor focus. The probe records viewport size/offset and strip metrics. This remains a prototype: physical keyboard, rotation, zoom, assistive technology, and iOS/Android viewport behavior are pending device verification.

## Completion criteria still open

- Collect the matrix above on physical iOS and Android, including a physical keyboard on each.
- Verify exact native output, including Latin output from a native IME and OS dictation, against the device's visible note.
- Compare raw and fallback transaction traces for replacements, autocorrect, multi-character input, Enter and Backspace.
- Accept or revise the settling guard from observed ordering; verify the first distinct fresh input resumes eligibility without transforming the final native input twice.
- Confirm the touch candidate strip remains reachable above the keyboard and selection does not lose the caret.
