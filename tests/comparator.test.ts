import { expect, it } from "vitest";
import type { StatedRule } from "../src/ai/schema";
import { compareField } from "../src/compare/comparator";
import { extractFields } from "../src/extract/dom";
import { buildMarkdownReport } from "../src/report/report";

function compare(html: string, rules: StatedRule[] = []) {
  return compareField(extractFields(html)[0], rules);
}

it("lists undisclosed HTML constraints with the corresponding attribute", () => {
  const findings = [
    ...compare('<input required minlength="4" maxlength="8" pattern="[0-9]+">'),
    ...compare('<input type="number" min="1" max="5">'),
    ...compare('<input type="file" accept=".pdf">'),
  ];
  expect(findings.every(({ type, quote }) => type === "enforced_not_mentioned" && quote === null)).toBe(true);
  expect(findings.flatMap(({ enforced }) => enforced)).toEqual([
    'minlength="4"', 'maxlength="8"', 'pattern="[0-9]+"', "required", 'min="1"', 'max="5"', 'accept=".pdf"',
  ]);
});

it("treats an asterisk in a label as a stated required field", () => {
  expect(compare('<label>Reference <span aria-hidden="true">*</span> <input></label>')).toEqual([
    expect.objectContaining({ type: "mentioned_not_enforced", quote: "Reference *" }),
  ]);
});

it("uses the valid range defaults and flags a conflicting step", () => {
  const rules: StatedRule[] = [
    { kind: "numeric_range", min: 0, max: 100, quote: "0 to 100" },
    { kind: "step", min: 2, quote: "in steps of two" },
  ];
  expect(compare('<input type="range">', rules)).toEqual([
    expect.objectContaining({ type: "contradiction", enforced: ['step="1" (default)'] }),
  ]);
  expect(compare('<input type="range" step="any">', rules)).toEqual([
    expect.objectContaining({ type: "mentioned_not_enforced", enforced: ['step="any"'] }),
  ]);
});

it("compares valid ISO date bounds and treats an invalid attribute as absent", () => {
  const rules: StatedRule[] = [{ kind: "date_range", min: 20240229, max: 20241231, quote: "From 2024-02-29 through 2024-12-31" }];
  expect(compare('<input type="date" min="2024-02-29" max="2024-12-31">', rules)).toEqual([]);
  expect(compare('<input type="date" min="2023-02-29" max="2024-12-30">', rules)).toEqual([
    expect.objectContaining({ type: "contradiction", enforced: ['max="2024-12-30"'] }),
    expect.objectContaining({ type: "mentioned_not_enforced", enforced: ['max="2024-12-30"'] }),
  ]);
});

it("leaves ages expressed as date bounds for manual review", () => {
  expect(compare('<input type="date" max="2008-01-01">', [
    { kind: "date_range", min: 18, unit: "years", quote: "You must be 18+" },
  ])).toEqual([
    expect.objectContaining({ type: "unverifiable", enforced: ['max="2008-01-01"'] }),
  ]);
});

it("normalizes equivalent extensions and MIME types while retaining wildcard differences", () => {
  const rules: StatedRule[] = [{ kind: "file_type", values: ["jpeg", "png"], quote: "JPEG or PNG only" }];
  expect(compare('<input type="file" accept="IMAGE/PNG, .jpg, image/jpeg">', rules)).toEqual([]);
  expect(compare('<input type="file" accept="image/*">', rules)).toEqual([
    expect.objectContaining({ type: "contradiction", enforced: ['accept="image/*"'] }),
  ]);
});

it("reports a file count cap as unenforced even when multiple files are accepted", () => {
  const rules: StatedRule[] = [{ kind: "file_count", max: 3, quote: "up to three files" }];
  expect(compare('<input type="file" multiple>', rules)).toEqual([
    expect.objectContaining({ type: "mentioned_not_enforced", severity: "info", enforced: ["multiple"] }),
  ]);
});

it("leaves complex patterns for manual review without guessing", () => {
  const findings = [
    ...compare('<input pattern="(?:[A-Z]{2}-)?[0-9]{4}">', [{ kind: "format", values: ["identifier"], quote: "Enter an identifier" }]),
    ...compare('<input pattern="(?=.*[0-9])[A-Za-z0-9]{8,20}">', [{ kind: "length", max: 20, quote: "Up to 20 characters" }]),
  ];
  expect(findings.map(({ type, severity }) => [type, severity])).toEqual([
    ["unverifiable", "info"], ["unverifiable", "info"],
  ]);
  expect(findings.every(({ quote, enforced }) => quote && enforced[0].startsWith("pattern="))).toBe(true);
});

it("keeps a native email check separate from an undocumented pattern", () => {
  const findings = compare('<input type="email" pattern="[^@]+@example\\.invalid">', [
    { kind: "format", values: ["email"], quote: "Email address" },
  ]);
  expect(findings).toEqual([
    expect.objectContaining({ type: "enforced_not_mentioned", enforced: ['pattern="[^@]+@example\\.invalid"'] }),
  ]);
  expect(compare('<input type="url">', [{ kind: "format", values: ["email"], quote: "Email address" }])).toEqual([
    expect.objectContaining({ type: "contradiction", enforced: ['type="url"'] }),
  ]);
});

it("ignores attributes on disabled or read-only controls and inapplicable attributes", () => {
  expect(compare('<input disabled required minlength="4">')).toEqual([]);
  expect(compare('<textarea readonly required maxlength="4"></textarea>')).toEqual([]);
  expect(compare('<input type="number" maxlength="4" pattern="[0-9]">')).toEqual([]);
});

it("escapes HTML and Markdown in copied reports", () => {
  const findings = compare('<input id="danger" required>', [
    { kind: "optional", quote: '<script>[click](somewhere)</script>' },
  ]);
  const markdown = buildMarkdownReport(findings);
  expect(markdown).toContain('&lt;script&gt;\\[click\\]\\(somewhere\\)&lt;/script&gt;');
  expect(markdown).not.toContain('<script>');
});
