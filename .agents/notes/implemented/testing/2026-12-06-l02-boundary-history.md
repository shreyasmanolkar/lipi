# L02 boundary and history prototype

**Status** · implemented

## Problem

L02 needs host evidence for boundary insertion, Enter ownership, structural continuation, and the Undo/Redo contract before a production commit path is chosen. See PRD FR-07, FR-08, FR-12, and AT-01/02/08.

## Decision

Use the host `EditorView.inputHandler` default transaction for Space and supported punctuation, then compose its one inserted boundary with a guarded token replacement. Preserve the host selection, map effects, copy known public annotations, and isolate the composite history event.

For plain prose Enter, keep the host-built Enter transaction and transform only when it inserts a newline at the active token end and the raw token survives. Map its selection and effects through the conversion. For list, task, and table Enter, use the tested fallback: commit in an isolated transaction during capture, then let the host receive the original Enter. Hidden-popup Tab follows the same commit-and-delegate shape. The visible candidate keymap stays at lowest precedence.

Keep the candidate set synthetic and retain Keep English as a literal choice. Fail open to the host if the token range, default-input shape, composition state, or host transaction is uncertain.

## Alternatives considered

- Transform the verified host Enter transaction: worked for plain prose on Obsidian API 1.15.1 Live Preview and preserved the host selection. The host transaction had zero native effects. The probe passed a synthetic position effect through the same mapping and verified its presence in the dispatched Enter transaction. The public API does not expose an iterator for unknown annotations.
- Commit before every Enter: preserves ordinary host commands, but creates the documented two-step Undo sequence for list/task/table operations. Keep this for structural lines where the host command must retain priority.
- Consume Tab for the candidate popup: the observed Obsidian wiki-link completion handled Tab first, so the candidate keymap remains lowest priority and hidden-popup Tab delegates after the candidate commit.

## Consequences and risks

The nested table cell commit can produce a synchronous parent transaction that retains the user-event label and loses history isolation. While dispatching a structural conversion, the probe isolates that relayed transaction so the original host Enter has its own history entry. Production integration must account for host differences in the relay and the prose filter’s limited annotation access. IME and Vim verification are tracked in L03 and L04.

## Verification

Exact boundaries, cursor positions, history order, Tab precedence, paste and multiple ranges passed in Source and Live Preview on Obsidian API 1.8.7, 1.13.7, and 1.15.1. Table Enter matched a same-cell literal baseline in each mode. See the [L02 results](../../../../probe/L02-RESULTS.md) and [probe instructions](../../../../probe/README.md).
