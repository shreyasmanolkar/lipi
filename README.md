# Lipi

Lipi is a proposed offline-first phonetic typing plugin for [Obsidian](https://obsidian.md). It is intended to let people write in an Indic language using familiar Latin spellings, choose a native-script candidate, and keep Markdown syntax and English text intact.

> **Project status: planning.** This repository currently contains the product and engineering plans only. There is no plugin runtime, installable build, build configuration, or automated test suite yet. The behavior below describes the proposal, not shipped functionality.

## What Lipi is planned to do

- Accept Latin-letter input in an eligible Markdown editor and show local native-script candidates.
- Convert a word at a typing boundary, with controls to choose a candidate or keep the original Latin spelling.
- Keep language and typing state scoped to each editor pane by default.
- Work offline from first use, without requiring an account or sending typing to a service.
- Leave protected Markdown, code, links, identifiers, and native IME composition to the editor unchanged.

The proposed first release covers separate Hindi and Marathi profiles, Tamil, and Bengali. Later plans cover additional language packs and advanced mobile features. Speech is a later phase; cloud suggestions are deferred and require a separate scope decision. These are roadmap goals, not current capabilities.

## Project plans

- [Product requirements and phased roadmap](docs/Obsidian_Phonetic_Transliteration_PRD.md)
- [Dependency-ordered implementation checklist](docs/implementation-list.md)
- [Development and verification workflow](.agents/workflows/development.md)
- [Agent workspace and durable notes](.agents/README.md)

## Contributing

There is no application code to build or run yet. To help with planning or implementation:

1. Read the [PRD](docs/Obsidian_Phonetic_Transliteration_PRD.md) and the [development workflow](.agents/workflows/development.md).
2. Choose an unchecked item in the [implementation checklist](docs/implementation-list.md) whose prerequisites are complete.
3. Keep work within that task, use synthetic Markdown fixtures, and record the evidence required by its “Done when” section.
4. Run the checks documented by the affected component. For documentation-only changes, check local links and run `git diff --check`.

All implementation checklist items are currently open. The project requires licensed language data and native-language review before advertising support for a language. See the PRD for the proposed privacy, safety, quality, and release gates.
