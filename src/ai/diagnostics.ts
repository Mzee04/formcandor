import { sampleInstruction } from "./prompt";
import { filterQuotedRules } from "./quotes";
import { parseModelText, type StatedRule } from "./schema";

export function validateDiagnosticSample(text: string) {
  const result = parseModelText(text);
  if (!result.ok) return { zod: result.message };

  const { rules, droppedCount } = filterQuotedRules(result.rules, [sampleInstruction]);
  const count = result.rules.length;
  return {
    zod: `Valid (${count} ${count === 1 ? "rule" : "rules"})`,
    sample: diagnosticSampleCoverage(rules, droppedCount),
  };
}

export function diagnosticSampleCoverage(rules: readonly StatedRule[], droppedCount = 0): string {
  const length = rules.find((rule) =>
    rule.kind === "length" && rule.min === 12 && rule.max === 20 && rule.quote.includes("12–20"),
  );
  const digit = rules.find((rule) =>
    rule.kind === "charset" && rule.values.length === 1 && rule.values[0] === "digit" && rule.quote.includes("include a number"),
  );

  const issues = [
    !length && "Missing the length rule with min 12 and max 20.",
    !digit && "Missing a separate charset rule for the required digit.",
    rules.length > 2 && "Unexpected rules in the fixed sample.",
    droppedCount > 0 && `${droppedCount} model rule(s) discarded because the quote was missing or did not support the rule type or values.`,
  ].filter(Boolean);

  return issues.length > 0 ? `Invalid\n${issues.join("\n")}` : "Pass (length and digit requirements)";
}
