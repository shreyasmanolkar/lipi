import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { transform } from "esbuild";

const source = await readFile(new URL("./l04-vim-contract.ts", import.meta.url), "utf8");
const { code } = await transform(source, { loader: "ts", format: "esm" });
const contract = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);

const insert = {
  hostApiVersion: "1.13.7",
  hasAdapter: true,
  hasEventLifecycle: true,
  hasVimClassMarker: false,
  vimState: {
    mode: "insert",
    insertMode: true,
    visualMode: false,
    insertModeReturn: false,
  },
  dialogPresent: false,
  overwrite: false,
};

const scenarios = [
  ["Vim disabled", { ...insert, hasAdapter: false, vimState: undefined }, "off"],
  ["Insert", insert, "insert"],
  ["Normal", { ...insert, vimState: { ...insert.vimState, mode: "normal", insertMode: false } }, "normal"],
  ["Visual", { ...insert, vimState: { ...insert.vimState, mode: "visual", visualMode: true } }, "visual"],
  ["Replace", { ...insert, overwrite: true }, "replace"],
  ["Command line", { ...insert, dialogPresent: true }, "command-line"],
  ["Insert Ctrl-O command", { ...insert, vimState: { ...insert.vimState, insertModeReturn: true } }, "normal"],
  ["Unknown mode", { ...insert, vimState: { ...insert.vimState, mode: "operator-pending" } }, "unknown"],
  ["Unsupported host version", { ...insert, hostApiVersion: "1.15.1" }, "unknown"],
  ["Missing listener lifecycle", { ...insert, hasEventLifecycle: false }, "unknown"],
  ["Missing Vim state on attached adapter", { ...insert, vimState: undefined }, "unknown"],
  ["Vim marker without adapter", { ...insert, hasAdapter: false, hasVimClassMarker: true }, "unknown"],
];

for (const [name, snapshot, expected] of scenarios) {
  const actual = contract.classifyVimSnapshot(snapshot);
  assert.equal(actual, expected, `${name}: mode classification`);
  assert.equal(
    contract.allowsTransliteration(actual),
    expected === "off" || expected === "insert",
    `${name}: conversion gate`,
  );
}

const escape = {
  key: "Escape",
  defaultPrevented: false,
  isComposing: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
};
const escapeScenarios = [
  ["Insert Escape is eligible for dismissal", "insert", escape, true],
  ["Normal Escape passes through", "normal", escape, false],
  ["Unknown-mode Escape passes through", "unknown", escape, false],
  ["Other keys do not dismiss", "insert", { ...escape, key: "Enter" }, false],
  ["Composing Escape does not dismiss", "insert", { ...escape, isComposing: true }, false],
  ["Already-prevented Escape does not dismiss", "insert", { ...escape, defaultPrevented: true }, false],
  ["Modified Escape does not dismiss", "insert", { ...escape, shiftKey: true }, false],
];

for (const [name, mode, event, expected] of escapeScenarios) {
  assert.equal(
    contract.shouldDismissInsertEscape(mode, event),
    expected,
    `${name}: Escape policy`,
  );
}

console.info(`L04 guarded mode simulation passed (${scenarios.length} mode cases, ${escapeScenarios.length} Escape policy cases).`);
