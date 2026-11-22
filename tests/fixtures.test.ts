import { expect, it } from "vitest";
import type { StatedRule } from "../src/ai/schema";
import { compareFields } from "../src/compare/comparator";
import { extractFields } from "../src/extract/dom";
import clean from "../src/fixtures/clean-form.html?raw";
import contact from "../src/fixtures/contact-phone-postcode.html?raw";
import file from "../src/fixtures/file-upload.html?raw";
import signup from "../src/fixtures/signup-password.html?raw";
import { buildJsonReport, buildMarkdownReport } from "../src/report/report";

const signupRules = new Map<string, StatedRule[]>([
  ["password", [
    { kind: "length", min: 12, max: 20, quote: "12–20 characters" },
    { kind: "charset", values: ["digit"], quote: "at least one number" },
    { kind: "charset", values: ["symbol"], quote: "one symbol" },
  ]],
  ["middle-name", [{ kind: "optional", quote: "Middle name (optional)" }]],
]);

it.each([
  ["signup", signup, [
    ["password", "password", { minlength: "8", maxlength: "16", pattern: "[A-Za-z0-9]{8,16}", required: true }],
    ["confirm-password", "password", { required: true }],
    ["middle-name", "text", { required: true }],
  ]],
  ["contact", contact, [
    ["phone", "tel", { pattern: "[0-9]{10}", maxlength: "10" }],
    ["postcode", "text", { pattern: "\\d{5}", inputmode: "numeric" }],
    ["quantity", "number", { min: "1", max: "5", step: "1" }],
  ]],
  ["file upload", file, [
    ["documents", "file", { accept: ".jpg,.png", multiple: false }],
    ["birth-date", "date", { max: null }],
  ]],
  ["clean form", clean, [
    ["reference", "text", { minlength: "4", maxlength: "8", pattern: ".{4,8}", required: true }],
    ["reply-email", "email", { autocomplete: "email" }],
    ["attachment", "file", { accept: "application/pdf" }],
  ]],
] as const)("extracts each field in the %s fixture", (_name, html, expected) => {
  const fields = extractFields(html);
  expect(fields).toHaveLength(expected.length);
  expected.forEach(([fieldId, type, attributes], index) => {
    expect(fields[index]).toMatchObject({ fieldId, type, attributes });
  });
});

it("flags password truncation, missing character requirements, and optional-but-required copy", () => {
  const findings = compareFields(extractFields(signup), signupRules);
  expect(findings).toHaveLength(4);
  expect(findings[0]).toMatchObject({
    type: "contradiction", severity: "high", fieldId: "password", quote: "12–20 characters",
    enforced: ['minlength="8"', 'maxlength="16"', 'pattern="[A-Za-z0-9]{8,16}"'],
    explanation: expect.stringContaining("silently cut off"),
  });
  expect(findings[1]).toMatchObject({ type: "contradiction", severity: "high", fieldId: "middle-name", enforced: ["required"] });
  expect(findings).toContainEqual(expect.objectContaining({ type: "mentioned_not_enforced", quote: "one symbol" }));
  expect(findings).toContainEqual(expect.objectContaining({ type: "mentioned_not_enforced", quote: "at least one number" }));
});

it("flags an international phone example, an alphanumeric postal code, and the quantity limit", () => {
  const findings = compareFields(extractFields(contact), new Map<string, StatedRule[]>([
    ["phone", [{ kind: "format", values: ["phone"], quote: "Include country code, e.g. +44 20 7946 0958" }]],
    ["postcode", [{ kind: "charset", values: ["letter", "digit"], quote: "letters and numbers" }]],
    ["quantity", [{ kind: "numeric_range", min: 1, max: 10, quote: "1 to 10" }]],
  ]));
  expect(findings.map(({ type, fieldId }) => [type, fieldId])).toEqual([
    ["contradiction", "phone"], ["contradiction", "postcode"], ["contradiction", "quantity"],
  ]);
  expect(findings[0].enforced).toEqual(['pattern="[0-9]{10}"', 'maxlength="10"']);
});

it("flags the file picker mismatch and single-file limit, and distinguishes size and age checks", () => {
  const findings = compareFields(extractFields(file), new Map<string, StatedRule[]>([
    ["documents", [
      { kind: "file_type", values: ["pdf", "docx"], quote: "PDF or DOCX" },
      { kind: "file_size", max: 5, unit: "MB", quote: "max 5 MB" },
      { kind: "file_count", max: 3, quote: "up to 3 files" },
    ]],
    ["birth-date", [{ kind: "other", quote: "you must be 18+" }]],
  ]));
  expect(findings.map(({ type, severity, quote }) => [type, severity, quote])).toEqual([
    ["contradiction", "high", "PDF or DOCX"],
    ["contradiction", "medium", "up to 3 files"],
    ["mentioned_not_enforced", "info", "max 5 MB"],
    ["mentioned_not_enforced", "info", "you must be 18+"],
  ]);
});

it("has zero findings for the clean form", () => {
  const findings = compareFields(extractFields(clean), new Map<string, StatedRule[]>([
    ["reference", [{ kind: "length", min: 4, max: 8, quote: "4–8 characters" }]],
    ["reply-email", [{ kind: "format", values: ["email"], quote: "email address" }]],
    ["attachment", [
      { kind: "optional", quote: "(optional)" },
      { kind: "file_type", values: ["pdf"], quote: "PDF file" },
      { kind: "file_count", max: 1, quote: "One PDF file" },
    ]],
  ]));
  expect(findings).toEqual([]);
});

it("serializes the signup findings to Markdown and JSON", () => {
  const findings = compareFields(extractFields(signup), signupRules);
  expect(buildMarkdownReport(findings)).toMatchInlineSnapshot(`
    "# FormCandor report

    ## password · high · contradiction
    - Says “12–20 characters”
    - HTML minlength="8", maxlength="16", pattern="\\[A-Za-z0-9\\]\\{8,16\\}"
    - The length bounds disagree, and longer passwords may be silently cut off.
    - **Suggested fix** Set minlength="12" and maxlength="20" on the password input and align pattern with the stated length.

    ## middle-name · high · contradiction
    - Says “Middle name \\(optional\\)”
    - HTML required
    - The copy marks the field as optional while HTML requires it.
    - **Suggested fix** Remove ‘optional’ from the label or remove required.

    ## password · medium · mentioned not enforced
    - Says “at least one number”
    - HTML pattern="\\[A-Za-z0-9\\]\\{8,16\\}"
    - The HTML pattern allows entries without the required character class \\(digit\\).
    - **Suggested fix** Update pattern to require the stated character classes \\(digit\\), or revise the help text.

    ## password · medium · mentioned not enforced
    - Says “one symbol”
    - HTML pattern="\\[A-Za-z0-9\\]\\{8,16\\}"
    - The HTML pattern excludes the required character class \\(symbol\\).
    - **Suggested fix** Update pattern to require the stated character classes \\(symbol\\), or revise the help text.
    "
  `);
  expect(JSON.parse(buildJsonReport(findings))).toEqual({ findings });
});
