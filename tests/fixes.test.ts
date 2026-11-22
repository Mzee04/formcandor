import { expect, it } from "vitest";
import { analyzeFields } from "../src/analysis";
import { compareField } from "../src/compare/comparator";
import { extractFields } from "../src/extract/dom";
import { buildJsonReport, buildMarkdownReport } from "../src/report/report";
import { samples } from "../src/samples";

const fixesBySample = {
  "signup-password": [
    "Set minlength=\"12\" and maxlength=\"20\" on the password input and align pattern with the stated length.",
    "Remove ‘optional’ from the label or remove required.",
  ],
  "contact-phone-postcode": [
    "Allow a leading plus sign in pattern and raise maxlength to fit the example.",
    'Set max="10" on the number input.',
  ],
  "file-upload": [
    'Set accept=".docx,.pdf" on the file input and verify file types on the server.',
    "Enforce the 5 MB limit in script or on the server.",
    "Set max to the latest eligible birth date or validate age on the server.",
  ],
  "clean-form": [],
};

it.each(samples)("provides matching report fixes for $label", async (sample) => {
  expect(sample.replay).toBeDefined();
  const fields = extractFields(sample.html);
  const data = sample.replay!;
  const result = await analyzeFields(fields, { mode: "replay", data });
  const repeated = await analyzeFields(fields, { mode: "replay", data });
  expect(result.findings).toEqual(repeated.findings);
  const fixes = result.findings.map(({ suggestedFix }) => suggestedFix);
  const expected = fixesBySample[sample.id as keyof typeof fixesBySample];
  expect(fixes).toEqual(expect.arrayContaining(expected));
  if (sample.id === "clean-form") expect(fixes).toEqual([]);

  const markdown = buildMarkdownReport(result.findings);
  const json = JSON.parse(buildJsonReport(result.findings));
  expect(markdown.match(/\*\*Suggested fix\*\*/g)?.length ?? 0).toBe(fixes.length);
  expect(json.findings.map(({ suggestedFix }: { suggestedFix: string }) => suggestedFix)).toEqual(fixes);
  expect(fixes.every((fix) => typeof fix === "string" && fix.length > 0)).toBe(true);
});

it("uses the specific missing bound in the suggested fix", () => {
  const [field] = extractFields('<input id="password" type="password" maxlength="20">');
  const findings = compareField(field, [{ kind: "length", min: 12, max: 20, quote: "12–20 characters" }]);
  expect(findings).toEqual([
    expect.objectContaining({ type: "mentioned_not_enforced", suggestedFix: 'Add minlength="12" to the password input.' }),
  ]);
});

it("gives an attribute-specific fix for HTML rules without a matching instruction", async () => {
  const fields = extractFields('<label>Password *<input type="password" minlength="8" maxlength="16" required></label>');
  const result = await analyzeFields(fields, { mode: "html_only" });
  const finding = result.findings.find(({ enforced }) => enforced[0] === 'maxlength="16"');
  expect(finding).toMatchObject({
    type: "enforced_not_mentioned",
    suggestedFix: "Mention the 8–16 character limit in the label or help text, or remove maxlength.",
  });
  expect(buildMarkdownReport(result.findings)).toContain(finding!.suggestedFix);
});
