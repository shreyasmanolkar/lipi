# L02 boundary and history prototype

**Status** · proposed

## Problem

L02 needs host evidence for boundary insertion, Enter ownership, structural continuation, and the Undo/Redo contract before a production commit path is chosen. See PRD FR-07, FR-08, FR-12, and AT-01/02/08.

## Proposal

Use the host `EditorView.inputHandler` default transaction for Space and supported punctuation, then compose its one inserted boundary with a guarded token replacement. Preserve the host selection, map effects, copy known public annotations, and isolate the composite history event.

For plain prose Enter, keep the host-built Enter transaction and transform only when it inserts a newline at the active token end and the raw token survives. Map its selection and effects through the conversion. For list, task, and table Enter, use the tested fallback: commit in an isolated transaction during capture, then let the host receive the original Enter. Hidden-popup Tab follows the same commit-and-delegate shape. The visible candidate keymap stays at lowest precedence.

Keep the candidate set synthetic and retain Keep English as a literal choice. Fail open to the host if the token range, default-input shape, composition state, or host transaction is uncertain.

## Alternatives considered

- Transform the verified host Enter transaction: worked for plain prose on Obsidian API 1.15.1 Live Preview and preserved the host selection. The real host transaction had zero native effects, so the effect mapping path was checked with a separate synthetic position effect. The public API does not expose an iterator for unknown annotations.
- Commit before every Enter: preserves ordinary host commands, but creates the documented two-step Undo sequence for list/task/table operations. Keep this for structural lines where the host command must retain priority.
- Consume Tab for the candidate popup: the observed Obsidian wiki-link completion handled Tab first, so the candidate keymap remains lowest priority and hidden-popup Tab delegates after the candidate commit.

## Consequences and risks

The 1.15.1 Live Preview traces match the expected Space, prose Enter, structural Enter, hidden Tab, completion, and multi-range behaviors. The plain prose filter deliberately copies only listed public annotations; unknown annotation preservation is not proven. The test does not establish the candidate minimum version, Source mode, IME/mobile sequencing, or Vim behavior. L02 remains proposed until the L01 gate and remaining host matrix are resolved.

## Verification

- Synthetic Live Preview run: Obsidian API 1.15.1, desktop Linux, disposable `/tmp/lipi-host-probe-vault`.
- Exact assertions passed: `L02 space: नमस्कार |` at column 19; `L02 punctuation: नमस्ते,|` at column 24; `L02 literal: namaste |` at column 21.
- Plain Enter preserved one host change range and the mapped selection; list/task/table fallback preserved the observed host continuation and two-step Undo/Redo order. A host-only table row produced the same `| |` continuation.
- Hidden Tab produced one `input.complete` commit followed by host `input.indent`; competing completion produced `input.autocomplete` with no `l02.keymap`; eight two-range host input transactions preserved both literal lines.
- `pnpm install --frozen-lockfile`, `pnpm run typecheck`, `pnpm run probe:build`, `git diff --check`, and changed local Markdown links were checked. The frozen install passed after network permission; sandbox DNS had failed before approval.
- Detailed traces and remaining matrix: [L02 results](../../../../probe/L02-RESULTS.md); probe scenario and build instructions: [probe README](../../../../probe/README.md).
