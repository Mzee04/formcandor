import { InferenceMode, type GenerativeModel } from "firebase/ai";
import type { FirebaseApp } from "firebase/app";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import diagnosticsHtml from "../spike.html?raw";
import { createDownloadModel, createRulesModel, prepareDeviceModel, runRulesPrompt } from "../src/ai/model";
import { sampleInstruction } from "../src/ai/prompt";
import { setupFirebase } from "../src/firebase";
import { mountDiagnostics } from "../src/spike";

vi.mock("../src/ai/model", () => ({
  createDownloadModel: vi.fn(),
  createRulesModel: vi.fn(),
  prepareDeviceModel: vi.fn(),
  runRulesPrompt: vi.fn(),
}));
vi.mock("../src/firebase", () => ({ setupFirebase: vi.fn() }));

const model = {} as GenerativeModel;
const app = {} as FirebaseApp;
const rawRules = JSON.stringify({
  rules: [{ kind: "length", min: 12, max: 20, quote: "12–20 characters" }],
});
const digitRule = { kind: "charset", values: ["digit"], quote: "include a number" };
const emptyRules = '{"rules":[]}';

beforeEach(() => {
  vi.resetAllMocks();
  document.body.innerHTML = new DOMParser().parseFromString(diagnosticsHtml, "text/html").body.innerHTML;
  vi.stubGlobal("LanguageModel", { availability: vi.fn().mockResolvedValue("downloadable") });
  vi.mocked(setupFirebase).mockReturnValue({ mode: "none", reason: "Fill in .env.local." });
  vi.mocked(createDownloadModel).mockReturnValue(model);
  vi.mocked(createRulesModel).mockReturnValue(model);
  vi.mocked(prepareDeviceModel).mockResolvedValue(undefined);
});

afterEach(() => vi.unstubAllGlobals());

function press(id: string) {
  document.querySelector<HTMLButtonElement>(`#${id}`)!.click();
  return document.querySelector<HTMLPreElement>(`#${id}-output`)!;
}

it("reports Chrome and Prompt API availability without a Firebase project", async () => {
  mountDiagnostics();
  const output = press("check-chrome");
  await vi.waitFor(() => expect(output.textContent).toContain("Availability: downloadable"));
  expect(output.textContent).toContain("User agent:");
  expect(output.textContent).toContain("LanguageModel exists: yes");
});

it("prepares the device model and displays progress without a Firebase project", async () => {
  let finishDownload!: () => void;
  vi.mocked(prepareDeviceModel).mockImplementation((_model, progress) => {
    progress?.(0.42);
    return new Promise<void>((resolve) => { finishDownload = resolve; });
  });

  mountDiagnostics();
  const output = press("prepare-device");
  expect(createDownloadModel).toHaveBeenCalledOnce();
  expect(output.textContent).toContain("Download progress: 42%");
  finishDownload();
  await vi.waitFor(() => expect(output.textContent).toContain("On-device model ready (100%)"));
});

it("keeps the on-device-only check from running when the Prompt API is absent", async () => {
  vi.stubGlobal("LanguageModel", undefined);
  vi.mocked(setupFirebase).mockReturnValue({ mode: "debug", app });
  mountDiagnostics();
  const output = press("test-device");

  await vi.waitFor(() => expect(output.textContent).toContain("LanguageModel is unavailable"));
  expect(createRulesModel).not.toHaveBeenCalled();
  expect(runRulesPrompt).not.toHaveBeenCalled();
});

it("shows local results and renders the response as text", async () => {
  vi.mocked(setupFirebase).mockReturnValue({ mode: "debug", app });
  const text = rawRules.replace("12–20 characters", "<img src=x onerror=alert(1)>");
  vi.mocked(runRulesPrompt)
    .mockResolvedValueOnce({ text, inferenceSource: "ON_DEVICE" })
    .mockResolvedValueOnce({ text: emptyRules, inferenceSource: "ON_DEVICE" });

  mountDiagnostics();
  const output = press("test-device");
  await vi.waitFor(() => expect(output.textContent).toContain("Zod: Valid (2 clause responses)"));
  expect(output.textContent).toContain("Inference source: ON_DEVICE");
  expect(output.textContent).toContain("Quote check: 1 model rule discarded");
  expect(output.textContent).toContain(text);
  expect(output.querySelector("img")).toBeNull();
  expect(createRulesModel).toHaveBeenCalledWith(app, InferenceMode.ONLY_ON_DEVICE);
  expect(prepareDeviceModel).toHaveBeenCalledBefore(vi.mocked(runRulesPrompt));
});

it("restores the missing digit rule on device and reports its source", async () => {
  vi.mocked(setupFirebase).mockReturnValue({ mode: "debug", app });
  vi.mocked(runRulesPrompt)
    .mockResolvedValueOnce({ text: rawRules, inferenceSource: "ON_DEVICE" })
    .mockResolvedValueOnce({ text: emptyRules, inferenceSource: "ON_DEVICE" });

  mountDiagnostics();
  const output = press("test-device");
  await vi.waitFor(() => expect(output.textContent).toContain("Sample coverage: Pass"));
  expect(output.textContent).toContain("Pattern fallback: 1 rule");
  expect(output.textContent).toContain('"source": "pattern"');
  expect(output.textContent).toContain('"quote": "include a number"');
});

it("shows both hybrid routes without waiting for a model download", async () => {
  vi.mocked(setupFirebase).mockReturnValue({ mode: "debug", app });
  vi.mocked(prepareDeviceModel).mockImplementation(() => new Promise<void>(() => {}));
  vi.mocked(runRulesPrompt)
    .mockResolvedValueOnce({ text: rawRules, inferenceSource: "IN_CLOUD" })
    .mockResolvedValueOnce({ text: `{"rules":[${JSON.stringify(digitRule)}]}`, inferenceSource: "ON_DEVICE" });

  mountDiagnostics();
  const output = press("test-hybrid");
  await vi.waitFor(() => expect(output.textContent).toContain("Inference source: MIXED (IN_CLOUD, ON_DEVICE)"));
  expect(output.textContent).toContain("Sample coverage: Pass");
  expect(output.textContent).toContain("Pattern fallback: 0 rules");
  expect(createRulesModel).toHaveBeenCalledWith(app, InferenceMode.PREFER_ON_DEVICE);
  expect(prepareDeviceModel).toHaveBeenCalledBefore(vi.mocked(runRulesPrompt));
});

it("keeps the cloud-only comparison as one call with the full sample", async () => {
  vi.mocked(setupFirebase).mockReturnValue({ mode: "debug", app });
  const text = JSON.stringify({ rules: [...JSON.parse(rawRules).rules, digitRule] });
  vi.mocked(runRulesPrompt).mockResolvedValue({ text, inferenceSource: "IN_CLOUD" });

  mountDiagnostics();
  const output = press("test-cloud");
  await vi.waitFor(() => expect(output.textContent).toContain("Sample coverage: Pass"));
  expect(output.textContent).toContain("Inference source: IN_CLOUD");
  expect(runRulesPrompt).toHaveBeenCalledOnce();
  const [, prompt] = vi.mocked(runRulesPrompt).mock.calls[0];
  expect(JSON.parse(prompt.split("\n").at(-2)!)).toBe(sampleInstruction);
});

it("shows a cloud error with credentials redacted", async () => {
  const secret = "local-only-test-value";
  vi.stubEnv("VITE_FIREBASE_API_KEY", secret);
  vi.mocked(setupFirebase).mockReturnValue({ mode: "debug", app });
  vi.mocked(runRulesPrompt).mockRejectedValue(new Error(`Request rejected for key ${secret}`));

  try {
    mountDiagnostics();
    const output = press("test-cloud");
    await vi.waitFor(() => expect(output.textContent).toContain("Request rejected for key [redacted]"));
    expect(output.textContent).not.toContain(secret);
    expect(createRulesModel).toHaveBeenCalledWith(app, InferenceMode.ONLY_IN_CLOUD);
    expect(prepareDeviceModel).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});
