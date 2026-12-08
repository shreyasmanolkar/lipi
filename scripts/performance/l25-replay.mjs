import os from "node:os";
import { performance } from "node:perf_hooks";
import { StreamLanguage } from "@codemirror/language";
import { EditorState, Transaction } from "@codemirror/state";
import { createManagedLocalEngine } from "../../engine/pack-runtime.ts";
import { markdownContextField } from "../../editor/context.ts";
import { editorSettingsExtension } from "../../editor/editor-settings.ts";
import { InputOwnership } from "../../editor/input-handler.ts";
import { createSessionField } from "../../editor/session-field.ts";
import { createDefaultSettings } from "../../settings.ts";

const DOCUMENT_BYTES = 1024 * 1024;
const EVENT_COUNT = 10_000;
const PACK_ENTRIES = 5_000;
const REPLAY_RUNS = 3;
const REGISTRATION_RUNS = 25;
const TOKEN = "namaste\n";
const LANGUAGE = "hi";
const REVIEW = { reviewers: [{ reviewerId: "synthetic-l25", decision: "approve", reviewedAt: "2026-12-08T00:00:00Z" }] };
const PRIORS = {
  source: { override: 0.99, "exact-alias": 0.94, "fuzzy-alias": 0.72, rules: 0.55 },
  commonnessBonus: 0.02,
  naturalnessBonus: 0.01,
  editDistancePenalty: 0.08,
  review: REVIEW,
};
const streamLanguage = StreamLanguage.define({ token(stream) { stream.skipToEnd(); return null; } });

function base26(value) {
  let number = value;
  let result = "";
  do {
    result = String.fromCharCode(97 + number % 26) + result;
    number = Math.floor(number / 26) - 1;
  } while (number >= 0);
  return result;
}

function indic(value) {
  const letters = [..."कखगघचछजझटठडढतथदधनपफबभमयरलवशषसह"];
  let number = value;
  let result = "";
  do {
    result = letters[number % letters.length] + result;
    number = Math.floor(number / letters.length) - 1;
  } while (number >= 0);
  return result;
}

function syntheticPack(count = PACK_ENTRIES) {
  return {
    schemaVersion: 1,
    id: "hi-l25-synthetic",
    language: LANGUAGE,
    packVersion: "l25-synthetic-1",
    rankingPolicy: {
      id: "hi-l25-synthetic-rank",
      version: "1",
      scoreScale: "0..1",
      candidatePrecedence: ["exact-alias", "fuzzy-alias", "rules"],
      tieBreak: ["score-desc", "candidate-nfc-lexical"],
      aliasNormalization: "ascii-lowercase",
      priors: PRIORS,
      autoCommit: { confidenceMetric: "top1-score", targetPrecision: 0.95, threshold: null, calibrationSetId: null, approval: null },
    },
    entries: Array.from({ length: count }, (_, index) => {
      const alias = index === 0 ? "namaste" : `word${base26(index)}`;
      return {
        id: `entry-${index}`,
        native: indic(index),
        commonness: "common",
        aliases: [{ text: alias, normalizedKey: alias, naturalness: "natural" }],
      };
    }),
    rules: [],
  };
}

function makeDocument() {
  const line = "Synthetic Markdown prose for local performance measurements only; never from a vault.\n\n";
  const repetitions = Math.ceil((DOCUMENT_BYTES + line.length) / line.length);
  const text = line.repeat(repetitions);
  const paragraphStart = 0;
  const cursor = paragraphStart + line.indexOf("\n") + 1;
  if (text.length < DOCUMENT_BYTES || text[cursor - 1] !== "\n" || text[cursor] !== "\n") {
    throw new Error("Synthetic document is not at least 1 MiB or cursor is not in a blank Markdown line");
  }
  return { text, cursor };
}

function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)];
}

function summarize(values) {
  return {
    count: values.length,
    p50Ms: percentile(values, 0.5),
    p95Ms: percentile(values, 0.95),
    p99Ms: percentile(values, 0.99),
    maxMs: values.length ? Math.max(...values) : null,
  };
}

function forceGc() {
  if (typeof globalThis.gc === "function") globalThis.gc();
}

function editorExtensions(settings, engine) {
  const initialMode = () => ({ enabled: true, language: LANGUAGE });
  const field = createSessionField(initialMode, initialMode, () => null, engine);
  return {
    field,
    extensions: [
      streamLanguage,
      editorSettingsExtension(() => settings),
      field,
      markdownContextField,
    ],
  };
}

function makeReplay({ withPlugin, document, engine }) {
  const settings = { ...createDefaultSettings(), newPaneMode: "native", defaultLanguage: LANGUAGE };
  const started = performance.now();
  const wiring = withPlugin ? editorExtensions(settings, engine) : null;
  let state = EditorState.create({
    doc: document.text,
    selection: { anchor: document.cursor },
    extensions: withPlugin ? wiring.extensions : [streamLanguage],
  });
  let owner;
  const view = {
    dom: new EventTarget(),
    composing: false,
    get state() { return state; },
    dispatch(spec) {
      const transaction = spec instanceof Transaction ? spec : state.update(spec);
      state = transaction.state;
      owner?.update({ transactions: [transaction] });
    },
  };
  if (withPlugin) owner = new InputOwnership(view, wiring.field, false, engine);
  const registrationMs = performance.now() - started;
  return { view, owner, field: wiring?.field, registrationMs };
}

function insertion(view, text) {
  const { state } = view;
  const from = state.selection.main.head;
  return state.update({
    changes: { from, to: from, insert: text },
    selection: { anchor: from + text.length },
    annotations: Transaction.userEvent.of("input.type"),
  });
}

function replay({ withPlugin, document, engine, eventCount = EVENT_COUNT }) {
  const sample = makeReplay({ withPlugin, document, engine });
  const eventMs = new Array(eventCount);
  const candidateMs = [];
  const boundaryMs = [];
  let ownedLetters = 0;
  for (let index = 0; index < eventCount; index += 1) {
    const letter = TOKEN[index % TOKEN.length];
    const from = sample.view.state.selection.main.head;
    const start = performance.now();
    let handled = false;
    if (withPlugin) {
      const insert = () => insertion(sample.view, letter);
      handled = sample.owner.handleInput(from, from, letter, insert) ||
        sample.owner.handleBoundaryInput(from, from, letter, insert);
      if (handled && letter !== "\n") ownedLetters += 1;
      if (!handled) sample.view.dispatch(insert());
    } else {
      sample.view.dispatch(insertion(sample.view, letter));
    }
    const elapsed = performance.now() - start;
    eventMs[index] = elapsed;
    if (letter === "\n") boundaryMs.push(elapsed);
    if (withPlugin) {
      const session = sample.view.state.field(sample.field, false);
      if (session?.phase === "Collecting" && session.candidates.length > 0) candidateMs.push(elapsed);
    }
  }
  const expected = TOKEN.repeat(eventCount / TOKEN.length);
  const actual = sample.view.state.doc.sliceString(document.cursor, document.cursor + expected.length);
  const expectedOwnedLetters = eventCount / TOKEN.length * (TOKEN.length - 1);
  if (eventCount % TOKEN.length !== 0 || actual !== expected || (withPlugin && ownedLetters !== expectedOwnedLetters)) {
    throw new Error("Replay did not preserve all synthetic input exactly");
  }
  const summary = {
    registrationMs: sample.registrationMs,
    pluginOwnedLetterEvents: withPlugin ? ownedLetters : null,
    input: summarize(eventMs),
    boundary: summarize(boundaryMs),
    boundaryEventMs: boundaryMs,
    candidateReady: summarize(candidateMs),
    eventMs,
  };
  sample.owner?.destroy();
  return summary;
}

function registrationSamples(document, engine) {
  const host = [];
  const plugin = [];
  const paired = [];
  for (let round = 0; round < REGISTRATION_RUNS; round += 1) {
    const first = round % 2 === 0 ? "host" : "plugin";
    const second = first === "host" ? "plugin" : "host";
    const values = {};
    for (const mode of [first, second]) {
      const sample = makeReplay({ withPlugin: mode === "plugin", document, engine });
      values[mode] = sample.registrationMs;
      sample.owner?.destroy();
    }
    host.push(values.host);
    plugin.push(values.plugin);
    paired.push(values.plugin - values.host);
  }
  return {
    samplesPerMode: REGISTRATION_RUNS,
    hostOnly: summarize(host),
    withLipi: summarize(plugin),
    pairedOverhead: summarize(paired),
    definition: "EditorState creation and Lipi input-owner construction; excludes Obsidian registerEditorExtension and DOM view creation",
  };
}

async function warmPack(pack) {
  const engine = createManagedLocalEngine([pack], undefined, { itemsPerChunk: 128 });
  const owner = {};
  const start = performance.now();
  const ready = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Synthetic pack warm-up did not finish within 30 seconds")), 30_000);
    const unsubscribe = engine.onStatusChange(() => {
      if (engine.status(LANGUAGE).status !== "ready") return;
      clearTimeout(timeout);
      unsubscribe();
      resolve(performance.now() - start);
    });
    engine.setOwner(owner, LANGUAGE);
    if (engine.status(LANGUAGE).status === "ready") {
      clearTimeout(timeout);
      unsubscribe();
      resolve(performance.now() - start);
    }
  });
  const readyMs = await ready;
  return { engine, owner, readyMs };
}

async function memorySnapshot(document) {
  if (typeof globalThis.gc !== "function") return { available: false, reason: "run with --expose-gc" };
  forceGc();
  const baseHeap = process.memoryUsage().heapUsed;
  const { engine } = await warmPack(syntheticPack());
  forceGc();
  const readyHeap = process.memoryUsage().heapUsed;
  const settings = { ...createDefaultSettings(), newPaneMode: "native", defaultLanguage: LANGUAGE };
  let baseline = EditorState.create({ doc: document.text, selection: { anchor: document.cursor }, extensions: [streamLanguage] });
  forceGc();
  const hostHeap = process.memoryUsage().heapUsed;
  baseline = null;
  forceGc();
  const hostBaseHeap = process.memoryUsage().heapUsed;
  const wiring = editorExtensions(settings, engine);
  let plugin = EditorState.create({
    doc: document.text,
    selection: { anchor: document.cursor },
    extensions: wiring.extensions,
  });
  forceGc();
  const pluginHeap = process.memoryUsage().heapUsed;
  plugin = null;
  engine.dispose();
  return {
    available: true,
    syntheticPackAndIndexMiB: (readyHeap - baseHeap) / (1024 * 1024),
    hostEditorStateMiB: (hostHeap - readyHeap) / (1024 * 1024),
    pluginEditorStateMiB: (pluginHeap - hostBaseHeap) / (1024 * 1024),
    pluginEditorStateDeltaMiB: ((pluginHeap - hostBaseHeap) - (hostHeap - readyHeap)) / (1024 * 1024),
  };
}

const document = makeDocument();
const pack = syntheticPack();
const warmups = [];
for (let index = 0; index < REPLAY_RUNS; index += 1) {
  warmups.push(await warmPack(pack));
  if (index > 0) warmups[index - 1].engine.dispose();
}
const prepared = warmups.at(-1);
const runs = [];
const registration = registrationSamples(document, prepared.engine);
for (let round = 0; round < REPLAY_RUNS; round += 1) {
  const first = round % 2 === 0 ? "host" : "plugin";
  const second = first === "host" ? "plugin" : "host";
  const current = {};
  for (const mode of [first, second]) {
    current[mode] = replay({ withPlugin: mode === "plugin", document, engine: prepared.engine });
  }
  const overhead = current.plugin.eventMs.map((pluginMs, index) => pluginMs - current.host.eventMs[index]);
  const boundaries = current.plugin.boundaryEventMs.map((pluginMs, index) => pluginMs - current.host.boundaryEventMs[index]);
  runs.push({
    round: round + 1,
    order: [first, second],
    hostOnly: { registrationMs: current.host.registrationMs, input: current.host.input },
    withLipi: {
      registrationMs: current.plugin.registrationMs,
      input: current.plugin.input,
      candidateReady: current.plugin.candidateReady,
      boundary: current.plugin.boundary,
    },
    pairedSynchronousOverhead: summarize(overhead),
    pairedBoundaryOverhead: summarize(boundaries),
  });
}

const memory = await memorySnapshot(document);
prepared.engine.dispose();
const installFiles = ["main.js", "manifest.json", "styles.css"];
const installBytes = await Promise.all(installFiles.map(async (path) => {
  try { return [path, (await import("node:fs/promises")).stat(path).then((stat) => stat.size)]; }
  catch { return [path, Promise.resolve(null)]; }
}));
const fileSizes = {};
for (const [path, size] of installBytes) fileSizes[path] = await size;
const presentInstallBytes = Object.values(fileSizes).filter((size) => typeof size === "number").reduce((sum, size) => sum + size, 0);

console.log(JSON.stringify({
  schemaVersion: 1,
  classification: "synthetic CM6 microbenchmark; not an installed Obsidian measurement",
  environment: {
    platform: `${os.platform()} ${os.release()}`,
    architecture: os.arch(),
    cpuModel: os.cpus()[0]?.model ?? "unknown",
    logicalCpus: os.cpus().length,
    totalMemoryMiB: Math.round(os.totalmem() / (1024 * 1024)),
    node: process.version,
    hardwareClass: "unclassified; container/VM and power profile not established",
  },
  workload: {
    documentCharacters: document.text.length,
    minimumDocumentBytes: DOCUMENT_BYTES,
    eventCount: EVENT_COUNT,
    eventPattern: "namaste followed by Enter, repeated; 8,750 plugin-owned letters and 1,250 boundary events; synthetic text only",
    packEntries: PACK_ENTRIES,
    packData: "synthetic, unlicensed, one Hindi-like alias per entry; no production pack claims",
    runs: REPLAY_RUNS,
    registrationSamplesPerMode: REGISTRATION_RUNS,
    candidateReadyDefinition: "elapsed synchronous input-handler time when the state field contains one or more local candidates",
  },
  activePackReadyMs: summarize(warmups.map((run) => run.readyMs)),
  registration,
  memory,
  installFilesBytes: fileSizes,
  installFilesTotalBytes: presentInstallBytes,
  runs,
  limitations: [
    "CM6 State updates and Lipi input ownership are measured with a synthetic view; this is not Obsidian host-only baseline evidence.",
    "No DOM, layout, paint, host command, mobile runtime, installed release, or network trace is included.",
    "Registration is EditorState creation plus InputOwnership construction, not Obsidian registerEditorExtension timing.",
    "Pack readiness and memory use synthetic data; cleared release packs are absent.",
  ],
}, null, 2));
