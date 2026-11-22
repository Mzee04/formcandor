import { splitInstructionClauses } from "../extract/clauses";
import { characterKinds, requiredCharsetClause, type StatedCharacterClass } from "./character-classes";
import type { RulePromptResult } from "./model";
import { buildExtractionPrompt } from "./prompt";
import { filterQuotedRules } from "./quotes";
import { withModelDeadline } from "./request-deadline";
import { parseModelText, rulesSchema, type SourcedStatedRule } from "./schema";

export { splitInstructionClauses } from "../extract/clauses";

function patternCharsetRule(clause: string, covered: ReadonlySet<StatedCharacterClass>): SourcedStatedRule[] {
  const stated = requiredCharsetClause(clause);
  if (!stated) return [];
  const { quote } = stated;
  const values = stated.values.filter((kind) => !covered.has(kind));
  if (values.length === 0) return [];

  const result = rulesSchema.safeParse({ rules: [{ kind: "charset", values, quote }] });
  if (!result.success) return [];
  const sourced = result.data.rules.map((rule): SourcedStatedRule => ({ ...rule, source: "pattern" }));
  return filterQuotedRules(sourced, [clause]).rules;
}

export async function extractClauseRules(
  formText: string | readonly string[],
  runPrompt: (prompt: string, signal: AbortSignal) => Promise<RulePromptResult>,
  retryInvalid = false,
) {
  const results = [];
  const rules: SourcedStatedRule[] = [];
  let droppedCount = 0;
  const snippets = typeof formText === "string" ? [formText] : formText;

  for (const clause of snippets.flatMap(splitInstructionClauses)) {
    const prompt = buildExtractionPrompt(clause);
    let response = await withModelDeadline((signal) => runPrompt(prompt, signal));
    let parsed = parseModelText(response.text);
    if (!parsed.ok && retryInvalid) {
      response = await withModelDeadline((signal) =>
        runPrompt("Return only JSON that follows the response schema.\n" + prompt, signal),
      );
      parsed = parseModelText(response.text);
    }
    const quoted = filterQuotedRules(parsed.ok ? parsed.rules : [], [clause]);
    const covered = characterKinds(quoted.rules.flatMap((rule) => rule.kind === "charset" ? rule.values : []));
    const fallback = patternCharsetRule(clause, covered);
    rules.push(...quoted.rules, ...fallback);

    droppedCount += quoted.droppedCount;
    results.push({ clause, response, parsed });
  }

  return { results, rules, droppedCount };
}
