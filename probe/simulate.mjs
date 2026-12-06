import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const path = (file) => fileURLToPath(new URL(file, import.meta.url));
await build({
  entryPoints: [path("./simulation.ts")],
  alias: { obsidian: path("./simulation-host.ts") },
  bundle: true,
  format: "iife",
  target: "es2021",
  outfile: path("./dist/l03-simulation.js"),
});
await writeFile(path("./dist/l03-simulation.html"), `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>L03 input simulation</title>
<style>
:root { --background-primary: white; --background-modifier-border: #aaa; --interactive-accent: #315abb; }
body { font: 16px system-ui; margin: 16px; }
pre { white-space: pre-wrap; }
.cm-editor { border: 1px solid #aaa; }
</style>
<h1>L03 input simulation</h1>
<p>Scripted event orders and transactions using synthetic text.</p>
<pre id="results" aria-live="polite">Running…</pre>
<button id="copy" type="button" disabled>Copy JSON report</button>
<h2>Touch candidate preview</h2>
<p>In a touch viewport, type namaste before the marker and tap a candidate.</p>
<div id="editor"></div>
<script src="./l03-simulation.js"></script>
</html>
`);
console.info("Open probe/dist/l03-simulation.html to run the scenarios.");
