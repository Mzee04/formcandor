import { quoteSupportsRule } from "./rule-evidence";
import type { StatedRule } from "./schema";

function fold(source: string) {
  let text = "";
  const starts: number[] = [];
  const ends: number[] = [];
  for (const segment of source.matchAll(/\S|\s+/gu)) {
    const start = segment.index;
    const part = segment[0];
    const whitespace = /^\s/u.test(part);
    if (whitespace && (start === 0 || start + part.length === source.length)) continue;

    const folded = whitespace ? " " : part.toLowerCase();
    text += folded;
    for (let index = 0; index < folded.length; index++) {
      starts.push(start);
      ends.push(start + part.length);
    }
  }
  return { text, starts, ends };
}

export function filterQuotedRules<Rule extends StatedRule>(rules: readonly Rule[], snippets: readonly string[]) {
  const sources = snippets.map((original) => ({ original, ...fold(original) }));
  const accepted: Rule[] = [];
  for (const rule of rules) {
    const quote = fold(rule.quote).text;
    if (!quote) continue;

    for (const source of sources) {
      const index = source.text.indexOf(quote);
      if (index < 0) continue;

      const start = source.starts[index];
      const end = source.ends[index + quote.length - 1];
      const grounded = { ...rule, quote: source.original.slice(start, end) };
      if (quoteSupportsRule(grounded)) accepted.push(grounded);
      break;
    }
  }
  return { rules: accepted, droppedCount: rules.length - accepted.length };
}
