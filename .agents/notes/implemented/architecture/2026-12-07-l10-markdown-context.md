# Bound Markdown classification with per-editor block checkpoints

**Status** · implemented

## Problem

Obsidian's incremental parser may omit incomplete syntax and sometimes classifies it differently from the eligibility policy in [PRD §3.5](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#35-markdown-and-obsidian-context-awareness). Classification runs synchronously alongside typing, including when the cursor is far from a multiline opener.

## Decision

[The context service](../../../../editor/context.ts) combines Obsidian node ranges with [a line scanner](../../../../editor/markdown-scan.ts) and evaluates the token together with proposed boundary input. Source and Live Preview use the same node-name adapter. The scanner supplies the PRD's YAML `...` close even if the host continues emitting frontmatter nodes. An unfinished visible label stays eligible when the host gives it the generic `hmd-barelink_link` token.

The per-editor cache records incoming block state at line starts and invalidates checkpoints from the first edited line. Classification reads at most 1,024 UTF-16 code units per call, including any cache backfill. Cached entries hold block state and the most recently classified line's spans.

## Alternatives considered

The syntax tree on its own does not cover unfinished links, template spans and other incomplete syntax. Rescanning from the note start on every input would make typing cost depend on document size.

## Consequences and risks

If the host parse is unavailable or bounded backfill cannot reach the token, the service returns an uncertainty pause. Repeated queries can advance an unfilled cache. A line longer than the scan budget can leave downstream context unresolved. This deliberately preserves literal input. L14 and L15 consume the classifier when typed input and commit ownership are implemented.

## Verification

- The [synthetic fixture table](../../../../tests/fixtures/markdown-context.mjs) covers FR-14 complete and incomplete zones, Dataview query code, nearby prose and address boundaries. Unit tests cover all six bypass settings and alias-only behavior.
- The [CodeMirror tests](../../../../tests/integration/markdown-context.test.mjs) cover unavailable syntax, bounded backfill, transaction invalidation and 10,000 edits with a document-stringification tripwire.
- An isolated Linux desktop vault on Obsidian API 1.15.1 passed 110 classifier cases each in Source mode and Live Preview. The probe ran the shared table and four settings cases with Vim and third-party plugins disabled.
- Frozen install, typecheck, unit tests, CM6 tests, build audit and `git diff --check` passed. Full transliteration, latency targets and broader host and device coverage remain downstream acceptance work.
