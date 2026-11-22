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
import { withModelDeadline } from "./request-deadline";

export function createRulesModel(
  app: FirebaseApp,
  mode: InferenceMode = InferenceMode.PREFER_ON_DEVICE,
  deviceSessionSignal?: AbortSignal,
): GenerativeModel {
  const params: HybridParams = { mode };
  if (mode !== InferenceMode.ONLY_IN_CLOUD) {
    params.onDeviceParams = {
      createOptions: {
        expectedInputs: [{ type: "text", languages: ["en"] }],
        expectedOutputs: [{ type: "text", languages: ["en"] }],
        ...(deviceSessionSignal ? { signal: deviceSessionSignal } : {}),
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

export function runRulesPrompt(
  model: GenerativeModel,
  prompt: string,
  signal?: AbortSignal,
): Promise<RulePromptResult> {
  async function request(requestSignal: AbortSignal): Promise<RulePromptResult> {
    const { response } = await model.generateContent(prompt, { signal: requestSignal });
    const source = response.inferenceSource;
    const inferenceSource = source === InferenceSource.ON_DEVICE
      ? "ON_DEVICE"
      : source === InferenceSource.IN_CLOUD ? "IN_CLOUD" : "UNREPORTED";

    return { text: response.text(), inferenceSource };
  }

  return signal ? request(signal) : withModelDeadline(request);
}

export interface RuleExtractor {
  extract(prompt: string, signal: AbortSignal): Promise<RulePromptResult>;
}

export function createFirebaseRuleExtractor(app: FirebaseApp) {
  const deviceSessions = new AbortController();
  const model = createRulesModel(app, InferenceMode.PREFER_ON_DEVICE, deviceSessions.signal);
  return {
    prepare: (onProgress: (fraction: number) => void) => prepareDeviceModel(model, onProgress),
    async extract(prompt: string, signal: AbortSignal) {
      signal.throwIfAborted();
      // Firebase forwards the request signal to HTTP. The Prompt API uses a session signal.
      const cancelDevice = () => deviceSessions.abort(signal.reason);
      signal.addEventListener("abort", cancelDevice, { once: true });
      try {
        return await runRulesPrompt(model, prompt, signal);
      } finally {
        signal.removeEventListener("abort", cancelDevice);
      }
    },
  } satisfies RuleExtractor & { prepare(onProgress: (fraction: number) => void): Promise<void> };
}
