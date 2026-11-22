import type { FieldRecord } from "../extract/dom";

export const lengthTypes = new Set(["text", "password", "email", "tel", "url", "search", "textarea"]);
const requiredTypes = new Set([
  ...lengthTypes, "number", "date", "datetime-local", "month", "time", "week",
  "checkbox", "radio", "file", "select-one", "select-multiple",
]);

export type EnforcedAttribute = "minlength" | "maxlength" | "min" | "max" | "step"
  | "pattern" | "accept" | "required" | "multiple" | "type";

export interface EnforcedRule {
  attribute: EnforcedAttribute;
  value: string | true;
  implicit?: boolean;
}

export function numberAttribute(value: string | null): number | undefined {
  if (!value || !/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

export function dateNumber(value: string | null): number | undefined {
  const parts = value?.match(/^(\d{4,})-(\d{2})-(\d{2})$/);
  if (!parts) return undefined;
  const [year, month, day] = parts.slice(1).map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const number = year * 10000 + month * 100 + day;
  return year > 0 && day > 0 && day <= (days[month - 1] ?? 0) && Number.isSafeInteger(number)
    ? number : undefined;
}

export function statedDateNumber(value: number | undefined): number | undefined {
  if (value === undefined || value < 10101 || !Number.isSafeInteger(value)) return undefined;
  const digits = String(value).padStart(8, "0");
  return dateNumber(`${digits.slice(0, -4)}-${digits.slice(-4, -2)}-${digits.slice(-2)}`);
}

export function isEditable(field: FieldRecord): boolean {
  if (field.attributes.disabled) return false;
  if (field.attributes.readonly && (
    lengthTypes.has(field.type) || ["number", "date", "datetime-local", "month", "time", "week"].includes(field.type)
  )) return false;
  return !["hidden", "button", "submit", "reset", "image"].includes(field.type);
}

export function getEnforcedRules(field: FieldRecord): EnforcedRule[] {
  const rules: EnforcedRule[] = [];
  if (!isEditable(field)) return rules;

  const { attributes, type } = field;
  function add(attribute: EnforcedAttribute, value: string | true | null, implicit = false) {
    if (value !== null) rules.push({ attribute, value, implicit });
  }

  if (lengthTypes.has(type)) {
    for (const name of ["minlength", "maxlength"] as const) {
      const value = attributes[name];
      if (value && /^\d+$/.test(value) && Number.isSafeInteger(Number(value))) add(name, value);
    }
    if (type !== "textarea") add("pattern", attributes.pattern);
  }

  if (type === "number" || type === "range" || type === "date") {
    const parse = type === "date" ? dateNumber : numberAttribute;
    for (const name of ["min", "max"] as const) {
      const value = attributes[name];
      if (parse(value) !== undefined) add(name, value);
      else if (type === "range") add(name, name === "min" ? "0" : "100", true);
    }

    if (type !== "date") {
      const step = numberAttribute(attributes.step);
      if (attributes.step?.toLowerCase() === "any") add("step", attributes.step);
      else if (step !== undefined && step > 0) add("step", attributes.step);
      else add("step", "1", true);
    }
  }

  if (type === "file") {
    if (attributes.accept?.split(",").some((value) => value.trim())) add("accept", attributes.accept);
    if (attributes.multiple) add("multiple", true);
  }
  if (requiredTypes.has(type) && attributes.required) add("required", true);
  if (type === "email" || type === "url") add("type", type);
  return rules;
}

export function describeAttribute(rule: EnforcedRule): string {
  const label = rule.value === true ? rule.attribute : `${rule.attribute}="${rule.value}"`;
  return rule.implicit ? `${label} (default)` : label;
}
