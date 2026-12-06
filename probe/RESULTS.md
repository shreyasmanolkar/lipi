# L01 host probe results

L01 is complete. Desktop verification on Arch Linux x86_64 used disposable vaults and separate profiles with Vim disabled. The probe reported all three runtime API versions directly. The installed package and the updated runtime were exercised separately.

| Host | Runtime API | Source and Live Preview | Pane ownership | Clean unload |
| --- | --- | --- | --- | --- |
| Official minimum AppImage | 1.8.7 | Input, geometry, and list/task/table history verified | Different note split, same note split, and popout verified | Two cycles passed |
| Installed Arch package 1.13.7-1 | 1.13.7 | Input, geometry, and list/task/table history verified | Different note split, same note split, and popout verified | Two cycles passed |
| AppImage launcher with updated app package | 1.15.1 | Input, geometry, and list/task/table history verified | Different note split, same note split, and popout verified | Two cycles passed |

The frozen lockfile pins pnpm 12.8.1, Obsidian declarations 1.8.7, CodeMirror state 6.5.2, view 6.38.6, commands 6.8.1, esbuild 0.25.12, and TypeScript 5.9.3. Probe 0.1.0 loaded the four external modules on each host: `obsidian`, `@codemirror/state`, `@codemirror/view`, and `@codemirror/commands`. The probe manifest keeps the tested candidate minimum at 1.8.7. The production compatibility gate is tracked in L06.

## Input and history

Chromium DevTools sent keyboard input to Obsidian, and the editor received text-only DOM paste and drop events with synthetic data. All six runtime and mode combinations produced the following CodeMirror changes. Offsets are zero-based UTF-16 half-open ranges in the isolated input scenario.

| Category | CM6 user event | Old range | New range |
| --- | --- | --- | --- |
| Typing, first key | `input.type` | [16,16) | [16,17) |
| Typing, second key | `input.type` | [17,17) | [17,18) |
| Backspace | `delete.backward` | [17,18) | [17,17) |
| Paste | `input.paste` | [17,17) | [17,18) |
| Drop | `input.drop` | [18,18) | [18,19) |
| Undo | `undo` | [18,19) | [18,18) |
| Redo | `redo` | [18,18) | [18,19) |

For example, 1.8.7 Live Preview recorded the first key as `cm6.view.update` (17), `cm6.transaction` (18), and `obsidian.editor-change` (19), with the cursor moving from 16 to 17. The same order held for the first key in the other five runs. The recorder preserves host event labels, including unclassified edits, and reports `addToHistory` as null when absent.

Isolated list and task Enter continued with the host bullet and unchecked task prefixes. Table Enter split the source line in Source mode and added a formatted row in Live Preview. Undo restored the complete before document, and Redo restored the complete after document for each isolated case. The [L02 ledger](L02-RESULTS.md) covers the nested table cell editor and its row insertion separately.

## Ownership and unload

The probe reported the expected Source (`false`) and Live Preview (`true`) state. On all three runtimes, ownership snapshots followed focus in the sequence of editor IDs 1 → 2 → 1 → 2 → 1 → 3 → 1 (main, different note split, main, same note split, main, popout, main). Each snapshot had exactly one editor identified as active. Each visible view had a distinct CM6 view and Obsidian editor ID, even when two panes displayed the same note. The popout emitted both window-open and window-close events.

After closing extra panes, two disable/re-enable cycles per runtime destroyed the remaining CM6 view and candidate panel before `plugin.onunload`, which reported zero tracked views. Typing and Undo/Redo worked while disabled. The first typed edit after each re-enable produced one transaction record, with no duplicate observer. These runs supersede the earlier results that mixed history across fixture resets and panes.

Build, installation, manual reproduction, and trace export instructions are in the [probe README](README.md).
