import { expect, it, vi } from "vitest";
import { analyzeFields } from "../src/analysis";
import { extractFields } from "../src/extract/dom";
import clean from "../src/fixtures/clean-form.html?raw";
import signup from "../src/fixtures/signup-password.html?raw";
import { buildJsonReport, buildMarkdownReport } from "../src/report/report";

function liveReplies(replies: Record<string, unknown[]>) {
  const extract = vi.fn(async (prompt: string) => {
    const clause: string = JSON.parse(prompt.split("\n").at(-2)!);
    return { text: JSON.stringify({ rules: replies[clause] ?? [] }), inferenceSource: "ON_DEVICE" } as const;
  });
  return { mode: "live", extractor: { extract } } as const;
}

it.each([
  {
    label: "partial charset",
    charset: [{ kind: "charset", values: ["digit"], quote: "at least one number" }],
    drops: 2,
    symbolSource: "pattern",
  },
  {
    label: "complete charset with a short quote",
    charset: [{ kind: "charset", values: ["digit", "symbol"], quote: "number and one symbol" }],
    drops: 2,
    symbolSource: undefined,
  },
  {
    label: "charset with an unsupported class",
    charset: [{ kind: "charset", values: ["digit", "uppercase_letter"], quote: "at least one number and one symbol" }],
    drops: 3,
    symbolSource: "pattern",
  },
])("keeps only the four intended signup findings from $label", async ({ charset, drops, symbolSource }) => {
  const result = await analyzeFields(extractFields(signup), liveReplies({
    "Password *": [{ kind: "optional", quote: "Password *" }],
    "12–20 characters": [{ kind: "length", min: 12, max: 20, quote: "12–20" }],
    "at least one number and one symbol": charset,
    "Confirm password *": [{ kind: "length", min: 0, quote: "Confirm password *" }],
    "Middle name (optional)": [
      { kind: "length", min: 0, max: 0, quote: "Middle name (optional)" },
      { kind: "required", quote: "Middle name (optional)" },
    ],
  }));

  expect(result.droppedCount).toBe(drops);
  expect(result.fields.filter(({ droppedCount }) => droppedCount > 0).map(({ field }) => field.fieldId))
    .toEqual(drops === 3 ? ["password", "confirm-password", "middle-name"] : ["confirm-password", "middle-name"]);
  expect(result.findings.map(({ fieldId, type, severity }) => [fieldId, type, severity])).toEqual([
    ["password", "contradiction", "high"],
    ["middle-name", "contradiction", "high"],
    ["password", "mentioned_not_enforced", "medium"],
    ["password", "mentioned_not_enforced", "medium"],
  ]);
  expect(result.findings[0].suggestedFix.match(/\d+/g)).toEqual(["12", "20"]);
  expect(result.findings[1].suggestedFix).toBe("Remove ‘optional’ from the label or remove required.");
  expect(result.findings[2].suggestedFix).toContain("(digit)");
  expect(result.findings[3].source).toBe(symbolSource);
  expect(result.findings[3].suggestedFix).toContain("(symbol)");
  const markdown = buildMarkdownReport(result.findings);
  const json = JSON.parse(buildJsonReport(result.findings));
  expect(markdown).not.toMatch(/minlength="0"|maxlength="0"|confirm-password/);
  expect(json.findings).toEqual(result.findings);
});

it("keeps the clean form at zero findings with grounded live replies", async () => {
  const result = await analyzeFields(extractFields(clean), liveReplies({
    "Reference *": [{ kind: "length", min: 0, quote: "Reference *" }],
    "Enter 4–8 characters.": [{ kind: "length", min: 4, max: 8, quote: "4–8 characters" }],
    "Reply email address": [{ kind: "format", values: ["email"], quote: "Reply email address" }],
    "One PDF file (optional)": [{ kind: "file_type", values: ["pdf"], quote: "PDF" }],
  }));
  expect(result.droppedCount).toBe(1);
  expect(result.findings).toEqual([]);
});

it("uses required and optional wording in label or help even without model output", async () => {
  const fields = extractFields(`
    <label>Reference (required)<input id="reference" required></label>
    <div><label for="format">Format</label><input id="format" required aria-describedby="format-help">
    <p id="format-help">This field is required.</p></div>
    <label>Note <input id="note" required></label>
    <label>Nickname optional<input id="nickname" required></label>
    <label>Account required<input id="account"></label>
  `);
  const result = await analyzeFields(fields, { mode: "html_only" });
  expect(result.findings.map(({ fieldId, type, severity }) => [fieldId, type, severity])).toEqual([
    ["nickname", "contradiction", "high"],
    ["note", "enforced_not_mentioned", "medium"],
    ["account", "mentioned_not_enforced", "medium"],
  ]);
});
