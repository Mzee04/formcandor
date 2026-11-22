import { expect, it } from "vitest";
import { extractFields } from "../src/extract/dom";

it("reads every requested attribute as written", () => {
  const [field] = extractFields(`<form>
    <input id="custom" name="custom-name" type="email" required="false" minlength="08" maxlength="16"
      min="1" max="9" step="2" pattern="[A-Z]+" accept=".pdf" multiple inputmode="email"
      autocomplete="email" readonly disabled size="20" value="x">
  </form>`);
  expect(field.attributes).toEqual({
    id: "custom", name: "custom-name", type: "email",
    minlength: "08", maxlength: "16", min: "1", max: "9", step: "2", pattern: "[A-Z]+",
    accept: ".pdf", inputmode: "email", autocomplete: "email", size: "20",
    required: true, multiple: true, readonly: true, disabled: true,
  });
});

it("collects associated labels, ARIA text, nearby hints, and error text by source", () => {
  const [field] = extractFields(`<form>
    <div class="field">
      <label for="code">Reference <span>code</span></label>
      <label>Wrapped <input id="code" aria-label="Request code" aria-labelledby="reference-id extra"
        aria-describedby="official-help" title="Use your code" placeholder="Example code"
        data-error-text="Invalid code"></label>
      <span id="reference-id">Reference identifier</span>
      <span id="extra" hidden>Order identifier</span>
      <p id="official-help">Use 4–8 characters.</p>
      <p class="field-note">Check the form instructions.</p>
      <p role="alert">An error example.</p>
      <p aria-live="polite">An update example.</p>
      <p class="hidden-help" hidden>Hidden helper</p>
    </div>
    <p class="other-input-help">Other input instructions</p>
    <input id="other">
  </form>`);
  expect(field.snippets).toEqual([
    { sourceKind: "label", text: "Reference code" },
    { sourceKind: "label", text: "Wrapped" },
    { sourceKind: "aria", text: "Request code" },
    { sourceKind: "aria", text: "Reference identifier" },
    { sourceKind: "aria", text: "Order identifier" },
    { sourceKind: "help", text: "Use 4–8 characters." },
    { sourceKind: "placeholder", text: "Example code" },
    { sourceKind: "title", text: "Use your code" },
    { sourceKind: "error", text: "Invalid code" },
    { sourceKind: "help", text: "Check the form instructions." },
    { sourceKind: "error", text: "An error example." },
    { sourceKind: "help", text: "An update example." },
  ]);
});

it("preserves stable unique ids and supports controls linked from outside a form", () => {
  const html = '<form id="one"><input name="choice"><input name="choice"><textarea></textarea></form>'
    + '<select form="one"><option>Option</option></select><input id="outside"><input>';
  const fields = extractFields(html);
  expect(fields.map(({ fieldId }) => fieldId)).toEqual([
    "choice", "choice#2", "form#1/field#3", "form#1/field#4", "outside", "form#0/field#2",
  ]);
  expect(fields.map(({ type }) => type)).toEqual(["text", "text", "textarea", "select-one", "text", "text"]);
  expect(extractFields(html)).toEqual(fields);
});

it("clamps instruction text to the per-field budget", () => {
  const [field] = extractFields(`<label><input placeholder="Optional example">${"x".repeat(1900)}</label>`);
  expect(field.snippets).toHaveLength(1);
  expect(field.snippets[0].text).toHaveLength(1500);
});

it("keeps pasted scripts and event handlers inert and out of instruction snippets", () => {
  const [field] = extractFields(`<form><label>Code
    <script>globalThis.formcandorPayload = "script ran";</script>
    <img onerror='globalThis.formcandorPayload = "handler ran"'>
    <input name="code" onfocus='globalThis.formcandorPayload = "focus ran"'>
  </label></form>`);
  expect(field.snippets).toEqual([{ sourceKind: "label", text: "Code" }]);
  expect(Reflect.get(globalThis, "formcandorPayload")).toBeUndefined();
  expect(document.querySelector("input[name=code]")).toBeNull();
});
