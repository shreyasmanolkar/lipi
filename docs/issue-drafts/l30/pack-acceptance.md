# L30 regional pack issue contract

This is the shared work and closure gate for the nine individual L30 issue drafts. Each pack is independent: source clearance, language review, calibration, holdout, offline installation, and size/performance evidence must be recorded separately. Passing one pack does not qualify another pack or a language that shares its script.

## Entry and scope

- L30 depends on L28. Start pack implementation after the L28 release gates are closed. L29 is implemented; include it when checking override behavior.
- Implement and advertise only this issue's language pack. The current compiler/runtime language registry lists Hindi (`hi`), Marathi (`mr`), Tamil (`ta`), and Bengali (`bn`); extend the supported-language declarations, script validation, settings/UI, compiler checks, build audit, and runtime consistently for the selected pack.
- Confirm a stable product language ID, pack ID, script policy, and display label before freezing source artifacts. The IDs in issue titles are suggestions, not a compatibility decision.
- Preserve the offline-first typing path, literal Latin fallback, native IME behavior, protected Markdown spans, and one pack per distinct language. Do not add cloud lookup or speech.

## Required implementation and evidence

1. **Source and rights audit:** identify each immutable source version and artifact hash; verify the exact license, attribution, redistribution, and derivative terms for source rows and compiled output. Record usable row provenance. Keep source archives, sealed evaluation material, private reviewer ledgers, and personal vault content outside the repository. Do not infer licensing from another language or dataset.
2. **Pack construction:** use the schema and deterministic compiler in [the pack compiler guide](../../pack-compiler.md). Provide at least 5,000 reviewed common entries, reviewed Roman aliases and rules, stable pack/ranking-policy versions, and a language-specific readiness check. Add synthetic unit fixtures only for schema/tool behavior; never count them as language-quality evidence.
3. **Native review:** assign at least two proficient reviewers for this language. Have them approve orthography, aliases and variants, ambiguities, ranking priors, Unicode normalization, punctuation, literal names, and language-specific fixtures. Record reviewer IDs and decisions without putting reviewer names or private contact details in pack artifacts. Resolve disagreements using the compiler's adjudication contract.
4. **Separate calibration and holdout:** collect reviewed development, calibration, and custodian-held holdout sets with source provenance. Run the overlap audit over normalized Roman keys, NFC targets, and equivalence groups before freezing. Keep holdout prompts and targets out of tuning. The frozen holdout must satisfy the contract's 1,000 common, 300 variant, 100 literal, and 100 distinct mixed-line cases, including protected-code spans.
5. **Offline quality:** evaluate the exact compiled pack and report counts, denominators, source/license provenance, hashes, all slices, confidence abstentions, exact Latin fallback, false conversions, and native failure review. Meet ≥90% common top-1, ≥98% common top-5, and ≥90% variant top-5. Review the holdout failures with proficient native reviewers; do not tune on holdout outcomes. Any changed pack needs a newly commissioned independent holdout.
6. **L29 overrides:** exercise exact override precedence, aliases, literal-word suppression, and validated user rules with this language. Verify offline behavior, protected contexts, session cancellation after settings changes, and undo/recovery. Keep bundled-pack quality scoring separate from user override results.
7. **Install and resource checks:** build the exact pack into the standard offline installation with its generated notice. Test a fresh install and upgrade in installed Obsidian with networking blocked and available; verify first use, language switching, and zero plugin-originated requests. Record exact artifact hashes. Measure the pack and total bundle against the PRD/L25 size, memory, readiness, input, candidate, and boundary budgets on each claimed platform. The current targets include ≤8 MiB uncompressed `main.js` plus pack assets, ≤25 MiB steady incremental memory for one active pack, and readiness ≤500 ms desktop / ≤1 s mobile.

## Close this issue only when

- The source audit explicitly clears distribution and derivatives, and the pack's notices are present.
- The compiler, language-specific validator, registry/runtime, settings, build audit, and tests accept only valid pack identity and target-script content; recompilation is byte-for-byte deterministic.
- The minimum reviewed vocabulary and independent native-review evidence are attached.
- Frozen calibration and holdout artifacts pass overlap checks, and the holdout meets the accuracy targets with complete slice denominators and native failure approval.
- L29 override behavior passes independently of bundled-pack scoring.
- Installed offline behavior, network inspection, package size, performance, and memory evidence pass for the pack and every platform on which it will be advertised.
- The language-specific quality report links the exact pack, compiler, corpus, reviewer, license, and install evidence. Do not claim support while any gate is pending.

Use [PRD §2.1](../../Obsidian_Phonetic_Transliteration_PRD.md#21-phase-plan), [L25](../../l25-performance-privacy.md), and the [L26 holdout procedure](../../pack-compiler.md#l26--independent-final-holdout-evaluation) alongside this contract.
