import {
  getAI,
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
  GoogleAIBackend,
  type GenerativeModel,
} from "firebase/ai";
import type { FirebaseApp } from "firebase/app";
import { afterEach, expect, it, vi } from "vitest";
import { createRulesModel, runRulesPrompt } from "../src/ai/model";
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
  expect(generateContent).toHaveBeenCalledWith("test prompt");
});
