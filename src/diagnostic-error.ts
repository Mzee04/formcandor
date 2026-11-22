export function redactDiagnosticText(text: string): string {
  const privateValues = [
    import.meta.env.VITE_FIREBASE_API_KEY,
    import.meta.env.VITE_RECAPTCHA_SITE_KEY,
    typeof globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN === "string"
      ? globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN : undefined,
  ];

  for (const value of privateValues) {
    if (value?.trim()) {
      text = text.replaceAll(value.trim(), "[redacted]");
      text = text.replaceAll(encodeURIComponent(value.trim()), "[redacted]");
    }
  }

  return text
    .replace(/AIz[a][\w-]{35}/g, "[redacted]")
    .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, "[redacted]")
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, "[redacted]");
}

export function describeError(error: unknown): string {
  const message = error instanceof Error
    ? `${error.name}: ${error.message}`
    : String(error);
  return redactDiagnosticText(message);
}
