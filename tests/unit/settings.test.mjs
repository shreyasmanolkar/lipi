import assert from "node:assert/strict";
import test from "node:test";
import {
  BYPASS_GROUPS,
  DEFAULT_SETTINGS,
  createDefaultSettings,
  loadSettingsData,
  serializeSettingsData,
  validateSettings,
} from "../../settings.ts";
import { createEmptyUserDictionary } from "../../engine/user-dictionary.ts";

test("fresh install uses English per-pane defaults and protects every bypass group", () => {
  const loaded = loadSettingsData(null);

  assert.equal(loaded.source, "fresh");
  assert.equal(loaded.settings.newPaneMode, "en");
  assert.equal(loaded.settings.stateScope, "pane");
  assert.equal(loaded.settings.defaultLanguage, "hi");
  assert.deepEqual(loaded.settings.bypassGroups, Object.fromEntries(BYPASS_GROUPS.map((group) => [group, true])));
  assert.deepEqual(loaded.settings.enabledLanguages, ["hi", "mr", "ta", "bn"]);
  assert.equal(loaded.settings.diagnostics, false);
  assert.notEqual(loaded.settings.enabledLanguages, DEFAULT_SETTINGS.enabledLanguages);
});

test("version zero settings migrate and keep the prior record as a recovery copy", () => {
  const legacy = {
    schemaVersion: 0,
    settings: {
      defaultLanguage: "mr",
      enabledLanguages: ["mr", "hi"],
      startInDefaultLanguage: true,
      scope: "global",
      bypassRules: { code: false },
    },
  };

  const loaded = loadSettingsData(legacy);
  assert.equal(loaded.source, "migrated");
  assert.equal(loaded.needsSave, true);
  assert.equal(loaded.settings.defaultLanguage, "mr");
  assert.equal(loaded.settings.newPaneMode, "native");
  assert.equal(loaded.settings.stateScope, "vault");
  assert.equal(loaded.settings.bypassGroups.code, false);
  assert.equal(loaded.settings.bypassGroups.metadata, true);
  assert.deepEqual(loaded.recoveryData, legacy);

  const saved = serializeSettingsData(loaded.settings, loaded.recoveryData);
  assert.equal(saved.schemaVersion, 2);
  assert.deepEqual(saved.recoveryData, legacy);
  assert.equal(loadSettingsData(saved).source, "current");
});

test("recognized unversioned settings migrate with safe defaults for omitted options", () => {
  const legacy = {
    defaultLanguage: "ta",
    scope: "pane",
    bypassGroups: { math: false },
  };

  const loaded = loadSettingsData(legacy);
  assert.equal(loaded.source, "migrated");
  assert.equal(loaded.settings.defaultLanguage, "ta");
  assert.equal(loaded.settings.newPaneMode, "en");
  assert.equal(loaded.settings.bypassGroups.math, false);
  assert.equal(loaded.settings.bypassGroups.code, true);
  assert.deepEqual(loaded.recoveryData, legacy);
});

test("invalid stored data falls back safely and remains available in the next saved envelope", () => {
  const invalid = {
    schemaVersion: 1,
    settings: {
      ...createDefaultSettings(),
      enabledLanguages: [],
    },
    sourceMarker: "preserve me",
  };

  const loaded = loadSettingsData(invalid);
  assert.equal(loaded.source, "invalid");
  assert.equal(loaded.settings.newPaneMode, "en");
  assert.deepEqual(loaded.settings.bypassGroups, DEFAULT_SETTINGS.bypassGroups);
  assert.deepEqual(loaded.recoveryData, invalid);

  const saved = serializeSettingsData(loaded.settings, loaded.recoveryData);
  assert.deepEqual(saved.recoveryData, invalid);
  const reloaded = loadSettingsData(saved);
  assert.equal(reloaded.source, "current");
  assert.deepEqual(reloaded.recoveryData, invalid);
});

test("settings validation rejects unknown fields, duplicate languages, and an unprotected group type", () => {
  const defaults = createDefaultSettings();
  assert.equal(validateSettings({ ...defaults, unexpected: true }), undefined);
  assert.equal(validateSettings({ ...defaults, enabledLanguages: ["hi", "hi"] }), undefined);
  assert.equal(
    validateSettings({ ...defaults, bypassGroups: { ...defaults.bypassGroups, code: "false" } }),
    undefined,
  );
});

test("stored version-one settings migrate to schema two and retain the old envelope as backup", () => {
  const { wikiAliasProse, ...oldSettings } = createDefaultSettings();
  assert.equal(wikiAliasProse, false);
  const { userDictionary, ...versionOneSettings } = oldSettings;
  assert.deepEqual(userDictionary, createEmptyUserDictionary());
  const versionOne = { schemaVersion: 1, settings: versionOneSettings };
  const loaded = loadSettingsData(versionOne);
  assert.equal(loaded.source, "migrated");
  assert.equal(loaded.needsSave, true);
  assert.equal(loaded.settings.wikiAliasProse, false);
  assert.deepEqual(loaded.settings.userDictionary, createEmptyUserDictionary());
  assert.deepEqual(loaded.recoveryData, versionOne);
  assert.equal(validateSettings({ ...loaded.settings, wikiAliasProse: "yes" }), undefined);
  const saved = serializeSettingsData({ ...loaded.settings, wikiAliasProse: true }, loaded.recoveryData);
  assert.equal(saved.schemaVersion, 2);
  assert.deepEqual(loadSettingsData(saved).recoveryData, versionOne);
  assert.equal(loadSettingsData(saved).settings.wikiAliasProse, true);
});
