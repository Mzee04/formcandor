import { expect, it, vi } from "vitest";
import type { RuleExtractor } from "../src/ai/model";
import { MODEL_REQUEST_TIMEOUT_MS } from "../src/ai/request-deadline";
import { analyzeFields } from "../src/analysis";
import { extractFields } from "../src/extract/dom";
import { inferenceSummary } from "../src/ui/findings";

const fields = () => extractFields(`
  <label>Use 4–8 characters<input id="code" minlength="4" maxlength="8"></label>
  <label>Feedback is optional<input id="feedback" required></label>
`);
const length = '{"rules":[{"kind":"length","min":4,"max":8,"quote":"4–8 characters"}]}';
const optional = '{"rules":[{"kind":"optional","quote":"Feedback is optional"}]}';

it("calls the fake extractor sequentially and reports the SDK path for each field", async () => {
  const extract = vi.fn()
    .mockResolvedValueOnce({ text: length, inferenceSource: "ON_DEVICE" })
    .mockResolvedValueOnce({ text: optional, inferenceSource: "IN_CLOUD" });
  const engine = { mode: "live", extractor: { extract } satisfies RuleExtractor } as const;
  const onField = vi.fn();
  const result = await analyzeFields(fields(), engine, onField);

  expect(extract).toHaveBeenCalledTimes(2);
  expect(onField.mock.calls).toEqual([[1, 2], [2, 2]]);
  expect(result.fields.map(({ status, inferenceSources }) => [status, inferenceSources])).toEqual([
    ["complete", ["ON_DEVICE"]], ["complete", ["IN_CLOUD"]],
  ]);
  expect(inferenceSummary(result)).toBe("On-device (Gemini Nano): 1 field · Cloud fallback: 1 field");
  expect(result.findings).toEqual([
    expect.objectContaining({ fieldId: "feedback", type: "contradiction", suggestedFix: "Remove ‘optional’ from the label or remove required." }),
  ]);
});

it("retries invalid output once and keeps both reported inference sources", async () => {
  const extract = vi.fn()
    .mockResolvedValueOnce({ text: "not JSON", inferenceSource: "IN_CLOUD" })
    .mockResolvedValueOnce({ text: length, inferenceSource: "ON_DEVICE" });
  const result = await analyzeFields(fields().slice(0, 1), { mode: "live", extractor: { extract } });
  expect(extract).toHaveBeenCalledTimes(2);
  expect(result.fields[0]).toMatchObject({
    status: "complete", inferenceSources: ["IN_CLOUD", "ON_DEVICE"],
  });
  expect(result.findings).toEqual([]);
  expect(inferenceSummary(result)).toBe("Mixed on-device and cloud: 1 field");
});

it("marks two invalid responses and continues to the next field", async () => {
  const extract = vi.fn()
    .mockResolvedValueOnce({ text: "{", inferenceSource: "ON_DEVICE" })
    .mockResolvedValueOnce({ text: '{"unexpected":true}', inferenceSource: "ON_DEVICE" })
    .mockResolvedValueOnce({ text: optional, inferenceSource: "IN_CLOUD" });
  const result = await analyzeFields(fields(), { mode: "live", extractor: { extract } });
  expect(extract).toHaveBeenCalledTimes(3);
  expect(result.fields.map(({ status }) => status)).toEqual(["model_output_invalid", "complete"]);
  expect(result.fields[0].detail).toContain("Invalid schema");
  expect(result.findings.map(({ type }) => type)).toEqual([
    "contradiction",
  ]);
});

it("counts quotes absent from the field and isolates a request failure", async () => {
  const extract = vi.fn()
    .mockResolvedValueOnce({ text: optional, inferenceSource: "ON_DEVICE" })
    .mockRejectedValueOnce(new Error("Model unavailable"));
  const result = await analyzeFields(fields(), { mode: "live", extractor: { extract } });
  expect(result.droppedCount).toBe(1);
  expect(result.fields.map(({ status }) => status)).toEqual(["complete", "model_request_failed"]);
  expect(result.findings.map(({ type }) => type)).toEqual([
    "contradiction",
  ]);
});

it("still checks HTML attributes when Firebase is absent", async () => {
  const bareControl = extractFields('<input id="bare" maxlength="8">')[0];
  const result = await analyzeFields([...fields(), bareControl], { mode: "html_only" });
  expect(result.findings.map(({ fieldId, type }) => [fieldId, type])).toEqual([
    ["feedback", "contradiction"], ["bare", "enforced_not_mentioned"],
  ]);
  expect(result.fields.every(({ inferenceSources }) => inferenceSources.length === 0)).toBe(true);
  expect(inferenceSummary(result)).toContain("AI not configured");
});

it("finishes with HTML checks when the first SDK request never settles", async () => {
  vi.useFakeTimers();
  try {
    const extract = vi.fn().mockReturnValue(new Promise(() => {}));
    const onField = vi.fn();
    const run = analyzeFields(fields(), { mode: "live", extractor: { extract } }, onField);
    expect(onField).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(MODEL_REQUEST_TIMEOUT_MS);
    const result = await run;

    expect(extract).toHaveBeenCalledOnce();
    expect((extract.mock.lastCall![1] as AbortSignal).aborted).toBe(true);
    expect(onField.mock.calls).toEqual([[1, 2], [2, 2]]);
    expect(result.fields.map(({ status }) => status)).toEqual(["model_request_timed_out", "html_only"]);
    expect(result.fields[0].detail).toBe("Model request timed out after 60 seconds.");
    expect(result.findings.map(({ type }) => type)).toEqual([
      "contradiction",
    ]);
  } finally {
    vi.useRealTimers();
  }
});

it("bounds an invalid-output retry and retains findings from earlier fields", async () => {
  vi.useFakeTimers();
  try {
    const extract = vi.fn()
      .mockResolvedValueOnce({ text: length, inferenceSource: "ON_DEVICE" })
      .mockResolvedValueOnce({ text: "{", inferenceSource: "ON_DEVICE" })
      .mockReturnValueOnce(new Promise(() => {}));
    const sampleFields = fields();
    sampleFields[0].attributes.minlength = "3";
    const run = analyzeFields(sampleFields, { mode: "live", extractor: { extract } });
    await vi.advanceTimersByTimeAsync(MODEL_REQUEST_TIMEOUT_MS);

    const result = await run;
    expect(extract).toHaveBeenCalledTimes(3);
    expect(result.fields.map(({ status }) => status)).toEqual(["complete", "model_request_timed_out"]);
    expect(result.findings).toEqual([
      expect.objectContaining({ fieldId: "feedback", type: "contradiction" }),
      expect.objectContaining({ fieldId: "code", type: "contradiction", quote: "4–8 characters" }),
    ]);
  } finally {
    vi.useRealTimers();
  }
});
