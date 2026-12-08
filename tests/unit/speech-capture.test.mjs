import assert from "node:assert/strict";
import test from "node:test";
import { SpeechCaptureRun, validSpeechTranscript } from "../../speech/capture-run.ts";
import { createLocalRecognition, inspectSpeechCapability, SPEECH_LOCALES } from "../../speech/runtime.ts";

class FakeRecognition {
  static availability = "available";
  static lastOptions;
  processLocally = false;
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
  quality;
  onstart = null;
  onresult = null;
  onerror = null;
  onend = null;
  started = 0;
  stopped = 0;
  aborted = 0;
  static async available(options) {
    FakeRecognition.lastOptions = options;
    return FakeRecognition.availability;
  }
  start() { this.started += 1; this.onstart?.(new Event("start")); }
  stop() { this.stopped += 1; }
  abort() { this.aborted += 1; }
  result(results) { this.onresult?.({ results }); }
  error(error) { this.onerror?.({ error }); }
  end() { this.onend?.(new Event("end")); }
}

class FakeScheduler {
  next = 0;
  timers = new Map();
  setTimeout(callback, delay) {
    const id = ++this.next;
    this.timers.set(id, { callback, delay });
    return id;
  }
  clearTimeout(id) { this.timers.delete(id); }
  fire(delay) {
    const entry = [...this.timers.entries()].find(([, value]) => value.delay === delay);
    assert.ok(entry, `Expected a timer with delay ${delay}`);
    this.timers.delete(entry[0]);
    entry[1].callback();
  }
}

function runtimeScope({ availability = "available", permission = "prompt", localApi = true, online = true } = {}) {
  FakeRecognition.availability = availability;
  class Recognition extends FakeRecognition {
    constructor() {
      super();
      if (!localApi) delete this.processLocally;
    }
  }
  const permissionStatus = new EventTarget();
  permissionStatus.state = permission;
  return {
    scope: {
      SpeechRecognition: Recognition,
      isSecureContext: true,
      navigator: {
        onLine: online,
        mediaDevices: { getUserMedia: async () => undefined },
        permissions: { query: async () => permissionStatus },
      },
    },
    permissionStatus,
    Recognition,
  };
}

test("local capability is locale-specific and fails closed without an installed on-device path", async () => {
  const { scope, Recognition } = runtimeScope({ availability: "downloadable" });
  const capability = await inspectSpeechCapability(scope, "ta");
  assert.equal(capability.locale, "ta-IN");
  assert.equal(capability.canRecord, false);
  assert.equal(Recognition.lastOptions.processLocally, true);
  assert.deepEqual(Recognition.lastOptions.langs, ["ta-IN"]);
  assert.equal(createLocalRecognition(scope, capability), null);
  assert.equal(SPEECH_LOCALES.bn, "bn-IN");
});

test("recording setup requires local processing and sets recognition to the requested Indic locale", async () => {
  const { scope, Recognition } = runtimeScope({ permission: "granted", online: false });
  const capability = await inspectSpeechCapability(scope, "mr");
  assert.equal(capability.canRecord, true);
  assert.equal(capability.network, "offline");
  const recognition = createLocalRecognition(scope, capability);
  assert.ok(recognition instanceof Recognition);
  assert.equal(recognition.processLocally, true);
  assert.equal(recognition.lang, "mr-IN");
  assert.equal(recognition.interimResults, true);
});

test("unsupported local API and denied microphone permission cannot start capture", async () => {
  const unsupported = runtimeScope({ localApi: false });
  const unsupportedCapability = await inspectSpeechCapability(unsupported.scope, "hi");
  assert.equal(unsupportedCapability.canRecord, false);
  assert.equal(unsupportedCapability.localOnlyApi, false);

  const denied = runtimeScope({ permission: "denied" });
  const deniedCapability = await inspectSpeechCapability(denied.scope, "hi");
  assert.equal(deniedCapability.canRecord, false);
  assert.equal(createLocalRecognition(denied.scope, deniedCapability), null);

  const insecure = runtimeScope();
  insecure.scope.isSecureContext = false;
  const insecureCapability = await inspectSpeechCapability(insecure.scope, "hi");
  assert.equal(insecureCapability.canRecord, false);

  const noMicrophone = runtimeScope();
  delete noMicrophone.scope.navigator.mediaDevices;
  const noMicrophoneCapability = await inspectSpeechCapability(noMicrophone.scope, "hi");
  assert.equal(noMicrophoneCapability.microphoneApi, false);
  assert.equal(noMicrophoneCapability.canRecord, false);
});

function fakeResult(isFinal, transcript) {
  return { isFinal, 0: { transcript }, length: 1 };
}

function captureHarness({ current = true, commitResult = true, timeouts = { start: 15, recording: 120, stop: 5 } } = {}) {
  const recognition = new FakeRecognition();
  const scheduler = new FakeScheduler();
  const events = [];
  const commits = [];
  let finished = 0;
  const run = new SpeechCaptureRun(recognition, { token: "target" }, {
    isTargetCurrent: () => current,
    commit: (_target, transcript) => { commits.push(transcript); return commitResult; },
    onUpdate: (update) => events.push(update),
    onFinished: () => { finished += 1; },
  }, scheduler, timeouts);
  return { run, recognition, scheduler, events, commits, finished: () => finished };
}

test("interim hypotheses stay out of the document and final output commits once after Stop", () => {
  const h = captureHarness();
  h.run.start();
  h.recognition.result([fakeResult(false, "namas")]);
  assert.equal(h.commits.length, 0);
  assert.equal(h.events.at(-1).interim, "namas");
  h.run.stop();
  h.recognition.result([fakeResult(true, "नमस्ते")]);
  assert.equal(h.commits.length, 0);
  h.recognition.end();
  assert.deepEqual(h.commits, ["नमस्ते"]);
  assert.equal(h.finished(), 1);
  assert.equal(h.recognition.onresult, null);
});

test("denial, interruption, stale targets, and invalid finals preserve the document", () => {
  const denied = captureHarness();
  denied.run.start();
  denied.recognition.error("not-allowed");
  assert.equal(denied.commits.length, 0);
  assert.equal(denied.recognition.aborted, 1);
  assert.match(denied.events.at(-1).message, /permission/i);

  const interrupted = captureHarness();
  interrupted.run.start();
  interrupted.recognition.end();
  assert.equal(interrupted.commits.length, 0);

  const stale = captureHarness({ current: false });
  stale.run.start();
  stale.run.stop();
  stale.recognition.result([fakeResult(true, "stale")]);
  stale.recognition.end();
  assert.equal(stale.commits.length, 0);

  const empty = captureHarness();
  empty.run.start();
  empty.run.stop();
  empty.recognition.result([fakeResult(true, "   ")]);
  empty.recognition.end();
  assert.equal(empty.commits.length, 0);
});

test("startup, recording, and stop timeouts abort recognition and clean up handlers", () => {
  const startup = captureHarness();
  startup.recognition.start = () => { startup.recognition.started += 1; };
  startup.run.start();
  startup.scheduler.fire(15);
  assert.equal(startup.recognition.aborted, 1);
  assert.equal(startup.recognition.onend, null);

  const recording = captureHarness();
  recording.run.start();
  recording.scheduler.fire(120);
  assert.equal(recording.commits.length, 0);
  assert.equal(recording.recognition.aborted, 1);

  const stop = captureHarness();
  stop.run.start();
  stop.run.stop();
  stop.scheduler.fire(5);
  assert.equal(stop.commits.length, 0);
  assert.equal(stop.recognition.aborted, 1);
  assert.equal(stop.recognition.onerror, null);
});

test("permission loss and cancellation abort without inserting; transcript validation is bounded", () => {
  const permission = captureHarness();
  permission.run.start();
  permission.run.permissionLost();
  assert.equal(permission.commits.length, 0);
  assert.equal(permission.recognition.aborted, 1);

  const cancelled = captureHarness();
  cancelled.run.start();
  cancelled.run.cancel();
  assert.equal(cancelled.commits.length, 0);
  assert.equal(cancelled.recognition.aborted, 1);

  assert.equal(validSpeechTranscript("  नमस्ते  "), "नमस्ते");
  assert.equal(validSpeechTranscript("\u0000"), null);
  assert.equal(validSpeechTranscript("x".repeat(20_001)), null);
});
