# Architecture

This describes the implementation in the current development checkout. It is not a compatibility or release-support claim.

## Runtime path

1. `main.ts` registers Obsidian commands, settings, status controls, lifecycle cleanup, and the editor extension.
2. The editor extension receives CodeMirror 6 input and state for each Markdown editor. `editor/` owns eligibility checks, Markdown protection, per-editor sessions, candidate UI, input arbitration, and validated document transactions.
3. `engine/` provides pack validation, versioned local word overrides and phonetic rules, candidate ranking, scheduled pack preparation, fault handling, and opt-in local diagnostics.
4. Candidate commits are revalidated against the current editor range and applied as editor transactions. Recovery only applies while the saved range and converted text still match. Ordinary editor history remains owned by Obsidian and CodeMirror.

```mermaid
flowchart LR
  A[Editor input] --> B[Eligibility and Markdown context]
  B -->|Bypass or uncertain| C[Host editor behavior]
  B -->|Eligible| D[Per-editor session]
  D --> E[Bundled local engine]
  E --> F[Candidate state and controls]
  F --> G[Validated editor transaction]
  G --> D
```

## Boundaries

- The plugin does not rewrite whole notes or use vault-level file writes for typing.
- Protected Markdown, uncertain context, unsupported edits, and active composition yield to the host.
- Language state is per editor by default. Candidate generation is local; there is no cloud adapter in the release baseline.
- Pack initialization is deferred from the synchronous input path. Until a valid pack is ready, bundled candidates remain unavailable; matching local user data can still provide exact overrides, literal exclusions, or rules.
- User exact overrides, aliases, literal-word exclusions, and bounded rules are held in versioned plugin settings. They can operate offline while a bundled pack is unavailable; an exact user override has priority over bundled candidates and a literal entry suppresses native candidates for that word.
- Settings reconfiguration cancels token sessions without changing document text, so an in-progress token cannot commit using rules that were just replaced.
- Obsidian and host-owned CodeMirror modules are externalized from the build so the host retains module identity.
- Diagnostics are off by default, remain in memory until cleared, and can be previewed/exported manually. They contain fixed event names and aggregate counts/timings rather than tokens, candidates, or document paths.

## Current implementation limits

The build currently has no reviewed language packs, so the four planned profiles do not provide native-script candidates. Simulated editor checks do not establish installed-host behavior, device IME ordering, accessibility conformance, release performance, or language quality. See the [implementation checklist](implementation-list.md), [compatibility status](compatibility.md), and [language reports](language-quality-report.md).
