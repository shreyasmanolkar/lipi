# L32 · Speech runtime and consent feasibility

**Evidence checked:** 2026-12-08
**Status:** Research handoff; no provider, platform, or speech support is approved.

## Gate and conclusion

L32 depends on L28 and a Phase 3 kickoff. L28 is still open, no Phase 3 kickoff or supported-host matrix is recorded, and this environment has no installed Obsidian device matrix. The Playwright browser probe could not start because its configured Chrome binary is missing. This report therefore records standards and upstream compatibility evidence, not successful Lipi runtime or microphone tests.

No Obsidian desktop or mobile device/provider combination is release-supported yet. Web Speech is a capability-gated candidate only. The current safest product boundary is: use it only when the runtime proves the requested locale can run on-device; do not silently fall back to a remote recognizer. Keep an optional, explicitly configured user-controlled Whisper endpoint as a separate proposal. Do not ship or download a bundled Whisper model in this slice.

The proposed implementation estimate is **4–7 engineering weeks** for a speech-only Phase 3 slice with the optional user-controlled endpoint, subject to the assumptions in [Estimate proposal](#estimate-proposal). This is not approved; the L32 checkbox stays open pending host/device evidence, L28, kickoff, and maintainer approval.

## Evidence findings

| Question | Finding | Consequence for Lipi |
| --- | --- | --- |
| Can Lipi assume Web Speech exists? | No. MDN marks `SpeechRecognition` as limited availability. Current MDN compatibility data lists an unprefixed Chromium implementation from 139, legacy prefixed support in Chromium and WebKit, and no Android Firefox support. | Feature-detect `SpeechRecognition` and `webkitSpeechRecognition` per editor runtime. A browser support entry is not proof for an Obsidian host. |
| Can Lipi enumerate supported speech locales? | There is no interoperable locale-list API. `lang` accepts a BCP 47 tag, but actual availability is provider- and runtime-specific. The newer `available()` method can check local availability per requested language and quality; its remote mode does not guarantee that a remote service supports a locale. | Probe `hi-IN`, `mr-IN`, `ta-IN`, and `bn-IN` individually at dictation quality on each installed host. Do not infer locale support from OS language settings or a successful constructor. |
| Does Web Speech stay on-device? | Not by default. MDN says a browser may use a server-based service and send audio to it. The on-device route requires `processLocally = true`; supported browsers may need a user-approved language-pack download. | Do not use default recognition in a privacy-preserving or offline claim. Show local/network mode before recording; fail closed when a local-only mode cannot be proven. |
| Can the runtime tell Lipi which service it will use? | `available({processLocally:false})` can report availability across local or remote processing, but it does not guarantee remote locale support or identify a provider. | A remote route needs a separately disclosed provider and consent. If the runtime cannot establish the route, mark it unknown and do not start it. |
| Can Lipi ask for the microphone safely? | `getUserMedia()` is limited to secure contexts and requires user permission. Electron handles Chromium permission checks and requests at the host session level; iOS WKWebView also has a host permission delegate. | Request only after an explicit record action. Test Obsidian's actual app origin, host permission behavior, operating-system permission/revocation, and background lifecycle on real devices. |
| Does system dictation need this feature? | No. OS dictation remains an independent input method and must continue to work if Lipi speech is unsupported or disabled. | Unsupported-provider paths return to ordinary editing without intercepting OS dictation. |

### Candidate host/provider matrix

These are candidates for verification, not release claims. The current L28 compatibility document has no approved platform matrix.

| Obsidian host target | Upstream evidence | Feasibility result now | Status |
| --- | --- | --- | --- |
| Desktop: Windows, macOS, Linux (Electron/Chromium) | Chromium has Web Speech recognition, with the unprefixed surface in current compatibility data from Chromium 139. Explicit on-device recognition uses `processLocally`, `available()`, and `install()`. | No installed-host probe was run. The Electron/Chromium version for each supported Obsidian version is not recorded here. Mic grants also depend on the Obsidian/Electron host and OS. | Conditional candidate; not approved. Require minimum/current Obsidian probes and exact versions. |
| Android (Obsidian WebView) | The core recognition interface is recorded for Chromium Android/WebView, but MDN compatibility data does not currently record the explicit on-device `available()`/`processLocally` surface for Chrome Android; the WebView entry follows the platform data. | No Obsidian Android device was tested. A recognizer that may use a remote provider is not an offline/privacy-safe fallback. | No guaranteed-local Web Speech path established. Generic recognition remains unverified in Obsidian. |
| iOS/iPadOS (Obsidian WKWebView) | WebKit has a prefixed recognition implementation. Current compatibility data does not record `available()`/`processLocally` support for Safari/iOS. Apple documents a WKWebView host permission delegate for microphone capture. | No installed WKWebView probe was run. Web Speech does not provide a portable local-processing guarantee here. | No guaranteed-local Web Speech path established. Generic recognition and host permission remain unverified. |
| User-controlled Whisper endpoint, any host | `whisper.cpp` provides a local HTTP server option; the plugin would send audio to the configured endpoint and receive text. | No endpoint, network permissions, CORS behavior, service terms, or Obsidian connection was tested. | Feasible architecture candidate only; requires endpoint configuration and distinct audio-transfer consent. Lipi would not host the service. |
| Browser-local Whisper model, any host | Transformers.js documents browser inference via WASM and WebGPU, with model weights loaded separately. WebGPU is not universal; model size and runtime performance vary. | No model was loaded or benchmarked in Obsidian. Model asset distribution, storage, CSP, memory, thermals, and offline upgrade behavior are unmeasured. | Not in the proposed implementation estimate; keep deferred until a separate device benchmark and artifact/license audit. |

### Locale and runtime probe

The supported locale set is not known until each actual host/provider combination is checked. `available()` results should be recorded separately for each locale because one unsupported language can make a multi-language result appear unavailable. A result of `downloadable` is not proof that a language pack is already installed; do not call `install()` during this metadata-only probe. The `quality` option is not available in every implementation/version, and there is no reliable JavaScript introspection for dictionary options. The probe below omits it, so it checks the implementation's default recognition quality (often command-level), not dictation quality. Verify quality support against the exact runtime version and run a real dictation scenario before claiming support.

Run this in the Obsidian developer console for a synthetic vault. It reads API surfaces, the microphone permission state if queryable, and local recognition availability. It does **not** request microphone access, start recognition, install language packs, send audio, or collect note content.

```js
await (async () => {
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  const locales = ["hi-IN", "mr-IN", "ta-IN", "bn-IN"];
  const report = {
    userAgent: navigator.userAgent,
    protocol: location.protocol,
    secureContext: window.isSecureContext,
    recognition: {
      available: Boolean(Recognition),
      availableMethod: typeof Recognition?.available,
      installMethod: typeof Recognition?.install,
      processLocallyProperty: false,
    },
    microphone: {
      mediaDevices: Boolean(navigator.mediaDevices),
      getUserMedia: typeof navigator.mediaDevices?.getUserMedia,
      permission: "not-queryable",
    },
    localRecognitionAvailability: {},
  };

  if (Recognition) {
    try {
      report.recognition.processLocallyProperty =
        "processLocally" in new Recognition();
    } catch (error) {
      report.recognition.constructorError = error.name;
    }
  }

  if (navigator.permissions?.query) {
    try {
      report.microphone.permission =
        (await navigator.permissions.query({ name: "microphone" })).state;
    } catch (error) {
      report.microphone.permission = `query-failed:${error.name}`;
    }
  }

  if (typeof Recognition?.available === "function") {
    for (const lang of locales) {
      try {
        report.localRecognitionAvailability[lang] = await Recognition.available({
          langs: [lang],
          processLocally: true,
        });
      } catch (error) {
        report.localRecognitionAvailability[lang] = `query-failed:${error.name}`;
      }
    }
  }

  return report;
})()
```

Record the app/Obsidian version, OS, device model, host WebView/Electron/Chromium versions, and the JSON result in a local synthetic test log. Do not commit device identifiers, transcripts, audio, note paths, or microphone recordings. This probe is only the capability stage; it does not prove transcription quality, mic capture, local/network transport, permission lifecycle, or safe editor insertion.

## Consent and data flow

### On-device Web Speech candidate

```text
Explicit record action
  -> Lipi explains microphone use and confirms the local-only mode
  -> host/OS microphone permission is requested
  -> browser recognizer captures audio and processes it locally
  -> final transcript stays in memory
  -> Lipi validates the original insertion range and commits final text once
```

This route is acceptable only when the runtime exposes and honors local-only processing for the selected locale. If the pack needs installation, show that separate download and its network/storage implications before installing it. Do not auto-install, retry in the background, or switch to remote recognition when local processing is missing.

### User-controlled Whisper endpoint candidate

```text
Explicit record action + separate audio-transfer consent
  -> microphone capture
  -> in-memory audio encoding
  -> configured user-controlled endpoint receives audio
  -> endpoint returns transcript
  -> Lipi validates the original insertion range and commits final text once
  -> temporary audio buffers are discarded on stop, cancel, error, or teardown
```

The endpoint owner controls inference and retention. The UI must disclose the exact destination and whether it is localhost, a LAN address, or remote before the first upload; microphone permission does not equal upload consent. Do not log audio or credentials. Require a bounded timeout and response size, allow cancellation, reject stale results, and never silently switch providers. A local endpoint still receives audio outside Lipi's plugin process and needs explicit user selection and disclosure.

### Bundled/browser-local Whisper route (deferred)

```text
Explicit model-download action
  -> download a named model artifact from a disclosed source
  -> user-approved local cache
  -> microphone capture and in-browser inference (WebGPU or WASM)
  -> final transcript stays in memory
  -> validated editor insertion
```

This avoids a transcription server after model installation, but it still has a first-run network transfer unless model assets ship with the plugin. Transformers.js defaults and model-hosted assets must be pinned and audited before claiming fully offline behavior. WASM/WebGPU support, model startup, memory, battery, storage pressure, cache removal, and pack upgrades need real device measurements. It is not part of the estimate below.

## Whisper model, license, and resource constraints

OpenAI states that Whisper code and weights are MIT-licensed. The `whisper.cpp` implementation is also MIT-licensed, but the implementation license does not substitute for checking the exact model artifact, converted/quantized weights, tokenizer/configuration assets, and their notices. Record hashes, source, and license for every artifact before distribution.

The upstream `whisper.cpp` table gives these approximate model file sizes: `tiny` 75 MiB, `base` 142 MiB, `small` 466 MiB, `medium` 1.5 GiB, and `large-v3` 2.9 GiB. Quantized large variants reduce disk size, but still require device latency, memory, thermal, and transcription-quality testing. OpenAI's reported VRAM estimates range from about 1 GB for tiny/base to 10 GB for large; these are reference figures, not mobile minimum requirements or browser-memory guarantees. Use multilingual models for Lipi's four planned Indic locales and run an independent spoken-language evaluation; multilingual support is not an accuracy claim.

| Route | Code/model distribution | Runtime resources | Main unresolved gate |
| --- | --- | --- | --- |
| User-controlled `whisper.cpp` service | Lipi distributes no model or binary; the user installs and updates their service and model. | Service uses the user's CPU/GPU/RAM and disk. The plugin holds audio only long enough to submit and discard it. | Endpoint ownership, CORS/loopback permissions, HTTPS for remote endpoints, upload consent, response limits, retention disclosure, supported audio format, and model quality. |
| Browser-local Whisper | JavaScript runtime plus named model and WASM/WebGPU assets; artifact terms and hashes must be audited individually. | At minimum, model storage is tens to hundreds of MiB for small variants and can reach GiB; peak memory and battery cost are not established for Obsidian devices. | Model delivery/cache and offline guarantees, CSP/runtime compatibility, WebGPU fallback, mobile performance, storage cleanup, and quality. |

No speech model, model runner, service endpoint, or backend is added by this feasibility task.

## Verification plan still required

Use the supported hosts selected by L28 and real physical devices. For each host, record exact Lipi/Obsidian/OS/device/WebView or Electron versions and repeat with networking blocked and available.

1. Run the metadata-only probe above for all four locales. Record local availability status and any user-approved language-pack size/download; do not infer support from remote-mode availability.
2. Test explicit start, permission prompt, allow, deny, OS-level revoke, missing microphone, microphone already in use, stop, cancel, timeout, view close, file switch, split focus change, app background/foreground, device lock, and plugin unload. Verify microphone indicator and that all streams/recognizers stop.
3. For a local-only provider, demonstrate successful recognition with networking blocked after setup and attribute any provider traffic. For a remote provider, identify the destination and capture the request path using a synthetic spoken phrase only after explicit consent.
4. Use consenting reviewers and approved/licensed speech evaluation material for locale quality. Keep recordings out of the repository and external tools; store aggregate results and artifact provenance only.
5. Confirm that unsupported capability, permission failure, interruption, and stale transcript leave the editor unchanged and normal OS dictation working.

## Estimate proposal

**Proposed speech increment: 4–7 engineering weeks** for one experienced TypeScript engineer after L28 selects the host/version matrix and Phase 3 is kicked off. Confidence is low until the first Obsidian desktop and physical mobile probes establish actual provider and permission behavior. This assumes the supported host origins can request microphone access using the host's existing permission bridge; if a native Obsidian change is needed, re-estimate. The verification allowance assumes one representative device per approved platform; a larger version/device matrix adds time.

| Work | Estimate |
| --- | ---: |
| Runtime capability/local-locale provider adapter, explicit consent/status UI, microphone lifecycle, and final-only validated insertion | 2–3 engineer-weeks |
| Optional configured Whisper endpoint client, destination disclosure, separate upload consent, bounded request/cancellation, and setup/help | 1–2 engineer-weeks |
| Fault-injection, installed-host/device verification, network attribution, and fixes | 1–2 engineer-weeks |

Assumptions: no server is built or operated by Lipi; the user configures and controls the Whisper service; no bundled/browser Whisper inference; one speech capture at a time; editor insertion implements the PRD's dedicated validated-range and undo contract on the existing CM6 transaction/history machinery; and the first supported matrix is fixed before coding. The estimate excludes Phase 3 mobile ergonomics (L34), provider fees, language-review scheduling, release review queue, and model benchmarking. A bundled/local browser model would need a separate 2–4 week prototype and re-estimate after real-device benchmarking.

**Approval:** awaiting maintainer approval. Do not treat this number as an approved Phase 3 plan until an authorized maintainer accepts or revises it and L28/kickoff prerequisites are met.

## References

- [MDN `SpeechRecognition` overview and compatibility](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)
- [MDN on-device Web Speech guide](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API#on-device_speech_recognition)
- [MDN `available()` locale/quality behavior](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/available_static)
- [MDN microphone permission and secure-context requirements](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- [MDN Browser Compat Data for `SpeechRecognition`](https://github.com/mdn/browser-compat-data/blob/main/api/SpeechRecognition.json)
- [Chrome 139 on-device Web Speech announcement](https://developer.chrome.com/release-notes/139#on-device-ai)
- [WebKit Safari 14.1 speech recognition announcement](https://webkit.org/blog/11648/new-webkit-features-in-safari-14-1/)
- [Electron session permission handlers](https://www.electronjs.org/docs/latest/api/session)
- [Apple WKWebView media-capture permission delegate](<https://developer.apple.com/documentation/webkit/wkuidelegate/webview(_:requestmediacapturepermissionfor:initiatedbyframe:type:decisionhandler:)>)
- [OpenAI Whisper models, memory estimates, and MIT license](https://github.com/openai/whisper#available-models-and-languages)
- [whisper.cpp model sizes](https://github.com/ggml-org/whisper.cpp/blob/master/models/README.md) and [HTTP server](https://github.com/ggml-org/whisper.cpp/tree/master/examples/server)
- [Transformers.js WebGPU and browser model loading](https://huggingface.co/docs/transformers.js/guides/webgpu)
