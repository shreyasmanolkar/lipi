#!/usr/bin/env node
import { predictCorpus } from './prediction-lib.mjs';
import { readJson, writeJson } from './lib.mjs';

function args(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!['--pack', '--corpus', '--out'].includes(key) || !value || value.startsWith('--')) {
      throw new Error('Usage: node --experimental-strip-types scripts/packs/predict-validation.mjs --pack pack-source.json --corpus validation.json --out predictions.json');
    }
    result[key] = value;
  }
  for (const key of ['--pack', '--corpus', '--out']) if (!result[key]) throw new Error(`Missing ${key}`);
  return result;
}

try {
  const options = args(process.argv.slice(2));
  const [pack, corpus] = await Promise.all([
    readJson(options['--pack']),
    readJson(options['--corpus']),
  ]);
  const predictions = predictCorpus(pack, corpus);
  await writeJson(options['--out'], predictions);
  process.stdout.write(`Generated ${predictions.rows.length} offline local-engine predictions for ${predictions.corpusId}.\n`);
} catch (error) {
  process.stderr.write(`offline validation prediction failed: ${error.message}\n`);
  process.exitCode = 1;
}
