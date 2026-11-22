export function getLanguageModel() {
  return (globalThis as typeof globalThis & {
    LanguageModel?: { availability?: () => Promise<string> };
  }).LanguageModel;
}

export function requireLanguageModel(): void {
  if (typeof getLanguageModel()?.availability !== "function") {
    throw new Error("LanguageModel is unavailable. Use a normal Chrome window and check the flags in the setup instructions.");
  }
}
