# L31 · Global phonetic profile pilots

**Status · preparation only (2026-12-08).** This document scopes two separate pilots; it does not claim that either profile is implemented, measured, reviewed, or supported. L31 depends on L28, whose release, installed-host, and language-review gates remain open. No Russian or Japanese pack, frozen corpus, native reviewer assignment, or editor-interaction result is present in this checkout.

## Current implementation boundary

The generic pack model has `roman-map` rules, aliases, candidate ranking, and Latin fallback, but the code still limits language IDs to Hindi, Marathi, Tamil, and Bengali. The same limit appears in runtime initialization, native-script validation, settings, user dictionaries, and the pack compiler. The compiler's corpus contract also has only Indic spelling classes, and the combined evaluation report requires all four MVP languages. There is therefore no valid way to register or score `ru` and `ja` as independent profiles today.

Japanese would need an additional native-output policy: accept Hiragana and Katakana, reject Kanji, and retain kana-only targets. Russian needs a Cyrillic policy that admits Russian letters, including `ё`, rather than accepting every character in the broader Cyrillic Unicode script. These rules must be shared by pack compilation, runtime validation, user data, and corpus validation. Profile-specific results must not change the four-language MVP aggregate or make the pilots appear to be release-supported.

## Proposed profile boundaries

| Profile | Input and output | Conversion policy to review | Explicit boundary |
|---|---|---|---|
| Russian phonetic Cyrillic (`ru`) | ASCII Latin phonetic typing → modern Russian Cyrillic | A Latin-on-QWERTY spelling profile with reviewer-selected digraphs and spelling variants. Preserve raw case for Latin fallback; emit NFC Cyrillic candidates. Record ambiguity and abstention instead of forcing a spelling. | This is Latin phonetic input to Russian Cyrillic, not a physical Russian keyboard-layout remap and not a claim of one universal romanization standard. Do not accept non-Russian Cyrillic alphabets as Russian output. |
| Japanese romaji-to-kana (`ja`) | ASCII romaji → Hiragana and Katakana | Kana-only lexical/rule candidates. Review the selected romaji aliases and behavior for moraic `n`, doubled consonants/sokuon, contracted sounds, small kana, long vowels, and loanword spellings. | No Kanji, kana-to-kanji conversion, speech, or mixed-script prediction. A kana-only output may be less natural than ordinary Japanese orthography; native reviewers must approve the pilot's use boundary. |

The Japanese romanization table published by Japan's Geospatial Information Authority is a useful reference for kana/romaji correspondences, but its conventions are not automatically a Japanese IME contract: for example, the table discusses syllabic `n`, doubled consonants, and omitted long-vowel symbols. A commercial IME chart also demonstrates alternate input spellings. Reviewers must choose the actual pilot profile and aliases rather than treating either reference as universal. [GSI romanization table](https://web2.gsi.go.jp/common/000238295.pdf), [Canon romaji/kana input chart](https://canon.jp/-/media/Project/Canon/CanonJP/Website/support/manual/mark/english/MK5000-SG-en221208.pdf).

For Japanese output validation, allow kana letters, marks, and the reviewed long-vowel mark `ー`; reject Kanji and unrelated scripts. For Russian, constrain output to the Russian alphabet's letters and approved marks. Both profiles keep a native keyboard/IME path unchanged, use the existing protected-Markdown policy, and preserve literal Latin fallback.

## Corpus and review plan

Create independent Russian and Japanese source, calibration, and holdout files. Do not pool counts, thresholds, reviewers, or reports across languages. Reuse the L11/L26 evaluation split contract and its final holdout size for each profile:

| Slice | Per-profile count | Required coverage |
|---|---:|---|
| Common | 1,000 | Frequent, ordinary vocabulary; one adjudicated native target or accepted equivalent set per case. |
| Variant | 300 | Natural Latin spellings and ambiguity/confusion classes selected by that profile's reviewers. |
| Literal | 100 | Names, English text, and unknown strings; expected result is byte-for-byte Latin preservation. |
| Mixed | 100 distinct lines | Each synthetic line includes convertible prose and a protected code span. Score reviewed spans separately and report line-level protected-span integrity. |

Keep calibration and holdout disjoint from training by normalized Latin alias, NFC native target, and equivalence group. Freeze the corpus only after source clearance, native judgments, overlap audit, and custodian handoff. Do not place personal vault content or captured user typing in either corpus. The current corpus validator's accepted spelling classes are Indic-specific; add profile classes without changing existing MVP meanings.

### Russian corpus strata

Use a licensed Russian lexicon as a candidate source, then have reviewers verify commonness, canonical spelling, and every alias. Candidate source for audit: [OpenRussian dictionary data](https://en.openrussian.org/dictionary-data), whose site describes a CC BY-SA license and mixed upstream/community provenance. Pin the exact data dump, license version, attribution, share-alike obligations, and row provenance before importing. Do not derive a frequency prior from an unlicensed or unverified source.

Ask reviewers to define and label separate held-out cases for digraphs, palatalization, soft/hard signs, `е`/`ё` choice, sibilants, vowel spelling, apostrophe use, capitalization, names, and English literals. The informal Romanized-Russian research literature is evidence that the typing conventions need to be studied; its social-media data is not cleared for use here. [Ryskina et al., ACL 2020](https://aclanthology.org/2020.acl-main.737/).

### Japanese corpus strata

Audit [JMdict/EDRDG licensing](https://www.edrdg.org/edrdg/licence.html) for kana readings and lexical candidates; EDRDG states that the dictionary files are CC BY-SA 4.0 and require attribution and share-alike for adapted material. Pin the version, retain entry IDs, preserve notices, and verify that the chosen pack license is compatible. A frequency list may inform commonness only after its source, version, row provenance, and redistribution terms are independently cleared. Do not use the NINJAL BCCWJ data as a bundled dataset without its required access/license route. [NINJAL BCCWJ access terms](https://clrd.ninjal.ac.jp/bccwj/en/subscription.html).

Review separate strata for Hepburn-like and other selected romaji variants, moraic `n` before vowels or `y`, `nn` and `n'`, sokuon/doubled consonants, yōon/contracted sounds, small kana, long vowels, hiragana versus katakana targets, loanwords, punctuation, and literal names. The exact supported variants and accepted kana forms are decisions for two proficient Japanese reviewers, not assumptions from an external chart.

Each language needs at least two proficient reviewers. Keep reviewer names and detailed deliberations in the private review ledger; publish stable reviewer IDs, dates, class coverage, adjudication outcomes, and rationale. Reviewers must sign off on corpus targets, naturalness/commonness labels, aliases, punctuation outcomes, and the final failure analysis independently for each profile.

## Punctuation and editor interaction coverage

Punctuation is editor input and must remain exact. Do not silently replace ASCII punctuation with locale punctuation or consume punctuation as transliteration. Include literal round-trip cases for `. , ? ! : ; ' " ( ) [ ] { } - /` and adjacent spaces/newlines. Internal apostrophe or hyphen may continue a token only when that exact alias has been reviewed, matching the existing compiler/runtime contract.

| Scenario | Russian cases | Japanese cases | Expected editor result |
|---|---|---|---|
| Boundary commit | Space, Enter, Tab, comma, period, question/exclamation, parentheses, hyphen, and apostrophe ambiguity | Same ASCII boundaries plus typed `、。？！「」『』・` | Commit only a valid current candidate; preserve the original boundary exactly and exactly once. |
| Script and normalization | `ё`/`е`, case, combining marks, adjacent emoji | Hiragana/Katakana, small kana, dakuten/handakuten, `ー`, NFC | Insert only profile-valid NFC candidates; no unrelated script or malformed range. |
| Confidence and fallback | Ambiguous spelling, unknown word, proper name, English word | Ambiguous romanization, unknown string, proper name, English word | Low confidence and literal cases keep the exact Latin input; explicit candidate choice remains available. |
| History and invalidation | Undo/redo, backspace, caret move, blur, file/view switch, stale selection | Same, including a boundary while `n` or a doubled-consonant prefix is ambiguous | One undoable conversion transaction; no stale candidate replaces new text. |
| Input ownership | Fresh Latin typing, multi-character replacement, native Cyrillic IME/composition, paste | Fresh romaji typing, multi-character replacement, native kana IME/composition, paste | Only eligible fresh Latin input is owned. Native composition, paste, and uncertain replacements pass through. |
| Markdown safety | Prose adjacent to URLs, inline/fenced code, links, tags, frontmatter | Same | Convert eligible prose only; protected spans and neighboring syntax stay byte-for-byte intact. |

Run the real CM6 transaction/history checks, then a disposable Obsidian vault using synthetic Markdown. Record host version, source mode, Vim state, OS/keyboard, profile, scenario, exact before/after text, cursor, undo/redo, and whether the candidate was automatic or explicitly selected. Exercise every language on each platform included in its advertised support; mobile claims require physical iOS/Android checks under the existing device matrix. A browser simulation alone is not host/device evidence.

## Separate report requirements and current evidence

Use two independent report sections/artifacts. Each must include profile/version identity; corpus and pack hashes; source and license provenance; reviewer IDs and approval; candidate conversion examples by class; top-1/top-5, correction, literal-preservation, false-conversion, fallback, and protected-span results with hit counts and denominators; confidence/abstention behavior; performance/size; and editor-interaction evidence.

Apply the existing quality gate independently: common top-1 ≥90%, common top-5 ≥98%, and variant top-5 ≥90%, plus reviewed literal/fallback and protected-span results. A passing score is not native approval or release approval; keep L26-style final sign-off separate.

| Evidence | Russian (`ru`) | Japanese (`ja`) |
|---|---|---|
| Registry/runtime profile | Not supported by the current language whitelist | Not supported by the current language whitelist |
| Cleared pack/corpus | None in checkout | None in checkout |
| Native review | No reviewer assignment or judgment ledger found | No reviewer assignment or judgment ledger found |
| Prediction score | Not measured | Not measured |
| Editor interaction | Not run | Not run |
| Support decision | Pending L28, implementation, and review gates | Pending L28, implementation, and review gates |

## Remaining implementation gates

- [ ] Extend language metadata and script validation through types, registry, runtime, user dictionary, settings/labels, and pack compiler. Keep the MVP aggregate fixed to Hindi, Marathi, Tamil, and Bengali; emit `ru` and `ja` as separate pilot reports.
- [ ] Extend corpus validation for profile-specific script rules and spelling classes, then create synthetic-only compiler fixtures before importing licensed rows.
- [ ] Complete source/license audits, assign two proficient reviewers per language, and prepare separate train/calibration/holdout corpora with immutable provenance.
- [ ] Build separate packs, freeze calibration/holdout, measure the offline engine, and publish the two profile reports with native review.
- [ ] Run editor scenarios against the actual packs in CM6 and the host/device matrix. Decide whether kana-only Japanese results are useful enough to proceed; otherwise stop the profile before any support claim.

Other Cyrillic scripts, non-Japanese kana behavior, and kana-to-kanji prediction remain separate scopes with their own quality and interaction plans.
