import { extractClauseRules } from "./ai/clauses";
import type { RuleExtractor, RulePromptResult } from "./ai/model";
import { filterQuotedRules } from "./ai/quotes";
import { ModelRequestTimeoutError } from "./ai/request-deadline";
import { rulesSchema, type SourcedStatedRule } from "./ai/schema";
import { isEditable } from "./compare/attributes";
import { compareFields, type Finding } from "./compare/comparator";
import { describeError, redactDiagnosticText } from "./diagnostic-error";
import type { FieldRecord } from "./extract/dom";

export type AnalysisEngine =
  | { mode: "live"; extractor: RuleExtractor }
  | { mode: "replay"; data: Readonly<Record<string, unknown>> }
  | { mode: "html_only" };

export interface FieldAnalysis {
  field: FieldRecord;
  status: "complete" | "html_only" | "replay" | "model_output_invalid" | "model_request_failed" | "model_request_timed_out";
  inferenceSources: RulePromptResult["inferenceSource"][];
  droppedCount: number;
  detail?: string;
}

export interface Analysis {
  mode: AnalysisEngine["mode"];
  fields: FieldAnalysis[];
  findings: Finding[];
  droppedCount: number;
}

export async function analyzeFields(
  fields: readonly FieldRecord[],
  engine: AnalysisEngine,
  onField?: (done: number, total: number) => void,
): Promise<Analysis> {
  const outcomes: FieldAnalysis[] = [];
  const rulesByField = new Map<string, readonly SourcedStatedRule[]>();
  let timedOut = false;

  for (const field of fields) {
    const outcome: FieldAnalysis = { field, status: "html_only", inferenceSources: [], droppedCount: 0 };
    const snippets = field.snippets.map(({ text }) => text);
    if (isEditable(field) && engine.mode === "replay") {
      const record = Object.hasOwn(engine.data, field.fieldId) ? engine.data[field.fieldId] : { rules: [] };
      const parsed = rulesSchema.safeParse(record);
      if (parsed.success) {
        const { rules, droppedCount } = filterQuotedRules(parsed.data.rules, snippets);
        outcome.status = "replay";
        outcome.droppedCount = droppedCount;
        rulesByField.set(field.fieldId, rules);
      } else {
        outcome.status = "model_output_invalid";
        outcome.detail = "The saved rules for this field did not pass validation.";
      }
    } else if (!timedOut && isEditable(field) && engine.mode === "live" && snippets.length > 0) {
      try {
        const result = await extractClauseRules(snippets, async (prompt, signal) => {
          const response = await engine.extractor.extract(prompt, signal);
          signal.throwIfAborted();
          outcome.inferenceSources.push(response.inferenceSource);
          return response;
        }, true);
        const invalid = result.results.find(({ parsed }) => !parsed.ok);
        outcome.status = invalid ? "model_output_invalid" : "complete";
        if (invalid && !invalid.parsed.ok) outcome.detail = redactDiagnosticText(invalid.parsed.message);
        outcome.droppedCount = result.droppedCount;
        const uniqueRules = new Map(result.rules.map((rule) => [JSON.stringify(rule), rule]));
        rulesByField.set(field.fieldId, [...uniqueRules.values()]);
      } catch (error) {
        if (error instanceof ModelRequestTimeoutError) {
          timedOut = true;
          outcome.status = "model_request_timed_out";
          outcome.detail = error.message;
        } else {
          outcome.status = "model_request_failed";
          outcome.detail = describeError(error);
        }
      }
    }

    outcomes.push(outcome);
    onField?.(outcomes.length, fields.length);
  }

  return {
    mode: engine.mode,
    fields: outcomes,
    findings: compareFields(fields, rulesByField),
    droppedCount: outcomes.reduce((total, field) => total + field.droppedCount, 0),
  };
}
