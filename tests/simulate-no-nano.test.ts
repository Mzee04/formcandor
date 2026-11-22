import { afterEach, beforeEach, expect, it, vi } from "vitest";
import analyzerHtml from "../index.html?raw";

// Run Firebase's browser adapter even though jsdom tests resolve packages in Node.
vi.mock("firebase/ai", async () => {
  const browserEntry = "../node_modules/@firebase/ai/dist/esm/index.esm.js";
  return import(/* @vite-ignore */ new URL(browserEntry, import.meta.url).href);
});

vi.mock("../src/firebase", async () => {
  const { initializeApp } = await import("firebase/app");
  const app = initializeApp({
    apiKey: "test-key",
    projectId: "formcandor-test",
    appId: "test-web-app",
  }, "simulate-no-nano-test");
  return { setupFirebase: () => ({ mode: "debug", app }) };
});

beforeEach(() => {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(analyzerHtml, "text/html").body.innerHTML;
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([
  { dev: true, query: "?simulateNoNano=1", simulated: true },
  { dev: false, query: "?simulateNoNano=1", simulated: false },
  { dev: true, query: "", simulated: false },
])("uses the real hybrid route (dev: $dev, query: '$query')", async ({ dev, query, simulated }) => {
  vi.stubEnv("DEV", dev);
  window.history.replaceState(null, "", `/${query}`);

  const availability = vi.fn().mockResolvedValue("available");
  const prompt = vi.fn().mockResolvedValue('{"rules":[]}');
  const create = vi.fn().mockResolvedValue({ prompt });
  vi.stubGlobal("LanguageModel", { availability, create });
  const fetch = vi.fn(async () => Response.json({
    candidates: [{ content: { parts: [{ text: '{"rules":[]}' }] } }],
  }));
  vi.stubGlobal("fetch", fetch);

  await import("../src/main");
  await vi.waitFor(() => expect(document.querySelector("#device-status")?.textContent).toBe(
    simulated ? "On-device: unavailable (simulated)" : "On-device: available",
  ));

  const html = document.querySelector<HTMLTextAreaElement>("#form-html")!;
  html.value = '<label>Code<input id="code"></label>';
  html.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector<HTMLButtonElement>("#analyze")!.click();

  const expected = simulated ? "Cloud fallback: 1 field" : "On-device (Gemini Nano): 1 field";
  await vi.waitFor(() => expect(document.querySelector("#inference-summary")?.textContent).toBe(expected));
  if (simulated) {
    expect(availability).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining(":generateContent"), expect.anything());
  } else {
    expect(availability).toHaveBeenCalled();
    expect(prompt).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
  }
});
