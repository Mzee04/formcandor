export type CharacterClass = "digit" | "letter" | "symbol";
export type LetterCase = "uppercase_letter" | "lowercase_letter";

export interface PatternShape {
  min: number;
  max?: number;
  allowed: ReadonlySet<CharacterClass> | null;
  required: ReadonlySet<CharacterClass>;
  letterCases: ReadonlySet<LetterCase>;
  allowsLeadingPlus: boolean;
}

const maxPatternLength = 200;

export function analyzePattern(pattern: string): PatternShape | null {
  if (pattern.length > maxPatternLength) return null;

  // Parse a small anchored grammar. The input is never compiled or executed as a regex.
  let rest = pattern.replace(/^\^/, "").replace(/\$$/, "");
  const plus = rest.match(/^\\\+(\??)/);
  if (plus) rest = rest.slice(plus[0].length);

  const atom = rest.match(/^(\\d|\.|\[(?:A-Z|a-z|0-9|\\d)+\])/);
  if (!atom) return null;
  const symbol = atom[0];
  const quantifier = rest.slice(symbol.length);

  let min = 1;
  let max: number | undefined = 1;
  if (quantifier === "+" || quantifier === "*" || quantifier === "?") {
    min = quantifier === "+" ? 1 : 0;
    max = quantifier === "?" ? 1 : undefined;
  } else if (quantifier) {
    const bounds = quantifier.match(/^\{(\d+)(?:,(\d*))?\}$/);
    if (!bounds) return null;
    min = Number(bounds[1]);
    max = bounds[2] === "" ? undefined : Number(bounds[2] ?? bounds[1]);
    if (!Number.isSafeInteger(min) || (max !== undefined && (!Number.isSafeInteger(max) || max < min))) {
      return null;
    }
  }

  const plusRequired = Boolean(plus && !plus[1]);
  const classes = new Set<CharacterClass>();
  if (symbol.includes("\\d") || symbol.includes("0-9")) classes.add("digit");
  const letterCases = new Set<LetterCase>();
  if (symbol.includes("A-Z") || symbol === ".") letterCases.add("uppercase_letter");
  if (symbol.includes("a-z") || symbol === ".") letterCases.add("lowercase_letter");
  if (letterCases.size > 0 && symbol !== ".") classes.add("letter");

  const required = new Set<CharacterClass>();
  if (min > 0 && classes.size === 1) {
    for (const kind of classes) required.add(kind);
  }
  if (plusRequired) required.add("symbol");
  if (plus) classes.add("symbol");

  const minimum = min + Number(plusRequired);
  if (!Number.isSafeInteger(minimum)) return null;
  const plusExtra = plus ? 1 : 0;
  if (max !== undefined && !Number.isSafeInteger(max + plusExtra)) return null;
  return {
    min: minimum,
    max: max === undefined ? undefined : max + plusExtra,
    allowed: symbol === "." ? null : classes,
    required,
    letterCases,
    allowsLeadingPlus: Boolean(plus) || symbol === ".",
  };
}
