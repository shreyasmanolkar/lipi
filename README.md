# Lipi

Lipi is a proposed offline-first phonetic typing plugin for [Obsidian](https://obsidian.md). It is intended to let people write in an Indic language using familiar Latin spellings, choose a native-script candidate, and keep Markdown syntax and English text intact.

> **Project status: active development.** The build includes pane-scoped input sessions, a local candidate/commit pipeline, recovery controls, settings onboarding, desktop commands/status UI and mobile editor controls. Bundled language data, installed Obsidian, physical-device and release-matrix evidence is still pending; see the implementation checklist before treating any platform or language as release-supported.

## What Lipi is planned to do

- Accept Latin-letter input in an eligible Markdown editor and show local native-script candidates.
- Convert a word at a typing boundary, with controls to choose a candidate or keep the original Latin spelling.
- Keep language and typing state scoped to each editor pane by default.
- Work offline from first use, without requiring an account or sending typing to a service.
- Leave protected Markdown, code, links, identifiers, and native IME composition to the editor unchanged.

The proposed first release covers separate Hindi and Marathi profiles, Tamil, and Bengali. Language data and native review gates remain open for advertised-quality claims. Mobile controls are implemented while physical keyboard and IME checks remain open. Speech is a later phase; cloud suggestions are deferred and require a separate scope decision.

## Project plans

- [Product requirements and phased roadmap](docs/Obsidian_Phonetic_Transliteration_PRD.md)
- [Dependency-ordered implementation checklist](docs/implementation-list.md)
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

`pnpm run build` type-checks the source, embeds any reviewed compiled packs staged at `languages/{hi,mr,ta,bn}/pack.json` (including their `NOTICE.txt` attributions), emits `main.js`, and audits the production bundle. Those assets are embedded in the ordinary `main.js` install artifact, so runtime initialization uses no network or extra asset fetch. The audit fails if Node or Electron runtime imports, bundled Obsidian/CM6/Lezer modules, unapproved external imports, remote resource references, a bundle over 8 MiB, or inconsistent manifest/version mappings are found. If a pack asset is absent, the build reports that language as Latin-only; this repository currently has no cleared release packs. The plugin imports host modules through Obsidian's editor-extension registration path; those modules stay external so the host owns their runtime identity.

The disposable vault under [tests/fixtures/vault](tests/fixtures/vault) contains synthetic Markdown only. Build the plugin, copy the fixture and install the output into a temporary vault:

```sh
pnpm run build
mkdir -p /tmp/lipi-synthetic-vault
cp -R tests/fixtures/vault/. /tmp/lipi-synthetic-vault/
mkdir -p /tmp/lipi-synthetic-vault/.obsidian/plugins/phonetic-typing
cp main.js manifest.json styles.css /tmp/lipi-synthetic-vault/.obsidian/plugins/phonetic-typing/
```

Open `/tmp/lipi-synthetic-vault` in Obsidian, enable **Phonetic Typing**, and use `Plugin smoke.md` in Source and Live Preview. Type, use Undo/Redo, open a split, disable the plugin, continue editing, and re-enable it. Normal editor input and history must keep working in every state. Repeat after restarting Obsidian if verifying unload behavior.

The candidate minimum is `1.8.7`; it remains provisional until the L06 compatibility review is complete. The manifest permits mobile installation so the L21 controls can be exercised there; physical mobile input/composition checks remain open under L03/L24. `versions.json` maps plugin version `0.0.1` to that minimum, following Obsidian's version fallback format.

CI runs the same typecheck, unit, CM6 integration, and build/audit commands after `pnpm install --frozen-lockfile`.

For the isolated L01 host probe, build and follow the synthetic-vault matrix in [probe/README.md](probe/README.md). Its trace records metadata only and does not log note text or paths.

To help with implementation:

1. Read the [PRD](docs/Obsidian_Phonetic_Transliteration_PRD.md) and the [development workflow](.agents/workflows/development.md).
2. Choose an unchecked item in the [implementation checklist](docs/implementation-list.md) whose prerequisites are complete.
3. Keep work within that task, use synthetic Markdown fixtures, and record the evidence required by its “Done when” section.
4. Run the checks documented by the affected component. For documentation-only changes, check local links and run `git diff --check`.

All implementation tasks remain open until their acceptance evidence is complete. The project requires licensed language data and native-language review before advertising support for a language. See the PRD for the proposed privacy, safety, quality, and release gates.
