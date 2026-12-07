#!/usr/bin/env node
import { calibrateThreshold, compilePack, readJson, writeJson } from './lib.mjs';

function args(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!['--pack', '--corpus', '--predictions', '--out'].includes(key) || !value || value.startsWith('--')) throw new Error('Usage: node scripts/packs/calibrate.mjs --pack compiled-pack.json --corpus calibration.json --predictions predictions.json --out report.json');
    result[key] = value;
  }
  for (const key of ['--pack', '--corpus', '--predictions', '--out']) if (!result[key]) throw new Error(`Missing ${key}`);
  return result;
}

try {
  const options = args(process.argv.slice(2));
  const pack = compilePack(await readJson(options['--pack'])).pack;
  const corpus = await readJson(options['--corpus']);
  const predictions = await readJson(options['--predictions']);
  if (pack.language !== corpus.language) throw new Error('pack and calibration languages must match');
  const report = calibrateThreshold(corpus, predictions, pack.rankingPolicy.autoCommit.targetPrecision, pack);
  await writeJson(options['--out'], report);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`threshold calibration failed: ${error.message}\n`);
  process.exitCode = 1;
}
