import { expect, it, vi } from "vitest";
import { compareFields } from "../src/compare/comparator";
import { parseFormDocument } from "../src/extract/dom";
import { createPreview } from "../src/ui/preview";

it("sanitizes untrusted form markup before placing it in a shadow root", () => {
  const host = document.createElement("div");
  const preview = createPreview(host);
  const parsed = parseFormDocument(`
    <form id="form" action="/outside" data-formcandor-field="1" onsubmit="globalThis.previewPayload = 1">
      <script>globalThis.previewPayload = 2</script>
      <style>body { background-color: red; }</style>
      <iframe srcdoc="<input id=inner>"></iframe>
      <img src="data:," onerror="globalThis.previewPayload = 3">
      <label for="first">Reference</label><input id="first" required title="Reference"
        data-formcandor-field="901" onfocus="globalThis.previewPayload = 4">
      <label for="second">Details</label><textarea id="second" name="details"></textarea>
      <button type="submit" formaction="/outside">Submit</button>
    </form>`);
  preview.render(parsed);
  const root = host.shadowRoot!;
  const form = root.querySelector("form")!;
  expect(form).toBeTruthy();
  expect(form.querySelector("script, style, iframe, img, [src], [action], [formaction], [onsubmit], [onfocus], [data-formcandor-field]")).toBeNull();
  expect([...form.querySelectorAll("input, textarea, button")].every((control) => control.hasAttribute("disabled"))).toBe(true);
  const submit = new Event("submit", { bubbles: true, cancelable: true });
  expect(form.dispatchEvent(submit)).toBe(false);
  expect(Reflect.get(globalThis, "previewPayload")).toBeUndefined();
});

it("maps sanitized controls to findings, highlights by field ID, and reveals a hover note", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const preview = createPreview(host);
  try {
    const parsed = parseFormDocument('<form><input name="reference"><input name="reference" required></form>');
    preview.render(parsed);
    preview.setFindings(compareFields(parsed.fields, new Map()));
    const root = host.shadowRoot!;
    const first = root.querySelector<HTMLElement>('[data-field-id="reference"]')!;
    const second = root.querySelector<HTMLElement>('[data-field-id="reference#2"]')!;
    second.scrollIntoView = vi.fn();
    preview.highlight("reference#2");
    expect(second.scrollIntoView).toHaveBeenCalled();
    expect(second.classList.contains("selected")).toBe(true);
    expect(first.classList.contains("selected")).toBe(false);
    expect(root.activeElement).toBe(second);
    second.dispatchEvent(new Event("pointerenter"));
    const tooltip = second.querySelector<HTMLElement>('[role="tooltip"]')!;
    expect(tooltip.hidden).toBe(false);
    expect(tooltip.textContent).toContain("Enforced but not mentioned");
    second.dispatchEvent(new Event("pointerleave"));
    expect(tooltip.hidden).toBe(true);
  } finally {
    host.remove();
  }
});
