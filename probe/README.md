# Disposable Obsidian host probe

This is a separate, temporary plugin for L01. It observes Obsidian and CodeMirror without changing document content. The trace stores event order, user-event category, UTF-16 range geometry, selection positions, history annotations, editor/view identities, mode, and public active-view ownership. It never records note text, selected text, or file paths.

## Build

The repository pins pnpm 12.8.1, Obsidian declarations 1.8.7, `@codemirror/state` 6.5.2, `@codemirror/view` 6.38.6, esbuild 0.25.12, and TypeScript 5.9.3. Install and build from the lockfile:

```sh
pnpm install --frozen-lockfile
pnpm run probe:build
```

The build type-checks both the production scaffold and probe, then writes `probe/dist/main.js`, `probe/dist/host-modules.json`, and `probe/dist/build-info.json`. `main.js` is a CommonJS bundle for Obsidian. The emitted import list is derived from esbuild's output metadata and checked against the official sample's external-module list.

## Install in a synthetic vault

Create a new empty directory outside any personal vault, open it as an Obsidian vault, and close Obsidian before copying the plugin files. For example:

```sh
mkdir -p /tmp/lipi-host-probe-vault/.obsidian/plugins/lipi-host-probe
cp probe/manifest.json /tmp/lipi-host-probe-vault/.obsidian/plugins/lipi-host-probe/manifest.json
cp probe/dist/main.js /tmp/lipi-host-probe-vault/.obsidian/plugins/lipi-host-probe/main.js
cp probe/fixtures/host-probe.md /tmp/lipi-host-probe-vault/Host-Probe.md
```

Open `/tmp/lipi-host-probe-vault` as a vault. In **Settings → Community plugins**, enable community plugins if prompted, then enable **Lipi Host Probe**. Open the developer console and filter for `lipi-host-probe`. The `plugin.onload` event reports the runtime API version, candidate minimum, pinned declaration/build versions, and actual external imports loaded by the bundle.

To disable cleanly, turn off **Lipi Host Probe** in Community plugins. Confirm `plugin.onunload` and `cm6.view.destroy` events, then type in the synthetic note and confirm Obsidian handles input normally. Re-enable the probe and repeat to catch stale event handlers or duplicate view observers.

## Scenarios

Use only `Host-Probe.md` in this vault. Do not copy personal notes or paste personal text into the probe.

1. In Source mode, run **Record active Markdown editor ownership snapshot** from the command palette. Repeat in Live Preview. Record `livePreview`, `viewId`, `editorId`, and `isActiveMarkdownEditor`.
2. Open a split with another note. Focus each pane and take a snapshot. Repeat with the same note in both splits. Confirm distinct CM6 view/editor IDs and that the public active Markdown editor matches only the focused pane.
3. Move one pane to a popout window. Focus both the main window and popout, take snapshots, and record `workspace.window-open`/`window-close` plus active ownership. Popouts are a desktop-only scenario.
4. On the fixture lines, type short synthetic input, backspace, paste synthetic input, drag/drop synthetic input, and run Undo/Redo. In the trace, record `docChangeCategory`, `userEvent`, `addToHistory`, old/new range geometry, and the relative sequence numbers of `cm6.view.update`, `cm6.transaction`, and `obsidian.editor-change`. Compare the visible fixture to its known before/after content and write the observed history result in [RESULTS.md](RESULTS.md); the trace intentionally does not include content.
5. On the list, task, and table lines, press Enter once. Record the resulting text/selection behavior by visual inspection, then undo once and redo once. Do not use this probe as evidence for transliteration boundaries; it only observes host behavior.
6. Disable the plugin while a note is open. Verify that normal typing, host Undo/Redo, and editor navigation still work.

Use the **Copy sanitized host probe report** command to copy the in-memory trace. The report is capped at 2,000 events and 20 ranges per transaction; it reports dropped records if the cap is reached. Clear the console before a run and keep only the synthetic-vault report.

## Build layout reference

The probe follows the [official Obsidian sample plugin](https://github.com/obsidianmd/obsidian-sample-plugin): TypeScript entry point, manifest, lockfile-backed tools, and esbuild CommonJS bundle. Its build externalizes `obsidian`, Electron, CodeMirror, Lezer, and Node builtins using the sample's `esbuild.config.mjs` external list. The probe intentionally imports only `obsidian`, `@codemirror/state`, and `@codemirror/view` at runtime. It accesses editor ownership through public `editorInfoField` and `Workspace.getActiveViewOfType(MarkdownView)` APIs.

The rationale and remaining verification gate are recorded in [the host-probe decision note](../.agents/notes/proposed/architecture/2026-12-06-l01-host-probe.md).
