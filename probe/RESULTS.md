# L01 host probe results

Desktop runs on Arch Linux x86_64 on 2026-12-06 used separate synthetic vaults and profiles, probe 0.1.0, and Chromium DevTools keyboard input. Runtime API versions were 1.8.7 (official AppImage) and 1.15.1 (profile update).

## Versions

| Item | Version | Source/status |
|---|---|---|
| pnpm | 12.8.1 | `package.json` and `pnpm-lock.yaml` |
| Obsidian declarations | 1.8.7 | pinned `obsidian` dev dependency |
| CodeMirror state | 6.5.2 | pinned `@codemirror/state` dev dependency |
| CodeMirror view | 6.38.6 | pinned `@codemirror/view` dev dependency |
| esbuild | 0.25.12 | pinned dev dependency |
| TypeScript | 5.9.3 | pinned dev dependency |
| Candidate minimum host | 1.8.7 | provisional candidate from the current manifest; actual host behavior must be tested before this is treated as a supported minimum |
| Installed current desktop package | Obsidian 1.13.7-1 | installed Arch package; runtime `apiVersion` and probe traces pending |

## Runtime behavior matrix

Fill exact runtime API version and outcomes from the copied probe report. Keep each result tied to its host build and platform.

| Host build / platform | Mode or layout | Public active-view ownership | Change category / order / range | Undo/Redo and Enter result |
|---|---|---|---|---|
| Candidate minimum 1.8.7 | Source | Pending | Pending | Pending |
| Candidate minimum 1.8.7 | Live Preview | Pending | Pending | Pending |
| Candidate minimum 1.8.7 | split, same-note split, popout | Pending | Pending | Pending |
| Installed current 1.13.7-1, desktop Linux | Source | Pending | Pending | Pending |
| Installed current 1.13.7-1, desktop Linux | Live Preview | Pending | Pending | Pending |
| Installed current 1.13.7-1, desktop Linux | split, same-note split, popout | Pending | Pending | Pending |

## Clean unload

Pending. Record whether `plugin.onunload` and all `cm6.view.destroy` events were observed, then confirm normal editing and history work after disable. Repeat enable/disable once and verify no duplicate observer events.

## Execution notes

### Runtime observations

- Both runtimes loaded the probe with the three host imports `obsidian`, `@codemirror/state`, and `@codemirror/view`. Both registered CM6 views and destroyed all tracked views before `plugin.onunload`, which reported zero remaining views.
- On 1.15.1, Source and Live Preview reported false and true respectively without replacing the original view. Same-note splits reported distinct editor IDs 1 and 2. The active ID followed focus. A different-note split and popout also resolved to editor 2, then focus returned to editor 1. On 1.8.7, the active editor IDs changed from 2 to 3 for the split and popout and returned to 2 in the main window.
- On 1.15.1, a plain newline produced `input` at sequence 40 after `cm6.view.update` (39) and before `obsidian.editor-change` (41). The old range was [324, 324), the new range [324, 325), and the cursor moved to 325. Undo and Redo reversed and restored those ranges. The other same-note view received separate `set` transactions. On 1.8.7, same-note updates also produced `set` transactions during the observed undo and redo.
- On 1.15.1, Source Enter continued a bullet and an unchecked task, and split a table row as Markdown source. Live Preview continued the unchecked task and inserted a table row. Undo restored the before text in those checks. Exact Redo matched in Source task and table checks and Live Preview task. Source bullet and Live Preview table require a clean isolated rerun to resolve mismatches. The Live Preview bullet attempt landed in the table and is inconclusive.
- On 1.8.7, one multi-pane history attempt restored the before text on Undo, but its Redo produced additional edits in the shared fixture. This does not establish the list, task, or table history baseline.

Remaining checks are isolated list, task, and table history on 1.8.7, the inconclusive 1.15.1 history cases, typing/paste/drop/delete classification on both hosts, and a clean post-disable typing and re-enable cycle. Keep L01 open pending those checks.

- 2026-12-06: The installed Arch package is `obsidian` 1.13.7-1. A launch with an isolated profile and the synthetic vault did not load the probe: the fresh profile had no registered `obsidian.json` vault entry. Obsidian's updater reported 1.15.1 and downloaded that release into the isolated `/tmp` profile before the app exited. The installed package and `/usr/lib/obsidian` files remain at 1.13.7-1. No host behavior was recorded, so none of the matrix rows above are claimed as verified.
