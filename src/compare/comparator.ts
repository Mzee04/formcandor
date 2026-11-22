import type { SourcedStatedRule } from "../ai/schema";
import type { FieldRecord } from "../extract/dom";
import { analyzePattern, type CharacterClass, type LetterCase } from "./pattern";
import {
  dateNumber, describeAttribute, getEnforcedRules, isEditable, lengthTypes, numberAttribute, statedDateNumber,
  type EnforcedAttribute,
} from "./attributes";

export type FindingType = "contradiction" | "enforced_not_mentioned" | "mentioned_not_enforced" | "unverifiable";
export type Severity = "high" | "medium" | "info";

export interface Finding {
  type: FindingType;
  severity: Severity;
  fieldId: string;
  quote: string | null;
  source?: "pattern";
  enforced: string[];
  explanation: string;
  suggestedFix: string;
}

const severityOrder: Record<Severity, number> = { high: 0, medium: 1, info: 2 };
const undisclosed = new Set<EnforcedAttribute>(["minlength", "maxlength", "min", "max", "pattern", "accept", "required"]);
const missingFix = "Add matching HTML validation where possible, or verify the rule in script or on the server.";
const manualFix = "Review the copy and validation together.";
const alignFix = "Align the instruction and the HTML constraint.";

const fileTypeAliases = new Map([
  ["application/pdf", "pdf"],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"],
  ["application/msword", "doc"],
  ["image/jpeg", "jpg"], ["jpeg", "jpg"], ["image/png", "png"],
  ["image/gif", "gif"], ["image/webp", "webp"], ["text/plain", "txt"],
]);

function normalizedTypes(values: string[]): string[] {
  const types = values.map((value) => value.trim().toLowerCase().replace(/^\./, "")).filter(Boolean);
  return [...new Set(types.map((type) => fileTypeAliases.get(type) ?? type))].sort();
}

type StatedCharacterClass = CharacterClass | LetterCase;

function characterKinds(values: string[]): Set<StatedCharacterClass> {
  const kinds = new Set<StatedCharacterClass>();
  for (const value of values) {
    const token = value.trim().toLowerCase();
    if (/^(digit|number)s?$|^numeric$/.test(token)) kinds.add("digit");
    if (/^upper[ _-]?case(?:[ _-]letters?)?$/.test(token)) kinds.add("uppercase_letter");
    if (/^lower[ _-]?case(?:[ _-]letters?)?$/.test(token)) kinds.add("lowercase_letter");
    if (/^letters?$|^alphabetic$/.test(token)) kinds.add("letter");
    if (/^letters? and (digits?|numbers?)$|^alphanumeric$/.test(token)) {
      kinds.add("letter");
      kinds.add("digit");
    }
    if (/^symbols?$|^special characters?$/.test(token)) kinds.add("symbol");
  }
  return kinds;
}

export function compareField(field: FieldRecord, stated: readonly SourcedStatedRule[]): Finding[] {
  if (!isEditable(field)) return [];
  const findings: Finding[] = [];
  const enforced = getEnforcedRules(field);
  const byAttribute = new Map(enforced.map((rule) => [rule.attribute, rule]));
  const mentioned = new Set<EnforcedAttribute>();
  const patternText = field.type === "textarea" ? null : field.attributes.pattern;
  const pattern = byAttribute.has("pattern") && patternText !== null ? analyzePattern(patternText) : null;
  const hasPattern = byAttribute.has("pattern");

  function value(name: EnforcedAttribute): string | null {
    const attr = byAttribute.get(name)?.value;
    return typeof attr === "string" ? attr : null;
  }

  function add(
    type: FindingType, rule: SourcedStatedRule | null, names: EnforcedAttribute[],
    explanation: string, suggestedFix: string, severity: Severity = "medium",
  ) {
    const details = names.flatMap((name) => {
      const attr = byAttribute.get(name);
      return attr ? [describeAttribute(attr)] : [];
    });
    findings.push({
      type, severity, fieldId: field.fieldId, quote: rule?.quote ?? null,
      ...(rule?.source ? { source: rule.source } : {}),
      enforced: details, explanation, suggestedFix,
    });
  }

  function compareBounds(
    rule: SourcedStatedRule & { min?: number; max?: number },
    label: string,
    bounds: Array<{ name: EnforcedAttribute; expected?: number; actual?: number }>,
    isLength = false,
  ) {
    const requested = bounds.filter((bound) => bound.expected !== undefined);
    for (const { name } of requested) mentioned.add(name);
    const usedPattern = isLength && pattern && requested.length > 0;
    const names = requested.map(({ name }) => name);
    if (usedPattern) {
      names.push("pattern");
      if (pattern.allowed === null) mentioned.add("pattern");
    }

    if (requested.some(({ expected, actual }) => actual !== undefined && expected !== actual)) {
      const maxlength = numberAttribute(value("maxlength"));
      const truncation = isLength && field.type === "password" && maxlength !== undefined
        && rule.max !== undefined && rule.max > maxlength;
      add("contradiction", rule, names, truncation
        ? "The length bounds disagree, and longer passwords may be silently cut off."
        : `The stated ${label} differs from the HTML bounds.`, alignFix, truncation ? "high" : "medium");
    }
    if (requested.some(({ actual }) => actual === undefined)) {
      if (isLength && hasPattern && !pattern) {
        mentioned.add("pattern");
        add("unverifiable", rule, [...names, "pattern"],
          "The pattern needs manual review to verify the stated length.", manualFix, "info");
      } else {
        add("mentioned_not_enforced", rule, names,
          `The stated ${label} is missing one or more HTML bounds.`, missingFix);
      }
    }
  }

  function compareCharacterSet(rule: SourcedStatedRule, classes: Set<StatedCharacterClass>, requireEach: boolean) {
    mentioned.add("pattern");
    if (!pattern || classes.size === 0) {
      add("unverifiable", rule, ["pattern", "type"],
        "The character requirements need manual review.", manualFix, "info");
      return;
    }
    const excluded = [...classes].filter((kind) => {
      if (!pattern.allowed) return false;
      return kind === "uppercase_letter" || kind === "lowercase_letter"
        ? !pattern.letterCases.has(kind)
        : !pattern.allowed.has(kind);
    });
    if (excluded.length > 0) {
      add("contradiction", rule, ["pattern"],
        `The HTML pattern excludes the advertised character classes (${excluded.join(", ").replaceAll("_", " ")}).`, alignFix);
      return;
    }
    const permitted = [...classes].filter((kind) => {
      if (kind === "uppercase_letter" || kind === "lowercase_letter") {
        return !(pattern.required.has("letter") && pattern.letterCases.size === 1 && pattern.letterCases.has(kind));
      }
      return !pattern.required.has(kind);
    });
    if (requireEach && permitted.length > 0) {
      add("mentioned_not_enforced", rule, ["pattern"],
        `The HTML pattern allows entries without the stated character classes (${permitted.join(", ").replaceAll("_", " ")}).`, missingFix);
    }
  }

  const rules = [...stated];
  const asterisk = field.snippets.find(({ sourceKind, text }) => sourceKind === "label" && /^\*\s*\S|\S\s*\*$/.test(text));
  if (asterisk && !rules.some((rule) => rule.kind === "required")) {
    rules.push({ kind: "required", quote: asterisk.text });
  }

  for (const rule of rules) {
    switch (rule.kind) {
      case "length": {
        if (!lengthTypes.has(field.type)) break;
        const limitMin = numberAttribute(value("minlength"));
        const limitMax = numberAttribute(value("maxlength"));
        const min = pattern ? Math.max(limitMin ?? 0, pattern.min) : limitMin;
        const max = pattern?.max === undefined ? limitMax : Math.min(limitMax ?? Infinity, pattern.max);
        compareBounds(rule, "length", [
          { name: "minlength", expected: rule.min, actual: min },
          { name: "maxlength", expected: rule.max, actual: max },
        ], true);
        break;
      }
      case "numeric_range":
        if (field.type === "number" || field.type === "range") {
          compareBounds(rule, "numeric range", [
            { name: "min", expected: rule.min, actual: numberAttribute(value("min")) },
            { name: "max", expected: rule.max, actual: numberAttribute(value("max")) },
          ]);
        }
        break;
      case "step": {
        const step = value("step");
        const expected = rule.min ?? rule.max;
        if (step !== null && expected !== undefined && expected !== numberAttribute(step)) {
          add(step.toLowerCase() === "any" ? "mentioned_not_enforced" : "contradiction", rule, ["step"],
            "The HTML step differs from the stated increment.", alignFix);
        }
        break;
      }
      case "date_range": {
        if (field.type !== "date") break;
        const min = statedDateNumber(rule.min);
        const max = statedDateNumber(rule.max);
        if ((min === undefined && max === undefined) || min !== rule.min || max !== rule.max) {
          mentioned.add("min");
          mentioned.add("max");
          add("unverifiable", rule, ["min", "max"], "The instruction needs a valid date bound for an HTML date comparison.", manualFix, "info");
          break;
        }
        compareBounds(rule, "date range", [
          { name: "min", expected: min, actual: dateNumber(value("min")) },
          { name: "max", expected: max, actual: dateNumber(value("max")) },
        ]);
        break;
      }
      case "required":
      case "optional":
        mentioned.add("required");
        if (rule.kind === "optional" && byAttribute.has("required")) {
          add("contradiction", rule, ["required"], "The copy marks the field as optional while HTML requires it.", alignFix, "high");
        } else if (rule.kind === "required" && !byAttribute.has("required")) {
          add("mentioned_not_enforced", rule, [], "The copy marks the field as required, and the control has no HTML required check.", missingFix);
        }
        break;
      case "file_type": {
        if (field.type !== "file") break;
        mentioned.add("accept");
        const actual = value("accept");
        const expected = normalizedTypes(rule.values ?? []);
        if (expected.length === 0) {
          add("unverifiable", rule, ["accept"], "The stated file types need manual review.", manualFix, "info");
        } else if (actual === null) {
          add("mentioned_not_enforced", rule, [], "The file picker has no HTML filter for the stated types.", missingFix);
        } else if (normalizedTypes(actual.split(",")).join(",") !== expected.join(",")) {
          add("contradiction", rule, ["accept"], "The file picker filter differs from the stated file types.", alignFix, "high");
        }
        break;
      }
      case "file_count": {
        if (field.type !== "file") break;
        const multiple = byAttribute.has("multiple");
        if (!multiple && (rule.max ?? rule.min ?? 0) > 1) {
          add("contradiction", rule, [], "The copy permits multiple files, and HTML allows only one.", "Add the multiple attribute or update the stated file count.");
        } else if (multiple && rule.max === 1) {
          add("contradiction", rule, ["multiple"], "The copy specifies one file, and HTML allows multiple files.", alignFix);
        } else if ((multiple && rule.max !== undefined) || (rule.min ?? 0) > 1) {
          add("mentioned_not_enforced", rule, ["multiple"], "HTML cannot apply the stated file count limit.", missingFix, "info");
        }
        break;
      }
      case "file_size":
        add("mentioned_not_enforced", rule, [],
          "HTML cannot enforce file size. Script or server validation may enforce the stated limit.", missingFix, "info");
        break;
      case "charset": {
        const classes = characterKinds(rule.values);
        if (hasPattern) compareCharacterSet(rule, classes, true);
        else if (classes.size > 0) {
          add("mentioned_not_enforced", rule, ["type"], "HTML has no pattern to enforce the stated character requirements.", missingFix);
        } else {
          add("unverifiable", rule, ["type"], "The character requirements need manual review.", manualFix, "info");
        }
        break;
      }
      case "format": {
        const tokens = (rule.values ?? []).map((token) => token.trim().toLowerCase());
        const native = tokens.find((token) => /^(?:email|e-mail|url)(?: address)?$/.test(token))?.replace(/ address$|-/g, "");
        const phoneExample = rule.quote.match(/\+\d(?:[\d ()-]*\d)?/)?.[0];
        const plus = tokens.some((token) => /^(?:leading[ _-]plus|plus|\+)$/.test(token))
          || Boolean(phoneExample && (field.type === "tel" || tokens.includes("phone")));
        const classes = characterKinds(tokens);
        if (plus) {
          mentioned.add("pattern");
          const limit = numberAttribute(value("maxlength"));
          const digits = phoneExample?.replace(/\D/g, "").length;
          const maxLengthTooShort = digits !== undefined && (limit ?? Infinity) < digits + 1;
          const tooShort = maxLengthTooShort || (digits !== undefined && (pattern?.max ?? Infinity) < digits + 1);
          const excludesPlus = pattern && !pattern.allowsLeadingPlus;
          if (maxLengthTooShort) mentioned.add("maxlength");

          if (excludesPlus || tooShort) {
            const conflicts = [
              excludesPlus && "the pattern excludes the leading plus sign",
              tooShort && "the example exceeds the HTML length limit",
            ].filter(Boolean);
            add("contradiction", rule, ["pattern", ...(maxLengthTooShort ? ["maxlength" as const] : [])],
              `The international number conflicts with the HTML constraints because ${conflicts.join(" and ")}.`, alignFix);
          } else {
            add(hasPattern ? "unverifiable" : "mentioned_not_enforced", rule, ["pattern", "type"],
              "Verify that the stated international phone format is enforced.", manualFix, hasPattern ? "info" : "medium");
          }
        } else if (native && native === value("type")) {
          break;
        } else if (native && value("type")) {
          mentioned.add("pattern");
          add("contradiction", rule, ["type", "pattern"], "The HTML input type checks a different format.", alignFix);
        } else if (classes.size > 0 && hasPattern) {
          compareCharacterSet(rule, classes, false);
        } else if (hasPattern) {
          mentioned.add("pattern");
          add("unverifiable", rule, ["pattern", "type"], "The stated format needs manual review against the pattern.", manualFix, "info");
        } else {
          add("mentioned_not_enforced", rule, ["type"], "HTML has no matching check for the stated format.", missingFix);
        }
        break;
      }
      case "other":
        if (field.type === "date" && /\b(?:age|aged|years? old)\b|\b\d+\s*\+/i.test(rule.quote)) {
          mentioned.add("min");
          mentioned.add("max");
          add("unverifiable", rule, ["min", "max"], "An age limit cannot be compared to a fixed HTML date without a reference date.", manualFix, "info");
        } else {
          add("unverifiable", rule, [], "The instruction needs manual review against the form behavior.", manualFix, "info");
        }
        break;
    }
  }

  for (const attr of enforced) {
    if (!attr.implicit && undisclosed.has(attr.attribute) && !mentioned.has(attr.attribute)) {
      add("enforced_not_mentioned", null, [attr.attribute],
        `The HTML control uses ${attr.attribute} without corresponding instructions.`,
        "Describe the HTML rule next to the field or remove the constraint.");
    }
  }

  return findings.sort((left, right) => severityOrder[left.severity] - severityOrder[right.severity]);
}

export function compareFields(fields: readonly FieldRecord[], rulesByField: ReadonlyMap<string, readonly SourcedStatedRule[]>): Finding[] {
  return fields.flatMap((field) => compareField(field, rulesByField.get(field.fieldId) ?? []))
    .sort((left, right) => severityOrder[left.severity] - severityOrder[right.severity]);
}
