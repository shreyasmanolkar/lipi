#!/usr/bin/env node
import { compilePack, readJson, writeCompiledPack } from './lib.mjs';

function args(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!['--input', '--out'].includes(key) || !value || value.startsWith('--')) throw new Error('Usage: node scripts/packs/compile.mjs --input pack-source.json --out output-dir');
    result[key] = value;
  }
  if (!result['--input'] || !result['--out']) throw new Error('Usage: node scripts/packs/compile.mjs --input pack-source.json --out output-dir');
  return result;
}

try {
  const options = args(process.argv.slice(2));
  const compiled = compilePack(await readJson(options['--input']));
  await writeCompiledPack(compiled, options['--out']);
  process.stdout.write(`${compiled.manifestText}`);
} catch (error) {
  process.stderr.write(`pack compile failed: ${error.message}\n`);
  process.exitCode = 1;
}
