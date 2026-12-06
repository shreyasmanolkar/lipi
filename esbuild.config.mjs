import { builtinModules } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = new URL("./", import.meta.url);
const readJson = async (path) => JSON.parse(await readFile(new URL(path, root), "utf8"));
const packageJson = await readJson("package.json");
const manifest = await readJson("manifest.json");
const versions = await readJson("versions.json");

const hostModules = [
  "obsidian",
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
];

const nodeBuiltins = [...new Set(
  builtinModules.flatMap((name) => [name, `node:${name}`]),
)];
const external = [
  "electron",
  ...hostModules,
  "@codemirror/*",
  "@lezer/*",
  ...nodeBuiltins,
];
const outputFile = fileURLToPath(new URL("main.js", root));

function auditBundle(result) {
  const outputs = Object.values(result.metafile.outputs);
  const entryOutput = outputs.find((output) => output.entryPoint === "main.ts");
  if (!entryOutput) throw new Error("Bundle audit: main.ts entry output is missing");

  const outputImports = entryOutput.imports;
  const emittedExternalImports = outputImports
    .filter((item) => item.external)
    .map((item) => item.path);
  const emittedCounts = new Map();
  for (const moduleName of emittedExternalImports) {
    emittedCounts.set(moduleName, (emittedCounts.get(moduleName) ?? 0) + 1);
  }

  const duplicateImports = [...emittedCounts]
    .filter(([, count]) => count > 1)
    .map(([moduleName]) => moduleName);
  if (duplicateImports.length > 0) {
    throw new Error(`Bundle audit: duplicate external imports: ${duplicateImports.join(", ")}`);
  }

  const isHostModule = (name) => hostModules.includes(name);
  const unexpectedExternals = emittedExternalImports.filter((name) => !isHostModule(name));
  if (unexpectedExternals.length > 0) {
    throw new Error(`Bundle audit: unapproved external imports: ${unexpectedExternals.join(", ")}`);
  }

  const nodeBuiltinNames = new Set(nodeBuiltins.map((name) => name.replace(/^node:/, "")));
  const runtimeImports = Object.entries(result.metafile.inputs).flatMap(([input, metadata]) =>
    metadata.imports.map((item) => ({ input, ...item })),
  );
  const forbiddenRuntimeImports = runtimeImports.filter(({ path }) => {
    const normalized = path.replace(/^node:/, "");
    return normalized === "electron" || nodeBuiltinNames.has(normalized);
  });
  if (forbiddenRuntimeImports.length > 0) {
    const names = [...new Set(forbiddenRuntimeImports.map(({ path }) => path))];
    throw new Error(`Bundle audit: Node/Electron runtime imports: ${names.join(", ")}`);
  }

  const hostPackageInputs = Object.keys(result.metafile.inputs).filter((input) =>
    /(?:^|\/)node_modules\/(?:obsidian|@codemirror\/|@lezer\/)/.test(input),
  );
  if (hostPackageInputs.length > 0) {
    throw new Error(`Bundle audit: host modules were bundled instead of externalized: ${hostPackageInputs.join(", ")}`);
  }

  const externalResourceImport = runtimeImports.filter(({ path, kind }) =>
    /^https?:\/\//i.test(path)
    || ((kind === "url-token" || kind === "css-import-rule") && /^\/\//.test(path)),
  );
  if (externalResourceImport.length > 0) {
    const paths = [...new Set(externalResourceImport.map(({ path }) => path))];
    throw new Error(`Bundle audit: external resource imports: ${paths.join(", ")}`);
  }

  const javascript = result.outputFiles.find((file) => file.path === outputFile);
  if (!javascript) throw new Error(`Bundle output was not produced at ${outputFile}`);
  const bundleText = javascript.text;
  const remoteResourceReferences = [...bundleText.matchAll(/\bhttps?:\/\/[^\s"'`)>]+/g)]
    .map(([match]) => match);
  if (remoteResourceReferences.length > 0) {
    throw new Error(`Bundle audit: remote resource references found: ${[...new Set(remoteResourceReferences)].join(", ")}`);
  }

  for (const requiredImport of ["obsidian", "@codemirror/view"]) {
    if (!emittedExternalImports.includes(requiredImport)) {
      throw new Error(`Bundle audit: expected host import was not externalized: ${requiredImport}`);
    }
  }

  if (versions[manifest.version] !== manifest.minAppVersion) {
    throw new Error(
      `Bundle audit: versions.json must map ${manifest.version} to ${manifest.minAppVersion}`,
    );
  }
  if (packageJson.version !== manifest.version) {
    throw new Error("Bundle audit: package.json and manifest.json versions must match");
  }

  return {
    bundle: "main.js",
    hostExternalImports: emittedExternalImports.sort(),
    bundledHostModules: 0,
    nodeOrElectronRuntimeImports: 0,
    remoteResourceReferences: 0,
    pluginVersion: manifest.version,
    minimumAppVersion: manifest.minAppVersion,
  };
}

const result = await build({
  entryPoints: [fileURLToPath(new URL("main.ts", root))],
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
});

const audit = auditBundle(result);
await mkdir(fileURLToPath(new URL("./", root)), { recursive: true });
const javascript = result.outputFiles.find((file) => file.path === outputFile);
await writeFile(outputFile, javascript.contents);
console.info(`Production bundle written to ${outputFile}`);
console.info(`Bundle audit passed: ${JSON.stringify(audit)}`);
