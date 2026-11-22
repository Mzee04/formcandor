import type { FieldAnalysis } from "../analysis";
import type { FindingType } from "../compare/comparator";
import type { FieldRecord } from "../extract/dom";

export const findingNames: Record<FindingType, string> = {
  contradiction: "Contradiction",
  enforced_not_mentioned: "Enforced but not mentioned",
  mentioned_not_enforced: "Mentioned but not enforced",
  unverifiable: "Needs manual review",
};

export function fieldLabel(field: FieldRecord): string {
  const label = field.snippets.find(({ sourceKind }) => sourceKind === "label" || sourceKind === "aria")?.text;
  return label || field.attributes.name?.trim() || field.fieldId;
}

export function inferenceLabel(field: FieldAnalysis): string {
  const sources = new Set(field.inferenceSources);
  const labels = [
    sources.has("ON_DEVICE") && "On-device (Gemini Nano)",
    sources.has("IN_CLOUD") && "Cloud fallback",
    sources.has("UNREPORTED") && "Source unreported",
  ].filter(Boolean);
  return labels.length > 0 ? labels.join(" + ") : field.status === "replay" ? "Replay" : "HTML only";
}
