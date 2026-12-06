# L05 · Four-language corpus plan

**Status:** The official Dakshina archive has been downloaded and audited locally. See the [archive audit](dakshina-audit.md) for SHA-256 hashes, candidate counts and exact split overlaps. L05 stays open pending native reviewer ownership, the pilot and final evaluation and redistribution decisions.

**Scope:** Hindi (`hi`), Marathi (`mr`), Tamil (`ta`) and Bengali (`bn`). Hindi and Marathi remain separate language profiles despite their shared Devanagari script. This plan follows [PRD §4.3](Obsidian_Phonetic_Transliteration_PRD.md#43-strategy-based-engine-design) and [§6.4](Obsidian_Phonetic_Transliteration_PRD.md#64-acceptance-and-validation-suite).

## Candidate source inventory

| Source/artifact | Version and immutable identity | Origin and useful coverage | Rights, attribution and disposition |
|---|---|---|---|
| [Dakshina dataset](https://github.com/google-research-datasets/dakshina), aggregate archive `dakshina_dataset_v1.0.tar` | Dataset v1.0, published 2020-05-27. The upstream repository is archived/read-only. Archive URL: [Google Research storage](https://storage.googleapis.com/gresearch/dakshina/dakshina_dataset_v1.0.tar). On 2026-12-07, the object reported 2,008,340,480 bytes, generation `1590618303711280`, MD5 `a560868b1d6702602c4ea4e83794fa26`, and CRC32C `b5rh1Q==`. The local download matched the publisher’s MD5. The archive and all 12 selected TSVs have recorded SHA-256 digests in the [archive audit](dakshina-audit.md). | All text derives from Wikipedia. Native forms are sampled from words occurring more than once in the language's Wikipedia training text. Native-speaker annotators elicited Latin spellings and possible alternatives; the lexicon records an attestation count per `(native form, romanization)` row. Page/revision metadata is provided for source text. Each target language has 25,000 training native word types and 2,500 development plus 2,500 test types. | CC BY-SA 4.0. Cite Roark et al. (2020), attribute Google Research/Dakshina and upstream contributors, link the license and source, note modifications, and preserve source row origins. The release says third-party source data is provided “as is”; retain the Wikipedia page/revision trail and recheck the per-row origin before redistribution. A derived lexicon must remain CC BY-SA 4.0. Keep executable code licensing separate from data licensing; if the project requires all shipped pack data to be MIT-only, do not import this source until a compatible clearance route is approved. **Primary candidate; not yet cleared for import.** |
| [Aksharantar](https://indicnlp.ai4bharat.org/aksharantar/) benchmark/test resources | Release page dated 2022-05-07; candidate Hugging Face snapshot [`b311c19b4a66bfac52ca4d95456b4b5646aca49e`](https://huggingface.co/datasets/ai4bharat/Aksharantar/tree/b311c19b4a66bfac52ca4d95456b4b5646aca49e). The page lists train/validation/test JSONL splits and row fields for ID, native word, English word, transliteration source and score. No artifact SHA-256 has been captured. | The published benchmark test counts are Bengali 5,009, Hindi 5,693, Marathi 6,573 and Tamil 4,682 pairs. Test slices include frequent words, uniformly sampled words, foreign names and Indian names. Use only as a separately tracked evaluation candidate; check native-form overlap against every training source before freezing it. | Release terms distinguish manually collected data (CC BY, version not stated on the page) from mined/existing-source packaging (CC0 packaging; underlying third-party text is not owned by AI4Bharat). The paper describes its manually created benchmark under CC BY 4.0. Preserve each row's `source`, attribution and applicable terms; do not infer that CC0 packaging clears the underlying source text. **Evaluation candidate only, pending exact file/license and overlap audit.** |
| [AI4Bharat IndicNLP corpus](https://github.com/AI4Bharat/indicnlp_corpus) | 2020 corpus project; no archive snapshot or payload hash captured. | Large news-derived word-frequency resources include Hindi, Marathi, Tamil and Bengali; potentially useful for frequency estimates only if terms permit. | Repository declares CC BY-NC-SA 4.0, so it is not a source for a redistributable/commercial plugin pack. Do not import its records or derivatives. |
| [Leipzig Corpora Collection](https://wortschatz.uni-leipzig.de/en/download) | Version, exact language archive and digest not captured. | Could be evaluated as an independent frequency source if exact release coverage and word origins are available. | A [dataset mirror's license file](https://huggingface.co/datasets/Texttechnologylab/leipzig-corpora-collection/blob/main/LICENSE) states CC BY-NC 4.0; noncommercial terms are incompatible with the planned distributable pack. Exclude unless the exact official artifact carries compatible terms. |

The archive, original TSVs and a source attribution notice are in the temporary local cache at `/tmp/lipi-l05`. The pack compiler has not imported corpus data.

## Coverage estimate and four-pack route

The Dakshina paper reports 25,000 training native-script word types per target language, 5,000 development/test types combined, and the following mean number of Romanization lexicon entries per training type. The entry estimate below is `25,000 × reported mean`; it is a planning estimate, not a measured count of distinct aliases. Each row's attestation count describes elicitation responses, not real-world usage frequency.

| Pack | Training word types available | Mean Romanization entries/type | Approx. train alias rows available | L05 reviewed-common target | Approx. alias rows for a 5,000-word slice |
|---|---:|---:|---:|---:|---:|
| Hindi | 25,000 | 1.8 | 45,000 | 5,000 (20% of pool) | 9,000 |
| Marathi | 25,000 | 2.3 | 57,500 | 5,000 (20% of pool) | 11,500 |
| Tamil | 25,000 | 2.7 | 67,500 | 5,000 | 13,500 |
| Bengali | 25,000 | 3.8 | 95,000 | 5,000 | 19,000 |

This gives each pack a credible numeric path to 5,000 reviewed common surface forms plus naturally elicited aliases. Selection from the train lexicon will prioritize common forms using only a separately cleared frequency signal or the source's documented training corpus; it will then be checked by native reviewers. The [archive audit](dakshina-audit.md#candidate-training-coverage) measures the remaining candidates after mechanical filtering and exact overlap exclusions. Native review still determines which common words and aliases qualify. Do not describe generated transliterations as naturally typed aliases.

## Review ownership and pilot

Each language needs a named primary reviewer and a second proficient reader/writer who can independently review and adjudicate disputed outputs. Reviewers must be comfortable with everyday Latin-script typing and native orthography. Review coverage is independent per language; Hindi fluency does not stand in for Marathi review.

| Pack | Primary native reviewer | Independent reviewer | Status |
|---|---|---|---|
| Hindi | Unassigned | Unassigned | Open; nomination/recruitment needed |
| Marathi | Unassigned | Unassigned | Open; nomination/recruitment needed |
| Tamil | Unassigned | Unassigned | Open; nomination/recruitment needed |
| Bengali | Unassigned | Unassigned | Open; nomination/recruitment needed |

Invite native readers and writers who regularly type the language in Latin script. Ask candidates to confirm the dialects they can review, availability for the 100-form pilot and bulk batches, and whether they accept primary or independent review. Record their accepted role, display name or handle, and annotation terms in the roster. Have the independent reviewer label the pilot before seeing the primary reviewer’s answers. Reviewer-authored examples should be explicitly licensed for redistribution (preferred: CC BY-SA 4.0 when mixed with Dakshina-derived rows) and contain no private notes or personal typing traces.

**Source pilot:** select 100 train forms per language (400 total): 25 common low-ambiguity forms, 25 forms with multiple attested Romanizations, 25 language-specific orthographic cases, and 25 cross-source or cross-language near-collisions. Two reviewers independently label each form and alias, then resolve every disagreement. Record agreement on native form, NFC normalization, naturalness of each alias, ambiguity class and disposition. Keep the pilot sample and row IDs in a review ledger, not in this plan. The local candidate queues provide source line numbers for pilot preparation. The pilot awaits assigned native reviewers.

### Automated pilot preparation

Run the worksheet generator with Python 3.9 or later and the [audited local TSVs](dakshina-audit.md).

```sh
python3 scripts/l05_pilot.py /tmp/lipi-l05 /tmp/lipi-l05/pilot
```

Choose a new output directory outside the repository on each run. Give each reviewer a separate copy of `blind-prompts.json` for first-choice elicitation. Use `evidence.json` for the second pass and retain `SOURCE-NOTICE.md` with both files. IDs connect the prompts with original training line numbers and the rubric signals.

The script selects 25 forms per stratum using exact lookup keys, script markers and attested aliases. The low-ambiguity stratum uses a collision check as a proxy. Reviewers confirm commonness and naturalness, validate the orthographic and collision cases, and record any replacements. The worksheet marks every case as pending native review.

### Pilot review worksheet

Use the four project-authored [PRD starter examples](Obsidian_Phonetic_Transliteration_PRD.md#34-backspace-undo-and-english-preservation) to calibrate the reviewers on the rubric. Ask each reviewer to type their first Roman spelling from the native prompt before showing the starter alias. Then ask for a second plausible spelling and whether either input can suggest another common word or an intended Latin literal. These prompts are development fixtures and stay out of release evaluation.

For the source sample, identify a lexicon row by archive generation, member path and one-based line number. The lexicon identifies sampled Wikipedia vocabulary and elicited aliases. It does not attach Wikipedia revision IDs to individual pairs. Record the published sampling lineage and any verified page/revision evidence separately. If a distribution decision depends on a more specific origin than the archive provides, quarantine the affected records and seek clarification or use the independently authored route.

Use one record per decision with the source reference, reviewer ID, review date, language, proposed native form, raw Roman input, commonness, alias naturalness, other accepted native forms, expected automatic behavior, disposition and rationale. Capture first-choice and prompted variants separately. For ambiguity without a clear primary match, record candidate acceptability and the expected literal fallback separately. Resolve disagreements before accepting any row.

### Alias and ambiguity rubric

For every reviewed record, retain `language`, source ID, source row ID, native surface form, source-native form, NFC output form, Roman alias as elicited, pack lookup key, attestation count, split, reviewer decisions and change history. Preserve raw source forms in the audit ledger; emit NFC native candidates. Apply only approved pack-specific Roman normalization for lookup (initially ASCII case folding); never erase diacritics or punctuation or conflate distinct aliases silently.

- **Accept common form:** reviewer confirms the language, ordinary spelling and useful common-word status.
- **Accept natural alias:** reviewer says they would naturally type it with a Latin keyboard; keep source attestation count separate from frequency or confidence.
- **Record variant:** preserve each plausible spelling as a separate alias mapped to the reviewed native form. Note whether it reflects vowel length, aspiration, nasalization, conjunct, gemination, consonant distinction or another language-specific pattern.
- **Mark ambiguity:** if a normalized alias can represent multiple ordinary native forms, retain all reviewed targets, label the ambiguity and leave ranking/auto-commit calibration to validation data. Do not resolve it by Hindi/Marathi script identity or a synthetic transliteration rule.
- **Reject/quarantine:** wrong language, malformed Unicode, non-word/tokenization artifact, uncertain origin, disallowed license, or reviewer disagreement that is not adjudicated. Keep rejection reason and source IDs without shipping the row.

## Split, normalization and overlap controls

1. Verify the archive digest before extracting the selected files. Pin the extracted file digests before import. Preserve source metadata, page/revision origins, license, attribution text and the source-to-row mapping.
2. Normalize native forms to NFC for the candidate surface and split key; preserve original codepoints in provenance. Review language-specific equivalence and lemma/inflection groups so spelling variants do not leak across partitions.
3. Assign groups before aliases or ranking features are imported: train from Dakshina `train`; tune/calibrate from `dev`; seal Dakshina `test` as a source-held-out check. Candidate Aksharantar benchmark rows remain a separate external evaluation source. Build any project-authored mixed prose/code and literal/unknown fixtures directly into the sealed evaluation ledger.
4. Deduplicate only after grouping by `(language, NFC native form, reviewed lemma/equivalence group)`. Compare normalized Roman aliases across sources and report overlap by pack. If an evaluation form or reviewed alias appears in another split, reserve it for the higher priority split and exclude the conflicting form group from the lower priority split. The priority order is holdout, calibration, then training. Record exclusions and replenish from the same slice before freezing. Keep cross-pack Hindi/Marathi collisions visible but never merge the profiles.
5. Retain multiple origin records for identical rows; do not discard a source just because its pair duplicates another source. Keep source licenses attached to each record. Combine records only after confirming that all terms can be satisfied together.
6. Build the release holdout per language with 1,000 common word tokens, 300 variant or ambiguous spellings, 100 synthetic mixed prose/code lines and 100 names, English literals or unknown inputs. Draw the word slices from audited test groups. Use fresh, separately licensed elicitation for shortfalls and typing patterns the source misses. Have the holdout custodian commission it from participants whose responses are absent from training and calibration. Keep the prompts and expected outputs with that custodian until scoring. Reserve test keys first, then remove colliding groups from both training and calibration. Audit calibration against training with the same rules. Keep the entire ambiguity group together, including every accepted native output. Only scored spans count toward the leakage checks for mixed lines.
7. Freeze test IDs and hashes before ranker tuning. Reviewers preparing training aliases must not use holdout answers for ranking changes; two proficient reviewers adjudicate disputed test targets. Maintain separate denominators for common, variant/ambiguous, mixed prose/code, names/English/unknown and literal-preservation results, as required by PRD §6.4.

## Open gates and routes

- **Archive audit:** download, checksum verification, selected lexicon extraction and exact overlap counts are complete. Review the sampling lineage and confirm redistribution terms before importing any corpus records into release assets.
- **Pack license:** preferred route is separate licensing: plugin implementation under MIT; any Dakshina-derived pack asset and derivative alias index under CC BY-SA 4.0 with attribution, change notice and license link. If that separation is unacceptable, keep Dakshina out and recruit reviewers to author a clean, explicitly licensed lexicon from independently sourced common-word lists; request permission or another compatible source for any unresolved language gap. No CC BY-NC source is a fallback for shipped packs.
- **Aksharantar licensing/provenance:** use only after pinning exact files, obtaining file hashes, inspecting `source` for every included row, and resolving the benchmark's CC BY version and upstream origins. If those conditions fail, use Dakshina's word-disjoint test split plus a reviewer-authored, separately cleared holdout.
- **Review capacity:** reviewer names and availability have not been supplied. Keep the L05 gate open until one primary and one independent reviewer per language are named and agree to the review/attribution terms. No outreach has been sent.
- **Pilot completion:** do not add any pilot row to a pack until the source row is cleared, the review decisions are recorded and all four language owners have completed their assigned sample.

## Source references

- Roark et al., [“Processing South Asian Languages Written in the Latin Script: the Dakshina Dataset”](https://aclanthology.org/2020.lrec-1.294/); [official dataset README](https://github.com/google-research-datasets/dakshina).
- Madhani et al., [“Aksharantar: Towards Building Open Transliteration Tools for the Next Billion Users”](https://aclanthology.org/2023.findings-emnlp.4/); [official release page](https://indicnlp.ai4bharat.org/aksharantar/).
- [Creative Commons Attribution-ShareAlike 4.0](https://creativecommons.org/licenses/by-sa/4.0/) and [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
