#!/usr/bin/env node
import { dirname, resolve } from 'node:path';
import { combineEvaluationReports, evaluateCorpus, readJson, writeJson } from './lib.mjs';

function args(argv) {
  if (argv.length !== 4 || argv[0] !== '--runs' || argv[2] !== '--out') {
    throw new Error('Usage: node scripts/packs/evaluate-all.mjs --runs evaluation-runs.json --out report.json');
  }
  return { runs: argv[1], out: argv[3] };
}

try {
  const options = args(process.argv.slice(2));
  const runFile = resolve(options.runs);
  const runList = await readJson(runFile);
  if (runList.schemaVersion !== 1 || !Array.isArray(runList.runs)) throw new Error('evaluation-runs.json must have schemaVersion 1 and a runs array');
  const baseDir = dirname(runFile);
  const reports = await Promise.all(runList.runs.map(async (run, index) => {
    if (!run || typeof run !== 'object' || !['language', 'corpusFile', 'manifestFile', 'predictionsFile'].every((key) => typeof run[key] === 'string' && run[key])) {
      throw new Error(`runs[${index}] needs language, corpusFile, manifestFile, and predictionsFile`);
    }
    const [corpus, manifest, predictions] = await Promise.all([
      readJson(resolve(baseDir, run.corpusFile)),
      readJson(resolve(baseDir, run.manifestFile)),
      readJson(resolve(baseDir, run.predictionsFile)),
    ]);
    if (corpus.language !== run.language) throw new Error(`runs[${index}] language does not match its corpus`);
    return evaluateCorpus(corpus, manifest, predictions);
  }));
  const report = combineEvaluationReports(reports);
  await writeJson(options.out, report);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`evaluation failed: ${error.message}\n`);
  process.exitCode = 1;
}
