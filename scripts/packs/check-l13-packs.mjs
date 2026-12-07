#!/usr/bin/env node
import { readJson, reportL13PackReadiness, writeJson } from './lib.mjs';

function args(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!['--hi', '--mr', '--out'].includes(key) || !value || value.startsWith('--')) {
      throw new Error('Usage: node scripts/packs/check-l13-packs.mjs --hi hi/pack-source.json --mr mr/pack-source.json --out readiness.json');
    }
    result[key] = value;
  }
  for (const key of ['--hi', '--mr', '--out']) if (!result[key]) throw new Error(`Missing ${key}`);
  return result;
}

try {
  const options = args(process.argv.slice(2));
  const [hindiSource, marathiSource] = await Promise.all([
    readJson(options['--hi']),
    readJson(options['--mr']),
  ]);
  const hindi = reportL13PackReadiness(hindiSource);
  const marathi = reportL13PackReadiness(marathiSource);
  const identitiesSeparate = hindi.packId !== marathi.packId;
  const policiesSeparate = hindi.rankingPolicy.id !== marathi.rankingPolicy.id;
  const report = {
    schemaVersion: 1,
    ready: hindi.ready && marathi.ready && identitiesSeparate && policiesSeparate,
    separatePackIdentities: { passed: identitiesSeparate, hindi: hindi.packId, marathi: marathi.packId },
    separateRankingPolicies: { passed: policiesSeparate, hindi: hindi.rankingPolicy.id, marathi: marathi.rankingPolicy.id },
    packs: { hi: hindi, mr: marathi },
  };
  await writeJson(options['--out'], report);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.ready) process.exitCode = 1;
} catch (error) {
  process.stderr.write(`L13 readiness check failed: ${error.message}\n`);
  process.exitCode = 1;
}
