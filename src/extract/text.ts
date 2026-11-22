export type FormControl = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
export type SourceKind = "label" | "help" | "placeholder" | "title" | "error" | "aria";

export interface InstructionSnippet {
  sourceKind: SourceKind;
  text: string;
}

const skippedTags = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "INPUT", "TEXTAREA", "SELECT"]);
const blockTags = new Set(["DIV", "P", "LI", "UL", "OL", "SECTION", "H1", "H2", "H3", "H4", "H5", "H6"]);
const controls = "input, textarea, select";
const hintTerms = /hint|help|desc|error|note/i;

function hidden(element: Element): boolean {
  const style = (element as HTMLElement).style;
  return element.hasAttribute("hidden") || style?.display === "none" || style?.visibility === "hidden";
}

function readableText(element: Element, includeHidden = false): string {
  function walk(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const current = node as Element;
    if (skippedTags.has(current.tagName) || (!includeHidden && hidden(current))) return "";
    if (current.tagName === "BR") return " ";

    const text = Array.from(current.childNodes, walk).join("");
    return blockTags.has(current.tagName) ? ` ${text} ` : text;
  }

  if (!includeHidden) {
    for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (hidden(ancestor)) return "";
    }
  }
  return walk(element);
}

function hintKind(element: Element): SourceKind | undefined {
  const name = `${element.id} ${element.getAttribute("class") ?? ""}`;
  if (element.getAttribute("role") === "alert" || /error/i.test(name)) return "error";
  if (hintTerms.test(name) || element.hasAttribute("aria-live")) return "help";
  return undefined;
}

export function collectInstructionText(field: FormControl): InstructionSnippet[] {
  const snippets: InstructionSnippet[] = [];
  const seen = new Set<string>();
  let remaining = 1500;

  function add(sourceKind: SourceKind, value: string | null) {
    const text = value?.replace(/\s+/g, " ").trim();
    if (!text || remaining < 1) return;
    const key = `${sourceKind}:${text}`;
    if (seen.has(key)) return;
    const clipped = text.slice(0, remaining).trimEnd();
    if (!clipped) return;
    snippets.push({ sourceKind, text: clipped });
    seen.add(key);
    remaining -= clipped.length + 1;
  }

  for (const label of field.labels ?? []) add("label", readableText(label));
  add("aria", field.getAttribute("aria-label"));
  for (const [attribute, kind] of [
    ["aria-labelledby", "aria"],
    ["aria-describedby", "help"],
  ] as const) {
    const ids = field.getAttribute(attribute)?.trim().split(/\s+/) ?? [];
    for (const id of ids) {
      const element = field.ownerDocument.getElementById(id);
      if (element) add(kind, readableText(element, true));
    }
  }

  add("placeholder", field.getAttribute("placeholder"));
  add("title", field.getAttribute("title"));
  for (const attribute of field.attributes) {
    if (/^data-.*error/i.test(attribute.name)) add("error", attribute.value);
  }

  // An unreferenced hint is local only when its wrapper identifies the same control.
  let wrapper = field.parentElement;
  if (wrapper?.tagName === "LABEL") wrapper = wrapper.parentElement;
  if (wrapper && wrapper.querySelectorAll(controls).length === 1) {
    for (const element of wrapper.querySelectorAll("[class], [id], [role], [aria-live]")) {
      if (element === field || element.matches(controls) || element.closest("label")) continue;
      const kind = hintKind(element);
      if (kind) add(kind, readableText(element));
    }
  }

  return snippets;
}
