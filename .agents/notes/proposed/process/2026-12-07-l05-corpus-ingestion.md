# Four-language corpus ingestion and review plan

**Status** · proposed

## Problem

Lipi needs Hindi, Marathi, Tamil and Bengali packs with 5,000 reviewed common words, natural Roman aliases, independent evaluation and traceable data rights. The PRD requires a licensed corpus and native review before pack implementation. No language reviewer roster or corpus artifacts are in the repository.

## Proposal

Use Dakshina v1.0 as the primary volume and naturally elicited Romanization candidate, subject to local archive hashing, row-level origin review and a split data license (plugin code MIT; Dakshina-derived pack data CC BY-SA 4.0). Reserve disjoint source train/dev/test groups before import. Evaluate Aksharantar's benchmark only after pinning exact files, origins, license and cross-source overlap. Keep all packs separate by language, especially Hindi and Marathi.

Track hashes, attribution, source rows, NFC forms, Roman variants, reviewer decisions and partition assignment in a controlled provenance ledger. Run a 100-form per-language pilot with two independent reviewers before bulk import. Reviewers' new examples need explicit redistribution terms.

## Alternatives considered

- AI4Bharat IndicNLP corpus: useful scale, but CC BY-NC-SA 4.0 blocks its use in the planned distributable packs.
- Leipzig Corpora Collection: potentially useful frequency source, but the candidate collection terms are noncommercial and do not establish a cleared pack route.
- Aksharantar mined/existing-source training rows: not selected until the row's upstream rights are clear; CC0 packaging alone does not clear underlying third-party records.
- Reviewer-authored clean lexicon: viable fallback if share-alike data cannot be shipped, but needs four-language source lists, explicit licenses and sufficient native reviewer time.

## Consequences and risks

The published Dakshina coverage is numerically sufficient: 25,000 train types per language and mean Romanization entries/type of 1.8 Hindi, 2.3 Marathi, 2.7 Tamil and 3.8 Bengali. The planned 5,000 common forms represent one fifth of each train inventory, before filtering and review. The aggregate archive is 2,008,340,480 bytes. GCS metadata supplied an MD5 and CRC32C, but no archive was downloaded and no local SHA-256 or row audit exists.

Data assets may need a separate CC BY-SA license notice from the MIT code. The independent reviewers for all four packs are currently unassigned, so the task remains open. Source overlap and Wikipedia record rights require explicit per-row handling before redistribution.

## Verification

- Research checked on 2026-12-07 against official Dakshina, Aksharantar and AI4Bharat sources; source links and known terms are recorded in [the L05 corpus plan](../../../../docs/corpus-plan.md).
- The 100-form pilot, local file hashes, extracted row counts, cross-source leakage audit and named reviewer sign-off remain acceptance criteria, not completed work.
- No source archives or personal typing data were added to the repository.
