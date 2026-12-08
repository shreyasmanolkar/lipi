# Lipi

Phonetic Typing is an offline-first phonetic typing plugin for [Obsidian](https://obsidian.md). It is designed to let people enter Latin spellings, choose a native-script candidate, and preserve Markdown structure and English text.

> **Status: development only; no public release is available.** This checkout has editor controls and a local candidate pipeline, but no cleared language packs. Built-in candidates are unavailable for Hindi, Marathi, Tamil, and Bengali; user-defined exact overrides and rules can still work offline. The desktop/mobile compatibility matrix, installed-build offline and privacy checks, language-quality sign-off, and beta remain open. Do not use this development build on a personal vault; use the synthetic vault and wait for a versioned release with published evidence.

## What Lipi is planned to do

- Accept Latin-letter input in an eligible Markdown editor and show local native-script candidates.
- Convert a word at a typing boundary, with controls to choose a candidate or keep the original Latin spelling.
- Keep language and typing state scoped to each editor pane by default.
- Work offline from first use, without requiring an account or sending typing to a service.
- Use local exact overrides, alternate spellings, literal-word exceptions, and bounded phonetic rules from the settings tab. These entries remain in ordinary plugin data and may be copied by vault sync.
- Leave protected Markdown, code, links, identifiers, and native IME composition to the editor unchanged.

The planned language profiles are separate Hindi and Marathi profiles, Tamil, and Bengali. None is release-supported until its licensed pack and independent quality review pass. Mobile controls exist in the code, but physical keyboard, IME, accessibility, and host compatibility checks remain open. A fail-closed speech capture path is under development, but no Obsidian host/provider combination is supported until the L32 runtime and privacy checks pass. Cloud suggestions are deferred and require a separate scope decision.

## Project plans

- [Product requirements and phased roadmap](docs/Obsidian_Phonetic_Transliteration_PRD.md)
- [Dependency-ordered implementation checklist](docs/implementation-list.md)
- [Current architecture](docs/architecture.md)
- [Compatibility and support status](docs/compatibility.md)
- [Privacy and data handling](docs/privacy.md)
- [Mobile verification procedure](docs/mobile-testing.md)
- [Release preparation and rollback](docs/release-readiness.md)
- [Changelog](CHANGELOG.md)
- [Development and verification workflow](.agents/workflows/development.md)
- [Agent workspace and durable notes](.agents/README.md)

## Contributing

Use Node.js 22 or newer and the pinned pnpm 12.8.1 toolchain. From a clean checkout, install only the lockfile-pinned dependencies and run the CI checks:

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run test:unit
pnpm run test:cm6
pnpm run build
```

`pnpm run build` type-checks the source, embeds any reviewed compiled packs staged at `languages/{hi,mr,ta,bn}/pack.json` (including their `NOTICE.txt` attributions), emits `main.js`, and audits the production bundle. Those assets are embedded in the ordinary `main.js` install artifact, so runtime initialization uses no network or extra asset fetch. The audit fails if Node or Electron runtime imports, bundled Obsidian/CM6/Lezer modules, unapproved external imports, remote resource references, a bundle over 8 MiB, or inconsistent manifest/version mappings are found. If a pack asset is absent, the build reports bundled candidates as unavailable for that language; this repository currently has no cleared release packs, though local user overrides and rules remain usable. The plugin imports host modules through Obsidian's editor-extension registration path; those modules stay external so the host owns their runtime identity.

The disposable vault under [tests/fixtures/vault](tests/fixtures/vault) contains synthetic Markdown only. Build the plugin, copy the fixture and install the output into a temporary vault:

```sh
pnpm run build
mkdir -p /tmp/lipi-synthetic-vault
cp -R tests/fixtures/vault/. /tmp/lipi-synthetic-vault/
mkdir -p /tmp/lipi-synthetic-vault/.obsidian/plugins/phonetic-typing
cp main.js manifest.json styles.css /tmp/lipi-synthetic-vault/.obsidian/plugins/phonetic-typing/
```

Open `/tmp/lipi-synthetic-vault` in Obsidian, enable **Phonetic Typing**, and use `Plugin smoke.md` in Source and Live Preview. Type, use Undo/Redo, open a split, disable the plugin, continue editing, and re-enable it. Normal editor input and history must keep working in every state. Repeat after restarting Obsidian if verifying unload behavior.

The manifest currently names `1.8.7` as a provisional minimum and maps development version `0.0.1` to it in `versions.json`. Neither is a release support claim. `isDesktopOnly: false` describes the browser-compatible runtime; it does not mean mobile support has passed. See the [compatibility status](docs/compatibility.md) and [L24 matrix](docs/l24-host-device-matrix.md).

CI runs the same typecheck, unit, CM6 integration, and build/audit commands after `pnpm install --frozen-lockfile`.

For the isolated L01 host probe, build and follow the synthetic-vault matrix in [probe/README.md](probe/README.md). Its trace records metadata only and does not log note text or paths.

To help with implementation:

1. Read the [PRD](docs/Obsidian_Phonetic_Transliteration_PRD.md) and the [development workflow](.agents/workflows/development.md).
2. Choose an unchecked item in the [implementation checklist](docs/implementation-list.md) whose prerequisites are complete.
3. Keep work within that task, use synthetic Markdown fixtures, and record the evidence required by its “Done when” section.
4. Run the checks documented by the affected component. For documentation-only changes, check local links and run `git diff --check`.

The project requires licensed language data, native-language review, installed-host checks, and release gates before advertising support for a platform or language. See the [privacy statement](docs/privacy.md), [release checklist](docs/release-readiness.md), and PRD for the full requirements.
