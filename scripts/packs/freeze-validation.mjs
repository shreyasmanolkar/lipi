#!/usr/bin/env node
import { auditValidationOverlap, freezeValidationManifest, readJson, writeJson } from './lib.mjs';

function args(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!['--pack', '--corpus', '--out', '--overlap-out'].includes(key) || !value || value.startsWith('--')) {
      throw new Error('Usage: node scripts/packs/freeze-validation.mjs --pack pack-source.json --corpus validation.json --out manifest.json [--overlap-out overlap.json]');
    }
    result[key] = value;
  }
  for (const key of ['--pack', '--corpus', '--out']) if (!result[key]) throw new Error(`Missing ${key}`);
  result['--overlap-out'] ??= `${result['--out']}.overlap.json`;
  return result;
}

try {
  const options = args(process.argv.slice(2));
  const [pack, corpus] = await Promise.all([
    readJson(options['--pack']),
    readJson(options['--corpus']),
  ]);
  const overlap = auditValidationOverlap(pack, corpus);
  await writeJson(options['--overlap-out'], overlap);
  if (!overlap.passed) throw new Error(`training overlap audit failed; report written to ${options['--overlap-out']}`);
  const manifest = freezeValidationManifest(pack, corpus);
  await writeJson(options['--out'], manifest);
  process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`validation freeze failed: ${error.message}\n`);
  process.exitCode = 1;
}
