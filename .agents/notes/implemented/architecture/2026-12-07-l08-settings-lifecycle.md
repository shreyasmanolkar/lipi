# L08 · Settings and editor lifecycle

**Status** · implemented

## Problem

The L07 scaffold had no persisted settings contract or live editor reconfiguration. L08 needs safe defaults and recovery, with preference changes taking effect in open panes without rewriting their documents. See [FR-05](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#31-onboarding-language-toggle-and-ownership), [settings contract](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#36-settings-contract), and [AT-14/15](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#64-acceptance-and-validation-suite).

## Decision

Store settings in a schema-versioned envelope. Schema v1 is validated strictly; v0 and recognized unversioned settings migrate to v1 while retaining the prior parsed object as a recovery copy. Invalid or unsupported parsed data uses safe defaults and remains visible in the settings tab. The first user save keeps that backup in the envelope. If Obsidian cannot parse the data file at all, do not overwrite it through `saveData` because `loadData` did not provide the original bytes.

Defaults start new panes in EN, keep state per pane, enable all four native language packs, and turn on every context bypass group. The default native language remains Hindi, matching the PRD; native mode is opt-in.

The registered CM6 extension uses a `Compartment` and settings `StateField`. Reconfiguration updates open panes with non-document transactions, while the field’s current value seeds panes created later. It emits `editorSettingsChanged` so session state can cancel transient work when L09 adds it. A view keeps its selected language unless that language is disabled. Each `ViewPlugin.destroy` removes its view from the reconfiguration registry. Settings controls use Obsidian components, and there are no plugin-owned global DOM handlers, pack jobs, or diagnostic workers yet.

## Consequences and risks

Parsed invalid settings can be copied from the recovery area and are preserved through subsequent saves until explicitly cleared. Unparseable JSON cannot be recovered through Obsidian’s supported `loadData` API; the plugin leaves it untouched and blocks settings writes for that session.

The editor configuration foundation is ready for L09 session state to observe reconfiguration and cancel in-flight sessions. There are no active composition/session or pack/diagnostic workers in this scaffold yet. The existing CM6 view cleanup is idempotent and tested across repeated construction/destruction. An installed Obsidian disable/re-enable run was not repeated for this slice; the earlier L07 host smoke covers the plugin registration path.

## Verification

- `pnpm install --frozen-lockfile` — passed on retry after sandbox DNS blocked the first attempt; no packages were downloaded.
- `pnpm run typecheck` — passed.
- `pnpm run test:unit` — passed; fresh, migration, invalid-data, and validator cases covered.
- `pnpm run test:cm6` — passed; open and future pane settings, note preservation, and repeated view teardown covered.
- `pnpm run build` — passed; bundle audit found no duplicate host imports, bundled host modules, Node/Electron imports, or remote resources.
- `git diff --check` — passed.
- Installed-host disable/re-enable smoke — not rerun; see lifecycle evidence above.
