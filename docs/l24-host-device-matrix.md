# L24 host, device, and accessibility matrix

**Status:** In progress; no beta support matrix is approved. This ledger separates published version discovery and existing Linux evidence from L24 runs. A version listed as a target is not a test result.

**Snapshot date:** 2026-12-08. Refresh current release and plugin versions before each test batch.

**Available test pool for this work:** Linux desktop only (maintainer report, 2026-12-08). The available local Obsidian package is `1.13.7-1` (maintainer clarification and package metadata). The agent execution environment identifies as Omarchy 4.0.0 / Arch-derived, x86_64, kernel `7.1.8-arch1-3`; Obsidian did not launch interactively here. This is an intermediate-version target, not the public-current 1.15.1 target. Windows/macOS and physical iOS/iPadOS/Android runs need additional testers/devices or an approved support-scope decision.

## Release targets and current evidence

The PRD requires minimum and latest stable Obsidian releases on Windows, macOS, and Linux, plus minimum/current iOS/iPadOS and Android device classes, including a midrange Android and an older supported iPhone. The latest public release shown by the [Obsidian changelog](https://obsidian.md/changelog/) on this snapshot date is Desktop 1.15.1 and Mobile 1.15.1. The newer 1.16.0 desktop/mobile entries are marked Catalyst, so they are not used as the public-current target here.

| ID | Required host/device | Target release or device class | Evidence/status |
| --- | --- | --- | --- |
| WIN-MIN | Windows desktop, minimum supported Obsidian | Candidate floor 1.8.7; exact Windows/Obsidian build TBD | Not run. 1.8.7 is only a provisional manifest value, not approved support evidence. |
| WIN-CUR | Windows desktop, latest public stable | Obsidian Desktop 1.15.1 | Not run. |
| MAC-MIN | macOS desktop, minimum supported Obsidian | Candidate floor 1.8.7; exact macOS/Obsidian build TBD | Not run. |
| MAC-CUR | macOS desktop, latest public stable | Obsidian Desktop 1.15.1 | Not run. |
| LINUX-MIN | Linux desktop, minimum supported Obsidian | Candidate floor 1.8.7 | Partial prior evidence: the [L01 ledger](../probe/RESULTS.md) records runtime API 1.8.7 on an official minimum AppImage, Arch Linux x86_64. It does not record the distro release/kernel or cover the full L24 scenario set. |
| LINUX-CUR | Linux desktop, latest public stable | Obsidian Desktop 1.15.1 | Partial prior evidence only: L01 recorded API 1.13.7 on Arch package 1.13.7-1 and API 1.15.1 on an updated AppImage package. The latter's release channel is not recorded and it is not a substitute for the current public stable run. |
| LINUX-LOCAL | Linux desktop currently available to the maintainer | Obsidian 1.13.7-1 on Omarchy 4.0.0 / Arch-derived, x86_64, kernel `7.1.8-arch1-3` | Not run in this turn: Electron startup failed under the available sandbox/display setup. This is an intermediate-version host; it is not the current public 1.15.1 target. |
| IOS-MIN | iPhone, oldest supported device/OS class | Exact device, iOS and Obsidian build TBD | Not run. Must include an older supported iPhone. |
| IOS-CUR | iPhone, current device/OS class | Exact device, iOS and Obsidian build TBD; public host target 1.15.1 Mobile | Not run. |
| IPAD-MIN | iPad/iPadOS, oldest intended supported device/OS class | Exact device, iPadOS and Obsidian build TBD | Not run. |
| IPAD-CUR | iPad/iPadOS, current device/OS class | Exact device, iPadOS and Obsidian build TBD; public host target 1.15.1 Mobile | Not run. Include split/Stage Manager if available. |
| ANDROID-MIN | Android, oldest intended supported OS/device class | Exact device, Android and Obsidian build TBD | Not run. |
| ANDROID-MID | Midrange Android phone | Exact model, Android and Obsidian build TBD | Not run; required device class. |
| ANDROID-CUR | Current Android phone/tablet class | Exact model, Android and Obsidian build TBD; public host target 1.15.1 Mobile | Not run. |

### Existing Linux evidence (not a completed L24 row)

- [L01 host probe](../probe/RESULTS.md): on Arch Linux x86_64, Source and Live Preview, active editor ownership across different-note/same-note splits and popouts, input/history routes, and two disable/re-enable cycles were checked on runtime APIs 1.8.7, 1.13.7 and 1.15.1. Vim was off. Exact distro release/kernel, theme, zoom, assistive technology, physical keyboard and third-party plugin versions were not captured.
- The agent execution environment currently reports Omarchy 4.0.0, kernel `7.1.8-arch1-3`, and Obsidian package `1.13.7-1`. Neither environment observation is a test pass by itself.
- [L10 production classifier run](../.agents/notes/implemented/architecture/2026-12-07-l10-markdown-context.md): 110 synthetic classifier cases passed in each editor mode on API 1.15.1 Linux, with Vim and third-party plugins disabled. This does not establish current-public host compatibility.
- [L23 procedures](l23-host-validation.md) and automated CM6 checks cover synthetic transaction invariants, not installed device behavior.
- A fresh interactive Obsidian run is not available in this execution environment: Electron startup failed under the sandbox/display setup. Do not count that attempt as host evidence.

## Scenario coverage to record

Run the production bundle from a disposable vault containing only repository synthetic notes. Use the [L23 procedures](l23-host-validation.md) for host commands and expected text/history. The production build currently contains no cleared language packs; conversion, candidate recovery, and converted-token formatter cases need a staged synthetic test pack or cleared release pack. The separate L02 probe can establish host Enter behavior but cannot stand in for production plugin behavior.

| ID | Scenario and required coverage | Acceptance evidence |
| --- | --- | --- |
| H-BASE | Install, enable, disable, re-enable and restart; type, Undo/Redo, settings and pane ownership | Exact app/API, OS, Lipi build/hash, mode, Vim state; no lost text, duplicate handlers or delayed edits. |
| H-ENTER | AT-02: prose, list, task and table Enter in Source and Live Preview; converted and Keep-English path; Undo/Redo order | Exact before/after text and caret for each action, including intermediate Live Preview table caret. |
| H-PANES | AT-06: different-note split, same-note split and popout on desktop; available split layouts on iPad/mobile | Focus switches among views; only the owner changes; each pane retains its configured language/session. Record popout window/OS and layout. |
| H-MARKDOWN | AT-07: frontmatter, fenced/inline code, Dataview blocks/inline expressions, links, comments, tags, templates, incomplete syntax and adjacent prose | Protected spans are byte-for-byte unchanged; adjacent prose follows expected behavior. |
| H-EDIT | AT-08: paste/drop, Undo/Redo, formatter/save and external file modification/reload while a token or candidate session is active | No stale candidate/recovery overwrites formatter or reloaded text; exact text, selection and session state after reload. Use only synthetic files. |
| H-IME | AT-09/12: Latin software keyboard, native Indic IME, autocorrect/replacement, multi-character input, dictation where available, Enter/backspace, hardware keyboard | Record keyboard/app/OS versions and event ordering. Native composition remains exact; fresh typing resumes without a second transform. Desktop IME checks do not count as mobile evidence. |
| H-VIM | AT-10: built-in Vim off/on; Insert, Normal, Visual, Replace, command line, counts, macros, dot-repeat, runtime toggle and first Esc | Commands pass through outside supported Insert; first Esc reaches Vim; no popup/key ownership conflict. Exercise production adapter, not only L04 probe. |
| H-VIEW | Themes, zoom/text scale, orientation and virtual viewport | Test light/dark plus one community theme; desktop zoom 80/100/150/200%; mobile text scaling and portrait/landscape with keyboard open. Record viewport dimensions/offset and candidate alignment before/after resize, scroll and orientation change. |
| H-A11Y | AT-16: keyboard-only and screen reader on every OS family | Record screen reader and OS versions. Verify control names/roles, selected candidate announcement, focus order, visible focus, no focus trap, and Keep English / dismiss actions. Suggested pairings: NVDA (Windows), VoiceOver (macOS/iOS/iPadOS), Orca (Linux), TalkBack (Android). |
| H-NET | Offline and slow/unstable network on representative desktop and mobile hosts | Verify no plugin-originated requests; bundled behavior remains available offline. Separate host traffic from Lipi traffic. |

For all runs, capture both Vim-off and Vim-on desktop results, light and dark themes, keyboard-only operation, and one screen-reader pass per OS family. Run Source and Live Preview on all desktop OSes. On mobile, use the editor mode(s) exposed by that host and record them; verify software and hardware keyboard paths, portrait/landscape, keyboard-open viewport, and touch candidate controls. Split/popout are desktop requirements; record unavailable layouts as not applicable for that host rather than as a pass.

## Simulation evidence (does not close host/device gates)

Run on 2026-12-08 with the repository's synthetic L19 candidate fixtures:

- `pnpm run test:cm6` — all 10 integration test files passed, including tooltip ownership, selection, formatter overlap, synthetic composition, focus cancellation, history and unload scenarios.
- `pnpm run probe:l19-tooltip` — typecheck and browser-probe bundle generation passed.
- Headless Chromium `151.0.7922.137` on Arch Linux ran `probe/dist/l19-tooltip.html`; the result was `PASS` with all 20 boolean assertions true at a measured layout viewport of 1280 × 633 CSS px. The probe also confirmed the popup fit that viewport.

The browser assertions cover safe candidate rendering, light/dark CSS token response, listbox/option semantics, accessible names and selection announcement text, synthetic keyboard navigation, synthetic touch ordering and 44 CSS-pixel rows, focus retention, a detached editor document, synthetic composition preservation, history and teardown. These results validate browser-level behaviors only. They do not establish actual screen-reader output, hardware/software keyboard behavior, mobile IME ordering, mobile virtual-keyboard viewport behavior, native orientation changes, Obsidian splits/popouts, or Windows/macOS/iOS/iPadOS/Android compatibility.

## Third-party plugin set

The following are catalog versions discovered on 2026-12-08, not versions installed or tested in this workspace. Recheck before a run and record the actual installed manifest version. The minimum compatible host versions below come from each [Obsidian Community Plugin listing](https://community.obsidian.md/plugins).

| Plugin | Current catalog version | Catalog minimum Obsidian version | Test plan |
| --- | --- | --- | --- |
| [Templater](https://community.obsidian.md/plugins/templater-obsidian) | 2.27.0 | 1.13.0+ | Alone: expand a template while a token/session is active; verify no recursive conversion or shifted-range overwrite. |
| [Dataview](https://community.obsidian.md/plugins/dataview) | 0.5.68 | 0.13.11+ | Alone: fenced query and inline expression are unchanged; query refresh does not alter editor text/session. |
| [Linter](https://community.obsidian.md/plugins/obsidian-linter) | 1.35.0 | 1.14.4+ | Alone: lint/save-format during active token, candidate and (with test pack) converted token; formatter edits remain intact and stale commit/recovery is blocked. |

For the available Obsidian 1.13.7 host, the highest identified compatible Linter release is 1.34.2 (`minAppVersion` 1.13.0, per its [versioned manifest](https://raw.githubusercontent.com/platers/obsidian-linter/1.34.2/manifest.json)); Linter 1.35.0 requires 1.14.4 ([versioned manifest](https://raw.githubusercontent.com/platers/obsidian-linter/1.35.0/manifest.json)). Templater 2.27.0 and Dataview 0.5.68 list compatibility with 1.13.0+ and 0.13.11+, respectively. Thus use Templater 2.27.0 + Dataview 0.5.68 + Linter 1.34.2 on LINUX-LOCAL, and the current catalog set (Templater 2.27.0 + Dataview 0.5.68 + Linter 1.35.0) on a 1.15.1+ host.

Run each compatible plugin individually and all three together in Source and Live Preview, with save-format enabled where applicable. Repeat formatter/external-reload scenarios with Vim off/on where supported. The required minimum host is still the provisional 1.8.7 candidate floor; select the newest archived plugin release whose declared `minAppVersion` supports that host or record the integration as incompatible and narrow the support claim. Do not silently count an older plugin version as the current release.

Suggested combined run: open a synthetic note with a token before a Templater expansion and a Dataview block; keep a candidate/session active while applying Linter on save; externally change the same synthetic file and allow Obsidian to reload it; then attempt selection, boundary commit, Revert, Undo and Redo. Repeat with each plugin individually, then all three enabled. Record each plugin version, settings relevant to expansion/lint/save, event order and final text. Any test using a converted token requires a staged test pack or a cleared production pack.

## Per-run record template

Copy this block once per host/scenario batch. Keep note text synthetic; attach screenshots only if they contain no personal vault information.

```text
Run ID/date:
Host ID:
Obsidian app version / release channel / API version:
OS version/build:
Device model / CPU-memory class:
Lipi version / commit / artifact hash / pack state:
Editor mode(s):
Built-in Vim: off/on; tested states:
Theme(s) / zoom or text scale:
Keyboard(s) / language layout / IME version:
Screen reader / version:
Orientation / viewport width x height / visual viewport offsets:
Pane layout: single / split / same-note split / popout:
Network: online / throttled / offline:
Templater version/settings:
Dataview version/settings:
Linter version/settings:
Scenarios run (IDs):
Result per scenario: PASS / FAIL / BLOCKED / N/A, with exact observations:
Severity: P0 / P1 / P2 / none; issue/fix or approved scope decision:
Raw text/caret/history result:
Evidence location (redacted screenshot/trace; no user note text):
Tester:
```

## Release gates

- [ ] Every required host/device row above has exact identity and a minimum/current run or an explicit approved scope decision.
- [ ] H-ENTER, H-PANES, H-MARKDOWN, H-EDIT, H-IME, H-VIM, H-VIEW, H-A11Y and H-NET have evidence for each applicable supported host class.
- [ ] Templater, Dataview and Linter pass alone and together at the recorded compatible versions, including formatter/save and external reload during active sessions.
- [ ] No P0/P1 failure remains; any narrowed platform, plugin or accessibility support has an approved PRD scope decision and matching published support claim.
- [ ] Set `manifest.json:minAppVersion` and `versions.json` from installed minimum/current evidence; re-run the bundle metadata audit after the change.

Current gate status: **open**. No L24 P0/P1 pass or release minimum can be claimed from the records available as of this snapshot.
