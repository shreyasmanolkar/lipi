import { createEmptyUserDictionary, validateUserDictionary } from "./engine/user-dictionary.ts";
import type { UserDictionary } from "./engine/user-dictionary.ts";

export const SETTINGS_SCHEMA_VERSION = 2;

export const LANGUAGES = ["en", "hi", "mr", "ta", "bn"] as const;
export type Language = (typeof LANGUAGES)[number];
export type NativeLanguage = Exclude<Language, "en">;
export type NewPaneMode = "en" | "native";
export type StateScope = "pane" | "vault";
export type CandidateNumberMode = "after-navigation" | "direct";

export const BYPASS_GROUPS = [
  "metadata",
  "code",
  "math",
  "links",
  "identifiers",
  "templates",
] as const;
export type BypassGroup = (typeof BYPASS_GROUPS)[number];

export interface PluginSettings {
  defaultLanguage: NativeLanguage;
  enabledLanguages: NativeLanguage[];
  newPaneMode: NewPaneMode;
  stateScope: StateScope;
  candidatePopup: boolean;
  candidateNavigationKeys: boolean;
  candidateNumberMode: CandidateNumberMode;
  smartBackspace: boolean;
  bypassGroups: Record<BypassGroup, boolean>;
  wikiAliasProse: boolean;
  diagnostics: boolean;
  userDictionary: UserDictionary;
}

export interface LoadedSettings {
  settings: PluginSettings;
  source: "fresh" | "current" | "migrated" | "invalid";
  recoveryData?: unknown;
  needsSave: boolean;
}

export const DEFAULT_SETTINGS: PluginSettings = {
  defaultLanguage: "hi",
  enabledLanguages: ["hi", "mr", "ta", "bn"],
  newPaneMode: "en",
  stateScope: "pane",
  candidatePopup: true,
  candidateNavigationKeys: true,
  candidateNumberMode: "after-navigation",
  smartBackspace: true,
  bypassGroups: {
    metadata: true,
    code: true,
    math: true,
    links: true,
    identifiers: true,
    templates: true,
  },
  wikiAliasProse: false,
  diagnostics: false,
  userDictionary: createEmptyUserDictionary(),
};

export function createDefaultSettings(): PluginSettings {
  return {
    ...DEFAULT_SETTINGS,
    enabledLanguages: [...DEFAULT_SETTINGS.enabledLanguages],
    bypassGroups: { ...DEFAULT_SETTINGS.bypassGroups },
    userDictionary: createEmptyUserDictionary(),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && (LANGUAGES as readonly string[]).includes(value);
}

export function validateSettings(value: unknown): PluginSettings | undefined {
  if (!isRecord(value)) return undefined;
  const expectedKeys = [
    "defaultLanguage",
    "enabledLanguages",
    "newPaneMode",
    "stateScope",
    "candidatePopup",
    "candidateNavigationKeys",
    "candidateNumberMode",
    "smartBackspace",
    "bypassGroups",
    "wikiAliasProse",
    "diagnostics",
    "userDictionary",
  ] as const;
  if (!hasOnlyKeys(value, expectedKeys) || expectedKeys.some((key) => !(key in value))) return undefined;

  if (!isLanguage(value.defaultLanguage) || value.defaultLanguage === "en") return undefined;
  if (!Array.isArray(value.enabledLanguages) || value.enabledLanguages.length === 0) return undefined;
  if (value.enabledLanguages.some((language) => !isLanguage(language) || language === "en")) return undefined;
  if (new Set(value.enabledLanguages).size !== value.enabledLanguages.length) return undefined;
  if (!value.enabledLanguages.includes(value.defaultLanguage)) return undefined;
  if (value.newPaneMode !== "en" && value.newPaneMode !== "native") return undefined;
  if (value.stateScope !== "pane" && value.stateScope !== "vault") return undefined;
  if (typeof value.candidatePopup !== "boolean") return undefined;
  if (typeof value.candidateNavigationKeys !== "boolean") return undefined;
  if (value.candidateNumberMode !== "after-navigation" && value.candidateNumberMode !== "direct") return undefined;
  if (typeof value.smartBackspace !== "boolean" || typeof value.diagnostics !== "boolean") return undefined;
  if (typeof value.wikiAliasProse !== "boolean") return undefined;
  const userDictionary = validateUserDictionary(value.userDictionary);
  if (!userDictionary) return undefined;

  const bypassGroups = value.bypassGroups;
  if (!isRecord(bypassGroups) || !hasOnlyKeys(bypassGroups, BYPASS_GROUPS)) return undefined;
  if (BYPASS_GROUPS.some((group) => typeof bypassGroups[group] !== "boolean")) return undefined;

  return {
    defaultLanguage: value.defaultLanguage,
    enabledLanguages: [...value.enabledLanguages] as NativeLanguage[],
    newPaneMode: value.newPaneMode,
    stateScope: value.stateScope,
    candidatePopup: value.candidatePopup,
    candidateNavigationKeys: value.candidateNavigationKeys,
    candidateNumberMode: value.candidateNumberMode,
    smartBackspace: value.smartBackspace,
    bypassGroups: Object.fromEntries(
      BYPASS_GROUPS.map((group) => [group, bypassGroups[group]]),
    ) as Record<BypassGroup, boolean>,
    wikiAliasProse: value.wikiAliasProse,
    diagnostics: value.diagnostics,
    userDictionary,
  };
}

function migrateV0(value: Record<string, unknown>): PluginSettings | undefined {
  const defaults = createDefaultSettings();
  const language = value.defaultLanguage ?? defaults.defaultLanguage;
  const enabledLanguages = value.enabledLanguages ?? defaults.enabledLanguages;
  const scope = value.scope ?? value.stateScope ?? defaults.stateScope;
  const legacyBypass = value.bypassGroups ?? value.bypassRules ?? defaults.bypassGroups;
  const migratedBypass = isRecord(legacyBypass)
    ? { ...defaults.bypassGroups, ...legacyBypass }
    : legacyBypass;
  const startInNative = value.startInDefaultLanguage === true || value.newPaneMode === "native";

  return validateSettings({
    ...defaults,
    defaultLanguage: language,
    enabledLanguages,
    newPaneMode: startInNative ? "native" : "en",
    stateScope: scope === "global" ? "vault" : scope,
    candidatePopup: value.candidatePopup ?? defaults.candidatePopup,
    candidateNavigationKeys: value.candidateNavigationKeys ?? defaults.candidateNavigationKeys,
    candidateNumberMode: value.candidateNumberMode ?? defaults.candidateNumberMode,
    smartBackspace: value.smartBackspace ?? defaults.smartBackspace,
    bypassGroups: migratedBypass,
    diagnostics: value.diagnostics ?? defaults.diagnostics,
  });
}

function isLegacyShape(value: Record<string, unknown>): boolean {
  return [
    "defaultLanguage",
    "enabledLanguages",
    "startInDefaultLanguage",
    "newPaneMode",
    "scope",
    "stateScope",
    "bypassGroups",
    "bypassRules",
  ].some((key) => key in value);
}

export function loadSettingsData(data: unknown): LoadedSettings {
  // Obsidian returns null when data.json has not been created yet.
  if (data === null || data === undefined) {
    return { settings: createDefaultSettings(), source: "fresh", needsSave: false };
  }

  if (isRecord(data) && data.schemaVersion === SETTINGS_SCHEMA_VERSION) {
    const hasRecoveryData = Object.prototype.hasOwnProperty.call(data, "recoveryData");
    const settings = validateSettings(data.settings);
    if (
      hasOnlyKeys(data, ["schemaVersion", "settings", "recoveryData"])
      && settings
    ) {
      return {
        settings,
        source: "current",
        ...(hasRecoveryData ? { recoveryData: data.recoveryData } : {}),
        needsSave: false,
      };
    }
  }

  if (isRecord(data) && data.schemaVersion === 1 && hasOnlyKeys(data, ["schemaVersion", "settings", "recoveryData"])) {
    const oldSettings = data.settings;
    const settings = isRecord(oldSettings)
      ? validateSettings({ ...oldSettings, wikiAliasProse: oldSettings.wikiAliasProse ?? false,
        userDictionary: createEmptyUserDictionary() })
      : undefined;
    if (settings) {
      return { settings, source: "migrated", recoveryData: data, needsSave: true };
    }
  }

  if (isRecord(data) && data.schemaVersion === 0) {
    const migrated = migrateV0(data.settings && isRecord(data.settings) ? data.settings : data);
    if (migrated) {
      return { settings: migrated, source: "migrated", recoveryData: data, needsSave: true };
    }
  }

  if (isRecord(data) && !("schemaVersion" in data) && isLegacyShape(data)) {
    const migrated = migrateV0(data);
    if (migrated) {
      return { settings: migrated, source: "migrated", recoveryData: data, needsSave: true };
    }
  }

  return {
    settings: createDefaultSettings(),
    source: "invalid",
    recoveryData: data,
    needsSave: false,
  };
}

export function serializeSettingsData(settings: PluginSettings, recoveryData?: unknown): Record<string, unknown> {
  const validated = validateSettings(settings);
  if (!validated) throw new TypeError("Cannot save invalid plugin settings");
  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    settings: validated,
    ...(recoveryData === undefined ? {} : { recoveryData }),
  };
}
