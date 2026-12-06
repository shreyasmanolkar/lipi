# L07 · Production scaffold and bundle boundary

**Status** · implemented scaffold; L07 acceptance remains open pending L06 and installed-host evidence.

## Problem

The disposable L01–L04 probe established an Obsidian-compatible TypeScript entry point and host-module external list, but the repository had no production build configuration, CI checks, production bundle audit, or fixture vault. PRD §§4.1, 4.4, 6.2 require host module identity to be preserved and Node/Electron APIs and runtime downloads to stay out of the shipped bundle.

## Decision

Keep `main.ts` on Obsidian's `registerEditorExtension` path. Build a browser-targeted CommonJS `main.js` for ES2021 and externalize Obsidian, CM6, Lezer, Electron, and Node builtins following the host probe's sample configuration. The production bundle audit permits only the listed host modules as external imports and rejects Node/Electron runtime imports, bundled host package copies, remote resources, and inconsistent version metadata.

Provide dependency-free Node test commands for scaffold metadata/fixture checks and a real CM6 state/history check. CI installs from the frozen pnpm lockfile and runs typecheck, unit tests, CM6 integration tests, and the audited build. The synthetic vault contains only repository-authored Markdown.

The manifest keeps `1.8.7` as the provisional candidate minimum, maps plugin `0.0.1` to it in `versions.json`, and declares desktop-only while physical mobile checks remain open. This follows the existing PRD mobile gate and does not claim the beta compatibility floor is frozen.

## Alternatives considered

- Reuse the probe build script directly: rejected because it writes probe output and metadata into the disposable probe tree, not the production plugin root.
- Add a browser DOM emulator or third-party test runner: not needed for the current scaffold; the pinned CM6 state/history API can be exercised without a DOM and Node's built-in test runner keeps the lockfile unchanged.

## Consequences and risks

The production artifact is reproducible with the current pinned toolchain and builds only the existing lifecycle scaffold. The unit suite checks scaffold metadata and fixture coverage; the CM6 check exercises host-compatible document history, not an installed Obsidian view. The disable/re-enable editor smoke still requires an interactive desktop host. L06 also remains open for physical mobile IME evidence and language corpus review, so L07 cannot be closed and mobile support is not advertised.

## Verification

- `pnpm install --frozen-lockfile` — passed.
- `pnpm run typecheck` — passed.
- `pnpm run test:unit` — passed.
- `pnpm run test:cm6` — passed.
- `pnpm run build` — passed; audit reported external `obsidian` and `@codemirror/view`, with zero bundled host modules, Node/Electron imports, and remote resource references.
- `pnpm run probe:vim-simulate` and `pnpm run probe:build` — passed.
- `git diff --check` — passed.
- Installed-host disable/re-enable smoke — not run. Obsidian is installed, but this environment could not connect to a running main process and the Electron launch failed under the available display/sandbox environment.
