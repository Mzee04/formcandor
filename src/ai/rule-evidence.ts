import { fileTypeTokens, normalizedTypes, statedFileTypes } from "../compare/file-types";
import { fileCountLimit, fileSize, minimumAge, numericRange } from "../extract/rule-syntax";
import { characterKinds, quotedCharacterKinds, requiredCharsetClause } from "./character-classes";
import type { StatedRule } from "./schema";

const numberToken = /(?<![\p{L}\p{N}_.])(?<!\d,)[+−-]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?(?![\p{L}\p{N}_]|[.,]\d)/giu;
const isoDateToken = /\b\d{4,}-\d{2}-\d{2}\b/g;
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
    const quoted = new Set(fileTypeTokens(rule.quote));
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

function quoteSupportsKind(rule: StatedRule): boolean {
  const { quote } = rule;
  const hasBound = ("min" in rule && rule.min !== undefined) || ("max" in rule && rule.max !== undefined);
  switch (rule.kind) {
    case "length":
      return /\b(?:characters?|chars?|length)\b/i.test(quote)
        || /^\d+(?:\s*(?:[-–—]|to)\s*\d+)?$/i.test(quote);
    case "numeric_range":
      return hasBound && (numericRange.test(quote) || /\b(?:at least|at most|up to|between|less than|greater than|min(?:imum)?|max(?:imum)?)\b/i.test(quote));
    case "step":
      return hasBound && /\b(?:steps?|increments?|multiples?)\b/i.test(quote);
    case "required":
      return !/\bnot\s+required\b/i.test(quote) && /\brequired\b|\bnot\s+optional\b|\*$/i.test(quote);
    case "optional":
      return /\bnot\s+required\b/i.test(quote)
        || (/\boptional\b/i.test(quote) && !/\bnot\s+optional\b/i.test(quote));
    case "charset":
      return Boolean(requiredCharsetClause(quote)) ||
        (!/\b(?:phone|telephone|country code)\b/i.test(quote) && quotedCharacterKinds(quote).size > 0);
    case "format":
      return /\b(?:format|pattern|begin|start|end|prefix|leading|example|identifier|phone|tel|telephone|country code|postal code|postcode|e-?mail|url|alphanumeric)\b/i.test(quote)
        || /\b(?:letters?\s+and\s+(?:numbers?|digits?)|(?:numbers?|digits?)\s+and\s+letters?|(?:digits?|letters?)\s+only|only\s+(?:digits?|letters?))\b/i.test(quote);
    case "file_type":
      return statedFileTypes(quote).length > 0 || /(?:^|[\s(,])\.[a-z][a-z0-9]{0,9}\b/i.test(quote)
        || fileTypeTokens(quote).some((type) => /^(?:application|audio|image|text|video)\//.test(type));
    case "file_size":
      return fileSize.test(quote);
    case "file_count":
      return fileCountLimit.test(quote) || /\b(?:one|\d+)\s+(?:(?:files?|[\w.]+)\s+)?files?\b/i.test(quote);
    case "date_range":
      return hasBound && numericValues(quote, "date_range").size > 0;
    case "other":
      // A bare label describes the field, without stating any other validation rule.
      return minimumAge.test(quote)
        || /\b(?:must|only|at least|at most|up to|without|do not|cannot)\b/i.test(quote);
  }
}

export function quoteSupportsRule(rule: StatedRule): boolean {
  if (!quoteSupportsKind(rule)) return false;
  if ("min" in rule || "max" in rule) {
    const values = numericValues(rule.quote, rule.kind);
    if (("min" in rule && rule.min !== undefined && !values.has(rule.min))
      || ("max" in rule && rule.max !== undefined && !values.has(rule.max))) return false;
  }

  if (rule.kind === "file_size" && rule.unit && !containsValue(separateSizeUnits(rule.quote), rule.unit)) return false;
  return !("values" in rule) || (rule.values ?? []).every((value) => supportsValue(rule, value));
}
