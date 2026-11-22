import DOMPurify from "dompurify";
import type { Finding } from "../compare/comparator";
import type { parseFormDocument } from "../extract/dom";
import { fieldLabel, findingNames } from "./presentation";

const marker = "data-formcandor-field";
const allowedTags = [
  "body", "form", "fieldset", "legend", "label", "input", "textarea", "select", "option", "optgroup",
  "button", "div", "section", "article", "p", "span", "small", "strong", "em", "b", "i",
  "ul", "ol", "li", "h1", "h2", "h3", "h4", "br", "hr", "code",
];
const allowedAttributes = [
  marker, "id", "for", "type", "placeholder", "title", "aria-label", "aria-labelledby",
  "aria-describedby", "required", "minlength", "maxlength", "min", "max", "step", "pattern",
  "accept", "multiple", "inputmode", "readonly", "disabled", "checked", "selected", "size",
];
const stylesheet = `
  :host { display: block; color: #253632; font: .875rem/1.45 system-ui, sans-serif; }
  * { box-sizing: border-box; }
  .canvas { background: #f7f9f6; border: 1px solid #d7e1db; border-radius: 12px; padding: 1rem; overflow-wrap: anywhere; }
  h1, h2, h3, h4 { font-size: 1rem; margin: 0 0 .75rem; line-height: 1.3; }
  p, form > div, fieldset > div { margin: 0 0 .75rem; }
  p { margin-top: .3rem; color: #4b625b; }
  label { font-weight: 650; display: block; }
  .preview-field { display: block; position: relative; margin-top: .2rem; border-radius: 6px; }
  .preview-field.selected, .preview-field:focus-visible { outline: 2px solid #18725e; outline-offset: 3px; }
  input, textarea, select, button { font: inherit; color: #445b51; background: white; border: 1px solid #bccdc5; border-radius: 6px; padding: .5rem; max-width: 100%; }
  input:not([type=radio]):not([type=checkbox]), textarea, select { width: 100%; min-height: 2rem; }
  input, textarea, select { pointer-events: none; }
  .tooltip { position: absolute; left: 0; top: calc(100% + .25rem); z-index: 1; max-width: 100%; min-width: 10rem; color: white; background: #163a32; padding: .5rem .65rem; border-radius: 6px; box-shadow: 0 4px 12px #1a2f2940; }
  .tooltip ul { margin: 0; padding-left: 1rem; }
  .empty { margin: 0; }
`;

export function createPreview(host: HTMLElement) {
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = stylesheet;
  const canvas = document.createElement("div");
  canvas.className = "canvas";
  root.append(style, canvas);
  root.addEventListener("submit", (event) => event.preventDefault());
  const controls = new Map<string, { anchor: HTMLElement; tooltip: HTMLElement }>();
  let selected: HTMLElement | undefined;

  function clear() {
    controls.clear();
    selected = undefined;
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "The form preview will appear here.";
    canvas.replaceChildren(empty);
  }

  function render(parsed: ReturnType<typeof parseFormDocument>) {
    controls.clear();
    selected = undefined;
    for (const element of parsed.document.querySelectorAll(`[${marker}]`)) element.removeAttribute(marker);
    parsed.controls.forEach((control, index) => control.setAttribute(marker, String(index)));
    const safe = DOMPurify.sanitize(parsed.document.body, {
      ALLOWED_TAGS: allowedTags,
      ALLOWED_ATTR: allowedAttributes,
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      FORBID_TAGS: ["style", "template", "noscript", "svg", "math", "script"],
      FORBID_CONTENTS: ["style", "template", "noscript", "svg", "math", "script", "iframe", "object"],
      RETURN_DOM_FRAGMENT: true,
    });

    for (const control of safe.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement>(
      "input, textarea, select, button",
    )) {
      control.disabled = true;
      const key = control.getAttribute(marker);
      control.removeAttribute(marker);
      if (key === null || (control instanceof HTMLInputElement && control.type === "hidden")) continue;
      const field = parsed.fields[Number(key)];
      if (!field) continue;
      const anchor = document.createElement("span");
      anchor.className = "preview-field";
      anchor.dataset.fieldId = field.fieldId;
      anchor.setAttribute("aria-label", fieldLabel(field));
      const tooltip = document.createElement("span");
      tooltip.className = "tooltip";
      tooltip.id = `preview-finding-${key}`;
      tooltip.setAttribute("role", "tooltip");
      tooltip.hidden = true;
      control.replaceWith(anchor);
      anchor.append(control, tooltip);
      const reveal = () => { if (tooltip.childElementCount) tooltip.hidden = false; };
      const conceal = () => { tooltip.hidden = true; };
      anchor.addEventListener("pointerenter", reveal);
      anchor.addEventListener("pointerleave", conceal);
      anchor.addEventListener("focus", reveal);
      anchor.addEventListener("blur", conceal);
      controls.set(field.fieldId, { anchor, tooltip });
    }

    canvas.replaceChildren(safe);
  }

  function setFindings(findings: readonly Finding[]) {
    for (const [id, { anchor, tooltip }] of controls) {
      const items = findings.filter((finding) => finding.fieldId === id);
      tooltip.hidden = true;
      tooltip.replaceChildren();
      anchor.removeAttribute("tabindex");
      anchor.removeAttribute("aria-describedby");
      if (items.length === 0) continue;
      const list = document.createElement("ul");
      for (const finding of items) {
        const item = document.createElement("li");
        item.textContent = `${findingNames[finding.type]}. ${finding.explanation}`;
        list.append(item);
      }
      tooltip.append(list);
      anchor.tabIndex = 0;
      anchor.setAttribute("aria-describedby", tooltip.id);
    }
  }

  function highlight(fieldId: string) {
    selected?.classList.remove("selected");
    selected = controls.get(fieldId)?.anchor;
    if (!selected) return;
    selected.classList.add("selected");
    selected.scrollIntoView?.({ block: "nearest" });
    selected.focus({ preventScroll: true });
  }

  clear();
  return { clear, render, setFindings, highlight };
}
