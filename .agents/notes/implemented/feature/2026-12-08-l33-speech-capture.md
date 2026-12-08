# L33 · Speech capture and safe insertion

**Status** · code implemented; L32 host/provider evidence remains open

## Problem

Speech recognition must stay separate from phonetic typing, show capability and network state before recording, keep interim hypotheses out of the document, and insert only final output at a still-valid editor location. PRD §5.5 and L33 also require explicit microphone consent, cancellation on lifecycle changes, and cleanup after failure.

## Decision

Added a capability-gated Web Speech adapter in [runtime.ts](../../../../speech/runtime.ts). It requires a secure context, the on-device `available()` API to report the selected locale as installed, and a recognizer that accepts `processLocally = true`. It does not install language resources, upload audio, or fall back to a remote recognizer. The pre-record panel shows locale capability, network state, and microphone permission state. A separate checkbox records the user's consent for each microphone session; the browser/Obsidian/OS permission request begins only when Record is selected. Since no upload route is implemented, there is no upload consent or destination.

The [capture panel](../../../../speech/capture-panel.ts) renders interim results in a temporary accessible overlay. The [capture lifecycle](../../../../speech/capture-run.ts) commits only bounded, non-empty final text after Stop and rejects errors, stale targets, permission loss, interruption, and startup/recording/stop timeouts. Cancel, app blur/backgrounding, file or active-pane changes, editor document/selection/mode changes, and unload abort the recognizer and release event handlers. Audio remains under the user agent's capture lifecycle; Lipi does not keep an audio buffer.

The [editor session bridge](../../../../editor/phonetic-typing-view.ts) captures one active editor, file, mode, document, and collapsed caret in ordinary Markdown prose. Any relevant change invalidates the target. The [insertion transaction](../../../../speech/insertion.ts) rechecks it, replaces no selected note text, preserves Markdown protection, and creates one isolated, undoable CM6 history event. Speech output bypasses the Roman transliterator.

L33 was implemented at the user's request while its dependency remained open. This does not approve a host, platform, locale, or provider. L32's installed-host, microphone, network-attribution, quality, and estimate gates remain prerequisites to support claims.

## Alternatives considered

- Default Web Speech recognition without a local-only requirement can route audio through a remote service; this path fails closed unless local processing can be required.
- A user-controlled Whisper endpoint needs separate destination disclosure, audio-upload consent, and endpoint handling; it is absent from this implementation.
- Bundled Whisper needs separate model/license, download, storage, and physical-device resource review; it remains deferred.
- Editing the editor through Obsidian's file APIs would bypass the active CM6 transaction and history; insertion uses the captured live editor view instead.

## Consequences and risks

The command may be unavailable or recording may remain disabled on runtimes without the local-only recognition API, locale, or secure context. Browser capability results and permission behavior still need installed Obsidian verification. This code does not establish recognition quality or prove provider traffic on desktop, Android, or iOS. The L32 feasibility report remains the source for the open device matrix.

## Verification

- `pnpm run typecheck` — passed.
- `pnpm run test:unit` — passed, including seven speech capability/lifecycle cases.
- `pnpm run test:cm6` — passed, including three speech insertion/session cases and undo/redo.
- `pnpm run build` — passed. Bundle audit found no remote resource references or Node/Electron runtime imports; no production language packs are staged.
- `git diff --check` — passed.
- Installed Obsidian desktop and physical iOS/Android permission, network-routing, interruption, timeout, app-background, and microphone-cleanup checks — not run; L32 remains open.
