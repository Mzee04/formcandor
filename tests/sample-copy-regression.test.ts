import { expect, it } from "vitest";
import { analyzeFields, type AnalysisEngine } from "../src/analysis";
import { extractFields } from "../src/extract/dom";
import { samples } from "../src/samples";

const expectedFindings = {
  "signup-password": [
    ["password", "contradiction", "high"],
    ["middle-name", "contradiction", "high"],
    ["password", "mentioned_not_enforced", "medium"],
    ["password", "mentioned_not_enforced", "medium"],
  ],
  "contact-phone-postcode": [
    ["phone", "contradiction", "high"],
    ["postcode", "contradiction", "medium"],
    ["quantity", "contradiction", "medium"],
  ],
  "file-upload": [
    ["documents", "contradiction", "high"],
    ["documents", "contradiction", "medium"],
    ["documents", "mentioned_not_enforced", "info"],
    ["birth-date", "mentioned_not_enforced", "info"],
  ],
  "clean-form": [],
};

const replies: Record<string, unknown[]> = {
  "Password *": [{ kind: "other", quote: "Password *" }],
  "Confirm password *": [{ kind: "length", min: 0, quote: "Confirm password *" }],
  "Middle name (optional)": [{ kind: "length", min: 0, quote: "Middle name (optional)" }],
  "Phone number": [
    { kind: "other", quote: "Phone number" },
    { kind: "format", values: ["phone"], quote: "Phone number" },
  ],
  "Quantity (1 to 10)": [{ kind: "length", min: 1, max: 10, quote: "Quantity (1 to 10)" }],
  "One PDF file (optional)": [
    { kind: "file_size", quote: "One PDF file (optional)" },
    { kind: "file_size", max: 1, quote: "One PDF file (optional)" },
  ],
  "Reply email address": [
    { kind: "other", quote: "Reply email address" },
    { kind: "format", values: ["address"], quote: "Reply email address" },
  ],
  "up to 3 files": [{ kind: "other", quote: "up to 3 files" }],
  "Date of birth (you must be 18+)": [{ kind: "other", quote: "you must be 18+" }],
};

const live: AnalysisEngine = {
  mode: "live",
  extractor: {
    async extract(prompt) {
      const clause = JSON.parse(prompt.split("\n").at(-2)!) as string;
      return { text: JSON.stringify({ rules: replies[clause] ?? [] }), inferenceSource: "ON_DEVICE" };
    },
  },
};

it.each(samples)("keeps the exact findings for $label across analysis modes", async (sample) => {
  const fields = extractFields(sample.html);
  const key = sample.id as keyof typeof expectedFindings;
  const expected = expectedFindings[key];
  for (const engine of [{ mode: "html_only" }, live, { mode: "replay", data: sample.replay }] satisfies AnalysisEngine[]) {
    const result = await analyzeFields(fields, engine);
    expect(result.findings.map(({ fieldId, type, severity }) => [fieldId, type, severity])).toEqual(expected);

    if (key === "signup-password") {
      expect(result.findings[0].quote).toBe("12–20 characters");
      expect(result.findings[2].suggestedFix).toContain("(digit)");
      expect(result.findings[3].suggestedFix).toContain("(symbol)");
    } else if (key === "contact-phone-postcode") {
      expect(result.findings[0]).toMatchObject({
        quote: "Include country code, e.g. +44 20 7946 0958",
        enforced: ['pattern="[0-9]{10}"', 'maxlength="10"'],
      });
      expect(result.findings[2]).toMatchObject({ quote: "1 to 10", enforced: ['max="5"'] });
      expect(result.findings[2].explanation).toContain("max is 5 in HTML and 10 in the copy");
    } else if (key === "file-upload") {
      expect(result.findings.map(({ quote }) => quote)).toEqual([
        "PDF or DOCX", "up to 3 files", "max 5 MB", "you must be 18+",
      ]);
      expect(result.findings[1].explanation).toContain("HTML allows only one");
      expect(result.findings[3].suggestedFix).toBe("Set max to the latest eligible birth date or validate age on the server.");
    } else if (engine.mode === "live") {
      expect(result.droppedCount).toBe(3);
    }
  }
});

it.each([
  ["PDF", "application/pdf"], ["DOCX", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ["JPG", ".jpeg"], ["PNG", "image/png"], ["image", "image/*"],
])("matches %s in the label against %s", async (copy, accept) => {
  const fields = extractFields(`<label>Upload ${copy}<input type="file" accept="${accept}"></label>`);
  expect((await analyzeFields(fields, { mode: "html_only" })).findings).toEqual([]);
});
