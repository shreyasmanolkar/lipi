import assert from "node:assert/strict";
import test from "node:test";
import {
  createEmptyUserDictionary,
  normalizeUserDictionary,
  USER_DICTIONARY_LIMITS,
  validateUserDictionary,
} from "../../engine/user-dictionary.ts";

function data(overrides = {}) {
  return {
    ...createEmptyUserDictionary(),
    ...overrides,
  };
}

function letters(value) {
  let index = value;
  let result = "";
  do {
    result = String.fromCharCode(97 + (index % 26)) + result;
    index = Math.floor(index / 26) - 1;
  } while (index >= 0);
  return result;
}

test("versioned exact overrides, aliases, literal words, and rules normalize to immutable data", () => {
  const dictionary = normalizeUserDictionary(data({
    exactOverrides: [{ id: "name", language: "hi", raw: "RaM", native: "राम" }],
    aliases: [{ id: "name-alias", language: "hi", alias: "raam", native: "राम" }],
    literalWords: [{ id: "keep-api", language: "hi", raw: "API" }],
    rules: [{ id: "q-rule", language: "hi", kind: "roman-map", from: "Q", to: "क", priority: 10 }],
  }));

  assert.equal(dictionary.schemaVersion, 1);
  assert.equal(dictionary.rules[0].from, "q");
  assert.equal(Object.isFrozen(dictionary), true);
  assert.equal(Object.isFrozen(dictionary.exactOverrides[0]), true);
});

test("word conflicts are case-insensitive across exact, alias, and literal entries", () => {
  assert.equal(validateUserDictionary(data({
    exactOverrides: [{ id: "first", language: "hi", raw: "Ram", native: "राम" }],
    aliases: [{ id: "second", language: "hi", alias: "ram", native: "रम" }],
  })), undefined);

  assert.throws(() => normalizeUserDictionary(data({
    literalWords: [{ id: "literal", language: "hi", raw: "api" }],
    exactOverrides: [{ id: "override", language: "hi", raw: "API", native: "एपीआई" }],
  })), /conflicts with another override/);
});

test("invalid scripts, word syntax, rule kinds, and unbounded priorities are rejected", () => {
  assert.equal(validateUserDictionary(data({
    exactOverrides: [{ id: "bad-script", language: "hi", raw: "word", native: "Tamil வணக்கம்" }],
  })), undefined);
  assert.equal(validateUserDictionary(data({
    literalWords: [{ id: "bad-word", language: "hi", raw: "not a word" }],
  })), undefined);
  assert.equal(validateUserDictionary(data({
    rules: [{ id: "bad-kind", language: "hi", kind: "regex", from: "x", to: "क", priority: 0 }],
  })), undefined);
  assert.equal(validateUserDictionary(data({
    rules: [{ id: "bad-priority", language: "hi", kind: "roman-map", from: "x", to: "क", priority: 1001 }],
  })), undefined);
  assert.equal(validateUserDictionary(data({
    rules: [{ id: "bad-output", language: "hi", kind: "roman-map", from: "x", to: "<script>", priority: 0 }],
  })), undefined);
});

test("same-pattern same-priority rules conflict while explicitly prioritized alternatives are valid", () => {
  assert.throws(() => normalizeUserDictionary(data({
    rules: [
      { id: "ka-one", language: "hi", kind: "roman-map", from: "ka", to: "क", priority: 10 },
      { id: "ka-two", language: "hi", kind: "roman-map", from: "KA", to: "ख", priority: 10 },
    ],
  })), /conflicts with another roman-map rule/);

  const alternatives = normalizeUserDictionary(data({
    rules: [
      { id: "ka-primary", language: "hi", kind: "roman-map", from: "ka", to: "क", priority: 10 },
      { id: "ka-alternative", language: "hi", kind: "roman-map", from: "ka", to: "ख", priority: 20 },
    ],
  }));
  assert.equal(alternatives.rules.length, 2);
});

test("per-language entry and rule limits bound stored data", () => {
  const words = Array.from({ length: USER_DICTIONARY_LIMITS.wordEntriesPerLanguage + 1 }, (_, index) => ({
    id: `literal-${index}`,
    language: "hi",
    raw: `word${letters(index)}`,
  }));
  assert.equal(validateUserDictionary(data({ literalWords: words })), undefined);

  const rules = Array.from({ length: USER_DICTIONARY_LIMITS.rulesPerLanguage + 1 }, (_, index) => ({
    id: `rule-${index}`,
    language: "hi",
    kind: "roman-map",
    from: `x${letters(index)}`,
    to: "क",
    priority: index,
  }));
  assert.equal(validateUserDictionary(data({ rules })), undefined);
});
