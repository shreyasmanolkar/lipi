#!/usr/bin/env node
import { readJson, reportL18PackReadiness, writeJson } from './lib.mjs';

function args(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!['--pack', '--fixtures', '--l13-readiness', '--out'].includes(key) || !value || value.startsWith('--')) {
      throw new Error('Usage: node scripts/packs/check-l18-pack.mjs --pack bn/pack-source.json --fixtures bn/orthography-fixtures.json --l13-readiness l13-readiness.json --out bn/l18-readiness.json');
    }
    result[key] = value;
  }
  for (const key of ['--pack', '--fixtures', '--l13-readiness', '--out']) if (!result[key]) throw new Error(`Missing ${key}`);
  return result;
}

try {
  const options = args(process.argv.slice(2));
  const [pack, fixtures, l13Readiness] = await Promise.all([
    readJson(options['--pack']),
    readJson(options['--fixtures']),
    readJson(options['--l13-readiness']),
  ]);
  const report = reportL18PackReadiness(pack, fixtures, l13Readiness);
  await writeJson(options['--out'], report);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.ready) process.exitCode = 1;
} catch (error) {
  process.stderr.write(`L18 readiness check failed: ${error.message}\n`);
  process.exitCode = 1;
}
