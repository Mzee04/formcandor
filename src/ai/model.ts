import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  InferenceSource,
  type GenerativeModel,
  type HybridParams,
} from "firebase/ai";
import { initializeApp, type FirebaseApp } from "firebase/app";
import { extractionInstruction } from "./prompt";
import { firebaseRulesSchema } from "./schema";

export function createRulesModel(
  app: FirebaseApp,
  mode: InferenceMode = InferenceMode.PREFER_ON_DEVICE,
): GenerativeModel {
  const params: HybridParams = { mode };
  if (mode !== InferenceMode.ONLY_IN_CLOUD) {
    params.onDeviceParams = {
      createOptions: {
        expectedInputs: [{ type: "text", languages: ["en"] }],
        expectedOutputs: [{ type: "text", languages: ["en"] }],
        initialPrompts: [{
          role: "system",
          content: [{ type: "text", value: extractionInstruction }],
        }],
      },
      promptOptions: { responseConstraint: firebaseRulesSchema },
    };
  }

  if (mode !== InferenceMode.ONLY_ON_DEVICE) {
    params.inCloudParams = {
      model: import.meta.env.VITE_CLOUD_MODEL?.trim() || "gemini-3.5-flash-lite",
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: firebaseRulesSchema,
      },
    };
  }

  const ai = getAI(app, { backend: new GoogleAIBackend() });
  return getGenerativeModel(ai, params);
}

export function prepareDeviceModel(
  model: GenerativeModel,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  return model.initializeDeviceModel(onProgress);
}

export function createDownloadModel(): GenerativeModel {
  // The SDK requires these fields at construction. This model only prepares Chrome's download.
  const app = initializeApp({
    apiKey: "local-download-only",
    projectId: "formcandor-local",
    appId: "formcandor-local",
  }, "formcandor-download");

  return createRulesModel(app, InferenceMode.ONLY_ON_DEVICE);
}

export interface RulePromptResult {
  text: string;
  inferenceSource: "ON_DEVICE" | "IN_CLOUD" | "UNREPORTED";
}

export async function runRulesPrompt(model: GenerativeModel, prompt: string): Promise<RulePromptResult> {
  const { response } = await model.generateContent(prompt);
  const source = response.inferenceSource;
  const inferenceSource = source === InferenceSource.ON_DEVICE
    ? "ON_DEVICE"
    : source === InferenceSource.IN_CLOUD ? "IN_CLOUD" : "UNREPORTED";

  return { text: response.text(), inferenceSource };
}

export interface RuleExtractor {
  extract(prompt: string): Promise<RulePromptResult>;
}

export function createFirebaseRuleExtractor(app: FirebaseApp) {
  const model = createRulesModel(app, InferenceMode.PREFER_ON_DEVICE);
  return {
    prepare: (onProgress: (fraction: number) => void) => prepareDeviceModel(model, onProgress),
    extract: (prompt: string) => runRulesPrompt(model, prompt),
  } satisfies RuleExtractor & { prepare(onProgress: (fraction: number) => void): Promise<void> };
}
