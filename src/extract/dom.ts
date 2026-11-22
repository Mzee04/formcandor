import { collectInstructionText, type FormControl, type InstructionSnippet } from "./text";

const textAttributes = [
  "type", "name", "id", "minlength", "maxlength", "min", "max", "step", "pattern",
  "accept", "inputmode", "autocomplete", "size",
] as const;
const booleanAttributes = ["required", "multiple", "readonly", "disabled"] as const;

export type FieldAttributes =
  Record<typeof textAttributes[number], string | null> &
  Record<typeof booleanAttributes[number], boolean>;

export interface FieldRecord {
  fieldId: string;
  tag: "input" | "select" | "textarea";
  type: string;
  attributes: FieldAttributes;
  snippets: InstructionSnippet[];
}

function readAttributes(field: FormControl): FieldAttributes {
  // The browser only reports tooShort/tooLong after user edits. Setting .value and
  // calling checkValidity() would miss these constraints, so read the attributes.
  const attributes = {} as FieldAttributes;
  for (const name of textAttributes) attributes[name] = field.getAttribute(name);
  for (const name of booleanAttributes) attributes[name] = field.hasAttribute(name);
  return attributes;
}

export function parseFormDocument(html: string) {
  const document = new DOMParser().parseFromString(html, "text/html");
  const formNumbers = new Map(Array.from(document.forms, (form, index) => [form, index + 1]));
  const fieldsInForm = new Map<number, number>();
  const usedIds = new Set<string>();

  const controls = Array.from(document.querySelectorAll<FormControl>("input, textarea, select"));
  const fields = controls.map((field): FieldRecord => {
    const tag = field.tagName.toLowerCase() as FieldRecord["tag"];
    const attributes = readAttributes(field);
    const formNumber = field.form ? (formNumbers.get(field.form) ?? 0) : 0;
    const fieldNumber = (fieldsInForm.get(formNumber) ?? 0) + 1;
    fieldsInForm.set(formNumber, fieldNumber);

    const base = attributes.id?.trim() || attributes.name?.trim() || `form#${formNumber}/field#${fieldNumber}`;
    let fieldId = base;
    for (let suffix = 2; usedIds.has(fieldId); suffix++) fieldId = `${base}#${suffix}`;
    usedIds.add(fieldId);

    return { fieldId, tag, type: field.type, attributes, snippets: collectInstructionText(field) };
  });
  return { document, controls, fields };
}

export function extractFields(html: string): FieldRecord[] {
  return parseFormDocument(html).fields;
}
