export type StatedCharacterClass = "digit" | "letter" | "symbol" | "uppercase_letter" | "lowercase_letter";

const names: ReadonlyArray<readonly [RegExp, readonly StatedCharacterClass[]]> = [
  [/\b(?:letters?[ _-]+and[ _-]+(?:digits?|numbers?)|alphanumeric)\b/gi, ["letter", "digit"]],
  [/\b(?:upper[ _-]?case|capital)(?:[ _-]+letters?)?\b/gi, ["uppercase_letter"]],
  [/\b(?:lower[ _-]?case|small[ _-]+letters?)(?:[ _-]+letters?)?\b/gi, ["lowercase_letter"]],
  [/\b(?:digits?|numbers?|numerals?|numeric)(?:\s*\/\s*(?:digits?|numbers?))?\b/gi, ["digit"]],
  [/\b(?:symbols?|special[ _-]+characters?|punctuation(?:[ _-]+marks?)?)\b/gi, ["symbol"]],
  [/\b(?:letters?|alphabetic)\b/gi, ["letter"]],
];

export function characterKinds(values: readonly string[]): Set<StatedCharacterClass> {
  const kinds = new Set<StatedCharacterClass>();
  for (const value of values) {
    const token = value.trim();
    for (const [pattern, classes] of names) {
      if (token.match(pattern)?.includes(token)) {
        for (const name of classes) kinds.add(name);
        break;
      }
    }
  }
  return kinds;
}

export function quotedCharacterKinds(quote: string): Set<StatedCharacterClass> {
  const kinds = new Set<StatedCharacterClass>();
  let remaining = quote;
  for (const [pattern, classes] of names) {
    remaining = remaining.replace(pattern, () => {
      for (const name of classes) kinds.add(name);
      return " ";
    });
  }
  return kinds;
}

const requirementPrefix = /^(?:(?:(?:you|(?:(?:your|the)\s+)?(?:password|passphrase|value|entry))\s+must\s+|must\s+)?(?:include|contain)\s+|must\s+have\s+|(?=(?:at\s+least|one|1)\s+))/i;

export function requiredCharsetClause(clause: string): { quote: string; values: StatedCharacterClass[] } | undefined {
  const quote = clause.replace(/[.!]$/, "").trimEnd();
  const prefix = quote.match(requirementPrefix);
  if (!prefix) return undefined;

  const values = new Set<StatedCharacterClass>();
  const requirements = quote.slice(prefix[0].length).split(/\s+and\s+|,\s*(?:and\s+)?/i);
  for (const requirement of requirements) {
    const name = requirement.replace(/^(?:at\s+least\s+)?(?:a\s+|an\s+|one\s+|1\s+)?/i, "");
    const classes = characterKinds([name]);
    if (classes.size === 0) return undefined;
    for (const kind of classes) values.add(kind);
  }
  return { quote, values: [...values] };
}
