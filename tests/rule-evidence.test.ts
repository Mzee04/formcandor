import { expect, it } from "vitest";
import { filterQuotedRules } from "../src/ai/quotes";
import { rulesSchema } from "../src/ai/schema";

it("requires whole numeric tokens and every supplied bound in the verbatim quote", () => {
  const { rules } = rulesSchema.parse({ rules: [
    { kind: "length", min: 12, max: 20, quote: "12–20" },
    { kind: "length", min: 2, max: 20, quote: "12–20" },
    { kind: "length", min: 12, max: 20, quote: "12" },
    { kind: "length", min: 0, quote: "Confirm password *" },
    { kind: "numeric_range", min: -5, max: 12.5, quote: "−5 to 12.5" },
    { kind: "numeric_range", min: 5, max: 12, quote: "−5 to 12.5" },
    { kind: "length", min: 12, max: 20, quote: "12-20" },
    { kind: "date_range", max: 20240229, quote: "2024-02-29" },
    { kind: "file_size", max: 5, unit: "MB", quote: "5MB" },
    { kind: "file_size", max: 5, unit: "GB", quote: "5MB" },
    { kind: "length", min: 1200, quote: "12e2" },
  ] });
  const filtered = filterQuotedRules(rules, ["12–20", "Confirm password *", "−5 to 12.5", "12-20", "2024-02-29", "5MB", "12e2"]);
  expect(filtered.rules).toEqual([rules[0], rules[4], rules[6], rules[7], rules[8]]);
  expect(filtered.droppedCount).toBe(6);
});

it("validates values against the rule's own quote and recognizes the supported aliases", () => {
  const { rules } = rulesSchema.parse({ rules: [
    { kind: "charset", values: ["digit"], quote: "include a number" },
    { kind: "charset", values: ["digit", "symbol"], quote: "include a number" },
    { kind: "charset", values: ["uppercase_letter"], quote: "capital letters" },
    { kind: "charset", values: ["lowercase_letter"], quote: "capital letters" },
    { kind: "file_type", values: ["jpeg", "pdf"], quote: "JPG or PDF" },
    { kind: "file_type", values: ["pdf"], quote: "PDFX format" },
    { kind: "format", values: ["phone"], quote: "Include country code, e.g. +44 20 7946 0958" },
    { kind: "other", values: ["red"], quote: "a covered form" },
    { kind: "numeric_range", values: ["5"], quote: "Use 0.5" },
  ] });
  const filtered = filterQuotedRules(rules, [
    "include a number and one symbol", "capital letters", "JPG or PDF", "PDFX format",
    "Include country code, e.g. +44 20 7946 0958", "a covered form", "Use 0.5",
  ]);
  expect(filtered.rules).toEqual([rules[0], rules[2], rules[4], rules[6]]);
  expect(filtered.droppedCount).toBe(5);
});

it("drops rules with the wrong type even when the quote exists", () => {
  const { rules } = rulesSchema.parse({ rules: [
    { kind: "other", quote: "Phone number" },
    { kind: "file_size", quote: "One PDF file (optional)" },
    { kind: "file_size", max: 1, quote: "Upload 1 PDF file" },
    { kind: "file_type", quote: "One PDF file (optional)" },
    { kind: "file_size", max: 5, unit: "MB", quote: "max 5 MB" },
    { kind: "file_count", max: 3, quote: "up to 3 files" },
    { kind: "length", min: 1, max: 10, quote: "Quantity (1 to 10)" },
    { kind: "format", values: ["1 to 10"], quote: "Quantity (1 to 10)" },
  ] });
  const result = filterQuotedRules(rules, rules.map(({ quote }) => quote));
  expect(result.rules).toEqual([rules[3], rules[4], rules[5]]);
  expect(result.droppedCount).toBe(5);
});
