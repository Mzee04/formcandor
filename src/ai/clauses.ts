import type { RulePromptResult } from "./model";
import { buildExtractionPrompt } from "./prompt";
import { filterQuotedRules } from "./quotes";
import { parseModelText, rulesSchema, type SourcedStatedRule } from "./schema";

const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
const scopedWording = /\b(?:if|unless|except|whether|may|can|cannot|could|should|might|optional(?:ly)?|only|not|never|when)\b|n['’]t\b|^(?:for|ignore|disregard)\b/i;
const nextRequirement = /(?:,\s*(?:and\s+)?|\s+and\s+|[\r\n]+\s*)(?=(?:(?:you\s+)?must\s+)?(?:include|contain|enter|use|provide|select)\b|(?:at\s+least|up\s+to|max(?:imum)?|min(?:imum)?)\b)/i;

export function splitInstructionClauses(text: string): string[] {
  const clauses: string[] = [];
  // Prevent line breaks from ending a sentence before a qualifier's continuation.
  // Replacing each character with a space keeps offsets usable in the original text.
  const sentenceText = text.replace(/[\r\n]/g, " ");
  for (const { segment, index } of sentences.segment(sentenceText)) {
    const sentence = text.slice(index, index + segment.length).trim();
    if (!sentence) continue;

    // Keep qualifiers with their requirements when the scope might extend across a conjunction.
    if (scopedWording.test(sentence)) {
      clauses.push(sentence);
      continue;
    }

    for (const part of sentence.split(/;+/)) {
      for (const clause of part.split(nextRequirement)) {
        const trimmed = clause.trim();
        if (trimmed) clauses.push(trimmed);
      }
    }
  }
  return clauses;
}

const requirementPrefix = /^(?:(?:(?:you|(?:(?:your|the)\s+)?(?:password|passphrase|value|entry))\s+must\s+|must\s+)?(?:include|contain)\s+|(?=at\s+least\s+))/i;

const characterNames: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(?:digits?|numbers?)(?:\s*\/\s*(?:digits?|numbers?))?$/i, "digit"],
  [/^upper[ -]?case\s+letters?$/i, "uppercase_letter"],
  [/^lower[ -]?case\s+letters?$/i, "lowercase_letter"],
  [/^letters?$/i, "letter"],
  [/^(?:symbols?|special\s+characters?)$/i, "symbol"],
];

function patternCharsetRule(clause: string): SourcedStatedRule[] {
  const quote = clause.replace(/[.!]$/, "").trimEnd();
  const prefix = quote.match(requirementPrefix);
  if (!prefix) return [];

  const values: string[] = [];
  const requirements = quote.slice(prefix[0].length).split(/\s+and\s+|,\s*(?:and\s+)?/i);
  for (const requirement of requirements) {
    const name = requirement.replace(/^(?:at\s+least\s+)?(?:a\s+|an\s+|one\s+|1\s+)?/i, "");
    const value = characterNames.find(([pattern]) => pattern.test(name))?.[1];
    if (!value) return [];
    if (!values.includes(value)) values.push(value);
  }

  const result = rulesSchema.safeParse({ rules: [{ kind: "charset", values, quote }] });
  if (!result.success) return [];
  const sourced = result.data.rules.map((rule): SourcedStatedRule => ({ ...rule, source: "pattern" }));
  return filterQuotedRules(sourced, [clause]).rules;
}

export async function extractClauseRules(
  formText: string | readonly string[],
  runPrompt: (prompt: string) => Promise<RulePromptResult>,
  retryInvalid = false,
) {
  const results = [];
  const rules: SourcedStatedRule[] = [];
  let droppedCount = 0;
  const snippets = typeof formText === "string" ? [formText] : formText;

  for (const clause of snippets.flatMap(splitInstructionClauses)) {
    const prompt = buildExtractionPrompt(clause);
    let response = await runPrompt(prompt);
    let parsed = parseModelText(response.text);
    if (!parsed.ok && retryInvalid) {
      response = await runPrompt("Return only JSON that follows the response schema.\n" + prompt);
      parsed = parseModelText(response.text);
    }
    const quoted = filterQuotedRules(parsed.ok ? parsed.rules : [], [clause]);
    const fallback = quoted.rules.some((rule) => rule.kind === "charset") ? [] : patternCharsetRule(clause);
    rules.push(...quoted.rules, ...fallback);

    droppedCount += quoted.droppedCount;
    results.push({ clause, response, parsed });
  }

  return { results, rules, droppedCount };
}
