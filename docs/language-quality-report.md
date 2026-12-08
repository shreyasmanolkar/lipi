# Independent language quality report · L26

**Status:** Not measured; L26 sign-off remains open.

## Evidence status

There are no installed release pack assets, frozen calibration corpora, frozen holdouts, or prediction reports in this checkout. L13, L17, L18, and the installed-pack portion of L22 remain open. No language accuracy, correction, fallback, unknown/literal preservation, or native approval claim is made. Synthetic pack-tool fixtures are implementation checks and are not language-quality evidence.

Use the offline procedure in the [pack compiler guide](pack-compiler.md#l26--independent-final-holdout-evaluation). Keep each holdout with its custodian. Record each evaluated compiled pack's version and SHA-256 so the report identifies the exact pack asset staged for the install. A report is not approved until target results, failure review, and native reviewer approval are all recorded.

## Release targets

| Measure | Target | Current evidence |
| --- | ---: | --- |
| Common top-1 | ≥90% | Not measured |
| Common top-5 | ≥98% | Not measured |
| Variant/ambiguous top-5 | ≥90% | Not measured |
| Correction and exact Latin fallback | Report per slice with numerator and denominator | Not measured |
| Mixed prose/code integrity | Report annotated protected spans and lines | Not measured |
| Name, English-literal, and unknown preservation | Report each subtype with numerator and denominator | Not measured |
| Confidence | Report candidate score distributions and abstention counts/reasons | Not measured |
| Native failure review and approval | Record reviewer IDs, date, spelling classes reviewed, decisions and rationale | Pending |

Accuracy is an unweighted average over individual word cases. Mixed context is reported by annotated span and by distinct source line. Do not combine language rates into a single average.

## Per-language records

Create a separate report artifact for every language. Keep source rows and raw holdout prompts with the custodian; the summary may include case IDs and aggregate results.

| Language | Pack version / SHA-256 | Holdout ID / SHA-256 | Dataset provenance / license | Common top-1 / top-5 | Variant top-5 | Other slices | Native failure review / approval |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Hindi (`hi`) | Not available | Not frozen | Not available | Not measured | Not measured | Not measured | Pending |
| Marathi (`mr`) | Not available | Not frozen | Not available | Not measured | Not measured | Not measured | Pending |
| Tamil (`ta`) | Not available | Not frozen | Not available | Not measured | Not measured | Not measured | Pending |
| Bengali (`bn`) | Not available | Not frozen | Not available | Not measured | Not measured | Not measured | Pending |

For each language, attach or link the machine report and record:

- source name, version, content hash, license and attribution; holdout freeze date, corpus ID/hash, denominators, and passed overlap audit;
- installed pack ID/version/hash and ranking-policy ID/version; confidence threshold and calibration-set ID;
- common and variant accuracy; correction and exact fallback rates; mixed prose conversion and protected-code preservation; literal preservation for names, English literals and unknowns;
- top-candidate score distribution, score bands, and abstentions due to no candidate, uncalibrated threshold, below-threshold score, or decision mismatch;
- spelling-class failure counts and case IDs, plus native reviewer IDs, review date, disposition and rationale for each reviewed class;
- explicit native approval or rejection and any unresolved concerns.

## Holdout boundary

The holdout is for independent measurement and failure diagnosis. Do not tune aliases, rules, priors, ranking, or confidence thresholds from its outcomes. Make changes using separate development and calibration data. If a pack changes, commission a new independently held-out corpus before making a new sign-off claim. A passing automated score alone is not native approval and does not close installed-host/offline acceptance under AT-01, AT-07, or AT-15.
