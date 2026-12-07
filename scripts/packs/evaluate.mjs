#!/usr/bin/env node
import { evaluateCorpus, readJson, writeJson } from './lib.mjs';

function args(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!['--corpus', '--manifest', '--predictions', '--out'].includes(key) || !value || value.startsWith('--')) throw new Error('Usage: node scripts/packs/evaluate.mjs --corpus holdout.json --manifest frozen-manifest.json --predictions predictions.json --out report.json');
    result[key] = value;
  }
  for (const key of ['--corpus', '--manifest', '--predictions', '--out']) if (!result[key]) throw new Error(`Missing ${key}`);
  return result;
}

try {
  const options = args(process.argv.slice(2));
  const [corpus, manifest, predictions] = await Promise.all([
    readJson(options['--corpus']),
    readJson(options['--manifest']),
    readJson(options['--predictions']),
  ]);
  const report = evaluateCorpus(corpus, manifest, predictions);
  await writeJson(options['--out'], report);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`evaluation failed: ${error.message}\n`);
  process.exitCode = 1;
}
