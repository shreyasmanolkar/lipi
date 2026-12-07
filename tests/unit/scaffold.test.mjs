import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readJson = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));

test("plugin manifest and Obsidian version mapping agree", async () => {
  const manifest = await readJson("../../manifest.json");
  const versions = await readJson("../../versions.json");
  const packageJson = await readJson("../../package.json");

  assert.equal(manifest.id, "phonetic-typing");
  assert.equal(manifest.version, packageJson.version);
  assert.equal(versions[manifest.version], manifest.minAppVersion);
  assert.equal(manifest.isDesktopOnly, false);
});

test("synthetic fixture vault includes common Markdown editing contexts", async () => {
  const fixture = await readFile(new URL("../fixtures/vault/Plugin smoke.md", import.meta.url), "utf8");

  for (const marker of ["---", "# Lipi", "- [ ]", "| header |", "```", "[[Synthetic link]]"]) {
    assert.ok(fixture.includes(marker), `fixture should include ${JSON.stringify(marker)}`);
  }
});
