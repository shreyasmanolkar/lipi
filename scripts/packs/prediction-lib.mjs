import { createLocalEngine } from '../../engine/local-engine.ts';
import { compilePack, normalizeCorpus, predictionPackMetadata } from './lib.mjs';

function predictOfflineCorpus(packInput, corpusInput, expectedSplit) {
  const compiled = compilePack(packInput);
  const pack = compiled.pack;
  const corpus = normalizeCorpus(corpusInput);
  if (corpus.split !== expectedSplit) throw new Error(`offline ${expectedSplit} predictions require a ${expectedSplit} corpus`);
  if (expectedSplit === 'holdout') normalizeCorpus(corpusInput, { requireHoldoutCounts: true });
  if (pack.language !== corpus.language) throw new Error('pack and evaluation languages must match');
  const engine = createLocalEngine([pack]);
  const rows = corpus.cases.map((item) => {
    if (item.slice === 'mixed' && item.region === 'code') {
      return { caseId: item.id, candidates: [], automatic: { kind: 'latin', text: item.input } };
    }
    const request = { language: pack.language, raw: item.input, limit: 5 };
    const suggestions = engine.suggest(request);
    const candidates = suggestions.map((candidate) => ({ text: candidate.text, score: candidate.score }));
    const top = suggestions[0];
    const automatic = top && engine.canAutoCommit(request, top)
      ? { kind: 'native', text: top.text }
      : { kind: 'latin', text: item.input };
    return { caseId: item.id, candidates, automatic };
  });
  return {
    schemaVersion: 1,
    corpusId: corpus.id,
    pack: predictionPackMetadata(pack),
    rows,
  };
}

export function predictCorpus(packInput, corpusInput) {
  return predictOfflineCorpus(packInput, corpusInput, 'calibration');
}

export function predictHoldoutCorpus(packInput, corpusInput) {
  return predictOfflineCorpus(packInput, corpusInput, 'holdout');
}
