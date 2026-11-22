import { expect, it } from "vitest";
import { validateModelText } from "../src/ai/schema";

it("accepts typed rules with verbatim quotes", () => {
  const text = JSON.stringify({
    rules: [
      { kind: "length", min: 12, max: 20, unit: "characters", quote: "12–20 characters" },
      { kind: "charset", values: ["digit"], quote: "include a number" },
    ],
  });
  expect(validateModelText(text)).toBe("Valid (2 rules)");
});

it("reports invalid JSON", () => {
  expect(validateModelText("{")).toMatch(/^Invalid JSON/);
});

it("rejects extra fields, a missing quote, and string numbers", () => {
  const text = JSON.stringify({ rules: [{ kind: "length", min: "12", extra: true }] });
  const result = validateModelText(text);
  expect(result).toMatch(/^Invalid schema/);
  expect(result).toContain("rules.0.min");
  expect(result).toContain("rules.0.quote");
  expect(result).toContain("extra");
});
