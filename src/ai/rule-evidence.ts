import { normalizedTypes } from "../compare/file-types";
import { characterKinds, quotedCharacterKinds } from "./character-classes";
import type { StatedRule } from "./schema";

const numberToken = /(?<![\p{L}\p{N}_.])(?<!\d,)[+−-]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?(?![\p{L}\p{N}_]|[.,]\d)/giu;
const isoDateToken = /\b\d{4,}-\d{2}-\d{2}\b/g;
const fileTypeToken = /[a-z0-9](?:[a-z0-9.+-]*[a-z0-9])?(?:\/(?:[a-z0-9.+-]*[a-z0-9]|\*))?/gi;
const wordCharacter = /[\p{L}\p{N}_]/u;

function normalizedText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function containsValue(quote: string, value: string): boolean {
  const text = normalizedText(quote);
  const token = normalizedText(value);
  if (!token) return false;

  for (let index = text.indexOf(token); index >= 0; index = text.indexOf(token, index + 1)) {
    const end = index + token.length;
    const partOfWord = (wordCharacter.test(token[0]) && wordCharacter.test(text[index - 1] ?? ""))
      || (wordCharacter.test(token.at(-1)!) && wordCharacter.test(text[end] ?? ""));
    if (!partOfWord) return true;
  }
  return false;
}

function separateSizeUnits(quote: string): string {
  return quote.replace(/(\d)(?=(?:[KMGT]i?B|bytes?)\b)/gi, "$1 ");
}

function numericValues(quote: string, kind: StatedRule["kind"]): Set<number> {
  if (kind === "date_range") {
    return new Set([...quote.matchAll(isoDateToken)].map(([date]) => Number(date.replaceAll("-", ""))));
  }
  // Separate ASCII ranges before scanning signed numbers. Keep leading signs and decimals intact.
  const text = (kind === "file_size" ? separateSizeUnits(quote) : quote).replace(/(\d)-(?=\d)/g, "$1–");
  const tokens = [...text.matchAll(numberToken)].map(([token]) => token.replaceAll(",", "").replaceAll("−", "-"));
  return new Set(tokens.filter((token) => kind !== "length" || /^\+?\d+$/.test(token)).map(Number));
}

function supportsValue(rule: StatedRule, value: string): boolean {
  if (/^[+−-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value.trim())) {
    return numericValues(rule.quote, rule.kind).has(Number(value.replaceAll("−", "-")));
  }
  if (rule.kind === "charset") {
    const stated = characterKinds([value]);
    const quoted = quotedCharacterKinds(rule.quote);
    return stated.size > 0 ? [...stated].every((kind) => quoted.has(kind)) : containsValue(rule.quote, value);
  }
  if (rule.kind === "file_type") {
    const quoted = new Set(normalizedTypes(rule.quote.match(fileTypeToken) ?? []));
    const stated = normalizedTypes([value]);
    return stated.length > 0 && stated.every((type) => quoted.has(type));
  }
  if (rule.kind === "format") {
    const token = normalizedText(value);
    if (/^(?:phone|tel|telephone)(?: number)?$/.test(token)) {
      return /\b(?:phone|tel|telephone)\b/i.test(rule.quote) || /\bcountry code\b[^\n]*\+\d/i.test(rule.quote);
    }
    if (/^e-?mail(?: address)?$/.test(token)) return /\be-?mail\b/i.test(rule.quote);
    if (/^url(?: address)?$/.test(token)) return /\burl\b/i.test(rule.quote);
    if (/^(?:leading[ _-]plus|plus|\+)$/.test(token)) return /\bplus\b|\+/i.test(rule.quote);
    const stated = characterKinds([value]);
    if (stated.size > 0) {
      const quoted = quotedCharacterKinds(rule.quote);
      return [...stated].every((kind) => quoted.has(kind));
    }
  }
  return containsValue(rule.quote, value);
}

export function quoteSupportsRule(rule: StatedRule): boolean {
  if ("min" in rule || "max" in rule) {
    const values = numericValues(rule.quote, rule.kind);
    if (("min" in rule && rule.min !== undefined && !values.has(rule.min))
      || ("max" in rule && rule.max !== undefined && !values.has(rule.max))) return false;
  }

  if (rule.kind === "file_size" && rule.unit && !containsValue(separateSizeUnits(rule.quote), rule.unit)) return false;
  return !("values" in rule) || (rule.values ?? []).every((value) => supportsValue(rule, value));
}
