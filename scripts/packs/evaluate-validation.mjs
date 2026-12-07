#!/usr/bin/env node
import { evaluateValidationCorpus, readJson, writeJson } from './lib.mjs';

function args(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!['--pack', '--corpus', '--manifest', '--predictions', '--out'].includes(key) || !value || value.startsWith('--')) {
      throw new Error('Usage: node scripts/packs/evaluate-validation.mjs --pack pack-source.json --corpus validation.json --manifest manifest.json --predictions predictions.json --out report.json');
    }
    result[key] = value;
  }
  for (const key of ['--pack', '--corpus', '--manifest', '--predictions', '--out']) {
    if (!result[key]) throw new Error(`Missing ${key}`);
  }
  return result;
}

try {
  const options = args(process.argv.slice(2));
  const [pack, corpus, manifest, predictions] = await Promise.all([
    readJson(options['--pack']),
    readJson(options['--corpus']),
    readJson(options['--manifest']),
    readJson(options['--predictions']),
  ]);
  const report = evaluateValidationCorpus(pack, corpus, manifest, predictions);
  await writeJson(options['--out'], report);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`validation evaluation failed: ${error.message}\n`);
  process.exitCode = 1;
}
