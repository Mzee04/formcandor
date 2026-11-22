const aliases = new Map([
  ["application/pdf", "pdf"],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"],
  ["application/msword", "doc"],
  ["image/jpeg", "jpg"], ["jpeg", "jpg"], ["image/png", "png"],
  ["image/gif", "gif"], ["image/webp", "webp"], ["text/plain", "txt"],
  ["image", "image/*"], ["images", "image/*"],
]);

export function normalizedTypes(values: string[]): string[] {
  const types = values.map((value) => value.trim().toLowerCase().replace(/^\./, "")).filter(Boolean);
  return [...new Set(types.map((type) => aliases.get(type) ?? type))].sort();
}

const typeToken = /[a-z0-9](?:[a-z0-9.+-]*[a-z0-9])?(?:\/(?:[a-z0-9.+-]*[a-z0-9]|\*))?/gi;
const knownTypes = new Set(aliases.values());

export function fileTypeTokens(text: string): string[] {
  return normalizedTypes(text.match(typeToken) ?? []);
}

export function statedFileTypes(text: string): string[] {
  const types = fileTypeTokens(text).filter((type) => knownTypes.has(type));
  // A named list such as "images (JPG, PNG)" describes the specific formats.
  const explicitWildcard = /\bimage\/\*/i.test(text);
  return types.length > 1 && !explicitWildcard ? types.filter((type) => type !== "image/*") : types;
}
