import { InferenceMode, type GenerativeModel } from "firebase/ai";
import { extractClauseRules } from "./ai/clauses";
import { createDownloadModel, createRulesModel, prepareDeviceModel, runRulesPrompt } from "./ai/model";
import { buildExtractionPrompt, sampleInstruction } from "./ai/prompt";
import { diagnosticSampleCoverage, validateDiagnosticSample } from "./ai/diagnostics";
import { getLanguageModel, requireLanguageModel } from "./chrome";
import { describeError, redactDiagnosticText } from "./diagnostic-error";
import { setupFirebase, type FirebaseSetup } from "./firebase";

export function mountDiagnostics(): void {
  const appCheckStatus = document.querySelector<HTMLElement>("#app-check-status")!;
  const progress = document.querySelector<HTMLProgressElement>("#download-progress")!;
  const hybridNote = document.querySelector<HTMLElement>("#hybrid-note")!;

  let setup: FirebaseSetup;
  try {
    setup = setupFirebase();
  } catch (error) {
    setup = { mode: "none", reason: describeError(error) };
  }

  appCheckStatus.textContent = setup.mode === "none"
    ? `App Check: none. ${setup.reason}`
    : `App Check: ${setup.mode}`;

  let deviceModel: GenerativeModel | undefined;
  function cloudResultText({ text, inferenceSource }: Awaited<ReturnType<typeof runRulesPrompt>>) {
    const { zod, sample } = validateDiagnosticSample(text);
    const status = [`Inference source: ${inferenceSource}`, `Zod: ${zod}`];
    if (sample) status.push(`Sample coverage: ${sample}`);
    return redactDiagnosticText([...status, "", "Raw response", text].join("\n"));
  }

  async function clauseResultText(model: GenerativeModel): Promise<string> {
    const { results, rules, droppedCount } = await extractClauseRules(
      sampleInstruction, (prompt, signal) => runRulesPrompt(model, prompt, signal),
    );
    const sources = [...new Set(results.map(({ response }) => response.inferenceSource))];
    const inferenceSource = sources.length > 1 ? `MIXED (${sources.join(", ")})` : sources[0] ?? "UNREPORTED";
    const errors = results.flatMap(({ parsed }, index) => parsed.ok ? [] : [`Clause ${index + 1} · ${parsed.message}`]);
    const patternCount = rules.filter((rule) => rule.source === "pattern").length;
    const status = [
      `Inference source: ${inferenceSource}`,
      errors.length ? "Zod: Invalid clause response" : `Zod: Valid (${results.length} clause responses)`,
      ...errors,
      `Sample coverage: ${diagnosticSampleCoverage(rules)}`,
      `Quote check: ${droppedCount} model ${droppedCount === 1 ? "rule" : "rules"} discarded`,
      `Pattern fallback: ${patternCount} ${patternCount === 1 ? "rule" : "rules"}`,
    ];
    const raw = results.map(({ clause, response }, index) =>
      `Clause ${index + 1} · ${response.inferenceSource}\n${clause}\n${response.text}`,
    );
    return redactDiagnosticText([
      ...status, "", "Accepted rules", JSON.stringify({ rules }, null, 2), "", "Raw responses", raw.join("\n\n"),
    ].join("\n"));
  }

  function bind(id: string, operation: (output: HTMLPreElement) => Promise<void>) {
    const button = document.querySelector<HTMLButtonElement>(`#${id}`)!;
    const output = document.querySelector<HTMLPreElement>(`#${id}-output`)!;

    button.addEventListener("click", async () => {
      button.disabled = true;
      output.hidden = false;
      output.textContent = "";
      try {
        await operation(output);
      } catch (error) {
        const prior = output.textContent;
        output.textContent = [prior, describeError(error)].filter(Boolean).join("\n");
      } finally {
        button.disabled = false;
      }
    });
  }

  bind("check-chrome", async (output) => {
    const languageModel = getLanguageModel();
    const version = navigator.userAgent.match(/\bChrome\/([\d.]+)/)?.[1] ?? "unreported";
    output.textContent = [
      `Chrome version (user agent): ${version}`,
      `User agent: ${navigator.userAgent}`,
      `LanguageModel exists: ${languageModel ? "yes" : "no"}`,
    ].join("\n");
    const availability = typeof languageModel?.availability === "function"
      ? await languageModel.availability()
      : "unavailable (Prompt API unavailable)";
    output.textContent += `\nAvailability: ${availability}`;
  });

  bind("prepare-device", async (output) => {
    requireLanguageModel();
    deviceModel ??= setup.mode === "none"
      ? createDownloadModel()
      : createRulesModel(setup.app, InferenceMode.ONLY_ON_DEVICE);

    progress.hidden = false;
    progress.value = 0;
    output.textContent = "Preparing on-device model…";
    try {
      await prepareDeviceModel(deviceModel, (fraction) => {
        progress.value = Math.round(fraction * 100);
        output.textContent = `Download progress: ${progress.value}%`;
      });
      progress.value = 100;
      output.textContent = "On-device model ready (100%).";
    } catch (error) {
      progress.hidden = true;
      output.textContent = "";
      throw error;
    }
  });

  bind("test-device", async (output) => {
    requireLanguageModel();
    if (setup.mode === "none") throw new Error(setup.reason);

    deviceModel ??= createRulesModel(setup.app, InferenceMode.ONLY_ON_DEVICE);
    output.textContent = "Running on-device test…";
    await prepareDeviceModel(deviceModel, (fraction) => {
      output.textContent = `Download progress: ${Math.round(fraction * 100)}%`;
    });
    output.textContent = await clauseResultText(deviceModel);
  });

  let hybridPreparation: Promise<void> | undefined;
  bind("test-hybrid", async (output) => {
    if (setup.mode === "none") throw new Error(setup.reason);

    const model = createRulesModel(setup.app, InferenceMode.PREFER_ON_DEVICE);
    hybridNote.textContent = "";
    // Let the SDK choose a path while Chrome is still preparing the device model.
    const preparation = prepareDeviceModel(model);
    hybridPreparation = preparation;
    void preparation.catch((error: unknown) => {
      if (hybridPreparation === preparation) {
        hybridNote.textContent = `On-device preparation: ${describeError(error)}`;
      }
    });

    output.textContent = "Running hybrid test…";
    output.textContent = await clauseResultText(model);
  });

  bind("test-cloud", async (output) => {
    if (setup.mode === "none") throw new Error(setup.reason);

    const model = createRulesModel(setup.app, InferenceMode.ONLY_IN_CLOUD);
    output.textContent = "Running cloud test…";
    output.textContent = cloudResultText(await runRulesPrompt(model, buildExtractionPrompt(sampleInstruction)));
  });
}
