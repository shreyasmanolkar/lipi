#!/usr/bin/env node
import { predictHoldoutCorpus } from './prediction-lib.mjs';
import { readJson, writeJson } from './lib.mjs';

function args(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!['--pack', '--corpus', '--out'].includes(key) || !value || value.startsWith('--')) {
      throw new Error('Usage: node --experimental-strip-types scripts/packs/predict-holdout.mjs --pack installed-pack.json --corpus frozen-holdout.json --out predictions.json');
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
  const predictions = predictHoldoutCorpus(pack, corpus);
  await writeJson(options['--out'], predictions);
  process.stdout.write(`Generated ${predictions.rows.length} offline local-engine holdout predictions for ${predictions.corpusId}. Keep this file with the frozen evaluation artifacts; do not use holdout outcomes to tune a pack.\n`);
} catch (error) {
  process.stderr.write(`offline holdout prediction failed: ${error.message}\n`);
  process.exitCode = 1;
}
