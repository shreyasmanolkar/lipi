# L27 private acceptance and moderated beta

**Status:** Preparation only. No verified beta build, participant cohort, or product-metric observation is recorded in this repository. L24–L26 remain open, so this document is an execution plan and empty report scaffold, not evidence that a beta ran or approval to distribute the current build.

## Entry gates

Do not distribute a beta build until these gates are signed off against the exact candidate commit and artifact:

| Gate | Required evidence | Current state |
| --- | --- | --- |
| L24 host/device/accessibility | Required host scenarios pass or have an approved support-scope decision; P0/P1 triage complete; `minAppVersion` chosen from installed evidence | Open; see [L24 matrix](l24-host-device-matrix.md) |
| L25 installed performance/privacy | Installed release budgets pass; fresh install and upgrade work online and offline; default plugin traffic is zero; all shipped packs work offline | Open; no installed release captures or cleared pack assets |
| L26 language quality | Each advertised pack has cleared provenance, frozen independent holdout, passing report, and native approval | Open; no cleared release packs or frozen holdouts |
| Beta artifact | Built from the locked dependency set; contains only approved language packs; commit, version, artifact hashes, and notices recorded | Not produced |
| Support and rollback | A private support contact/channel and the prior known-good artifact are included in the invitation | Not configured |

The current checkout has no cleared Hindi, Marathi, Tamil, or Bengali packs. Built-in candidates for those profiles are unavailable, although user-defined overrides and rules can be tested. Do not use a packless build to claim that participants tested the planned language profiles or to label it a verified beta. The candidate `minAppVersion` in `manifest.json` is provisional until L24 closes.

## Private developer-build exercise

After the entry gates close, run the exact proposed beta artifact in an isolated synthetic vault before inviting participants:

1. Record the source commit, plugin version, build date, Node/pnpm versions, artifact SHA-256 values, and included pack IDs, versions, hashes, and notices.
2. From the locked checkout, run `pnpm install --frozen-lockfile`, `pnpm run typecheck`, `pnpm run test:unit`, `pnpm run test:cm6`, and `pnpm run build`. Keep the command output with the release evidence; do not include private vault content.
3. Install `main.js`, `manifest.json`, and `styles.css` in a disposable vault based on `tests/fixtures/vault`. Confirm the pack inventory from the build audit before testing language behavior.
4. On every supported editor mode selected by L24, exercise first launch, pack readiness, candidate preview, a commit, Keep English, Revert/Undo/Redo, pane switching, plugin disable/re-enable, and offline use. Confirm no typed text is changed during pack warm-up and the default network capture has no plugin-originated requests.
5. Record exact host/OS/device, editor mode, Vim state, theme, keyboard, network state, scenario result, and evidence location using the [L24 per-run record](l24-host-device-matrix.md#per-run-record-template). Store only synthetic text and redacted traces.
6. Verify the rollback steps below from a copy of the synthetic vault. Stop if any P0/P1 defect appears; fix it and rerun every affected scenario before restarting acceptance.

This developer exercise is not a substitute for the L24 platform matrix, L25 installed privacy/performance evidence, or L26 independent language-quality sign-off.

## Cohort and two-minute first-use protocol

Recruit 24 consenting participants: six native readers/writers for each of Hindi, Marathi, Tamil, and Bengali. Use a fixed, native-reviewed prompt pair per language from a separately cleared test fixture. Do not ask participants to use or share personal vault text for the moderated task.

Before the session, tell participants that participation is voluntary; explain what outcomes are recorded; request separate permission for day-7/week-4 follow-up; and explain that optional diagnostics are manually exported and never sent automatically. A participant may decline diagnostics and still take part. Keep contact details, if follow-up is accepted, in a separate access-controlled contact list outside this repository. Store only a random participant code in the aggregate worksheet.

Give this instruction without coaching: “In this note, use the selected language to type and commit the provided word, then enter the provided English word and keep it exactly in English. You have two minutes. Please say what you expect to happen as you work.” Start the timer after the instruction. Do not suggest controls during the timed task. If a safety or accessibility need requires help, provide it and record that assistance; keep the session humane and include the assisted outcome in the report.

For each participant, record only:

- participant code and assigned language;
- whether the task started, elapsed seconds, and whether moderator assistance was given;
- whether a native-script candidate was committed, whether the pre-reviewed expected form matched, and whether the English token remained byte-for-byte unchanged;
- first-use success, defined as a native-script commit plus exact English preservation within 120 seconds. Report expected-form match separately so the usability KPI is not silently substituted for language-quality evaluation;
- missing/withdrawn observation using a reason code, without names or note text.

Use one row per random participant code in the external worksheet; keep the contact-to-code mapping separate and do not commit participant-level rows to this repository:

```text
participant_code,language,consent_followup,first_use_status,elapsed_seconds,moderator_assistance,native_commit,expected_form_match,english_exact,day7_status,day7_activated,week4_status,week4_qualifying_days,satisfaction_1to5,missing_reason
```

Use `missing`, `withdrawn`, or `not requested` as explicit status values where applicable. Do not put names, contact details, prompt text, typed text, note paths, or free-form participant comments in this worksheet.

The primary first-use denominator is the 24 enrolled participants. A missing or withdrawn first-use outcome is not a success in the conservative numerator; also report the observed-case rate and the number missing. Show each language's numerator, denominator, and missing count. The target is at least 20 successes out of 24 (≥80%).

## Voluntary product metrics

Collect these through an explicit external survey or a manually completed aggregate worksheet. Do not infer adoption from downloads. Ask the same questions of every participant and retain explicit denominator and missing counts.

| Metric | Numerator | Denominator | Target and missing-data rule |
| --- | --- | --- | --- |
| First use | Participants meeting the two-minute success definition | 24 enrolled participants | ≥80%; missing outcomes remain in the denominator and are not successes. Also show observed-case rate. |
| Day-7 activation | Consenting participants who report selecting a non-English language and committing ≥20 tokens by day 7 | All consented beta participants | ≥60%; no response is “not confirmed active” in the conservative rate. Report missing and response counts separately. |
| Week-4 use | Day-7 activated participants who report ≥20 commits on at least 3 distinct days in week 4 | All participants confirmed activated by day 7 | ≥40%; missing week-4 responses are not successes and remain visible in the denominator. Also report how many day-7 outcomes were missing. |
| Satisfaction | Sum of valid 1–5 satisfaction responses divided by valid responses | Respondents to the satisfaction question | Mean ≥4.2/5 and at least 24 respondents; report response denominator, missing count, scale anchors, and per-language mean. Do not impute missing scores. |

Use a five-point prompt such as “Overall, how satisfied are you with Phonetic Typing for this task?” with labels 1 = very dissatisfied and 5 = very satisfied. The primary report must include each language's numerator/denominator and show missing observations by language. Do not publish small-group free text that could identify a participant.

Fill these aggregate tables after follow-up; use `0` only for an observed zero and `unavailable` when no record exists:

| Language | First-use successes / enrolled | Missing first-use | Day-7 activated / consented | Missing day-7 | Week-4 qualifying / day-7 activated | Missing week-4 among activated | Satisfaction sum / respondents | Satisfaction mean / missing |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Hindi | — | — | — | — | — | — | — | — |
| Marathi | — | — | — | — | — | — | — | — |
| Tamil | — | — | — | — | — | — | — | — |
| Bengali | — | — | — | — | — | — | — | — |
| **Overall** | — | — | — | — | — | — | — | — |

The current in-plugin diagnostics are opt-in, local, in-memory aggregates for fixed pack/lookup events and timings. The preview and JSON export contain no words, candidates, or note paths, but they also do not measure committed-token counts, active days, first-use outcome, or satisfaction. Treat them as optional engineering context only; use participant self-report for these product KPIs. Review the preview before any manual sharing. Never add automatic transmission or raw typing capture for this beta.

## Failure triage and rollback

Use the PRD severity definitions: **P0** covers data loss, offline-path failure, unexpected default network requests, composition corruption, Markdown damage, broken deterministic undo, or failure on an advertised platform. **P1** covers MVP language-profile, basic candidate/commit, accessibility, or bounded-performance failures. **P2** covers optional personalization or advanced interaction. Any unresolved P0/P1 blocks beta distribution or continuation; fix it and rerun the affected L23–L26 checks before resuming. Narrow platform/language claims only through an approved scope decision.

Maintain an issue ledger with one row per distinct failure:

```text
Issue ID / date:
Severity (P0/P1/P2):
Build commit / version / artifact hash:
Language / host / OS / device / editor mode:
Scenario ID and minimal synthetic reproduction:
Observed result (no participant note text):
Affected participants / attempts (aggregate counts only):
Immediate containment:
Fix commit / artifact:
Affected checks rerun and results:
Disposition / owner:
```

Include a private support contact and these instructions in the beta invitation:

1. For any suspected text-integrity issue, stop typing in the affected editor and use **Set English** if the editor remains responsive. Do not try more conversions to reproduce it.
2. Disable **Phonetic Typing** in Obsidian Settings → Community plugins. This stops the beta plugin; it does not require editing note contents.
3. If rollback is needed, restore the prior known-good plugin artifact supplied with the invitation, or leave the plugin disabled. Preserve the beta artifact and settings backup for diagnosis. Before installation, participants should back up their vault and existing plugin files.
4. Contact the private support channel with plugin version/commit, Obsidian and OS versions, editor mode, language, scenario, and a minimal synthetic reproduction. Do not send a vault, note text, screenshots containing private content, or credentials. Optional diagnostics may be shared only after the participant reviews the preview.

The maintainer must include a known-good artifact and its hashes before distributing a beta. A critical integrity defect requires a clear stop-use advisory and a patched build; there is no remote kill switch or automatic update.

## Current evidence and metric report

No participant dataset, private build exercise record, or verified beta artifact is present in this checkout. Recruitment, consent, and participant follow-up were not conducted or reported here. Therefore the current counts are **unavailable, not zero**; no product KPI is measured.

| Measure | Numerator | Denominator | Missing observations | Result |
| --- | --- | --- | --- | --- |
| First-use success | Unavailable | Unavailable; target cohort 24 | Unavailable; no cohort report | Pending product metric |
| Day-7 activation | Unavailable | Unavailable; target is all consented participants | Unavailable; no cohort report | Pending product metric |
| Week-4 use on ≥3 days among activated | Unavailable | Unavailable; activated cohort not measured | Unavailable; no cohort report | Pending product metric |
| Satisfaction ≥4.2/5 from ≥24 respondents | Unavailable | Unavailable; response count not reported | Unavailable; no cohort report | Pending product metric |

Do not replace these entries with synthetic data. Once a run exists, add only aggregate counts and approved artifact links here; keep the participant-level worksheet and contact list outside the repository.
