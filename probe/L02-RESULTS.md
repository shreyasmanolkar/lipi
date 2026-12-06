# L02 boundary and history results

L02 is complete. The probe ran on Obsidian API 1.8.7, 1.13.7, and 1.15.1 in Source and Live Preview with Vim disabled. See the [L01 runtime ledger](RESULTS.md) for the exact builds and lifecycle checks.

## Prototype contract

The prototype only starts candidate sessions on L02 lines in the synthetic `Host-Probe.md` fixture. Candidate data is intentionally tiny and synthetic: raw `namaste` previews `नमस्ते`, `नमस्कार`, and `प्रणाम`, followed by **Keep English**. Only this raw token is considered confident for automatic conversion. No typed text or note content is written to the trace.

The in-memory exact assertions are:

| Fixture | Exact expected text | Cursor assertion |
| --- | --- | --- |
| Space, candidate 2 | `L02 space: नमस्कार \|` | Immediately before `\|`, after one inserted ASCII space |
| Comma, candidate 1 | `L02 punctuation: नमस्ते,\|` | Immediately before `\|`, after the comma |
| Keep English + Space | `L02 literal: namaste \|` | Immediately before `\|`, after one inserted ASCII space |

The trace emits assertion ID, pass/fail, UTF-16 line/cursor lengths, and cursor offset. It does not include actual or expected document text.

## Builder inputs and intercept points

| Input | Builder and guards | Intercept/precedence | Fail-open behavior |
| --- | --- | --- | --- |
| Space or `, ; : ! ?` | `EditorView.inputHandler(view, from, to, text, insert)`. Calls `insert()` for the host transaction; requires a live session, collapsed cursor at the exact token end, one host change, `input.type` (paste/other user events fail open), non-composition input, and unchanged raw token. Composes host changes with candidate replacement; maps the host selection and every host `StateEffect`; copies the public user-event, time, add-to-history, remote, and history-isolation annotations. The replacement transaction gets full history isolation. | CM6 input handler consumes eligible boundary input. The original default insertion is not dispatched separately. | Return `false` for no session, other text, a mismatched range/selection, composition, non-typing input, multiple default changes, or stale raw text. Obsidian/CM6 receives the input unchanged. |
| Plain prose Enter | A capture-phase `keydown` listener arms the active session. `EditorState.transactionFilter` accepts only the subsequent host transaction when it inserts a newline exactly at the token end and the raw token survives its changes. It composes candidate replacement after the host changes, maps selection/effects, and preserves the enumerated public annotations. | Capture listener only arms; the host key binding/default Enter still builds the transaction. The filter transforms that transaction before dispatch. | If no eligible newline arrives, if the token was changed, or the check fails, the original host transaction is returned untouched. |
| List/task/table Enter | Commits the confident candidate in a separate `input.complete` transaction with `isolateHistory("full")`, then does not cancel or synthesize the Enter event. | Capture-phase listener commits before the host key command. Obsidian receives the original Enter event and builds its ordinary continuation/row transaction. | Unknown or explicitly literal tokens remain raw; the host Enter event still runs. This route must show the two-step Undo order in the host. |
| Visible-popup Tab | Candidate keymap is `Prec.lowest`; it commits the highlighted candidate (or literal row) with no delimiter and consumes Tab only when earlier keymaps have not claimed it. | Lowest-priority keymap so a host completion/snippet can win first. | If the popup/session is absent, return `false`; host Tab retains ownership. |
| Hidden-popup Tab | If a live session exists and the panel was hidden, commit only a confident candidate in an isolated transaction during capture, then leave the event uncancelled. | Capture-phase listener before CM keymaps; host Tab receives the same event afterward. | Unknown input remains literal and the event is delegated. |

The filter maps host effects according to their registered mapping functions and preserves the mapped selection. The public transaction API exposes lookup for individual annotations but does not expose an annotation iterator; the prototype therefore cannot promise to copy annotations it does not know. This remains a production risk and favors the isolated-commit/normal-host-command fallback whenever the host transaction shape is uncertain.

Multi-change transactions are counted by the base probe as `changeRangeCount`; the Enter filter records the count on eligible and fail-open transactions. Competing completion ownership is observed through the host's `input.autocomplete` transaction and whether the probe's `l02.keymap` runs. The probe does not inspect private completion DOM or plugin internals.

## Host run ledger

| Runtime API | Source | Live Preview |
| --- | --- | --- |
| 1.8.7 | Boundary, precedence, and history checks passed | Same checks passed, including nested table cell |
| 1.13.7 | Boundary, precedence, and history checks passed | Same checks passed, including nested table cell |
| 1.15.1 | Boundary, precedence, and history checks passed | Same checks passed, including nested table cell |

Across all six runs:

- **Space, comma, and Keep English** passed the three exact text and cursor assertions at UTF-16 columns 19, 24, and 21. One Space was one isolated transaction. Undo restored raw `namaste` and removed the space. Redo restored the selected second candidate and the space.
- **Prose Enter** produced one newline in one isolated host-built document change. The selection landed at column 0 of the next line. The original host transaction had zero native effects. The probe added one position effect to the same mapping input, mapped it from UTF-16 offset 688 to 687 as the candidate replaced the longer Latin token, and dispatched it alongside the session-clearing effect. Undo restored Latin and removed the newline together. Redo restored the conversion and newline.
- **List and task Enter** ran the isolated conversion before the original host command. One press continued the bullet or unchecked task and left the cursor after its prefix. Undo first removed the continuation, then restored Latin. Redo restored conversion, then continuation.
- **Table Enter** preserved the native command in both modes. In Source, the command split the Markdown source line. In Live Preview, the host nested cell editor relayed the conversion into the parent editor and the original Enter inserted a formatted row. The parent relay carried `input.complete` but discarded the cell's isolation annotation. A transaction extender adds full isolation to that synchronous relay during the probe's structural commit. With it, the first Undo removed the added row while keeping the conversion, the second restored Latin, and the two Redos restored conversion and row in order. A literal token of the same length as the native candidate produced the same host continuation and cursor column in each mode (Source column 0, Live Preview column 25). On 1.13.7 Live Preview, the intermediate cursor columns after the first Undo and first Redo differed by one, while the text and final Redo selection matched.
- **Hidden Tab** produced an isolated candidate conversion and let Obsidian indent the line. **Competing Tab** produced the host's `input.autocomplete` transaction for the synthetic wiki link while the candidate panel was visible. The candidate keymap did not run.
- **Multiple ranges and paste** passed through. Eight two-range typing transactions left both cursors' `namaste ` literal. Pasting one space into an active session produced `input.paste` and preserved `namaste ` in all six runs.

The table probe depends on the observed synchronous relay and user-event label. The prose filter copies its known public annotations because the public API has no annotation iterator. These are compatibility constraints for production integration. Native IME sequencing and Vim remain separate feasibility tasks (L03 and L04).

## Verification

The frozen lockfile install, probe build and typecheck, local Markdown links, and `git diff --check` passed. Host results came from synthetic vaults via Chromium DevTools keyboard input and metadata traces. Context7 supplied the API documentation for CodeMirror transaction builders and effect mapping. The installed declaration pins and runtime matrix are recorded in the [L01 ledger](RESULTS.md).

The prototype rationale is recorded in the [L02 engineering note](../.agents/notes/implemented/testing/2026-12-06-l02-boundary-history.md).
