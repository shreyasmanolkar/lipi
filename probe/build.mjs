import { mkdir, readFile, writeFile } from "node:fs/promises";
import { builtinModules } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = new URL("../", import.meta.url);
const packageJson = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
const manifest = JSON.parse(await readFile(new URL("./manifest.json", import.meta.url), "utf8"));
const outputDirectory = fileURLToPath(new URL("./dist/", import.meta.url));
const outputFile = fileURLToPath(new URL("./dist/main.js", import.meta.url));

// Keep this aligned with the official sample plugin's host-module externals.
const external = [
  "obsidian",
  "electron",
  "@codemirror/autocomplete",
  "@codemirror/collab",
  "@codemirror/commands",
  "@codemirror/language",
  "@codemirror/lint",
  "@codemirror/search",
  "@codemirror/state",
  "@codemirror/view",
  "@lezer/common",
  "@lezer/highlight",
  "@lezer/lr",
  ...builtinModules,
];

const buildMetadata = {
  candidateMinAppVersion: manifest.minAppVersion,
  pluginVersion: manifest.version,
  packageManager: packageJson.packageManager,
  declaredVersions: Object.fromEntries(
    ["obsidian", "@codemirror/state", "@codemirror/view", "@codemirror/commands", "esbuild", "typescript"]
      .map((name) => [name, packageJson.devDependencies[name]]),
  ),
};

const jsonStringDefine = (value) => JSON.stringify(JSON.stringify(value));
const options = {
  entryPoints: [fileURLToPath(new URL("./main.ts", import.meta.url))],
  bundle: true,
  platform: "browser",
  format: "cjs",
  target: "es2021",
  external,
  outfile: outputFile,
  metafile: true,
  write: false,
  sourcemap: false,
  treeShaking: true,
  logLevel: "info",
};

const inventoryBuild = await build({
  ...options,
  define: {
    __PROBE_BUILD_METADATA__: jsonStringDefine(buildMetadata),
    __PROBE_HOST_MODULES__: jsonStringDefine([]),
  },
});

const loadedHostModules = [...new Set(
  Object.values(inventoryBuild.metafile.outputs)
    .flatMap((output) => output.imports)
    .filter((item) => item.external)
    .map((item) => item.path),
)].sort();

const nonSampleExternals = loadedHostModules.filter((name) => !external.includes(name));
if (nonSampleExternals.length > 0) {
  throw new Error(`Unexpected non-externalized imports: ${nonSampleExternals.join(", ")}`);
}

const finalBuild = await build({
  ...options,
  define: {
    __PROBE_BUILD_METADATA__: jsonStringDefine(buildMetadata),
    __PROBE_HOST_MODULES__: jsonStringDefine(loadedHostModules),
  },
});

await mkdir(outputDirectory, { recursive: true });
const javascript = finalBuild.outputFiles.find((file) => file.path === outputFile);
if (!javascript) throw new Error(`Bundle output was not produced at ${outputFile}`);
await writeFile(outputFile, javascript.contents);
await writeFile(
  new URL("./dist/host-modules.json", import.meta.url),
  `${JSON.stringify({ loadedHostModules }, null, 2)}\n`,
);
await writeFile(
  new URL("./dist/build-info.json", import.meta.url),
  `${JSON.stringify(buildMetadata, null, 2)}\n`,
);

console.info(`Probe bundle written to ${outputFile}`);
console.info(`Host imports emitted: ${loadedHostModules.join(", ")}`);
