import { characterKinds, requiredCharsetClause } from "../ai/character-classes";
import type { SourcedStatedRule, StatedRule } from "../ai/schema";
import { splitInstructionClauses } from "../extract/clauses";
import type { FieldRecord } from "../extract/dom";
import { characterRange, fileCountLimit, fileSize, internationalExample, minimumAge, numericRange } from "../extract/rule-syntax";
import { lengthTypes } from "./attributes";
import { statedFileTypes } from "./file-types";

function quotesOverlap(left: string, right: string): boolean {
  const a = left.toLowerCase().replace(/\s+/g, " ");
  const b = right.toLowerCase().replace(/\s+/g, " ");
  return a.includes(b) || b.includes(a);
}

function bounds(match: RegExpMatchArray | null): { min: number; max: number; quote: string } | undefined {
  if (!match) return undefined;
  const [quote, lower, upper] = match;
  const min = Number(lower.replace("−", "-"));
  const max = Number(upper.replace("−", "-"));
  return Number.isFinite(min) && Number.isFinite(max) && min <= max ? { min, max, quote } : undefined;
}

const negated = /\b(?:not|no|never|unless|except|excluding|avoid|if)\b/i;

function directRules(field: FieldRecord, snippets: string[], clauses: string[], modelRules: readonly SourcedStatedRule[]) {
  const rules: SourcedStatedRule[] = [];
  if (field.type === "tel") {
    const help = snippets.find((text) =>
      /\bcountry code\b|\binternational\b/i.test(text) && internationalExample.test(text) && !negated.test(text),
    );
    if (help) rules.push({ kind: "format", values: ["phone"], quote: help });
  }
  if (field.type === "email") {
    const label = snippets.find((text) => /\be-?mail\s+address\b/i.test(text) && !negated.test(text));
    if (label) rules.push({ kind: "format", values: ["email"], quote: label });
  }

  for (const clause of clauses) {
    if (negated.test(clause)) continue;
    if (lengthTypes.has(field.type)) {
      const range = bounds(clause.match(characterRange));
      if (range) rules.push({ kind: "length", ...range });

      const requirement = requiredCharsetClause(clause);
      if (requirement) {
        const covered = characterKinds(modelRules.flatMap((rule) =>
          rule.kind === "charset" && quotesOverlap(clause, rule.quote) ? rule.values : [],
        ));
        const values = requirement.values.filter((kind) => !covered.has(kind));
        if (values.length > 0) rules.push({ ...requirement, kind: "charset", values, source: "pattern" });
      } else {
        const alphanumeric = clause.match(/\b(?:letters?\s+and\s+(?:numbers?|digits?)|(?:numbers?|digits?)\s+and\s+letters?|alphanumeric)\b/i);
        if (alphanumeric) rules.push({ kind: "format", values: ["alphanumeric"], quote: alphanumeric[0] });
      }
    }

    if (field.type === "number" || field.type === "range") {
      const range = bounds(clause.match(numericRange));
      if (range) rules.push({ kind: "numeric_range", ...range });
    }

    if (field.type === "file") {
      const types = statedFileTypes(clause);
      if (types.length > 0) {
        rules.push({ kind: "file_type", values: types, quote: clause });
      }
      const count = clause.match(fileCountLimit);
      if (count && Number.isSafeInteger(Number(count[1]))) {
        rules.push({ kind: "file_count", max: Number(count[1]), quote: count[0] });
      }
      const size = clause.match(fileSize);
      if (size && Number.isFinite(Number(size[1]))) {
        rules.push({ kind: "file_size", max: Number(size[1]), unit: size[2], quote: size[0] });
      }
    }

    if (field.type === "date") {
      const age = clause.match(minimumAge);
      if (age) rules.push({ kind: "other", quote: age[0] });
    }
  }
  return rules;
}

function coversModelRule(field: FieldRecord, direct: StatedRule, model: StatedRule): boolean {
  // An international example is stronger evidence about the format than a bare phone label.
  if (field.type === "tel" && direct.kind === "format" && model.kind === "format") return true;
  if (!quotesOverlap(direct.quote, model.quote)) return false;
  if (model.kind === "other") return true;
  if (direct.kind === "format" && model.kind === "charset" && direct.values?.includes("alphanumeric")) return true;
  // Explicit charset requirements are supplemented per missing class, preserving verified model rules.
  return direct.kind === model.kind && direct.kind !== "charset";
}

export function rulesWithCopyEvidence(field: FieldRecord, modelRules: readonly SourcedStatedRule[]): SourcedStatedRule[] {
  const snippets = field.snippets.filter(({ sourceKind }) =>
    sourceKind === "label" || sourceKind === "help" || sourceKind === "aria",
  ).map(({ text }) => text);
  const direct = directRules(field, snippets, [...new Set(snippets.flatMap(splitInstructionClauses))], modelRules);
  const combined = [
    ...modelRules.filter((rule) => !direct.some((copy) => coversModelRule(field, copy, rule))),
    ...direct,
  ];
  return [...new Map(combined.map((rule) => [JSON.stringify(rule), rule])).values()];
}
