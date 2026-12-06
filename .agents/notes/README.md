# Agent Notes

Use notes for durable decisions whose rationale would be hard to reconstruct from code or the [PRD](../../docs/Obsidian_Phonetic_Transliteration_PRD.md). Search existing notes before writing one. Routine edits can be explained in the change itself.

Save notes as `<lifecycle>/<class>/YYYY-MM-DD-topic.md` here, using the first proposal date. Create directories as needed. Classes include `architecture`, `feature`, `bug-fix`, `simplification`, `process`, and `testing`.

| Lifecycle | Meaning |
| --- | --- |
| `proposed` | A decision awaiting implementation or verification |
| `implemented` | A decision supported by code, configuration, or other concrete evidence |
| `rejected` | A proposal that was declined, with the reason recorded |
| `archived` | An implemented decision retained for historical reference after supersession |

Start with the [note template](../templates/decision.md). Move the file and repair inbound links when its lifecycle changes. On implementation, record what shipped, its consequences, and the checks actually run. On rejection, preserve the proposal and add the reason. When superseding a decision, cross-link the two notes and identify which parts still apply. On archival, retain its implemented status and add the archival date.
