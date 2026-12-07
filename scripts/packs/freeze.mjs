#!/usr/bin/env node
import { auditOverlap, compilePack, freezeManifest, readJson, writeJson } from './lib.mjs';

function args(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!['--pack', '--calibration', '--holdout', '--out', '--overlap-out'].includes(key) || !value || value.startsWith('--')) throw new Error('Usage: node scripts/packs/freeze.mjs --pack compiled-pack.json --calibration calibration.json --holdout holdout.json --out frozen-manifest.json [--overlap-out overlap.json]');
    result[key] = value;
  }
  for (const key of ['--pack', '--calibration', '--holdout', '--out']) if (!result[key]) throw new Error(`Missing ${key}`);
  result['--overlap-out'] ??= `${result['--out']}.overlap.json`;
  return result;
}

try {
  const options = args(process.argv.slice(2));
  const pack = compilePack(await readJson(options['--pack'])).pack;
  const calibration = await readJson(options['--calibration']);
  const holdout = await readJson(options['--holdout']);
  const overlap = auditOverlap(pack, calibration, holdout);
  await writeJson(options['--overlap-out'], overlap);
  if (!overlap.passed) throw new Error(`overlap audit failed; report written to ${options['--overlap-out']}`);
  const manifest = freezeManifest(pack, calibration, holdout);
  await writeJson(options['--out'], manifest);
  process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`holdout freeze failed: ${error.message}\n`);
  process.exitCode = 1;
}
