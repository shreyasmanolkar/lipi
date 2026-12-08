# L27 beta readiness and measurement

**Status** · implemented

## Problem

L27 depends on host/device and accessibility evidence (L24), installed-build performance/privacy evidence (L25), and independently cleared language packs (L26). Those gates remain open. The repository has no verified beta artifact or cohort data, and should not imply that private acceptance or a moderated beta has already run. PRD §§1.3, 2.2, 2.3, 6.5.

## Decision

Record an executable, gated beta procedure and an explicit pending-metrics report in [the L27 runbook](../../../../docs/l27-private-beta.md). Do not distribute a beta until L24–L26 are signed off for the exact candidate. Use voluntary self-report for first-use, activation, week-4 usage, and satisfaction; the existing opt-in local diagnostics export does not contain commit counts, active days, or survey responses. Keep participant-level and contact data outside the repository, collect no note contents, and share diagnostics only after preview.

The runbook reports unavailable denominator and missing-observation counts as unavailable, not zero, because no participant dataset is recorded. It defines conservative numerator rules, P0/P1 triage, and disable/rollback instructions. This records preparation evidence only; it does not close L27.

## Alternatives considered

- Mark L27 complete because its final metric clause allows pending product metrics. Rejected: the named dependency gates are open and no private build, participant recruitment, or acceptance run is evidenced.
- Infer adoption from downloads or engine lookup diagnostics. Rejected: PRD §1.3 says not to infer retention from downloads, and current diagnostics do not record the required product events.
- Add automatic telemetry to simplify follow-up. Rejected: it conflicts with the PRD's no-automatic-telemetry requirement and is unnecessary for a voluntary moderated beta.

## Consequences and risks

The beta has a clear operational path once its prerequisites pass. Day-7 and week-4 estimates will depend on voluntary response; nonresponse must remain visible, and a conservative rate must not be presented as an observed behavioral failure. A verified four-language build and a designated private support channel remain necessary before invitations go out.

## Verification

- Reviewed current L24, L25, and L26 status records and the current diagnostics schema/UI.
- Added runbook with a fixed 24-person denominator, six participants per MVP language, an external worksheet schema, per-language aggregate tables, numerator definitions, missing-data rules, privacy limits, triage fields, and rollback instructions.
- `git diff --check` passed for tracked changes; a local-link scan checked 50 relative Markdown links in the edited documents. No beta run, external survey, participant recruitment, or plugin test is claimed.
