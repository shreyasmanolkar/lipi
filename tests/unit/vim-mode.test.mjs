import assert from "node:assert/strict";
import test from "node:test";
import {
  allowsTransliteration,
  classifyVimSnapshot,
  PINNED_VIM_HOST_API_VERSION,
} from "../../editor/vim-mode.ts";

function snapshot(mode, overrides = {}) {
  const insert = mode === "insert";
  const visual = mode === "visual";
  return {
    hostApiVersion: PINNED_VIM_HOST_API_VERSION,
    hasAdapter: true,
    hasEventLifecycle: true,
    hasVimClassMarker: true,
    vimState: { mode, insertMode: insert, visualMode: visual, insertModeReturn: false },
    dialogPresent: false,
    overwrite: mode === "replace",
    ...overrides,
  };
}

test("only Vim Insert and a positively detected non-Vim editor allow transliteration", () => {
  assert.equal(classifyVimSnapshot({
    hostApiVersion: PINNED_VIM_HOST_API_VERSION,
    hasAdapter: false,
    hasEventLifecycle: false,
    hasVimClassMarker: false,
  }), "off");
  assert.equal(classifyVimSnapshot(snapshot("insert")), "insert");
  assert.equal(allowsTransliteration("insert"), true);
  for (const mode of ["normal", "visual", "replace"]) {
    assert.equal(classifyVimSnapshot(snapshot(mode)), mode);
    assert.equal(allowsTransliteration(mode), false);
  }
  assert.equal(classifyVimSnapshot(snapshot("insert", { dialogPresent: true })), "command-line");
  assert.equal(allowsTransliteration("command-line"), false);
});

test("unsupported or incomplete Vim state fails closed", () => {
  assert.equal(classifyVimSnapshot(snapshot("insert", { hostApiVersion: "1.15.1" })), "unknown");
  assert.equal(classifyVimSnapshot(snapshot("insert", { hasEventLifecycle: false })), "unknown");
  assert.equal(classifyVimSnapshot(snapshot("insert", { overwrite: true })), "replace");
  assert.equal(classifyVimSnapshot(snapshot("insert", {
    vimState: { mode: "insert", insertMode: true, visualMode: false },
  })), "unknown");
  assert.equal(classifyVimSnapshot({
    hostApiVersion: PINNED_VIM_HOST_API_VERSION,
    hasAdapter: false,
    hasEventLifecycle: false,
    hasVimClassMarker: true,
  }), "unknown");
  assert.equal(allowsTransliteration("unknown"), false);
});
