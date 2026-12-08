# Pack runtime, packaging and diagnostics

**Status** · implemented; L22 release evidence remains open

## Problem

The engine previously built every registered pack index synchronously, had no pack readiness or failure state, and exposed a diagnostics preference without any diagnostics controls. PRD §§4.4, 5.2 and 5.4 require offline bundled resources, safe warm-up, stale-work invalidation, graceful degradation and local-only diagnostics.

## Decision

The standard build embeds each staged `languages/<id>/pack.json` and generated `NOTICE.txt` into `main.js`; the installation has no pack fetch or sidecar-resource dependency. Runtime validation and index creation happen after a pane selects a language. Validation and index builders process bounded item counts on scheduled tasks. Each view owns its active pack request; switching language, destroying the last owner or unloading invalidates unfinished work. Without matching local user data, input handlers delegate while the pack is preparing or unavailable, which leaves warm-up text in Latin and never revisits it after readiness. L29 adds the local-data exception.

The bundle audit also emits each included pack's language, ID, version, and asset SHA-256. This lets an offline holdout report be matched to the pack bytes that were included in the release build.

After three consecutive lookup budget overruns, the local engine disables fuzzy expansion and retains exact aliases and phonetic rules. A pack exception moves it to a failed state; suggestions stay empty until the user retries from settings. Settings show readiness and retry controls and render the bundled attribution notices. Diagnostics default off, remain in memory, and aggregate fixed event names with counts and timings. Preview, clear and manual JSON download are explicit settings actions.

## Alternatives considered

- Runtime sidecar pack files or remote fetches would complicate standard Obsidian installs and make offline first use dependent on resource discovery. Packs are embedded at build time instead.
- Automatically retrying a failed pack could repeatedly interrupt editor work. Failure persists until an explicit user retry.
- Logging engine errors or lookup details could capture typed content. The diagnostics API only accepts fixed event names and durations, so tokens, candidates and paths are not representable in its export schema.

## Consequences and risks

Pack work is lazy and only uses the language active in an owning editor or the isolated settings practice field. The active pack's validation and index work yields between bounded chunks, and work without a live owner is discarded. Repeated overruns reduce candidate recall for that pack instance while preserving exact lookup and rules.

No cleared Hindi, Marathi, Tamil or Bengali release assets exist in the repository because L13/L17/L18 data review gates are still open. Consequently, the build currently embeds zero packs and reports bundled candidates unavailable for all four languages. L29 adds local user overrides and rules that remain usable without those packs. Installed offline first-use, real artifact size, physical-device behavior and Obsidian host fault/unload evidence remain outstanding; this note does not close L22.

## Verification

- `pnpm run typecheck` — passed.
- `pnpm run test:unit` — passed.
- `pnpm run test:cm6` — passed.
- `pnpm run build` — passed; bundle audit reported 0 bundled languages, `main.js` at 173,154 bytes, no Node/Electron runtime imports and no remote resources.
- The later L26 change adds per-pack identity and SHA-256 to bundle audit output. `node --check esbuild.config.mjs` passed; the release build was not rerun for that output change.
- Synthetic tests cover bounded chunks, rapid language changes, teardown, late completion, failure/retry, query exceptions, warm-up Latin preservation, repeated fuzzy overruns and diagnostics privacy. Installed Obsidian/offline-pack verification is pending because reviewed packs are unavailable.
