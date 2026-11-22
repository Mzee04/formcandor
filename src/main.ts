import setupGuide from "../README.md?url";
import { createFirebaseRuleExtractor } from "./ai/model";
import { analyzeFields, type Analysis, type AnalysisEngine } from "./analysis";
import { getLanguageModel } from "./chrome";
import { describeError } from "./diagnostic-error";
import { parseFormDocument } from "./extract/dom";
import { setupFirebase, type FirebaseSetup } from "./firebase";
import { buildJsonReport, buildMarkdownReport } from "./report/report";
import { samples } from "./samples";
import { inferenceSummary, showFindings } from "./ui/findings";
import { createPreview } from "./ui/preview";

export function mountAnalyzer() {
  const html = document.querySelector<HTMLTextAreaElement>("#form-html")!;
  const sample = document.querySelector<HTMLSelectElement>("#sample-select")!;
  const replay = document.querySelector<HTMLInputElement>("#replay-mode")!;
  const analyze = document.querySelector<HTMLButtonElement>("#analyze")!;
  const copy = document.querySelector<HTMLButtonElement>("#copy-report")!;
  const download = document.querySelector<HTMLButtonElement>("#download-json")!;
  const prepare = document.querySelector<HTMLButtonElement>("#prepare-model")!;
  const progress = document.querySelector<HTMLProgressElement>("#model-progress")!;
  const preview = createPreview(document.querySelector<HTMLElement>("#preview-host")!);
  const status = document.querySelector<HTMLElement>("#analysis-status")!;
  const reportStatus = document.querySelector<HTMLElement>("#report-status")!;
  const results = document.querySelector<HTMLElement>("#findings")!;
  const badge = document.querySelector<HTMLElement>("#inference-summary")!;
  const deviceStatus = document.querySelector<HTMLElement>("#device-status")!;
  const deviceMessage = document.querySelector<HTMLElement>("#device-message")!;
  const appCheck = document.querySelector<HTMLElement>("#app-check-status")!;
  document.querySelector<HTMLAnchorElement>("#setup-guide")!.href = setupGuide;
  for (const { id, label } of samples) sample.add(new Option(label, id));

  const simulateNoNano = import.meta.env.DEV
    && new URLSearchParams(window.location.search).get("simulateNoNano") === "1";
  if (simulateNoNano) {
    // Firebase's Chrome adapter reads this same method when choosing an inference path.
    const languageModel = getLanguageModel();
    if (languageModel) languageModel.availability = async () => "unavailable";
  }

  let setup: FirebaseSetup;
  try {
    setup = setupFirebase();
  } catch (error) {
    setup = { mode: "none", reason: describeError(error) };
  }
  appCheck.textContent = `App Check: ${setup.mode}`;
  if (setup.mode === "none") appCheck.title = setup.reason;

  let busy = false;
  let report: Analysis | undefined;
  let live: ReturnType<typeof createFirebaseRuleExtractor> | undefined;
  let modelPreparation: Promise<void> | undefined;
  let availability = "checking";

  function activeSample() {
    return samples.find(({ id, html: source, replay: data }) => id === sample.value && source === html.value && data);
  }

  function updateControls() {
    html.disabled = busy;
    sample.disabled = busy;
    replay.disabled = busy || activeSample() === undefined;
    if (!activeSample()) replay.checked = false;
    analyze.disabled = busy || !html.value.trim();
    analyze.textContent = busy ? "Analyzing…" : "Analyze form";
    copy.disabled = busy || !report;
    download.disabled = busy || !report;
    results.setAttribute("aria-busy", String(busy));
    prepare.disabled = Boolean(modelPreparation);
    prepare.hidden = setup.mode === "none" || !["downloadable", "downloading"].includes(availability);
  }

  function resetResults() {
    report = undefined;
    badge.hidden = true;
    badge.textContent = "";
    reportStatus.textContent = "";
    status.textContent = "";
    const empty = document.createElement("div");
    empty.className = "empty-results";
    const heading = document.createElement("h3");
    heading.textContent = "Ready to analyze";
    const guidance = document.createElement("p");
    guidance.textContent = "Paste HTML or choose a sample, then analyze the form.";
    empty.append(heading, guidance);
    results.replaceChildren(empty);
    preview.clear();
    updateControls();
  }

  async function checkAvailability() {
    try {
      const languageModel = getLanguageModel();
      availability = typeof languageModel?.availability === "function"
        ? await languageModel.availability() : "unavailable";
    } catch {
      availability = "unavailable";
    }
    deviceStatus.textContent = `On-device: ${availability}${simulateNoNano ? " (simulated)" : ""}`;
    deviceStatus.dataset.availability = availability;
    updateControls();
  }

  function prepareModel(extractor: ReturnType<typeof createFirebaseRuleExtractor>) {
    if (modelPreparation) return;

    deviceMessage.textContent = "";
    deviceMessage.hidden = true;
    const pending = extractor.prepare((fraction) => {
      if (live !== extractor) return;
      progress.hidden = false;
      progress.value = Math.round(fraction * 100);
      deviceMessage.textContent = `Model download: ${progress.value}%`;
      deviceMessage.hidden = false;
    });
    modelPreparation = pending;
    updateControls();
    void pending.then(() => {
      if (modelPreparation !== pending) return;
      if (!progress.hidden) {
        progress.value = 100;
        deviceMessage.textContent = "Model download: 100%";
      }
    }, (error: unknown) => {
      if (modelPreparation !== pending) return;
      progress.hidden = true;
      deviceMessage.textContent = `On-device preparation: ${describeError(error)}`;
      deviceMessage.hidden = false;
    }).finally(() => {
      if (modelPreparation !== pending) return;
      modelPreparation = undefined;
      void checkAvailability();
    });
  }

  sample.addEventListener("change", () => {
    const selected = samples.find(({ id }) => id === sample.value);
    if (selected) html.value = selected.html;
    resetResults();
  });
  html.addEventListener("input", () => {
    if (!activeSample()) sample.value = "";
    resetResults();
  });
  replay.addEventListener("change", resetResults);
  prepare.addEventListener("click", () => {
    if (setup.mode === "none") return;
    try {
      live ??= createFirebaseRuleExtractor(setup.app);
      prepareModel(live);
    } catch (error) {
      deviceMessage.textContent = describeError(error);
      deviceMessage.hidden = false;
    }
  });

  analyze.addEventListener("click", async () => {
    if (busy || !html.value.trim()) return;
    const selected = activeSample();
    resetResults();
    busy = true;
    status.textContent = "Reading the form…";
    updateControls();

    try {
      let engine: AnalysisEngine;
      if (replay.checked && selected?.replay) {
        engine = { mode: "replay", data: selected.replay };
      } else if (setup.mode === "none") {
        engine = { mode: "html_only" };
      } else {
        live ??= createFirebaseRuleExtractor(setup.app);
        prepareModel(live);
        engine = { mode: "live", extractor: live };
      }

      const parsed = parseFormDocument(html.value);
      if (parsed.fields.length) preview.render(parsed);
      report = await analyzeFields(parsed.fields, engine, (done, total) => {
        status.textContent = `Checked ${done} of ${total} fields…`;
      });
      preview.setFindings(report.findings);
      showFindings(results, report, (id) => preview.highlight(id));
      badge.textContent = inferenceSummary(report);
      badge.hidden = false;
      const timeout = report.fields.find(({ status }) => status === "model_request_timed_out");
      if (timeout) {
        live = undefined;
        modelPreparation = undefined;
        progress.hidden = true;
        deviceMessage.hidden = true;
      }
      const count = report.findings.length;
      const dropped = report.droppedCount;
      status.textContent = [
        `${count} ${count === 1 ? "finding" : "findings"} across ${parsed.fields.length} ${parsed.fields.length === 1 ? "field" : "fields"}.`,
        dropped ? `${dropped} model ${dropped === 1 ? "rule discarded" : "rules discarded"} because the quote was missing or did not support the rule type or values.` : "",
        timeout ? `${timeout.detail} Showing HTML checks where model results were unavailable.` : "",
        setup.mode === "none" && engine.mode === "html_only" ? setup.reason : "",
      ].filter(Boolean).join(" ");
    } catch (error) {
      status.textContent = `Analysis could not finish. ${describeError(error)}`;
    } finally {
      busy = false;
      updateControls();
    }
  });

  copy.addEventListener("click", async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(buildMarkdownReport(report.findings));
      reportStatus.textContent = "Markdown report copied.";
    } catch {
      reportStatus.textContent = "Clipboard access was unavailable. You can still download the JSON report.";
    }
  });

  download.addEventListener("click", () => {
    if (!report) return;
    const file = new Blob([buildJsonReport(report.findings, report.fields)], { type: "application/json" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = "formcandor-report.json";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    reportStatus.textContent = "JSON report downloaded.";
  });

  resetResults();
  void checkAvailability();
}

mountAnalyzer();
