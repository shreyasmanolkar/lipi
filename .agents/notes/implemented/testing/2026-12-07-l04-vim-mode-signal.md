# Guard the Vim probe with a version pin

**Status** · implemented in the feasibility probe.

## Decision

Use the private per-view CodeMirror Vim state and event on the tested Obsidian API 1.13.7. Require a complete Insert state before offering conversion in Vim. Unknown mode yields to editor commands. Observe Esc in capture to dismiss the candidate and allow the same event to reach Vim.

## Consequences and verification

CodeMirror forbids dispatch during a view update. Defer candidate clearing on mode transitions and check the live mode before processing input. Obsidian can initialize Normal without a mode label. Treat that state as unknown.

The disposable host matrix verified first Esc and forced unknown behavior in Source and Live Preview, plus Vim commands, runtime toggling, and listener teardown. L06 owns the production version scope. See [L04 results](../../../../probe/L04-RESULTS.md).
