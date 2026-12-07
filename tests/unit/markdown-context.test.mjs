import assert from "node:assert/strict";
import test from "node:test";
import { classifyMarkdownLine, markdownNodeZones } from "../../editor/context.ts";
import { scanMarkdownLine } from "../../editor/markdown-scan.ts";
import { BYPASS_GROUPS, createDefaultSettings } from "../../settings.ts";
import { markdownContexts, tokenFixture } from "../fixtures/markdown-context.mjs";

function classify(marked, boundary, settings = createDefaultSettings(), hostSpans) {
  const { text, from, to } = tokenFixture(marked);
  let offset = 0;
  let block;
  const lines = text.split("\n");
  for (const [index, line] of lines.entries()) {
    const scan = scanMarkdownLine(line, index + 1, block);
    if (from <= offset + line.length) {
      const result = classifyMarkdownLine(line, scan, { from: from - offset, to: to - offset, boundary },
        settings, hostSpans);
      return result.kind === "protected" ? result.zone : result.kind;
    }
    block = scan.next;
    offset += line.length + 1;
  }
  assert.fail("Missing token");
}

for (const [name, marked, expected, boundary] of markdownContexts) {
  test(name, () => assert.equal(classify(marked, boundary), expected));
}

test("each bypass group is configurable, while structural markers stay protected", () => {
  for (const group of BYPASS_GROUPS) {
    const settings = createDefaultSettings();
    settings.bypassGroups[group] = false;
    const [, marked] = markdownContexts.find((row) => row[2] === group);
    assert.equal(classify(marked, undefined, settings), "prose", group);
    assert.equal(classify("«#» heading", undefined, settings), "structure", group);
  }
});

test("alias preference permits only alias prose and keeps code and destinations protected", () => {
  const settings = { ...createDefaultSettings(), wikiAliasProse: true };
  assert.equal(classify("[[target|«namaste»]]", undefined, settings), "prose");
  assert.equal(classify("![[target|«namaste»", undefined, settings), "prose");
  assert.equal(classify("| [[target\\|«namaste»]] |", undefined, settings), "prose");
  assert.equal(classify("[[«target»|namaste]]", undefined, settings), "links");
  assert.equal(classify("[[target|`«code»`]]", undefined, settings), "code");
  assert.equal(classify("[[target|https://«example».com]]", undefined, settings), "links");
  assert.equal(classify("[[target|«namaste»]]", undefined, settings,
    [{ from: 9, to: 16, zone: "links", wiki: true }]), "prose");
});

test("host token mapping preserves standalone code and delimiters without treating labels as URLs", () => {
  assert.deepEqual(markdownNodeZones("line-HyperMD-codeblock_hmd-codeblock"), ["code"]);
  assert.deepEqual(markdownNodeZones("link_url"), ["links"]);
  assert.deepEqual(markdownNodeZones("hmd-internal-link_link-alias"), ["links"]);
  assert.deepEqual(markdownNodeZones("formatting-task_property"), ["structure"]);
  assert.deepEqual(markdownNodeZones("link_image"), []);
});
