import { builtinModules } from "node:module";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = new URL("./", import.meta.url);
const readJson = async (path) => JSON.parse(await readFile(new URL(path, root), "utf8"));
const packageJson = await readJson("package.json");
const manifest = await readJson("manifest.json");
const versions = await readJson("versions.json");
const packLanguages = ["hi", "mr", "ta", "bn"];
const bundledPacks = [];
const bundledPackMetadata = [];
const bundledNotices = {};
const bundledPackBytes = new Map();
const bundledNoticeBytes = new Map();
const bundledPackIds = new Set();
const bundledRankingPolicies = new Set();
for (const language of packLanguages) {
  const assetPath = `languages/${language}/pack.json`;
  let bytes;
  try {
    bytes = await readFile(new URL(assetPath, root));
  } catch (error) {
    if (error?.code === "ENOENT") continue;
    throw error;
  }
  const pack = JSON.parse(bytes.toString("utf8"));
  if (!pack || pack.language !== language) {
    throw new Error(`Bundle audit: ${assetPath} must contain language ${language}`);
  }
  if (typeof pack.id !== "string" || !pack.rankingPolicy || typeof pack.rankingPolicy.id !== "string" || typeof pack.rankingPolicy.version !== "string") {
    throw new Error(`Bundle audit: ${assetPath} has malformed pack or ranking-policy identity`);
  }
  if (bundledPackIds.has(pack.id)) throw new Error(`Bundle audit: duplicate pack id for ${language}`);
  const policyKey = `${pack.rankingPolicy.id}@${pack.rankingPolicy.version}`;
  if (bundledRankingPolicies.has(policyKey)) throw new Error(`Bundle audit: duplicate ranking policy for ${language}`);
  const notice = await readFile(new URL(`languages/${language}/NOTICE.txt`, root));
  bundledPackIds.add(pack.id);
  bundledRankingPolicies.add(policyKey);
  bundledPacks.push(pack);
  bundledPackMetadata.push({
    language,
    id: pack.id,
    version: pack.packVersion,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
  bundledPackBytes.set(language, bytes.byteLength);
  bundledNotices[language] = notice.toString("utf8");
  bundledNoticeBytes.set(language, notice.byteLength);
}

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
  const mainJsBytes = javascript.contents.byteLength;
  if (mainJsBytes > 8 * 1024 * 1024) {
    throw new Error(`Bundle audit: main.js exceeds the 8 MiB unpacked package target (${mainJsBytes} bytes)`);
  }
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
    bundledLanguages: bundledPacks.map((pack) => pack.language),
    bundledPacks: bundledPackMetadata,
    packAssetBytes: [...bundledPackBytes.values()].reduce((sum, size) => sum + size, 0),
    packNoticeBytes: [...bundledNoticeBytes.values()].reduce((sum, size) => sum + size, 0),
    mainJsBytes,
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
  plugins: [{
    name: "bundle-compiled-language-packs",
    setup(build) {
      build.onLoad({ filter: /[\\/]engine[\\/]bundled-packs\.ts$/ }, () => ({
        contents: `export const BUNDLED_PACKS = ${JSON.stringify(bundledPacks)};\nexport const BUNDLED_PACK_NOTICES = ${JSON.stringify(bundledNotices)};`,
        loader: "ts",
      }));
    },
  }],
});

const audit = auditBundle(result);
await mkdir(fileURLToPath(new URL("./", root)), { recursive: true });
const javascript = result.outputFiles.find((file) => file.path === outputFile);
await writeFile(outputFile, javascript.contents);
console.info(`Production bundle written to ${outputFile}`);
console.info(`Bundle audit passed: ${JSON.stringify(audit)}`);
if (bundledPacks.length !== packLanguages.length) {
  const missing = packLanguages.filter((language) => !bundledPackBytes.has(language));
  console.warn(`No compiled release asset found for: ${missing.join(", ")}. Built-in candidates are unavailable; local user overrides and rules remain usable.`);
}
