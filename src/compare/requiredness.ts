import type { InstructionSnippet } from "../extract/text";

export function statedRequiredness(snippets: readonly InstructionSnippet[]) {
  const copy = snippets.filter(({ sourceKind }) => sourceKind === "label" || sourceKind === "help" || sourceKind === "aria");
  const optional = copy.find(({ text }) =>
    /\bnot\s+required\b/i.test(text) || (/\boptional\b/i.test(text) && !/\bnot\s+optional\b/i.test(text)),
  );
  if (optional) return { kind: "optional", quote: optional.text } as const;

  const required = copy.find(({ text }) =>
    /\brequired\b|\bnot\s+optional\b/i.test(text) || /\*\s*$/.test(text),
  );
  return required ? { kind: "required", quote: required.text } as const : undefined;
}
