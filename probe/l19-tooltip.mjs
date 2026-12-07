import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const path = (file) => fileURLToPath(new URL(file, import.meta.url));
const outputDirectory = path("./dist/");
await mkdir(outputDirectory, { recursive: true });
await build({
  entryPoints: [path("./l19-tooltip.ts")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2021",
  outfile: path("./dist/l19-tooltip.js"),
});
await writeFile(path("./dist/l19-tooltip.html"), `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>L19 candidate tooltip browser probe</title>
<link rel="stylesheet" href="../../styles.css">
<style>
  :root { --background-primary: rgb(16, 24, 32); --background-modifier-border: rgb(120, 140, 160); --text-normal: rgb(241, 244, 248); }
  body { margin: 1rem; font: 16px system-ui; }
  .cm-editor { max-width: 38rem; min-height: 8rem; border: 1px solid #777; }
  #results { white-space: pre-wrap; }
</style>
<h1>L19 candidate tooltip browser probe</h1>
<p>Uses synthetic input and candidate text only. The iframe represents a separate editor document.</p>
<div id="editor-main"></div>
<iframe id="detached-editor" title="Detached editor document simulation"></iframe>
<pre id="results" aria-live="polite">Running…</pre>
<script src="./l19-tooltip.js"></script>
</html>
`);
console.info("Open probe/dist/l19-tooltip.html in Chromium to run the L19 browser checks.");
