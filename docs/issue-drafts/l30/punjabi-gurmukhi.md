# [L30] Add the Punjabi Gurmukhi offline pack

- **Suggested language ID:** `pa-Guru` (confirm a stable, script-qualified product ID before source or artifact freeze)
- **Dependency:** L28 release gates. Use L29 for override tests.

## Goal

Add Punjabi written in Gurmukhi as a distinct advertised offline pack. Scope this issue to Gurmukhi. Shahmukhi support is not implied by this pack.

## Punjabi/Gurmukhi-specific review

- Have proficient Punjabi readers of Gurmukhi define accepted spelling, Roman variants, ambiguities, punctuation, and the script-specific behavior expected from the pack.
- Confirm the stable product language ID is script-qualified so Gurmukhi is not conflated with another Punjabi script in settings, user overrides, compiler metadata, or future migrations.
- Add reviewer-approved Gurmukhi NFC spelling, punctuation-preservation, literal-name, and mixed prose/protected-Markdown fixtures. Validate every emitted candidate against the reviewed Gurmukhi policy.

## Completion gates

- Audit immutable source versions, hashes, attribution, and redistribution/derivative rights. Include only cleared data and generated notices.
- Compile a deterministic pack with at least 5,000 reviewed common entries and at least two proficient reviewers. Keep source-row provenance and language-specific review fixtures.
- Freeze independent calibration and holdout corpora after overlap checks. The holdout must contain 1,000 common cases, 300 variant cases, 100 literal cases, and 100 distinct mixed lines.
- Meet ≥90% common top-1, ≥98% common top-5, and ≥90% variant top-5 on the frozen holdout. Report all slice denominators and literal/mixed integrity, and record native failure review and approval. Never tune on holdout results.
- Verify L29 exact override, alias, literal-word, and validated-rule behavior separately from bundled-pack quality scoring, including offline operation, protected contexts, cancellation, and undo/recovery.
- Test a fresh install and upgrade in installed Obsidian with networking blocked and available. Record exact artifact hashes and verify zero plugin-originated requests.
- Record per-pack size/performance evidence against PRD/L25 budgets, including the ≤8 MiB uncompressed bundle target, ≤25 MiB steady incremental memory for one active pack, and pack readiness targets of ≤500 ms desktop / ≤1 s mobile.
- Publish the compiled pack with its notice and a language-specific quality report linking source, reviewers, corpora, pack hash, install, and performance evidence.

See the [pack compiler and evaluation guide](https://github.com/shreyasmanolkar/lipi/blob/main/docs/pack-compiler.md) for source schema, provenance, overlap audit, frozen corpus, compiler, and evaluation details.
