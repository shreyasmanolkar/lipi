# Privacy and data handling

Lipi is designed for local, offline typing. It has no account requirement, payment requirement, or cloud suggestion service in the current release baseline. Cloud suggestions are deferred. Speech capture code is present in this development checkout but remains unsupported pending the L32 host and provider checks.

## Current data behavior

- Text input and candidate generation are handled locally. The plugin does not need to scan the vault.
- Settings are persisted through Obsidian's plugin data mechanism. Vault synchronization may copy that data if the user has enabled a sync service; settings should be treated as ordinary vault data.
- Local exact overrides, aliases, literal-word entries, and phonetic rules are stored in the same plugin settings file. They stay on device during normal use, contain user supplied words, and are not encrypted secret storage. Vault sync or a manual settings export may copy them.
- Raw typing sessions and recovery records are temporary editor state and are cleared when the relevant session ends.
- Optional diagnostics are disabled by default. They retain aggregate fixed-event counts and timings in memory until cleared or the plugin unloads. Export is manual and previewable. The diagnostic schema does not accept note text, candidates, or paths.
- There is no automatic telemetry, remote code loading, self-update mechanism, or network-based pack fetch in the current implementation.

## Speech capture development path

The optional capture command is enabled only when the runtime reports an installed on-device recognition locale in a secure context and accepts `processLocally = true`. Lipi has no audio-upload endpoint, remote recognizer, model download, or network fallback. Before recording, the panel shows local capability, microphone permission state, and network state; a separate checkbox records consent for microphone access, and the host or operating system may then show its own permission prompt. Since no upload route exists, there is no audio-upload consent or destination to configure.

Interim hypotheses stay in the temporary overlay. Lipi inserts only a bounded final transcript, in one undoable transaction, if the original editor, file, mode, document, and caret are still valid. Cancel, app blur/backgrounding, editor changes, permission loss, errors, and timeouts abort recognition and discard the session. Installed-host routing, permission lifecycle, and audio cleanup have not been verified on physical devices; do not treat this path as a supported speech feature until L32 closes. OS dictation remains independent.

## Evidence limits

The build audit and source inspection currently report no explicit remote-resource references or Node/Electron runtime imports. This is not an installed-host network capture. L25's online-versus-blocked request attribution, fresh-install/upgrade exercise, and offline first-use checks remain open. Do not present zero installed plugin traffic as independently verified until those captures are recorded.

## Language data

No production language pack is currently staged. If packs are added, their source, license, attribution, modifications, and redistribution terms will be documented separately from the MIT-licensed plugin code. See [NOTICE](../NOTICE.md) and the [corpus plan](corpus-plan.md).

## Support reports

Do not send vaults, notes, personal typing, credentials, or screenshots containing private content. Use a minimal synthetic Markdown example and report the plugin/Obsidian version, operating system/device, editor mode, and steps to reproduce. See the [bug report template](../.github/ISSUE_TEMPLATE/bug_report.yml).
