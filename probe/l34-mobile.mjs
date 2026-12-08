import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const path = (file) => fileURLToPath(new URL(file, import.meta.url));
const outputDirectory = path("./dist/");
await mkdir(outputDirectory, { recursive: true });
await build({
  entryPoints: [path("./l34-mobile.ts")],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2021",
  outfile: path("./dist/l34-mobile.js"),
});
await writeFile(path("./dist/l34-mobile.html"), `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>L34 mobile candidate browser probe</title>
<link rel="stylesheet" href="../../styles.css">
<style>
  :root { --background-primary: #fff; --background-modifier-border: #767676; --text-normal: #161616; }
  body { margin: 0; font: 16px system-ui; }
  #mobile-editor { box-sizing: border-box; width: 100%; height: min(68vh, 36rem); min-height: 20rem; border: 1px solid #767676; }
  #mobile-editor .cm-editor { height: 100%; }
  #mobile-editor .cm-scroller { overflow: auto; }
  #results { margin: .75rem; white-space: pre-wrap; }
</style>
<main>
<h1>L34 mobile candidate browser probe</h1>
<p>Synthetic candidate text only. Run at a phone-sized viewport; this does not emulate a native keyboard or screen reader.</p>
<div id="mobile-editor"></div>
<pre id="results" aria-live="polite">Running…</pre>
</main>
<script src="./l34-mobile.js"></script>
</html>
`);
console.info("Open probe/dist/l34-mobile.html at a phone-sized viewport to run the L34 browser checks.");
