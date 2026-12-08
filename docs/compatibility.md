# Compatibility and support status

**Status:** No public support matrix is approved. This is a development checkout, not a release support promise.

## Platform evidence

| Platform | Current evidence | Release status |
| --- | --- | --- |
| Windows desktop | Required minimum/current runs are not recorded | Not approved |
| macOS desktop | Required minimum/current runs are not recorded | Not approved |
| Linux desktop | Earlier host probes cover selected API versions and scenarios; the full matrix is incomplete | Not approved |
| iOS/iPadOS | No physical-device keyboard, IME, accessibility, or installed-pack run is recorded | Not approved |
| Android | No physical-device keyboard, IME, accessibility, or installed-pack run is recorded | Not approved |

The exact run requirements and evidence template are in the [L24 matrix](l24-host-device-matrix.md) and [mobile procedure](mobile-testing.md). Browser simulation and source inspection are not substitutes for an installed Obsidian run.

## Version metadata

`manifest.json` currently contains `minAppVersion: "1.8.7"` and `versions.json` maps development version `0.0.1` to `1.8.7`. The minimum is provisional; L24 requires selecting it from installed evidence. Before release, update both files together and rerun the build audit.

`isDesktopOnly: false` is retained because the runtime bundle targets browser APIs and imports no Node.js or Electron runtime APIs. The flag describes runtime requirements; it does not certify that mobile behavior has passed. Do not advertise mobile support until L24 records the relevant physical-device evidence or an approved scope decision.

## Language availability

Hindi, Marathi, Tamil, and Bengali are planned profiles. No reviewed production pack is present, so built-in candidates are unavailable; local user overrides and rules can still work offline. No language accuracy or native approval is claimed. See the [language quality report](language-quality-report.md), [Tamil report](tamil-quality-report.md), and [Bengali report](bengali-quality-report.md).

## Known interaction limits

- Vim mode behavior is pinned to the feasibility-tested adapter candidate and needs the installed release matrix before it can be advertised.
- Physical mobile IME/composition, keyboard, and viewport behavior is unverified.
- Screen-reader, popout, host suggestion, and third-party formatter combinations remain part of the open matrix.
- Cloud suggestions are deferred. A capability-gated speech capture path exists in the development code, but L32 has no installed-host or physical-device results; no speech provider or platform is supported.
