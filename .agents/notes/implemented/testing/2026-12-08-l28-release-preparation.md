# L28 · Release preparation

**Status:** Documentation and preflight preparation implemented; L28 remains open. L24–L27 have not closed, so there is no release candidate to tag, smoke-test, or submit. See [release readiness](../../../../docs/release-readiness.md) and the [implementation checklist](../../../../docs/implementation-list.md).

## Decision

Prepare a complete and candid release documentation set while keeping unsupported claims out of the README and manifest notes. Do not create a tag, upload artifacts, or submit the current packless build. The missing physical host/device, installed privacy/performance, licensed pack, native-review, beta, and P0/P1 evidence is part of the release contract, not documentation that can be inferred from source checks.

The manifest keeps `isDesktopOnly: false` because the runtime uses browser-compatible APIs and no Node/Electron imports. That value describes runtime capability; it does not certify mobile support. The release remains blocked until L24 provides evidence for advertised platforms or an approved PRD scope decision changes the supported set.

## Changes

- Added a root MIT license and a separate data-notice statement reflecting the approved code/data licensing split.
- Added the unreleased changelog, architecture, compatibility, privacy, mobile procedure, and release operations runbook.
- Added a GitHub bug-report form that requests synthetic examples and explicitly rejects private vault content.
- Updated the README and implementation checklist to distinguish a development build from supported released scope.
- Checked the official Obsidian community plugin registry snapshot dated 2026-12-08; no exact `phonetic-typing` ID or `Phonetic Typing` display-name match was present. This must be repeated before submission because availability can change.
- Re-read the current [developer policies](https://docs.obsidian.md/community-directory/developer-policies), [submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins), and [submission guide](https://docs.obsidian.md/Plugins/Releasing/Submit%20your%20plugin). Submission requires a public GitHub release with the version-matched binary assets and a committed default-branch manifest; the maintainer account action remains pending.
- The first unit run exposed a validation evaluator defect: `evaluateValidationCorpus` called confidence scoring without the policy attached to the pack. It now passes and reports the pack's confidence policy for each validation slice.

## Verification

- `pnpm install --frozen-lockfile` — passed with pnpm 12.8.1.
- `pnpm run typecheck` — passed.
- `pnpm run test:unit` — passed, 7 test files. The initial run found the validation confidence-policy defect described above; the final run passed.
- `pnpm run test:cm6` — passed, 10 integration files.
- `pnpm run build` — passed. Audit reported 173,154 bytes, 0 bundled host modules, 0 Node/Electron runtime imports, 0 remote resource references, and 0 bundled languages. The warning that `hi`, `mr`, `ta`, and `bn` are Latin-only is expected and blocks release packaging.
- `git diff --check` — passed. A local path/anchor scan passed for links in the edited Markdown files.

No L24–L27 evidence, installed clean-install/upgrade smoke, matching Git tag, public GitHub artifact, community-directory submission, or review response is claimed.
