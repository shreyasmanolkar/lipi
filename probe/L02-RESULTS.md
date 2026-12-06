# L02 boundary and history results

**Status:** prototype implemented; one actual host run recorded. Obsidian API 1.15.1 Live Preview passes the scenarios below. L02 remains open because L01 is still open and the minimum-version, installed-package, and Source-mode runs are pending in the matrix.

## Prototype contract

The prototype uses only the `Host-Probe.md` synthetic fixture. Candidate data is intentionally tiny and synthetic: raw `namaste` previews `नमस्ते`, `नमस्कार`, and `प्रणाम`, followed by **Keep English**. Only this raw token is considered confident for automatic conversion. No typed text or note content is written to the trace.

The in-memory exact assertions are:

| Fixture | Exact expected text | Cursor assertion |
| --- | --- | --- |
| Space, candidate 2 | `L02 space: नमस्कार |` | Immediately before `|`, after one inserted ASCII space |
| Comma, candidate 1 | `L02 punctuation: नमस्ते,|` | Immediately before `|`, after the comma |
| Keep English + Space | `L02 literal: namaste |` | Immediately before `|`, after one inserted ASCII space |

The trace emits assertion ID, pass/fail, UTF-16 line/cursor lengths, and cursor offset. It does not include actual or expected document text.

## Builder inputs and intercept points

| Input | Builder and guards | Intercept/precedence | Fail-open behavior |
| --- | --- | --- | --- |
| Space or `, ; : ! ?` | `EditorView.inputHandler(view, from, to, text, insert)`. Calls `insert()` for the host transaction; requires a live session, collapsed cursor at the exact token end, one host change, `input.type` (paste/other user events fail open), non-composition input, and unchanged raw token. Composes host changes with candidate replacement; maps the host selection and every host `StateEffect`; copies the public user-event, time, add-to-history, remote, and history-isolation annotations. The replacement transaction gets full history isolation. | CM6 input handler consumes eligible boundary input. The original default insertion is not dispatched separately. | Return `false` for no session, other text, a mismatched range/selection, composition, non-typing input, multiple default changes, or stale raw text. Obsidian/CM6 receives the input unchanged. |
| Plain prose Enter | A capture-phase `keydown` listener arms the active session. `EditorState.transactionFilter` accepts only the subsequent host transaction when it inserts a newline exactly at the token end and the raw token survives its changes. It composes candidate replacement after the host changes, maps selection/effects, and preserves the enumerated public annotations. | Capture listener only arms; the host key binding/default Enter still builds the transaction. The filter transforms that transaction before dispatch. | If no eligible newline arrives, if the token was changed, or the check fails, the original host transaction is returned untouched. |
| List/task/table Enter | Commits the confident candidate in a separate `input.complete` transaction with `isolateHistory("full")`, then does not cancel or synthesize the Enter event. | Capture-phase listener commits before the host key command. Obsidian receives the original Enter event and builds its ordinary continuation/row transaction. | Unknown or explicitly literal tokens remain raw; the host Enter event still runs. This route must show the two-step Undo order in the host. |
| Visible-popup Tab | Candidate keymap is `Prec.lowest`; it commits the highlighted candidate (or literal row) with no delimiter and consumes Tab only when earlier keymaps have not claimed it. | Lowest-priority keymap so a host completion/snippet can win first. | If the popup/session is absent, return `false`; host Tab retains ownership. |
| Hidden-popup Tab | If a live session exists and the panel was hidden, commit only a confident candidate in an isolated transaction during capture, then leave the event uncancelled. | Capture-phase listener before CM keymaps; host Tab receives the same event afterward. | Unknown input remains literal and the event is delegated. |

The filter can map and preserve all `StateEffect`s and the resulting selection. The public transaction API exposes lookup for individual annotations but does not expose an annotation iterator; the prototype therefore cannot promise to copy annotations it does not know. This remains a production risk and favors the isolated-commit/normal-host-command fallback whenever the host transaction shape is uncertain.

Multi-change transactions are counted by the base probe as `changeRangeCount`; the Enter filter records the count on eligible and fail-open transactions. Competing completion ownership is observed through the host's `input.autocomplete` transaction and whether the probe's `l02.keymap` runs. The probe does not inspect private completion DOM or plugin internals.

## Host run ledger

| Host/runtime | Mode | Result |
| --- | --- | --- |
| Updated desktop AppImage, Obsidian API 1.15.1 | Live Preview | Ran all L02 scenarios below in the disposable synthetic vault. |
| Obsidian API 1.8.7 minimum | Source and Live Preview | Pending; L01 remains open. |
| Installed Obsidian package 1.13.7-1 | Source and Live Preview | Pending; L01 remains open. |
| Obsidian API 1.15.1 | Source | Pending. |

### Obsidian API 1.15.1 · Live Preview

- **Space, punctuation, and literal:** the candidate panel showed three candidates, Keep English, and Hide. Selecting candidate 2 and pressing Space once produced `L02 space: नमस्कार |` at UTF-16 column 19. Typing `namaste,` produced `L02 punctuation: नमस्ते,|` at column 24. Selecting Keep English then pressing Space produced `L02 literal: namaste |` at column 21. All three in-memory exact assertions passed. The Space transaction had one change range and `isolateHistory("full")`; one Undo restored `namaste|` and removed the space, and one Redo restored the native candidate plus one space.
- **Plain prose Enter:** one Enter produced `L02 prose Enter: नमस्ते` followed by the fixture marker on the next line. The filter recorded `l02.enter-filter-preserved`; the real host transaction had one change range and zero native effects. The host selection was mapped to the start of the continuation line. A mapping probe passed a synthetic position through the same replacement mapping (688 → 687); it did not add that effect to Obsidian's transaction. Undo once returned raw `namaste` and removed the newline together; Undo twice removed the raw typing. Redo restored raw typing, then the converted line and newline.
- **List and task Enter:** each single Enter first dispatched one isolated `input.complete` conversion, then the uncancelled host Enter built one change-range transaction. Obsidian continued the list as `- |` and the task as `- [ ] |`. The host keydown was not prevented at capture; it was handled by the host by bubble (`defaultPrevented: true`). Undo once removed only the host continuation, leaving the native word; Undo twice restored `namaste`. Redo restored the conversion, then the host continuation.
- **Table Enter:** a host-only baseline on a sibling table row split it into the original row and a new `| |` row. With `namaste` active, the fallback converted the word before the same host Enter operation; the resulting previous row was `| L02 table Enter: नमस्ते` and the new row was `| |`. The host produced one change range. Undo/Redo followed the same two-step fallback order as list/task Enter.
- **Hidden Tab:** after hiding the candidate panel, one Tab committed `नमस्ते` in an isolated transaction, then Obsidian handled the uncancelled Tab as `input.indent`. The final line began with one tab: `\tL02 hidden Tab: नमस्ते|`.
- **Competing completion:** with the candidate panel visible and `[[namaste` before the marker, Tab produced `[[namaste]]|` and a host `input.autocomplete` transaction. The probe's candidate keymap did not run. The host completion therefore won this observed Tab case.
- **Multi-change:** the harness placed two selections in the real editor, then sent `namaste ` through host input. All eight resulting `input.type` transactions reported two change ranges; both fixture lines remained literal as `namaste |`.

These traces validate the prototype's precedence and the multi-cursor pass-through on this host. They do not establish the minimum supported Obsidian version. This run did not inject active-session paste or IME composition input, so those fail-open guards are typechecked but not host-trace verified. The real host's plain Enter transaction had no native effects; the synthetic position mapping probe exercises the effect-mapping code path without claiming that Obsidian supplied an effect. The public transaction API also provides no iterator for unknown annotations, so the filter only copies its listed public annotations. Keep the host-priority fallback for structural Enter and fail open whenever transaction shape or annotations cannot be preserved safely.

## Build and verification

- Context7 CodeMirror reference served the current API because 6.38.6 was not indexed. It documents the `inputHandler` default-transaction callback, transaction specs, effect/selection mapping, and `isolateHistory` behavior.
- `pnpm run typecheck` — passed with the final non-typing-input and composition fail-open guards.
- `pnpm run probe:build` — passed; emitted CommonJS bundle with host imports externalized.
- Real-host scenarios — passed on Obsidian API 1.15.1 Live Preview as listed above. Source mode and the candidate minimum remain unverified.
- Host launch and trace capture used only `/tmp/lipi-host-probe-vault` and synthetic text; no personal vault content was used.

The rationale and remaining production risks are recorded in the [proposed L02 engineering note](../.agents/notes/proposed/testing/2026-12-06-l02-boundary-history.md).
