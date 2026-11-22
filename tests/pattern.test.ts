import { expect, it } from "vitest";
import { analyzePattern } from "../src/compare/pattern";

it.each([
  ["\\d{5}", 5, 5, ["digit"], ["digit"], false, []],
  ["^[0-9]{2,4}$", 2, 4, ["digit"], ["digit"], false, []],
  [".{8,16}", 8, 16, null, [], true, ["uppercase_letter", "lowercase_letter"]],
  ["[A-Za-z0-9]+", 1, undefined, ["digit", "letter"], [], false, ["uppercase_letter", "lowercase_letter"]],
  ["[A-Z]{2,}", 2, undefined, ["letter"], ["letter"], false, ["uppercase_letter"]],
  ["^\\+?[0-9]{10}$", 10, 11, ["digit", "symbol"], ["digit"], true, []],
  ["\\+\\d{10}", 11, 11, ["digit", "symbol"], ["digit", "symbol"], true, []],
] as const)("derives bounds and character classes for %s", (pattern, min, max, allowed, required, plus, letterCases) => {
  expect(analyzePattern(pattern)).toEqual({
    min, max, allowed: allowed === null ? null : new Set(allowed),
    required: new Set(required), allowsLeadingPlus: plus, letterCases: new Set(letterCases),
  });
});

it.each(["[0-9", "[0-9]{5,2}", "[0-9]{99999999999999999}", "(a+)+$", "[A-Z]".repeat(50), ""])(
  "keeps unsupported, invalid, and oversized patterns unverifiable (%s)",
  (pattern) => expect(analyzePattern(pattern)).toBeNull(),
);
