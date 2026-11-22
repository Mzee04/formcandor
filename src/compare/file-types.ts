const aliases = new Map([
  ["application/pdf", "pdf"],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"],
  ["application/msword", "doc"],
  ["image/jpeg", "jpg"], ["jpeg", "jpg"], ["image/png", "png"],
  ["image/gif", "gif"], ["image/webp", "webp"], ["text/plain", "txt"],
]);

export function normalizedTypes(values: string[]): string[] {
  const types = values.map((value) => value.trim().toLowerCase().replace(/^\./, "")).filter(Boolean);
  return [...new Set(types.map((type) => aliases.get(type) ?? type))].sort();
}
