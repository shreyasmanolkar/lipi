import assert from 'node:assert/strict';
import test from 'node:test';
import { LocalDiagnostics } from '../../engine/diagnostics.ts';
import { createLocalEngine, createPreparedLocalEngine } from '../../engine/local-engine.ts';
import { createManagedLocalEngine } from '../../engine/pack-runtime.ts';
import { createEmptyUserDictionary, normalizeUserDictionary } from '../../engine/user-dictionary.ts';

const REVIEW = { reviewers: [{ reviewerId: 'synthetic-reviewer', decision: 'approve', reviewedAt: '2026-12-08T00:00:00Z' }] };
const PRIORS = {
  source: { override: 0.99, 'exact-alias': 0.94, 'fuzzy-alias': 0.72, rules: 0.55 },
  commonnessBonus: 0.02,
  naturalnessBonus: 0.01,
  editDistancePenalty: 0.08,
  review: REVIEW,
};

function pack(language = 'hi', count = 3) {
  return {
    schemaVersion: 1,
    id: `${language}-synthetic`,
    language,
    packVersion: 'test-1',
    rankingPolicy: {
      id: `${language}-rank`, version: '1', scoreScale: '0..1',
      candidatePrecedence: ['exact-alias', 'fuzzy-alias', 'rules'],
      tieBreak: ['score-desc', 'candidate-nfc-lexical'],
      aliasNormalization: 'ascii-lowercase', priors: PRIORS,
      autoCommit: { confidenceMetric: 'top1-score', targetPrecision: 0.95, threshold: null, calibrationSetId: null, approval: null },
    },
    entries: Array.from({ length: count }, (_, index) => ({
      id: `entry-${index}`,
      native: `क${String.fromCharCode(0x0915 + index)}`,
      commonness: 'common',
      aliases: [{ text: index === 0 ? 'namaste' : `word${String.fromCharCode(97 + index)}`, normalizedKey: index === 0 ? 'namaste' : `word${String.fromCharCode(97 + index)}`, naturalness: 'natural' }],
    })),
    rules: [],
  };
}

function scheduler({ cancelTasks = true } = {}) {
  const queue = new Map();
  let nextId = 0;
  return {
    schedule(callback) {
      const id = ++nextId;
      queue.set(id, callback);
      return id;
    },
    cancel(id) { if (cancelTasks) queue.delete(id); },
    runOne() {
      const next = queue.entries().next().value;
      if (!next) return false;
      queue.delete(next[0]);
      next[1]();
      return true;
    },
    drain(limit = 10000) {
      let count = 0;
      while (this.runOne()) {
        count += 1;
        if (count > limit) throw new Error('scheduler did not settle');
      }
    },
    get size() { return queue.size; },
  };
}

test('pack indexes initialize in bounded chunks and rapid language switches reject late completion', () => {
  const clock = scheduler({ cancelTasks: false });
  const engine = createManagedLocalEngine([pack('hi'), pack('mr')], undefined, {
    schedule: clock.schedule,
    cancel: clock.cancel,
    itemsPerChunk: 1,
  });
  const owner = {};
  engine.setOwner(owner, 'hi');
  assert.equal(engine.status('hi').status, 'preparing');
  assert.deepEqual(engine.suggest({ language: 'hi', raw: 'namaste', limit: 5 }), []);
  assert.equal(clock.runOne(), true);
  assert.equal(engine.status('hi').status, 'preparing');

  engine.setOwner(owner, 'mr');
  assert.equal(engine.status('hi').status, 'idle');
  engine.setOwner(owner, 'hi');
  assert.equal(engine.status('mr').status, 'idle');
  clock.runOne();
  assert.equal(engine.status('hi').status, 'preparing');
  clock.runOne();
  assert.equal(engine.status('hi').status, 'preparing');
  clock.drain();
  assert.equal(engine.status('mr').status, 'idle');
  assert.equal(engine.status('hi').status, 'ready');
  assert.equal(engine.suggest({ language: 'hi', raw: 'namaste', limit: 5 }).length, 1);
});

test('teardown invalidates pending chunks and prevents late pack publication', () => {
  const clock = scheduler({ cancelTasks: false });
  const engine = createManagedLocalEngine([pack()], undefined, {
    schedule: clock.schedule,
    cancel: clock.cancel,
    itemsPerChunk: 1,
  });
  engine.setOwner({}, 'hi');
  clock.runOne();
  engine.dispose();
  clock.drain();
  assert.equal(engine.status('hi').status, 'idle');
  assert.deepEqual(engine.suggest({ language: 'hi', raw: 'namaste', limit: 5 }), []);
});

test('failed packs stay disabled until explicit retry', () => {
  const clock = scheduler();
  const diagnostics = new LocalDiagnostics();
  diagnostics.setEnabled(true);
  let builds = 0;
  const engine = createManagedLocalEngine([pack()], diagnostics, {
    schedule: clock.schedule,
    cancel: clock.cancel,
    itemsPerChunk: 2,
    engineFactory(runtimePack, builder) {
      builds += 1;
      if (builds === 1) throw new Error('synthetic failure');
      return createPreparedLocalEngine(runtimePack, builder.build());
    },
  });
  engine.setOwner({}, 'hi');
  clock.drain();
  assert.equal(engine.status('hi').status, 'failed');
  assert.equal(engine.suggest({ language: 'hi', raw: 'namaste', limit: 5 }).length, 0);
  assert.equal(engine.retry('hi'), true);
  clock.drain();
  assert.equal(engine.status('hi').status, 'ready');
  assert.equal(engine.suggest({ language: 'hi', raw: 'namaste', limit: 5 }).length, 1);
  const preview = JSON.parse(engine.diagnosticsPreview());
  assert.equal(preview.events.find((item) => item.event === 'pack-failure').count, 1);
  assert.equal(preview.events.find((item) => item.event === 'pack-retry').count, 1);
});

test('engine exceptions preserve safe empty results and disable the pack', () => {
  const clock = scheduler();
  const engine = createManagedLocalEngine([pack()], undefined, {
    schedule: clock.schedule,
    cancel: clock.cancel,
    itemsPerChunk: 10,
    engineFactory() {
      const throwing = createLocalEngine([pack()]);
      return { ...throwing, suggestDetailed() { throw new Error('synthetic failure'); } };
    },
  });
  engine.setOwner({}, 'hi');
  clock.drain();
  assert.equal(engine.status('hi').status, 'ready');
  assert.deepEqual(engine.suggest({ language: 'hi', raw: 'namaste', limit: 5 }), []);
  assert.equal(engine.status('hi').status, 'failed');
});

test('diagnostics are opt-in aggregate-only and clear on disable', () => {
  const clock = scheduler();
  const diagnostics = new LocalDiagnostics();
  const engine = createManagedLocalEngine([pack()], diagnostics, {
    schedule: clock.schedule,
    cancel: clock.cancel,
    itemsPerChunk: 10,
  });
  engine.setOwner({}, 'hi');
  clock.drain();
  engine.suggestDetailed({ language: 'hi', raw: 'namaste', limit: 5 });
  assert.deepEqual(JSON.parse(engine.diagnosticsPreview()).events, []);

  engine.setDiagnosticsEnabled(true);
  engine.suggestDetailed({ language: 'hi', raw: 'namaste', limit: 5 });
  const preview = engine.diagnosticsPreview();
  assert.match(preview, /"event": "lookup"/);
  assert.doesNotMatch(preview, /namaste|नमस्ते|\/home\/|\.md/);
  engine.clearDiagnostics();
  assert.deepEqual(JSON.parse(engine.diagnosticsPreview()).events, []);
  engine.suggestDetailed({ language: 'hi', raw: 'namaste', limit: 5 });
  engine.setDiagnosticsEnabled(false);
  assert.deepEqual(JSON.parse(engine.diagnosticsPreview()).events, []);
});

test('user dictionary lookups remain local and available before a pack exists', () => {
  const engine = createManagedLocalEngine([]);
  engine.setUserDictionary(normalizeUserDictionary({
    ...createEmptyUserDictionary(),
    exactOverrides: [{ id: 'custom-word', language: 'hi', raw: 'namaste', native: 'नमस्ते' }],
    literalWords: [{ id: 'keep-api', language: 'hi', raw: 'api' }],
    rules: [{ id: 'q-rule', language: 'hi', kind: 'roman-map', from: 'q', to: 'क', priority: 5 }],
  }));

  assert.equal(engine.status('hi').status, 'unavailable');
  assert.equal(engine.userDataReady('hi'), true);
  const custom = engine.suggestDetailed({ language: 'hi', raw: 'NAMASTE', limit: 5 });
  assert.deepEqual(custom.candidates.map((candidate) => [candidate.text, candidate.source]), [['नमस्ते', 'override']]);
  assert.equal(engine.canAutoCommit({ language: 'hi', raw: 'namaste', limit: 5 }, custom.candidates[0]), true);
  assert.deepEqual(engine.suggest({ language: 'hi', raw: 'api', limit: 5 }), []);
  assert.equal(engine.suggest({ language: 'hi', raw: 'q', limit: 5 })[0].text, 'क');
  engine.dispose();
});
