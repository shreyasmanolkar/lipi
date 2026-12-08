# Release preparation and operations

**Current state:** Release blocked. L24–L26 are open, L27 has preparation materials but no beta run, and no public tag or release artifact exists. This document is a gated runbook, not evidence that a release is ready.

## Required gates

Do not create a public release or submit the plugin until all of these are true for the exact candidate commit:

- L23 integrity regression checks pass and L24 records passing P0/P1 results for each platform, editor mode, accessibility, and plugin combination being advertised. Set `minAppVersion`, the support matrix, and mobile eligibility from that evidence.
- L25 records installed performance and online/blocked-network results, including fresh install and upgrade. The released bundle meets the size budget and all advertised packs work offline from first use.
- L26 has cleared data provenance, independent holdouts, passing per-language thresholds, and native reviewer approval for each advertised language.
- L27's private acceptance/beta procedure has run on the exact verified artifact, P0/P1 issues are resolved, and the aggregate metric report is attached. Pending metrics must remain clearly pending.
- There are zero unresolved data-loss or other P0/P1 issues. Any scope reduction has an approved PRD decision and matching release documentation.

Current supporting records: [L24 matrix](l24-host-device-matrix.md), [L25 report](l25-performance-privacy.md), [L26 language report](language-quality-report.md), and [L27 beta report](l27-private-beta.md).

## Build and package checks

From the exact release commit, use the pinned toolchain and lockfile:

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run test:unit
pnpm run test:cm6
pnpm run build
```

The build audit must confirm unique local pack IDs, no Node/Electron runtime imports, no bundled host modules, no remote resource references, package size within budget, and matching `package.json`, `manifest.json`, and `versions.json` values. A successful packless development build is not a release build.

Before release, refresh the community registry and submission rules. Recheck that the plugin ID and display name are unique, permitted, short, descriptive, and consistent across the manifest, installation directory, documentation, and release. Keep the manifest at the repository default branch's HEAD before submitting.

The current community registry snapshot checked on 2026-12-08 contains no exact `phonetic-typing` ID or `Phonetic Typing` name match. The ID uses lowercase letters and hyphens and does not contain `obsidian`; the name uses Basic Latin and does not include the word “Plugin.” This is a dated snapshot, not a guarantee of availability at submission time. Official [developer policies](https://docs.obsidian.md/community-directory/developer-policies), [submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins), and [submission guide](https://docs.obsidian.md/Plugins/Releasing/Submit%20your%20plugin) must be checked again immediately before submission.

## Version, tag, and attached files

For each release, set a SemVer `x.y.z` in `package.json` and `manifest.json`. Ensure `versions.json` maps that version to the evidence-based `minAppVersion`. Create a GitHub release whose tag exactly matches `manifest.json:version`; upload `main.js`, `manifest.json`, and `styles.css` as binary assets. Record the source commit, build date/toolchain, artifact SHA-256 hashes, bundled pack IDs/versions/hashes, and data notices in the release description or linked report.

Run the install smoke on an isolated synthetic vault before submission:

1. For clean install, copy exactly the release assets into `.obsidian/plugins/phonetic-typing/`, open the vault, enable the plugin, and verify startup, offline pack readiness, typing, candidate choice, literal preservation, recovery, Undo/Redo, and unload.
2. For upgrade, begin with the prior published artifact and synthetic settings. Install the candidate release without editing note contents. Verify settings migration, existing notes, disable/re-enable, rollback, and offline typing. Keep the previous artifact and settings backup.
3. Record host version, OS/device, editor mode, network state, exact artifacts/hashes, synthetic scenarios, result, and tester. Any P0/P1 failure blocks publication.

No installed-host smoke result is currently recorded. The checked-in `main.js` is ignored build output and must not be treated as a release asset without being rebuilt and audited from the tagged commit.

## Rollback and settings backup

Before installing or upgrading, back up the vault and the current plugin files. Export or copy the plugin's Obsidian data file (`.obsidian/plugins/phonetic-typing/data.json`) while Obsidian is closed, and retain the exact prior `main.js`, `manifest.json`, and `styles.css`. Store backups outside synced/public issue attachments if they contain private settings.

If behavior is wrong but the editor is intact, set the active pane to EN if possible, then disable Phonetic Typing in Obsidian's Community Plugins settings. To roll back, leave it disabled or restore the known-good plugin files and matching settings backup; restart Obsidian and verify the plugin remains disabled until deliberately re-enabled. Never use a plugin upgrade or rollback to rewrite note contents. Restore damaged note text from editor history, vault backups, or version history; do not attempt reverse transliteration.

## Critical integrity defect response

If text disappears, changes outside the active token, composition is corrupted, protected Markdown changes, or undo cannot restore exact input:

1. Stop typing and stop trying conversions in the affected editor. If the editor is responsive, choose EN, then disable the plugin.
2. Preserve the affected note using the user's normal vault backup/version-history workflow. Do not edit the note to reproduce the issue.
3. The maintainer classifies this as P0, pauses beta/release distribution, posts a clear stop-use advisory, and prepares a patched artifact. There is no remote kill switch or automatic update.
4. Reproduce with a minimal synthetic note, fix the cause, rerun the affected L23–L26 checks and installed smoke scenarios, then publish a versioned fix and rollback guidance before asking users to re-enable.

## Issue reports

Ask for plugin version, Obsidian version, OS/device, editor mode, language profile, steps, expected and observed behavior, and a minimal synthetic Markdown example. Never request a vault, private note text, credentials, or screenshots containing personal content. Use the [bug report template](../.github/ISSUE_TEMPLATE/bug_report.yml).

## Community directory submission

After the public GitHub repository and exact release are ready, the maintainer signs in to the Obsidian Community directory with their Obsidian account, links the GitHub account, and adds the plugin. The directory reads the committed manifest at the default branch's HEAD. The maintainer resolves automated review feedback through a new incremented release and updates the published support/known-limit documentation with each release. No submission or review response has occurred for this development checkout.
