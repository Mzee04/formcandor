import type { StatedRule } from "../ai/schema";
import type { FieldRecord } from "../extract/dom";
import type { EnforcedAttribute, EnforcedRule } from "./attributes";
import type { FindingType } from "./comparator";
import { normalizedTypes } from "./file-types";

function inputName(field: FieldRecord): string {
  if (field.tag !== "input") return field.tag === "textarea" ? "text area" : "select";
  return field.type === "text" ? "input" : `${field.type} input`;
}

function isoDate(date: number): string {
  const digits = String(date).padStart(8, "0");
  return `${digits.slice(0, -4)}-${digits.slice(-4, -2)}-${digits.slice(-2)}`;
}

function fixUndocumented(attribute: EnforcedAttribute, enforced: readonly EnforcedRule[]): string {
  const value = (name: EnforcedAttribute) => enforced.find((rule) => rule.attribute === name)?.value;
  const min = value("minlength");
  const max = value("maxlength");
  const length = min && max ? `the ${min}–${max} character limit`
    : min ? `the ${min}-character minimum` : `the ${max}-character maximum`;
  const subjects: Partial<Record<EnforcedAttribute, string>> = {
    minlength: length, maxlength: length,
    min: `the minimum of ${value("min")}`, max: `the maximum of ${value("max")}`,
    required: "that the field is required", pattern: "the accepted format",
    accept: "the file types shown in the picker",
  };
  return `Mention ${subjects[attribute] ?? "the constraint"} in the label or help text, or remove ${attribute}.`;
}

function classDescription(values: string[]): string {
  const names = values.map((value) => value.trim().toLowerCase().replaceAll("_", " ")).filter(Boolean);
  return [...new Set(names)].join(", ") || "the stated character classes";
}

export function suggestedFix(
  type: FindingType,
  rule: StatedRule | null,
  attributes: readonly EnforcedAttribute[],
  enforced: readonly EnforcedRule[],
  field: FieldRecord,
): string {
  if (!rule) return fixUndocumented(attributes[0], enforced);
  if (type === "unverifiable") {
    if (field.type === "date") return "Verify the date or age requirement on the server.";
    if (attributes.includes("pattern")) return "Review the pattern and verify the same rule on the server.";
    return "Verify this rule in the form's script or server validation.";
  }

  const control = inputName(field);
  const change = type === "contradiction" ? "Set" : "Add";
  const where = type === "contradiction" ? "on" : "to";
  switch (rule.kind) {
    case "length":
    case "numeric_range":
    case "date_range": {
      const names = attributes.filter((attr) => attr === "minlength" || attr === "maxlength" || attr === "min" || attr === "max");
      const specs = names.flatMap((attr) => {
        const value = attr.startsWith("min") ? rule.min : rule.max;
        if (value === undefined) return [];
        return [`${attr}="${rule.kind === "date_range" ? isoDate(value) : value}"`];
      });
      const pattern = attributes.includes("pattern") ? " and align pattern with the stated length" : "";
      return `${change} ${specs.join(" and ")} ${where} the ${control}${pattern}.`;
    }
    case "step":
      return `${change} step="${rule.min ?? rule.max}" ${where} the ${control}.`;
    case "optional":
      return /\boptional\b/i.test(rule.quote) ? "Remove ‘optional’ from the label or remove required."
        : "Remove the wording that makes the field optional, or remove required.";
    case "required":
      return `Add required to the ${control} or mark the field optional in the copy.`;
    case "file_type": {
      const types = normalizedTypes(rule.values ?? []);
      if (types.some((mime) => !/^[a-z0-9][a-z0-9.+-]*(?:\/(?:[a-z0-9][a-z0-9.+-]*|\*))?$/.test(mime))) {
        return "Set accept on the file input to the types listed in the help text.";
      }
      const accept = types.map((type) => type.includes("/") ? type : `.${type}`).join(",");
      return `${change} accept="${accept}" ${where} the file input and verify file types on the server.`;
    }
    case "file_count": {
      if (type === "contradiction") {
        return rule.max === 1 ? "Remove multiple from the file input or update the copy to allow several files."
          : "Add multiple to the file input or change the copy to allow one file.";
      }
      const limit = rule.max === undefined ? "the minimum file count" : `the ${rule.max}-file limit`;
      return `Enforce ${limit} in script or on the server.`;
    }
    case "file_size": {
      const limit = rule.max !== undefined && rule.unit ? `the ${rule.max} ${rule.unit} limit` : "the stated file size limit";
      return `Enforce ${limit} in script or on the server.`;
    }
    case "charset": {
      const classes = classDescription(rule.values);
      const action = type === "contradiction" ? "allow" : "require";
      return field.tag === "textarea" ? `Validate the stated character classes in script or on the server (${classes}).`
        : `Update pattern to ${action} the stated character classes (${classes}), or revise the help text.`;
    }
    case "format": {
      const known = (rule.values ?? []).map((value) => value.trim().toLowerCase());
      const native = known.some((value) => /^e-?mail(?: address)?$/.test(value)) ? "email"
        : known.some((value) => /^url(?: address)?$/.test(value)) ? "url" : undefined;
      if (native) return `Set type="${native}" on the input to check the stated format.`;
      if (field.type === "tel") {
        return attributes.includes("maxlength")
          ? "Allow a leading plus sign in pattern and raise maxlength to fit the example."
          : "Update the phone validation to accept the format shown in the help text.";
      }
      return "Align the input format check with the help text.";
    }
    case "other":
      if (field.type === "date") return "Set max to the latest eligible birth date or validate age on the server.";
      return "Check the stated rule in script or on the server.";
  }
}
