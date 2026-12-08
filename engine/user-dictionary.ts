import { normalizeNativeCandidate, normalizeNativeRuleFragment } from "./registry.ts";
import type { LanguageId } from "./types.ts";

export const USER_DICTIONARY_SCHEMA_VERSION = 1;
export const USER_DICTIONARY_LIMITS = Object.freeze({
  wordEntriesPerLanguage: 500,
  rulesPerLanguage: 128,
  aliasCodePoints: 64,
  ruleTextCodePoints: 64,
  rulePriority: 1000,
});

const LANGUAGES: readonly LanguageId[] = ["hi", "mr", "ta", "bn"];
const ALIAS_PATTERN = /^[A-Za-z]+(?:['-][A-Za-z]+)*$/;
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/;

export interface ExactOverride {
  readonly id: string;
  readonly language: LanguageId;
  readonly raw: string;
  readonly native: string;
}

export interface UserAlias {
  readonly id: string;
  readonly language: LanguageId;
  readonly alias: string;
  readonly native: string;
}

export interface LiteralWordOverride {
  readonly id: string;
  readonly language: LanguageId;
  readonly raw: string;
}

export interface UserPhoneticRule {
  readonly id: string;
  readonly language: LanguageId;
  readonly kind: "roman-map" | "orthographic-map";
  readonly from: string;
  readonly to: string;
  readonly priority: number;
}

export interface UserDictionary {
  readonly schemaVersion: 1;
  readonly exactOverrides: readonly ExactOverride[];
  readonly aliases: readonly UserAlias[];
  readonly literalWords: readonly LiteralWordOverride[];
  readonly rules: readonly UserPhoneticRule[];
}

export function createEmptyUserDictionary(): UserDictionary {
  return Object.freeze({
    schemaVersion: USER_DICTIONARY_SCHEMA_VERSION,
    exactOverrides: Object.freeze([]),
    aliases: Object.freeze([]),
    literalWords: Object.freeze([]),
    rules: Object.freeze([]),
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function onlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function fail(path: string, message: string): never {
  throw new TypeError(`${path} ${message}`);
}

function requiredText(value: unknown, path: string, maximum = 128): string {
  if (typeof value !== "string" || value.length === 0 || value.trim() !== value || value.length > maximum || /[\u0000-\u001f\u007f]/u.test(value)) {
    return fail(path, `must be a non-empty string of at most ${maximum} characters`);
  }
  return value;
}

function language(value: unknown, path: string): LanguageId {
  if (typeof value !== "string" || !LANGUAGES.includes(value as LanguageId)) return fail(path, "must be hi, mr, ta, or bn");
  return value as LanguageId;
}

function userId(value: unknown, path: string): string {
  const id = requiredText(value, path, 64);
  if (!ID_PATTERN.test(id)) return fail(path, "must use lowercase letters, digits, dot, underscore, or hyphen");
  return id;
}

function word(value: unknown, path: string): string {
  const raw = requiredText(value, path, USER_DICTIONARY_LIMITS.aliasCodePoints);
  if ([...raw].length > USER_DICTIONARY_LIMITS.aliasCodePoints || !ALIAS_PATTERN.test(raw)) {
    return fail(path, "must be a Latin word with optional internal apostrophe or hyphen");
  }
  return raw;
}

function addUniqueId(ids: Set<string>, id: string, path: string): void {
  if (ids.has(id)) fail(path, `duplicates id ${id}`);
  ids.add(id);
}

function addWordKey(keys: Set<string>, lang: LanguageId, raw: string, path: string): void {
  const key = `${lang}:${raw.toLowerCase()}`;
  if (keys.has(key)) fail(path, `conflicts with another override for ${lang}:${raw.toLowerCase()}`);
  keys.add(key);
}

function validateRows<T>(
  value: unknown,
  field: string,
  keys: readonly string[],
  row: (item: Record<string, unknown>, index: number) => T,
): readonly T[] {
  if (!Array.isArray(value)) return fail(`userDictionary.${field}`, "must be an array");
  return Object.freeze(value.map((item, index) => {
    const path = `userDictionary.${field}[${index}]`;
    if (!isRecord(item) || !onlyKeys(item, keys) || keys.some((key) => !(key in item))) {
      return fail(path, `must contain only ${keys.join(", ")}`);
    }
    return Object.freeze(row(item, index));
  }));
}

/** Validate and normalize the versioned user dictionary; throws a path-specific error. */
export function normalizeUserDictionary(value: unknown): UserDictionary {
  if (!isRecord(value) || !onlyKeys(value, ["schemaVersion", "exactOverrides", "aliases", "literalWords", "rules"]) ||
      value.schemaVersion !== USER_DICTIONARY_SCHEMA_VERSION ||
      !["exactOverrides", "aliases", "literalWords", "rules"].every((key) => key in value)) {
    return fail("userDictionary", "must match dictionary schemaVersion 1 with exactOverrides, aliases, literalWords, and rules");
  }

  const ids = new Set<string>();
  const wordKeys = new Set<string>();
  const perLanguageWords = new Map<LanguageId, number>();
  const countWord = (lang: LanguageId, path: string): void => {
    const count = (perLanguageWords.get(lang) ?? 0) + 1;
    if (count > USER_DICTIONARY_LIMITS.wordEntriesPerLanguage) {
      fail(path, `exceeds ${USER_DICTIONARY_LIMITS.wordEntriesPerLanguage} word entries for ${lang}`);
    }
    perLanguageWords.set(lang, count);
  };

  const exactOverrides = validateRows(value.exactOverrides, "exactOverrides", ["id", "language", "raw", "native"], (item, index) => {
    const path = `userDictionary.exactOverrides[${index}]`;
    const id = userId(item.id, `${path}.id`);
    addUniqueId(ids, id, `${path}.id`);
    const lang = language(item.language, `${path}.language`);
    const raw = word(item.raw, `${path}.raw`);
    addWordKey(wordKeys, lang, raw, `${path}.raw`);
    countWord(lang, path);
    const native = normalizeNativeCandidate(item.native, lang);
    if (native === null) fail(`${path}.native`, `must be valid NFC ${lang} text containing a native letter`);
    return { id, language: lang, raw, native };
  });

  const aliases = validateRows(value.aliases, "aliases", ["id", "language", "alias", "native"], (item, index) => {
    const path = `userDictionary.aliases[${index}]`;
    const id = userId(item.id, `${path}.id`);
    addUniqueId(ids, id, `${path}.id`);
    const lang = language(item.language, `${path}.language`);
    const alias = word(item.alias, `${path}.alias`);
    addWordKey(wordKeys, lang, alias, `${path}.alias`);
    countWord(lang, path);
    const native = normalizeNativeCandidate(item.native, lang);
    if (native === null) fail(`${path}.native`, `must be valid NFC ${lang} text containing a native letter`);
    return { id, language: lang, alias, native };
  });

  const literalWords = validateRows(value.literalWords, "literalWords", ["id", "language", "raw"], (item, index) => {
    const path = `userDictionary.literalWords[${index}]`;
    const id = userId(item.id, `${path}.id`);
    addUniqueId(ids, id, `${path}.id`);
    const lang = language(item.language, `${path}.language`);
    const raw = word(item.raw, `${path}.raw`);
    addWordKey(wordKeys, lang, raw, `${path}.raw`);
    countWord(lang, path);
    return { id, language: lang, raw };
  });

  const ruleCounts = new Map<LanguageId, number>();
  const ruleKeys = new Set<string>();
  const rules = validateRows(value.rules, "rules", ["id", "language", "kind", "from", "to", "priority"], (item, index) => {
    const path = `userDictionary.rules[${index}]`;
    const id = userId(item.id, `${path}.id`);
    addUniqueId(ids, id, `${path}.id`);
    const lang = language(item.language, `${path}.language`);
    if (item.kind !== "roman-map" && item.kind !== "orthographic-map") fail(`${path}.kind`, "must be roman-map or orthographic-map");
    if (!Number.isInteger(item.priority) || (item.priority as number) < -USER_DICTIONARY_LIMITS.rulePriority ||
        (item.priority as number) > USER_DICTIONARY_LIMITS.rulePriority) {
      fail(`${path}.priority`, `must be an integer between -${USER_DICTIONARY_LIMITS.rulePriority} and ${USER_DICTIONARY_LIMITS.rulePriority}`);
    }
    const from = requiredText(item.from, `${path}.from`, USER_DICTIONARY_LIMITS.ruleTextCodePoints);
    const to = requiredText(item.to, `${path}.to`, USER_DICTIONARY_LIMITS.ruleTextCodePoints);
    if ([...from].length > USER_DICTIONARY_LIMITS.ruleTextCodePoints || [...to].length > USER_DICTIONARY_LIMITS.ruleTextCodePoints) {
      fail(path, `rule text exceeds ${USER_DICTIONARY_LIMITS.ruleTextCodePoints} code points`);
    }
    let normalizedFrom: string;
    let normalizedTo: string;
    if (item.kind === "roman-map") {
      if (!/^[A-Za-z]{1,64}$/.test(from)) fail(`${path}.from`, "for roman-map must contain ASCII letters only");
      const native = normalizeNativeRuleFragment(to, lang);
      if (native === null) fail(`${path}.to`, `must be valid ${lang} script text`);
      normalizedFrom = from.toLowerCase();
      normalizedTo = native;
    } else {
      const nativeFrom = normalizeNativeRuleFragment(from, lang);
      const nativeTo = normalizeNativeRuleFragment(to, lang);
      if (nativeFrom === null) fail(`${path}.from`, `must be valid ${lang} script text`);
      if (nativeTo === null) fail(`${path}.to`, `must be valid ${lang} script text`);
      normalizedFrom = nativeFrom;
      normalizedTo = nativeTo;
    }
    const key = `${lang}:${item.kind}:${normalizedFrom}:${item.priority}`;
    if (ruleKeys.has(key)) fail(path, `conflicts with another ${String(item.kind)} rule for ${normalizedFrom} at priority ${item.priority}`);
    ruleKeys.add(key);
    const count = (ruleCounts.get(lang) ?? 0) + 1;
    if (count > USER_DICTIONARY_LIMITS.rulesPerLanguage) {
      fail(path, `exceeds ${USER_DICTIONARY_LIMITS.rulesPerLanguage} rules for ${lang}`);
    }
    ruleCounts.set(lang, count);
    return { id, language: lang, kind: item.kind as UserPhoneticRule["kind"], from: normalizedFrom, to: normalizedTo, priority: item.priority as number };
  });

  return Object.freeze({
    schemaVersion: USER_DICTIONARY_SCHEMA_VERSION,
    exactOverrides,
    aliases,
    literalWords,
    rules,
  });
}

export function validateUserDictionary(value: unknown): UserDictionary | undefined {
  try {
    return normalizeUserDictionary(value);
  } catch {
    return undefined;
  }
}
