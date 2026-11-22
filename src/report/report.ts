import type { FieldAnalysis } from "../analysis";
import type { Finding } from "../compare/comparator";

function escapeMarkdown(text: string): string {
  return text.replace(/\s+/g, " ").trim()
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replace(/[\\`*_{}\[\]()#+!|~]/g, "\\$&");
}

export function buildMarkdownReport(findings: readonly Finding[]): string {
  const blocks = findings.map((finding) => {
    const { fieldId, severity, type, quote, source, enforced, explanation, suggestedFix } = finding;
    return [
      `## ${escapeMarkdown(fieldId)} · ${severity} · ${type.replaceAll("_", " ")}`,
      quote ? `- Says “${escapeMarkdown(quote)}”` : "- Copy has no matching instruction",
      ...(source ? [`- Rule source \`${source}\``] : []),
      enforced.length > 0 ? `- HTML ${enforced.map(escapeMarkdown).join(", ")}` : "- HTML has no comparable attribute",
      `- ${escapeMarkdown(explanation)}`,
      `- **Suggested fix** ${escapeMarkdown(suggestedFix)}`,
    ].join("\n");
  });
  const body = blocks.length > 0 ? blocks.join("\n\n") : "No findings.";
  return `# FormCandor report\n\n${body}\n`;
}

export function buildJsonReport(
  findings: readonly Finding[],
  fields: readonly FieldAnalysis[] = [],
): string {
  const diagnostics = fields
    .filter(({ status }) => status === "model_output_invalid")
    .map(({ field, status, detail, inferenceSources }) => ({
      fieldId: field.fieldId,
      status,
      reason: detail,
      inferenceSources,
    }));
  const report = { findings, ...(diagnostics.length > 0 ? { diagnostics } : {}) };
  return `${JSON.stringify(report, null, 2)}\n`;
}
