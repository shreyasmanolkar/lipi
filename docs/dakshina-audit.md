# L05 · Dakshina archive audit

Downloaded the [official Dakshina v1.0 release](https://github.com/google-research-datasets/dakshina) from Google Cloud Storage generation `1590618303711280`. The 2,008,340,480-byte file matched the publisher’s MD5. The local cache is `/tmp/lipi-l05` and may be cleared by the OS.

- Archive SHA-256: `83530bec211893d9df429298f42e63c350c25ad56f9f5172f85edb0575ee5b03`
- Archive MD5: `a560868b1d6702602c4ea4e83794fa26`

## Extracted lexicons

Only the 12 lexicons below were extracted. Their original archive paths end in `<language>/lexicons/<language>.translit.sampled.<split>.tsv`. The SHA-256 values cover the original TSV bytes. Each candidate native form was NFC normalized and required at least one letter and only letters or marks from its script block. Roman aliases had to contain 1–64 ASCII letters and were compared in lowercase. The pair count deduplicates native and Roman keys, and counts the same Roman key separately when it maps to different words.

| Language | Split | Source rows | Candidate forms | Candidate pairs | TSV SHA-256 |
| --- | --- | ---: | ---: | ---: | --- |
| bn | dev | 9,279 | 2,500 | 9,279 | `5d85422446dc80129506d8b21657b9283c6fb437ff90292eb62ca24aafb3e525` |
| bn | test | 9,228 | 2,500 | 9,228 | `cb52e865de8f52b31d84062f50c3539a024d9717c0b1ba6c924aea2534233a69` |
| bn | train | 94,546 | 24,996 | 94,532 | `1ebdb9991d66315af330123e7ca7d72ed9ceef6c93ec353dc0f947046415fa04` |
| hi | dev | 4,358 | 2,500 | 4,358 | `62019ba0e046ceffd7211a2797daf2d2970da77586ee056dcecaa34c38392bce` |
| hi | test | 4,502 | 2,500 | 4,502 | `37dccdd2ca18a520267588b472f293ce805a1444a5ca2a99169417da17d9bafd` |
| hi | train | 44,204 | 25,000 | 44,204 | `4b3f872d3363a91f949dfb640acab6a968ed7d2d65829a22af662c3e99ef7803` |
| mr | dev | 5,658 | 2,497 | 5,649 | `f58c62fd2d84af3195d1a36acfcb6ea8625c3e8a6663802fed201ade3a1b1d95` |
| mr | test | 5,682 | 2,500 | 5,682 | `d16fc7fc5c9252523eefd81fb2bdd0894eeaa64655dd9a52f53c0d1f6269ae1a` |
| mr | train | 56,303 | 24,983 | 56,276 | `ea920a85f4324d4277b171cdf78b8afc9130a6009a9d7414ee043470f45f73f4` |
| ta | dev | 6,827 | 2,500 | 6,827 | `c5bb92e01c7a2a1d1b8d18463d690519a8100fa14dbde7b38ea3e366df7a0bf8` |
| ta | test | 6,864 | 2,500 | 6,864 | `062fdc82d1d8cb035edfc92895e794de2b8491c287ba285cabe22930a8ea2c3c` |
| ta | train | 68,218 | 25,000 | 68,218 | `085760e523562b46103b16cfb60a0fd2c5c703bc93e57d9ed2e949e428d172b1` |

## Exact overlaps before exclusion

Counts compare unique eligible native forms and Roman keys within each language. This check does not cover manually reviewed lemma families, additional aliases, cross-language collisions or other datasets.

| Language | Splits | NFC native keys | Lowercase Roman keys |
| --- | --- | ---: | ---: |
| bn | dev / test | 0 | 167 |
| bn | dev / train | 0 | 758 |
| bn | test / train | 0 | 753 |
| hi | dev / test | 0 | 90 |
| hi | dev / train | 0 | 483 |
| hi | test / train | 0 | 460 |
| mr | dev / test | 0 | 81 |
| mr | dev / train | 0 | 319 |
| mr | test / train | 0 | 341 |
| ta | dev / test | 0 | 67 |
| ta | dev / train | 0 | 324 |
| ta | test / train | 0 | 330 |

## Candidate training coverage

For this conservative screen, exclude the entire training form if its NFC key or any eligible Roman key appears in development or test. Divide 5,000 by the remaining form count to estimate how much of the pool must pass review. These are mechanical counts. Native review still determines commonness, spelling, alias naturalness and ambiguity.

| Language | Candidate forms | Candidate pairs | Share needed for 5,000 forms |
| --- | ---: | ---: | ---: |
| bn | 23,899 | 90,293 | 20.9% |
| hi | 24,080 | 42,518 | 20.8% |
| mr | 24,446 | 54,625 | 20.5% |
| ta | 24,451 | 65,681 | 20.4% |

The cache also contains a 100-form candidate queue per language with original training line numbers. Reviewers still need to select the rubric strata and record independent judgments. The source TSVs and candidate queues remain local under the [Dakshina terms](https://creativecommons.org/licenses/by-sa/4.0/). The [corpus plan](corpus-plan.md) tracks the outstanding review and redistribution work.
