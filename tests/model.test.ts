import {
  getAI,
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
  GoogleAIBackend,
  type GenerativeModel,
  type HybridParams,
} from "firebase/ai";
import type { FirebaseApp } from "firebase/app";
import { afterEach, expect, it, vi } from "vitest";
import { createFirebaseRuleExtractor, createRulesModel, runRulesPrompt } from "../src/ai/model";
import { MODEL_REQUEST_TIMEOUT_MS, ModelRequestTimeoutError, withModelDeadline } from "../src/ai/request-deadline";
import { firebaseRulesSchema } from "../src/ai/schema";

vi.mock("firebase/ai", async (importActual) => ({
  ...await importActual<typeof import("firebase/ai")>(),
  getAI: vi.fn(),
  getGenerativeModel: vi.fn(),
}));

afterEach(() => vi.unstubAllEnvs());

it("configures equivalent structured output for both inference paths", () => {
  const app = {} as FirebaseApp;
  vi.stubEnv("VITE_CLOUD_MODEL", "");

  createRulesModel(app);

  expect(getAI).toHaveBeenCalledWith(app, { backend: expect.any(GoogleAIBackend) });
  expect(getGenerativeModel).toHaveBeenLastCalledWith(undefined, {
    mode: InferenceMode.PREFER_ON_DEVICE,
    onDeviceParams: expect.objectContaining({
      createOptions: expect.objectContaining({
        expectedInputs: [{ type: "text", languages: ["en"] }],
        expectedOutputs: [{ type: "text", languages: ["en"] }],
      }),
      promptOptions: { responseConstraint: firebaseRulesSchema },
    }),
    inCloudParams: {
      model: "gemini-3.5-flash-lite",
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: firebaseRulesSchema,
      },
    },
  });
});

it.each([
  [InferenceSource.ON_DEVICE, "ON_DEVICE"],
  [InferenceSource.IN_CLOUD, "IN_CLOUD"],
  [undefined, "UNREPORTED"],
])("displays the SDK's reported inference source (%s)", async (sdkSource, label) => {
  const generateContent = vi.fn().mockResolvedValue({
    response: { inferenceSource: sdkSource, text: () => '{"rules":[]}' },
  });
  const model = { generateContent } as unknown as GenerativeModel;
  const result = await runRulesPrompt(model, "test prompt");
  expect(result).toEqual({ text: '{"rules":[]}', inferenceSource: label });
  expect(generateContent).toHaveBeenCalledWith("test prompt", { signal: expect.any(AbortSignal) });
});

it("ends a stalled model call and aborts both the request and the Chrome session", async () => {
  vi.useFakeTimers();
  try {
    const generateContent = vi.fn().mockReturnValue(new Promise(() => {}));
    vi.mocked(getGenerativeModel).mockReturnValue({ generateContent } as unknown as GenerativeModel);
    const extractor = createFirebaseRuleExtractor({} as FirebaseApp);
    const params = vi.mocked(getGenerativeModel).mock.lastCall![1] as HybridParams;
    const sessionSignal = params.onDeviceParams?.createOptions?.signal;
    expect(sessionSignal?.aborted).toBe(false);

    const pending = withModelDeadline((signal) => extractor.extract("test prompt", signal));
    const failure = expect(pending).rejects.toBeInstanceOf(ModelRequestTimeoutError);
    const requestSignal = generateContent.mock.lastCall![1].signal as AbortSignal;
    await vi.advanceTimersByTimeAsync(MODEL_REQUEST_TIMEOUT_MS - 1);
    expect(requestSignal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await failure;
    expect(requestSignal.aborted).toBe(true);
    expect(sessionSignal?.aborted).toBe(true);
  } finally {
    vi.mocked(getGenerativeModel).mockReset();
    vi.useRealTimers();
  }
});
