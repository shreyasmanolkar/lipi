# Changelog

This file records public changes. No public release has been published; package version `0.0.1` is a development version and is not a supported release.

## Unreleased

### In development

- Added per-editor language and mode state, candidate controls, recovery actions, settings onboarding, and a bundled local engine interface.
- Added deterministic pack compilation and release-bundle auditing. No reviewed production language pack is currently staged, so built-in candidates are unavailable for all language profiles.
- Added versioned local exact overrides, aliases, literal-word exceptions, and validated bounded phonetic rules. User-defined data runs offline and is stored in ordinary plugin settings.
- Added a fail-closed, on-device-only speech capture path with explicit microphone consent, interim overlay, cancellation, and validated undoable insertion. Host/provider support remains unverified; no audio upload or remote fallback is implemented.
- Added synthetic editor-integrity, compatibility, performance, privacy, language-review, and beta procedures.

### Release limitations

- No platform or language is approved for public support. See [compatibility](docs/compatibility.md) and [language quality](docs/language-quality-report.md).
- L24–L27 release gates are open. Do not treat this development snapshot as a beta or release artifact.

When publishing the first version, add a dated version section that names supported platforms and languages, pack/data changes, and known limitations. Keep this section consistent with the exact tagged artifacts.
