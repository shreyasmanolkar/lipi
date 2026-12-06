#!/usr/bin/env python3
"""Prepare a local Dakshina pilot worksheet using mechanical signals."""
import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import re
import unicodedata

LANGUAGES = {
    "hi": (0x0900, "ंँ़्"),
    "mr": (0x0900, "ळं्"),
    "ta": (0x0B80, "ழளறணூீ்"),
    "bn": (0x0980, "ংঁ়্"),
}


def read_split(cache, language, split):
    path = cache / f"{language}.translit.sampled.{split}.tsv"
    block, _ = LANGUAGES[language]
    forms = defaultdict(list)
    for line, row in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        native, alias, votes = row.split("\t")
        native = unicodedata.normalize("NFC", native)
        if not re.fullmatch("[A-Za-z]{1,64}", alias):
            continue
        categories = [unicodedata.category(char)[0] for char in native]
        if "L" in categories and all(
            block <= ord(char) < block + 128 and category in "LM"
            for char, category in zip(native, categories)
        ):
            forms[native].append(
                {"line": line, "alias": alias, "attestations": int(votes)}
            )
    return forms


def index_aliases(forms):
    aliases = defaultdict(set)
    for native, rows in forms.items():
        for row in rows:
            aliases[row["alias"].lower()].add(native)
    return aliases


def prepare(cache):
    training = {lang: read_split(cache, lang, "train") for lang in LANGUAGES}
    indexes = {lang: index_aliases(forms) for lang, forms in training.items()}
    for lang, forms in training.items():
        reserved_forms = set()
        reserved_aliases = set()
        for split in ("dev", "test"):
            reserved = read_split(cache, lang, split)
            reserved_forms.update(reserved)
            reserved_aliases.update(index_aliases(reserved))

        buckets = defaultdict(list)
        for native, rows in forms.items():
            keys = {row["alias"].lower() for row in rows}
            if native in reserved_forms or keys & reserved_aliases:
                continue
            same_pack = any(len(indexes[lang][key]) > 1 for key in keys)
            other_packs = sorted(
                other for other, index in indexes.items()
                if other != lang and any(key in index for key in keys)
            )
            markers = sorted(set(native).intersection(LANGUAGES[lang][1]))
            if other_packs:
                stratum = "cross_pack_collision"
            elif markers:
                stratum = "orthography"
            elif len(keys) > 1:
                stratum = "multiple_aliases"
            elif not same_pack:
                stratum = "low_ambiguity"
            else:
                continue
            buckets[stratum].append({
                "language": lang, "native": native, "stratum": stratum,
                "source_member": f"{lang}/lexicons/{lang}.translit.sampled.train.tsv",
                "source_rows": rows, "lookup_keys": sorted(keys),
                "same_pack_collision": same_pack,
                "other_packs": other_packs, "orthography_markers": markers,
                "review_status": "pending",
            })

        for stratum in ("low_ambiguity", "multiple_aliases", "orthography", "cross_pack_collision"):
            cases = buckets[stratum]
            if len(cases) < 25:
                raise ValueError(f"{lang}: {stratum} has {len(cases)} eligible forms, need 25")
            cases.sort(key=lambda case: hashlib.sha256(case["native"].encode()).digest())
            yield from cases[:25]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path, help="Directory containing the 12 audited TSVs")
    parser.add_argument("output", type=Path, help="New local output directory outside Git")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    output = args.output.resolve()
    if output.is_relative_to(root):
        parser.error("choose an output directory outside the repository")

    evidence = list(prepare(args.cache))
    prompts = []
    for number, case in enumerate(evidence, 1):
        case["id"] = f"l05-{number:03d}"
        prompt = {key: case[key] for key in ("id", "language", "native")}
        prompt.update(first_roman=None, alternate_roman=None, reviewer=None)
        prompts.append(prompt)
    output.mkdir(mode=0o700)
    for filename, records in (("blind-prompts.json", prompts), ("evidence.json", evidence)):
        (output / filename).write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n",
                                      encoding="utf-8")
    (output / "SOURCE-NOTICE.md").write_text(
        "Adapted from Google Research, Dakshina v1.0, generation 1590618303711280.\n"
        "Selected training rows, normalized native forms to NFC and annotated collision signals.\n"
        "Source: https://github.com/google-research-datasets/dakshina\n"
        "Citation: Roark et al. (2020), https://aclanthology.org/2020.lrec-1.294/\n"
        "License: https://creativecommons.org/licenses/by-sa/4.0/\n",
        encoding="utf-8",
    )
    print(f"Prepared {len(evidence)} cases with native judgments pending.")


if __name__ == "__main__":
    main()
