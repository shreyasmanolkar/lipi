# L23 host validation

These procedures use only synthetic notes. They cover behavior that depends on Obsidian's editor commands, focus routing, or plugin lifecycle. Automated transaction invariants run with `pnpm run test:cm6`; this document records the manual host evidence still needed.

## Prepare a disposable vault

Follow the [synthetic vault setup](../README.md#contributing), install the production build, and open `Plugin smoke.md`. Also install the [L02 host probe](../probe/README.md#install-in-a-synthetic-vault) when testing candidate conversion alongside Obsidian's own Enter commands. The host probe has synthetic candidates and is separate from production language packs.

For each run, record the Obsidian version and API version, OS, Lipi build, Source or Live Preview mode, Vim setting, enabled language, and whether that language pack is ready. Current repository builds have no cleared language packs. Production conversion, literal recovery, and converted-token formatter checks require a staged synthetic test pack or a cleared pack. The L02 probe can verify the host boundary and history route with its own synthetic candidate.

## Focus, ranges, and protected Markdown

1. In a Markdown pane, type namaste in ordinary prose. Before a delimiter, switch focus to a second split and back. Check that no text changes in either pane and that the first pane does not convert a stale token after focus returns.
2. Repeat with two splits showing the same note, then with a popout. Toggle language mode in one pane and confirm the other pane retains its own state under the default pane scope.
3. In `Plugin smoke.md`, place the caret in frontmatter, fenced and inline code, comments, links, a tag, and an incomplete protected construct. Type short synthetic Latin text and compare every protected character and adjacent prose.
4. In the host probe, use the Space, punctuation, Keep English, and hidden Tab rows. Confirm the delimiter appears once, the cursor stays at the marker, and unavailable digits and host-owned completions remain intact.

## Host Enter and history

Run the L02 Enter scenarios in both Source and Live Preview.

1. Type the synthetic token on the prose, list, task, and table rows, then press Enter once.
2. Check that Obsidian still performs its normal newline, list/task continuation, or table-row action.
3. Undo and redo each action in sequence. Confirm the text and final caret return to the expected state. For Live Preview tables, enter through the cell editor and record each intermediate caret position as well as final text.
4. Repeat the list, task, and table actions after choosing Keep English. Confirm the host command still runs and the Latin spelling stays exact.
5. Type two synthetic tokens and repeat Undo/Redo to check that recovery is limited to the latest conversion.

Record the visible line and caret result, each Undo/Redo result, and any host/plugin versions that affect the behavior. The expected route and known Live Preview caret variance are in [L02 results](../probe/L02-RESULTS.md).

## Composition, formatter, and unload

1. On a desktop keyboard with an available IME, begin a native composition in prose and finish with a short Indic word. Confirm the composed string is preserved exactly, no candidate selection consumes input, and fresh Latin typing behaves according to pack readiness.
2. During an active Latin token, paste text and run host Undo/Redo. Apply a formatter to a synthetic note while a token is active, then check that the formatter's edits remain intact and no stale candidate or recovery can rewrite them. With a ready test pack, repeat after conversion using an edit that overlaps the converted range and confirm Revert is unavailable.
3. Disable Lipi while the editor is open and while a composition is settling. Continue typing, navigate, and use host Undo/Redo. Re-enable the plugin and repeat. Confirm no duplicate handler, delayed conversion, or raw-text loss occurs.
4. Repeat the unload sequence after restarting Obsidian. Record whether the editor was in Source or Live Preview and whether a split or popout was open.

Physical mobile IME sequencing and the platform matrix remain L24 device checks. Record those results in the [L24 matrix](l24-host-device-matrix.md) rather than treating desktop composition events as device evidence.
