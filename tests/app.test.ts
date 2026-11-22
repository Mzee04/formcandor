import { afterEach, beforeEach, expect, it, vi } from "vitest";
import analyzerHtml from "../index.html?raw";
import { MODEL_REQUEST_TIMEOUT_MS } from "../src/ai/request-deadline";

const engines = vi.hoisted(() => ({
  setup: vi.fn(),
  createExtractor: vi.fn(),
}));

vi.mock("../src/firebase", () => ({ setupFirebase: engines.setup }));
vi.mock("../src/ai/model", () => ({ createFirebaseRuleExtractor: engines.createExtractor }));

beforeEach(() => {
  vi.resetModules();
  engines.setup.mockReset().mockReturnValue({ mode: "none", reason: "Fill in .env.local." });
  engines.createExtractor.mockReset();
  document.body.innerHTML = new DOMParser().parseFromString(analyzerHtml, "text/html").body.innerHTML;
});
afterEach(() => vi.restoreAllMocks());

function element<T extends HTMLElement>(id: string): T {
  return document.getElementById(id)! as T;
}

function selectSample(id: string) {
  const select = element<HTMLSelectElement>("sample-select");
  select.value = id;
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

function pasteHtml(html: string) {
  const input = element<HTMLTextAreaElement>("form-html");
  input.value = html;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

it("runs replay with no Firebase calls, highlights a field, and copies and downloads the same fix", async () => {
  await import("../src/main");
  const replay = element<HTMLInputElement>("replay-mode");
  expect(replay.checked).toBe(false);
  expect(replay.disabled).toBe(true);

  selectSample("signup-password");
  expect(replay.disabled).toBe(false);
  replay.click();
  element("analyze").click();
  await vi.waitFor(() => expect(element("inference-summary").textContent).toContain("Replay"));
  expect(engines.createExtractor).not.toHaveBeenCalled();

  const results = element("findings");
  const fix = "Remove ‘optional’ from the label or remove required.";
  expect(results.textContent).toContain(fix);
  const middleName = [...results.querySelectorAll<HTMLButtonElement>("button")]
    .find((button) => button.getAttribute("aria-label")?.includes("Middle name"));
  expect(middleName).toBeDefined();
  middleName!.click();
  expect(element("preview-host").shadowRoot!.querySelector(".selected")?.getAttribute("data-field-id")).toBe("middle-name");

  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  try {
    element("copy-report").click();
    await vi.waitFor(() => expect(element("report-status").textContent).toContain("copied"));
    expect(writeText.mock.calls[0][0]).toContain(`**Suggested fix** ${fix}`);
  } finally {
    Reflect.deleteProperty(navigator, "clipboard");
  }

  const report = await downloadJsonReport();
  expect(report.findings).toContainEqual(expect.objectContaining({ suggestedFix: fix }));
  expect(report).not.toHaveProperty("diagnostics");
});

async function downloadJsonReport() {
  const createObjectURL = vi.fn().mockReturnValue("blob:formcandor");
  const revokeObjectURL = vi.fn();
  const create = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
  const revoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
  Object.defineProperties(URL, {
    createObjectURL: { value: createObjectURL, configurable: true },
    revokeObjectURL: { value: revokeObjectURL, configurable: true },
  });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  try {
    element("download-json").click();
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(blob);
    });
    expect(click).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:formcandor"));
    return JSON.parse(text);
  } finally {
    if (create) Object.defineProperty(URL, "createObjectURL", create);
    else Reflect.deleteProperty(URL, "createObjectURL");
    if (revoke) Object.defineProperty(URL, "revokeObjectURL", revoke);
    else Reflect.deleteProperty(URL, "revokeObjectURL");
  }
}

it("turns replay off when editing a sample and prints the HTML-only state when unconfigured", async () => {
  await import("../src/main");
  selectSample("file-upload");
  const replay = element<HTMLInputElement>("replay-mode");
  replay.click();
  pasteHtml('<label>Code<input id="code" maxlength="10"></label>');

  expect(replay.disabled).toBe(true);
  expect(replay.checked).toBe(false);
  element("analyze").click();
  await vi.waitFor(() => expect(element("inference-summary").textContent).toContain("AI not configured"));
  expect(element("findings").textContent).toContain("Mention the 10-character maximum in the label or help text, or remove maxlength.");
  expect(engines.createExtractor).not.toHaveBeenCalled();
});

it("prepares live inference from Analyze and uses HTML checks after one invalid-output retry", async () => {
  engines.setup.mockReturnValue({ mode: "debug", app: {} });
  const prepare = vi.fn().mockResolvedValue(undefined);
  const extract = vi.fn().mockResolvedValue({ text: "{", inferenceSource: "ON_DEVICE" });
  engines.createExtractor.mockReturnValue({ prepare, extract });

  await import("../src/main");
  pasteHtml('<label>Code<input id="code" maxlength="10"></label>');
  element("analyze").click();

  await vi.waitFor(() => expect(element("findings").textContent)
    .toContain("On-device (Gemini Nano) · HTML checks used for this field"));
  expect(prepare).toHaveBeenCalledBefore(extract);
  expect(extract).toHaveBeenCalledTimes(2);
  expect(element("inference-summary").textContent).toContain("On-device (Gemini Nano): 1 field");
  expect(element("findings").textContent).toContain("Suggested fix");
});

it("shows a neutral note for an invalid field without findings and keeps the reason in JSON", async () => {
  engines.setup.mockReturnValue({ mode: "debug", app: {} });
  const extract = vi.fn().mockResolvedValue({ text: "{", inferenceSource: "ON_DEVICE" });
  engines.createExtractor.mockReturnValue({ prepare: vi.fn().mockResolvedValue(undefined), extract });

  await import("../src/main");
  pasteHtml('<label>Name<input id="name"></label>');
  element("analyze").click();

  const findings = element("findings");
  await vi.waitFor(() => expect(findings.textContent).toContain("No findings"));
  expect(findings.querySelector<HTMLDetailsElement>(".field-details")?.open).toBe(true);
  const note = findings.querySelector(".field-source");
  expect(note?.textContent).toBe("On-device (Gemini Nano) · HTML checks used for this field");
  expect(note?.hasAttribute("title")).toBe(false);
  expect(findings.querySelector(".field-problem")).toBeNull();
  expect(findings.innerHTML).not.toMatch(/model_output_invalid|Invalid JSON/i);

  expect(await downloadJsonReport()).toEqual({
    findings: [],
    diagnostics: [{
      fieldId: "name",
      status: "model_output_invalid",
      reason: expect.stringContaining("Invalid JSON"),
      inferenceSources: ["ON_DEVICE", "ON_DEVICE"],
    }],
  });
});

it("shows the discarded-rule count when the quote gives no evidence for the numeric value", async () => {
  engines.setup.mockReturnValue({ mode: "debug", app: {} });
  const extract = vi.fn().mockResolvedValue({
    text: '{"rules":[{"kind":"length","min":0,"quote":"Confirm password *"}]}',
    inferenceSource: "ON_DEVICE",
  });
  engines.createExtractor.mockReturnValue({ prepare: vi.fn().mockResolvedValue(undefined), extract });

  await import("../src/main");
  pasteHtml('<label>Confirm password *<input type="password" required></label>');
  element("analyze").click();
  await vi.waitFor(() => expect(element("analysis-status").textContent).toContain("1 model rule discarded"));
  expect(element("findings").textContent).toContain("No findings");
});

it("shows a timeout, enables reports, and starts a fresh model on the next analysis", async () => {
  vi.useFakeTimers();
  try {
    let lateResponse!: (value: unknown) => void;
    const firstExtract = vi.fn().mockReturnValue(new Promise((resolve) => { lateResponse = resolve; }));
    const secondExtract = vi.fn().mockResolvedValue({ text: '{"rules":[]}', inferenceSource: "ON_DEVICE" });
    engines.setup.mockReturnValue({ mode: "debug", app: {} });
    engines.createExtractor
      .mockReturnValueOnce({ prepare: vi.fn().mockReturnValue(new Promise(() => {})), extract: firstExtract })
      .mockReturnValueOnce({ prepare: vi.fn().mockResolvedValue(undefined), extract: secondExtract });
    await import("../src/main");
    pasteHtml('<label>Field<input id="field" maxlength="10"></label>');
    const analyze = element<HTMLButtonElement>("analyze");
    analyze.click();

    expect(analyze.disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(MODEL_REQUEST_TIMEOUT_MS);
    expect(analyze.disabled).toBe(false);
    expect(element<HTMLButtonElement>("copy-report").disabled).toBe(false);
    expect(element("analysis-status").textContent).toContain("Model request timed out after 60 seconds");
    expect(element("findings").textContent).toContain("Enforced but not mentioned");

    lateResponse({ text: '{"rules":[]}', inferenceSource: "IN_CLOUD" });
    await vi.advanceTimersByTimeAsync(0);
    expect(element("analysis-status").textContent).toContain("Model request timed out");

    analyze.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(engines.createExtractor).toHaveBeenCalledTimes(2);
    expect(secondExtract).toHaveBeenCalledOnce();
    expect(element("inference-summary").textContent).toContain("On-device (Gemini Nano)");
    expect(element("analysis-status").textContent).not.toContain("timed out");
  } finally {
    vi.useRealTimers();
  }
});
