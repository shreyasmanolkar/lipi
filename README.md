# Lipi

Lipi is an offline-first phonetic typing plugin for [Obsidian](https://obsidian.md). It is being built to help people write in native scripts using familiar Latin spellings, while preserving English text and Markdown structure.

> **Development build only. There is no public release.** This checkout contains editor controls and a local candidate engine, but no reviewed language packs. Built-in candidates are unavailable for Hindi, Marathi, Tamil, and Bengali; local user-defined words and phonetic rules can still be used. Platform compatibility, installed-build privacy and offline checks, language review, and beta testing are incomplete. Use the synthetic test vault described below; do not use this build on a personal vault.

## What this checkout contains

- Per-editor language and typing controls, commands, and settings.
- A local candidate pipeline, candidate popup, typing-boundary conversion, and recovery controls.
- Markdown context checks intended to protect code, links, identifiers, and other non-prose text.
- Local exact-word overrides, literal-word exceptions, and phonetic rules.
- A speech-capture prototype that is not a supported feature.

Hindi and Marathi are separate planned language profiles, alongside Tamil and Bengali. No language or platform is release-supported until its data, quality, and compatibility gates pass. Cloud suggestions are deferred. See [compatibility and support status](docs/compatibility.md) for current evidence and limitations.

## Development

Use Node.js 22 or newer with the pinned pnpm 12.8.1 toolchain. From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run test:unit
pnpm run test:cm6
pnpm run build
```

The build emits `main.js` and audits the bundle. Reviewed compiled packs staged under `languages/{hi,mr,ta,bn}/pack.json` are embedded in `main.js`; none are currently included in this checkout. The lockfile-pinned checks above are also run in CI.

### Synthetic Obsidian vault

The fixture at [tests/fixtures/vault](tests/fixtures/vault) contains synthetic Markdown only. To build the plugin and prepare a disposable vault:

```sh
pnpm run build
mkdir -p /tmp/lipi-synthetic-vault
cp -R tests/fixtures/vault/. /tmp/lipi-synthetic-vault/
mkdir -p /tmp/lipi-synthetic-vault/.obsidian/plugins/phonetic-typing
cp main.js manifest.json styles.css /tmp/lipi-synthetic-vault/.obsidian/plugins/phonetic-typing/
```

Open `/tmp/lipi-synthetic-vault` in Obsidian, enable **Phonetic Typing**, and use `Plugin smoke.md` in Source and Live Preview. Check ordinary editing, Undo/Redo, split panes, and editing after disabling and re-enabling the plugin. The [release checklist](docs/release-readiness.md) describes the full install and upgrade evidence required before release.

For the isolated L01 host probe, follow [probe/README.md](probe/README.md). Its trace records metadata only and does not log note text or paths.

## Project documentation

- [Product requirements and roadmap](docs/Obsidian_Phonetic_Transliteration_PRD.md)
- [Implementation checklist](docs/implementation-list.md)
- [Architecture](docs/architecture.md)
- [Compatibility and support status](docs/compatibility.md)
- [Privacy and data handling](docs/privacy.md)
- [Mobile verification procedure](docs/mobile-testing.md)
- [Release preparation and rollback](docs/release-readiness.md)
- [Changelog](CHANGELOG.md)
- [Development workflow](.agents/workflows/development.md)
- [Agent workspace and durable notes](.agents/README.md)

## Contributing

Read the [PRD](docs/Obsidian_Phonetic_Transliteration_PRD.md) and [development workflow](.agents/workflows/development.md), then choose an item in the [implementation checklist](docs/implementation-list.md) whose prerequisites are complete. Keep test data synthetic, follow the affected component's verification steps, and record required evidence before marking work complete. For changes involving supported behavior, keep the PRD and compatibility documentation aligned with the evidence.

Language packs require licensed data and native-language review. Do not advertise platform or language support until the corresponding [release gates](docs/release-readiness.md) pass.

## License

The plugin code is licensed under the [MIT License](LICENSE). Language-pack data is licensed separately; see [notices](NOTICE.md).
