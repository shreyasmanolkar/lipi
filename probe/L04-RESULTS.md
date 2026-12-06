# L04 Vim safety results

**Status:** L04 passed on Obsidian desktop API 1.13.7.

## Signal provenance and adapter boundary

Obsidian's public editor API does not declare a Vim mode signal. Its [editor-extension communication guide](https://docs.obsidian.md/plugins/editor/communicating) documents access to CodeMirror through an untyped/internal bridge. The upstream CM6 Vim adapter assigns its legacy adapter to `view.cm`, stores mode flags in `cm.state.vim`, and listens for `vim-mode-change`. Its mode handler reflects Insert, Visual and overwrite/Replace state. This establishes upstream source provenance for the candidate signal, but not that Obsidian API 1.13.7 bundles this exact revision or preserves this shape. Sources: [CodeMirror Vim adapter source](https://github.com/replit/codemirror-vim/blob/master/packages/codemirror-vim/src/index.ts), [CodeMirror Vim core mode state](https://github.com/replit/codemirror-vim/blob/master/packages/codemirror-vim-core/vim.js).

The probe does not import a second Vim implementation or infer mode from typed `i`/`a`. It reads the actual view's legacy adapter only when present, checks the expected event lifecycle and state fields, and subscribes to `vim-mode-change`. The candidate adapter pin is Obsidian API version **1.13.7** and the upstream `view.cm.state.vim` shape. This is a private host integration, not a supported Obsidian API. Other host versions and incomplete/unrecognized states return `unknown`. The Vim-specific tested version range is **1.13.7 only**.

Conversion is allowed only when the classifier reports Vim off or a complete Insert state (`mode=insert`, `insertMode=true`, `visualMode=false`, no overwrite, and no Ctrl-O return state). Normal, Visual, Replace, command line, and unknown states reject the candidate session and let input/key handling fall through. Esc dismissal runs on the editor's capture path, marks the current token literal, and does not prevent the event or stop propagation. The same Esc is expected to reach Vim.

The adapter removes its `vim-mode-change` listener with `off`, removes its scoped keydown capture listener, clears the candidate session on mode change, and releases references when the editor view is destroyed. Runtime Vim reconfiguration is detected on view updates. Session clearing is deferred out of the update to avoid nested CodeMirror dispatch, while input guards read the current mode synchronously.

## Simulation

`pnpm run probe:vim-simulate` exercises twelve pure mode cases: Vim off, Insert, Normal, Visual, Replace, command line, Ctrl-O's temporary Normal state, an unknown mode name, unsupported host version, missing event teardown, missing Vim state, and a Vim CSS marker without the adapter. It also checks seven pure Escape-policy cases. Only off and Insert allow transliteration. These simulations do not verify that Obsidian Vim receives the first Escape.

## Obsidian host results

Obsidian desktop and runtime API **1.13.7**, Arch Linux x86_64, passed in a disposable vault with an isolated profile. Chromium DevTools drove native editor key events. Assertions checked mode, candidate visibility, exact synthetic text, cursor movement, and sanitized probe events. The tested Vim version range is **1.13.7 only**.

| Scenario | Editor mode | Observed result |
| --- | --- | --- |
| Insert and first Esc | Source and Live Preview | Typing `namaste` showed the popup. One Esc closed it, preserved the Latin token, emitted `l04.insert-escape-dismissed`, and switched Vim to Normal. A separate Insert run committed the candidate with one Space. |
| Forced unknown | Source and Live Preview | `namaste ` stayed literal with no popup. Esc exited Insert and `3h` moved three columns in Normal. |
| Normal and undo | Live Preview | `2x` deleted two characters and `u` restored them. |
| Visual | Live Preview | `vld` deleted two characters and `Vd` deleted the selected line. |
| Replace and command line | Live Preview | `Rxy` overwrote two characters. Esc exited Replace and also closed a separate `:` dialog. |
| Macro, dot-repeat, and counts | Live Preview | Recording and replay with `qaiX<Esc>q@a` produced two insertions. `iX<Esc>.` produced two and `3iX<Esc>` produced three. |
| Runtime toggle | Live Preview | Turning Vim off restored ordinary Space conversion in the same open note. Turning Vim back on restored Normal-mode deletion. |
| Probe disable and re-enable | Live Preview | All four adapter attachments across the run had matching detachments. Both remaining probe views were destroyed and the recorder tracked zero views. Vim deletion worked while disabled. Re-enabling attached the adapter again. |

The runtime exposed `view.cm.state.vim`, `on`, and `off`. The observed Insert and Replace modes had the expected overwrite flags. The command line used the legacy dialog state. Initial Normal can lack a mode label and is conservatively classified as unknown until the host reports a recognized mode.

## Checks and scope

- `pnpm run probe:vim-simulate` checks 12 mode and 7 Escape policy cases.
- `pnpm run probe:build` checks types and the emitted host imports.
- `git diff --check` checks whitespace.
- Keep the Vim adapter limited to API 1.13.7. L01 exercised 1.8.7 and 1.15.1 with Vim disabled. L06 owns the production compatibility scope and any expansion of the Vim version range.
