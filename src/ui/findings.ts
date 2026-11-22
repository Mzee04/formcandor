import type { Analysis, FieldAnalysis } from "../analysis";
import type { Finding } from "../compare/comparator";
import { fieldLabel, findingNames, inferenceLabel } from "./presentation";

function textElement<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, className: string, text?: string) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function titledLine(label: string, value: string) {
  const paragraph = textElement("p", "finding-line");
  paragraph.append(textElement("strong", "", label), " ", document.createTextNode(value));
  return paragraph;
}

const requestProblems: Partial<Record<FieldAnalysis["status"], string>> = {
  model_request_failed: "Model request failed",
  model_request_timed_out: "Model request timed out",
};

function statusForField(analysis: FieldAnalysis) {
  const source = inferenceLabel(analysis);
  if (analysis.status === "model_output_invalid") {
    const note = "HTML checks used for this field";
    return textElement("p", "field-source", analysis.inferenceSources.length ? `${source} · ${note}` : note);
  }

  const status = textElement("p", "field-source", source);
  const problem = requestProblems[analysis.status];
  if (problem) {
    status.append(textElement("span", "field-problem", ` · ${problem}`));
    if (analysis.detail) status.title = analysis.detail;
  }
  return status;
}

function findingCard(finding: Finding, label: string, onHighlight: (id: string) => void) {
  const article = textElement("article", "finding");
  const button = textElement("button", "finding-toggle");
  button.type = "button";
  button.setAttribute("aria-label", `Show ${label} in preview. ${findingNames[finding.type]}.`);
  const severity = finding.severity[0].toUpperCase() + finding.severity.slice(1);
  button.append(
    textElement("span", `severity severity-${finding.severity}`, severity),
    textElement("span", "finding-title", findingNames[finding.type]),
    textElement("span", "finding-arrow", "↗"),
  );
  button.querySelector(".finding-arrow")?.setAttribute("aria-hidden", "true");
  button.addEventListener("click", () => onHighlight(finding.fieldId));

  article.append(
    button,
    titledLine("Says", finding.quote ? `“${finding.quote}”` : "No matching instruction found"),
    titledLine("Enforces", finding.enforced.length ? finding.enforced.join(" · ") : "No comparable HTML attribute"),
    textElement("p", "finding-explanation", finding.explanation),
    titledLine("Suggested fix", finding.suggestedFix),
  );
  if (finding.source) article.append(textElement("p", "field-source", `Rule source · ${finding.source}`));
  return article;
}

export function inferenceSummary(analysis: Analysis): string {
  if (analysis.mode === "replay") return "Replay — recorded model output, no live model call";
  if (analysis.mode === "html_only") return "AI not configured — showing HTML rules only";

  const counts = { device: 0, cloud: 0, mixed: 0, unknown: 0 };
  for (const { inferenceSources } of analysis.fields) {
    const sources = new Set(inferenceSources);
    if (sources.has("ON_DEVICE") && sources.has("IN_CLOUD")) counts.mixed++;
    else if (sources.has("ON_DEVICE")) counts.device++;
    else if (sources.has("IN_CLOUD")) counts.cloud++;
    else if (sources.has("UNREPORTED")) counts.unknown++;
  }
  const badges: [string, number][] = [
    ["On-device (Gemini Nano)", counts.device], ["Cloud fallback", counts.cloud],
    ["Mixed on-device and cloud", counts.mixed], ["Source unreported", counts.unknown],
  ];
  return badges.filter(([, count]) => count > 0)
    .map(([label, count]) => `${label}: ${count} ${count === 1 ? "field" : "fields"}`).join(" · ")
    || "No model response recorded";
}

export function showFindings(parent: HTMLElement, analysis: Analysis, onHighlight: (id: string) => void) {
  parent.replaceChildren();
  const grouped = new Map<string, Finding[]>();
  for (const finding of analysis.findings) {
    const group = grouped.get(finding.fieldId) ?? [];
    group.push(finding);
    grouped.set(finding.fieldId, group);
  }

  const fieldsById = new Map(analysis.fields.map((item) => [item.field.fieldId, item]));
  for (const [id, findings] of grouped) {
    const outcome = fieldsById.get(id)!;
    const label = fieldLabel(outcome.field);
    const group = textElement("section", "finding-group");
    const heading = textElement("div", "field-heading");
    heading.append(textElement("h3", "", label), statusForField(outcome));
    group.append(heading, ...findings.map((finding) => findingCard(finding, label, onHighlight)));
    parent.append(group);
  }

  if (grouped.size === 0) {
    const empty = textElement("div", "empty-results");
    empty.append(
      textElement("h3", "", analysis.fields.length ? "No findings" : "No form fields found"),
      textElement("p", "", analysis.fields.length
        ? "The available rules revealed no discrepancies."
        : "Paste HTML with an input, text area, or select to analyze it."),
    );
    parent.append(empty);
  }

  const remaining = analysis.fields.filter(({ field }) => !grouped.has(field.fieldId));
  if (remaining.length > 0) {
    const list = textElement("ul", "remaining-fields");
    for (const outcome of remaining) {
      const item = textElement("li", "");
      item.append(textElement("strong", "", fieldLabel(outcome.field)), statusForField(outcome));
      list.append(item);
    }
    const details = textElement("details", "field-details");
    details.open = remaining.some(({ status }) =>
      status === "model_output_invalid" || requestProblems[status] !== undefined,
    );
    details.append(textElement("summary", "", `Field details (${remaining.length})`), list);
    parent.append(details);
  }
}
