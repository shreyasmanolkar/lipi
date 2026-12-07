# Disposable Obsidian host probe

This is a separate, temporary plugin for L01–L04. It records host and CodeMirror transaction metadata and includes a deliberately small synthetic Hindi candidate prototype. The version 2 trace stores monotonic event order, native composition/input/key event categories, user-event category, UTF-16 range geometry, selection positions, effect/history metadata, editor/view identities, mode, and public active-view ownership. It never records note text, selected text, composition data, key values, or file paths. L02 assertions compare exact expected synthetic lines in memory and report only pass/fail and cursor lengths. L03 compares a raw path with a pass-through transaction fallback classifier; it does not rewrite or suppress input.

## Build

The repository pins pnpm 12.8.1, Obsidian declarations 1.8.7, `@codemirror/state` 6.5.2, `@codemirror/view` 6.38.6, `@codemirror/commands` 6.8.1, esbuild 0.25.12, and TypeScript 5.9.3. Install and build from the lockfile:

```sh
pnpm install --frozen-lockfile
pnpm run probe:build
pnpm run probe:vim-simulate
```

The build type-checks both the production scaffold and probe, then writes `probe/dist/main.js`, `probe/dist/host-modules.json`, and `probe/dist/build-info.json`. `main.js` is a CommonJS bundle for Obsidian. The emitted import list is derived from esbuild's output metadata and checked against the official sample's external-module list.

The L04 simulation checks the guarded mode classifier without an Obsidian runtime. The desktop host scenarios below are still required for Vim behavior evidence.

## Install in a synthetic vault

Create a new empty directory outside any personal vault, open it as an Obsidian vault, and close Obsidian before copying the plugin files. For example:

```sh
mkdir -p /tmp/lipi-host-probe-vault/.obsidian/plugins/lipi-host-probe
cp probe/manifest.json /tmp/lipi-host-probe-vault/.obsidian/plugins/lipi-host-probe/manifest.json
cp probe/dist/main.js /tmp/lipi-host-probe-vault/.obsidian/plugins/lipi-host-probe/main.js
cp probe/fixtures/host-probe.md /tmp/lipi-host-probe-vault/Host-Probe.md
cp probe/fixtures/namaste.md /tmp/lipi-host-probe-vault/namaste.md
```

Open `/tmp/lipi-host-probe-vault` as a vault. In **Settings → Community plugins**, enable community plugins if prompted, then enable **Lipi Host Probe**. Open the developer console and filter for `lipi-host-probe`. The `plugin.onload` event reports the runtime API version, candidate minimum, pinned declaration/build versions, and actual external imports loaded by the bundle.

To disable cleanly, turn off **Lipi Host Probe** in Community plugins. Confirm `plugin.onunload` and `cm6.view.destroy` events, then type in the synthetic note and confirm Obsidian handles input normally. Re-enable the probe and repeat to catch stale event handlers or duplicate view observers.

## Scenarios

Use only `Host-Probe.md` in this vault. Do not copy personal notes or paste personal text into the probe.

1. In Source mode, run **Record active Markdown editor ownership snapshot** from the command palette. Repeat in Live Preview. Record `livePreview`, `viewId`, `editorId`, and `isActiveMarkdownEditor`.
2. Open a split with another note. Focus each pane and take a snapshot. Repeat with the same note in both splits. Confirm distinct CM6 view/editor IDs and that the public active Markdown editor matches only the focused pane.
3. Move one pane to a popout window. Focus both the main window and popout, take snapshots, and record `workspace.window-open`/`window-close` plus active ownership. Popouts are a desktop-only scenario.
4. Put the caret immediately before `|` on each L02 boundary line. On the Space line, type `namaste`, choose the second preview candidate, and press Space once. Confirm the exact line `L02 space: नमस्कार |` and caret immediately before the marker. On the punctuation line, type `namaste,`; expect `L02 punctuation: नमस्ते,|`. On the literal line, choose **Keep English**, then Space; expect `L02 literal: namaste |`. The probe emits exact-text/cursor assertion IDs without retaining text.
5. Type `namaste` on the prose Enter line and press Enter once. Repeat on the list, task, and table lines in both Source and Live Preview. Record the visible result, then Undo and Redo. For the table baseline, repeat the same steps with six literal letters to compare the native continuation and cursor column. In Live Preview, type inside the cell so Obsidian opens its nested editor. For a structural line, the prototype commits in an isolated transaction during keydown capture and lets the original host Enter run. For plain prose a CM transaction filter that composes the conversion with the host transaction and maps its selection/effects. Record whether `l02.enter-filter-preserved`, `l02.commit-before-host`, or a fail-open event occurred.
6. Hide the candidate panel before pressing Tab on the hidden-Tab line to exercise commit plus host Tab. On the completion line, type `[[namaste` before the bar and press Tab while Obsidian offers the synthetic `namaste.md` link completion. Record which command owns Tab and whether the trace shows `l02.keymap`. On the multi-change lines, use Alt+Click to create two cursors, then type or press Enter once; confirm `changeRangeCount` and exact visible text. Compare `keydown` capture/bubble events for each case.
7. On the L01 fixture lines, type short synthetic input, backspace, paste, drag/drop, and run Undo/Redo. In the trace, record `docChangeCategory`, `userEvent`, `addToHistory`, old/new range geometry, and the relative sequence numbers of `cm6.view.update`, `cm6.transaction`, and `obsidian.editor-change`. Record baseline history in [RESULTS.md](RESULTS.md), and L02 behavior in [L02-RESULTS.md](L02-RESULTS.md).
8. Run L03 on physical iOS and Android devices. Alongside the probe, install and enable a build of the production **Phonetic Typing** plugin in the same synthetic vault. In its settings, set **New pane mode** to **Configured native language**, then reopen `Host-Probe.md` so the production input owner is active. Record the exact Obsidian app/build, OS version, device, keyboard name/version and language, software/hardware keyboard, editor mode, production build, and probe build in [L03-RESULTS.md](L03-RESULTS.md). Use only the paired `L03 raw ...` and `L03 fallback ...` lines. For each input scenario, clear the fixture line, run it once on each paired line, and compare the resulting text visually. Record pass/fail separately from the sanitized trace; the report intentionally contains no input text.
   - For the production state check, use only the synthetic fixture and inspect the active session in developer tools. The development plugin exposes its owner and state field as ordinary runtime properties: `const p = app.plugins.plugins["phonetic-typing"]; const v = [...p.editorSessions.views].find(view => view.hasFocus); const s = v?.state.field(p.editorSessions.field); ({ phase: s?.phase, tokenLength: s?.token ? [...s.token.raw].length : 0 })`. This reports phase and length only. Fresh single-letter Latin input in eligible prose should collect; native/uncertain input must remain exact and must not become the active token.
   - Latin software keyboard, first with autocorrect/prediction disabled and then with autocorrect enabled. Include an autocorrect replacement after a short synthetic word.
   - Native Indic IME (record language and keyboard), accent/dead-key composition where the device offers it, and a multi-character replacement/composition.
   - OS dictation using a fixed synthetic phrase; check the final text in the note and confirm it does not enter the transliteration candidate path.
   - Enter and repeated Backspace while composing and immediately after composition ends.
   - Repeat Latin, Indic IME, Enter and Backspace using a physical keyboard paired with each device.
   Compare `l03.dom.*`, `cm6.view.update`, `cm6.transaction`, `l03.raw-transaction`, and `l03.fallback-classification` sequence numbers. Treat a replacement, multi-range edit, native `input.type.compose`, or any post-composition transaction whose origin is unclear as uncertain and fail open. The fallback predicate labels only a one-range, one-character ASCII insertion at a collapsed cursor with the ordinary `input.type` category. It never changes text.
9. For the touch viewport prototype, use the Latin keyboard and type `namaste` on `L03 touch candidate:`. Tap a candidate and **Keep English** without dismissing the keyboard. Rotate the device, scroll the editor, zoom if supported, and show/hide the software keyboard. Confirm the strip remains above the visible keyboard, tapping does not lose the editor caret, and the selected state changes once. Capture `l03.touch-candidate-viewport` and `l03.viewport` events. This is a prototype check, not the final accessible candidate UI.
10. Disable the plugin while a note is open. Verify that normal typing, host Undo/Redo, and editor navigation still work.

## L04 built-in Vim safety

Use only the disposable vault and synthetic `Host-Probe.md`. The guarded adapter passed the desktop host matrix on Obsidian API 1.13.7. On any other API version, or when the per-view adapter shape is incomplete, it reports `unknown` and leaves input and editor commands to Obsidian. The probe does not modify Vim or call its command APIs.

1. Confirm the host API version in `plugin.onload` and the `vimModeAdapter` metadata. The candidate adapter pin is 1.13.7. In Obsidian Settings → Editor, enable Vim mode, then reopen/focus `Host-Probe.md`.
2. On `L04 insert candidate: |`, enter Insert mode and type `namaste`. Confirm the candidate panel appears. Press Esc once. Confirm the panel disappears, the Vim status returns to Normal, and the raw Latin text is unchanged. Start from a clean fixture row and type `namaste` followed by Space in Insert mode. Confirm the candidate commits with exactly one space. Record the mode events and visible result in [L04 results](L04-RESULTS.md).
3. Exercise Normal mode with navigation, deletion, undo, and redo using the synthetic rows. No candidate panel may appear and each Vim command must behave normally.
4. Exercise character and line Visual mode, Replace mode (`R`), and command-line mode (`:`). Confirm candidate conversion is suspended and each mode exits or applies its normal Vim action without extra keys.
5. Record and replay a short macro that enters Insert, types a short Latin sequence, and returns to Normal. Confirm recording stops, playback completes once, and the document reflects the expected repetition. Exercise dot-repeat after a short insert and counted commands such as `3iX<Esc>`; confirm counts execute normally and do not swallow keys.
6. Toggle Vim off and on in Settings while the note remains open. Confirm the mode trace changes to `off`/`normal` as appropriate, normal editor input works while disabled, and Vim commands work when re-enabled. Existing sessions must be cleared on each mode change.
7. To demonstrate the fail-closed path on the pinned candidate host, run **L04 test: force unknown Vim adapter mode** from the command palette. In Vim Insert, type a fresh synthetic token and boundary: it must remain literal and no candidate panel may appear. In Vim Normal, use navigation and a counted command and confirm they work without a second key. Run **L04 test: clear unknown Vim adapter mode** and confirm ordinary Insert-mode candidate preview resumes for the next fresh token.
8. Disable/re-enable the probe and confirm `l04.adapter-detached`/`l04.view-plugin-destroyed` and `l04.adapter-attached` appear once per lifecycle. Then disable the probe and verify Vim still edits normally.

The mode adapter records mode names and key categories only. It never records typed text, paths, or key values. Record exact host API version, OS, editor mode, Vim setting, and the result of every scenario. Test each supported host version before expanding the pin. See [L04 results](L04-RESULTS.md).

Use the **Copy sanitized host probe report** command to copy the in-memory trace. The report is capped at 2,000 events and 20 ranges per transaction; it reports dropped records if the cap is reached. Clear the console before a run and keep only the synthetic-vault report. Composition contents and keyboard character values are never copied; event data lengths and classifications are enough for sequencing.

## L03 browser simulation

Run `pnpm run probe:simulate` and open `probe/dist/l03-simulation.html` in a browser. The page runs seven scenarios on both fixture paths using the actual probe extension and scripted CodeMirror transactions. Each run checks the exact document, caret, and classification sequence. Use **Copy JSON report** to inspect the versioned event sequence.

Use your browser's responsive device mode to try the touch preview at phone sizes. Enable touch emulation and try 390 × 844 and 412 × 915 CSS pixels. Type `namaste` before the marker, reduce the viewport height, and tap a candidate. Check that the strip follows the viewport and the caret stays in the editor. The scripted input orders are hypotheses common to the mobile investigation. Browser device mode approximates dimensions and touch. Physical iOS and Android runs supply the native keyboard ordering and satisfy the L03 acceptance gate.

## L19 candidate tooltip browser probe

Run `pnpm run probe:l19-tooltip` and open `probe/dist/l19-tooltip.html` in Chromium. It mounts the production candidate tooltip extension with synthetic candidates in the main document and an iframe. The result panel checks manual opening with automatic popup disabled, listbox/options semantics, safe candidate text rendering, Obsidian theme colors, polite keyboard-selection announcements, 44 CSS-pixel rows, touch selection without an added delimiter or editor blur, scroll cancellation, and tooltip ownership by the iframe document.

The iframe checks owner-document separation and independent editor sessions; it does not replace an Obsidian popout-window run. Screen-reader behavior still needs manual VoiceOver/NVDA/TalkBack checks, and mobile event ordering still needs physical iOS/Android verification under L24.

## Build layout reference

The probe follows the [official Obsidian sample plugin](https://github.com/obsidianmd/obsidian-sample-plugin): TypeScript entry point, manifest, lockfile-backed tools, and esbuild CommonJS bundle. Its build externalizes `obsidian`, Electron, CodeMirror, Lezer, and Node builtins using the sample's `esbuild.config.mjs` external list. The probe imports `obsidian`, `@codemirror/state`, `@codemirror/view`, and `@codemirror/commands` at runtime. It accesses editor ownership through public `editorInfoField` and `Workspace.getActiveViewOfType(MarkdownView)` APIs. The L02 candidate panel and keydown instrumentation are isolated to the disposable probe and are not part of the production scaffold.

The rationale and remaining verification gate are recorded in [the host-probe decision note](../.agents/notes/implemented/architecture/2026-12-06-l01-host-probe.md).
