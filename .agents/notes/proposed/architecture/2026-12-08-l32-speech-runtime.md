# L32 speech provider boundary and estimate

**Status** · proposed

## Problem

Speech remains deferred in the current product. Web Speech recognition availability, locale coverage, processing location, and permission behavior vary by runtime; these facts are not established for any installed Obsidian host. The PRD requires a separate Phase 3 feasibility gate before speech implementation (PRD §§2.1, 5.5).

## Proposal

Keep speech capability-gated and separate from the offline typing path. Prefer an explicitly on-device Web Speech provider only when the runtime proves local dictation is available for the selected locale. Never silently fall back to a remote recognizer. If Whisper is approved later, initially support only an explicitly configured user-controlled endpoint with distinct audio-transfer consent. Do not bundle or download browser Whisper weights until a separate artifact/license and physical-device benchmark approves that route.

The feasibility study and metadata-only probe are in [L32 speech feasibility](../../../../docs/speech-feasibility.md). The proposed estimate is 4–7 engineering weeks for the speech increment including the optional configured endpoint; it awaits maintainer approval.

## Alternatives considered

- Default Web Speech recognition without enforcing local processing: rejected for the privacy-sensitive default because some browsers send audio to a server and provider/locale behavior is not consistently visible.
- A Lipi-operated backend: not proposed; it adds service, retention, security, and consent commitments outside the current product scope.
- Bundled/browser-local Whisper in the first speech slice: deferred because model distribution, cache/storage, WebGPU/WASM support, device memory, battery, and language quality are unmeasured.
- User-controlled Whisper service: retained as the optional fallback candidate because the user chooses and operates the inference endpoint; it still requires explicit destination disclosure and audio-transfer consent.

## Consequences and risks

No host/device combination is supported by this proposal. L28 and Phase 3 kickoff remain prerequisites; current compatibility evidence is upstream documentation rather than installed Obsidian/device results. The decision must be revisited if physical probes show the local Web Speech API cannot cover the approved host matrix.

## Verification

Before changing status or implementing speech, obtain:

- L28's approved platform/version matrix and an explicit Phase 3 kickoff.
- Runtime results for capability, each locale, local/network behavior, microphone permission, and capture lifecycle on each supported host.
- Independent speech-quality results using consenting reviewers and approved evaluation material.
- Maintainer approval or revision of the 4–7 engineering-week estimate.

This proposal remains unapproved. A later L33 implementation request added a fail-closed local-only adapter and safe editor insertion path; see the [L33 handoff](../../implemented/feature/2026-12-08-l33-speech-capture.md). No installed Obsidian provider or device combination has been verified, so L32 and its estimate approval remain open.
