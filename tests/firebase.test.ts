import { initializeApp, type FirebaseApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider, ReCaptchaV3Provider } from "firebase/app-check";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setupFirebase } from "../src/firebase";

vi.mock("firebase/app", () => ({ initializeApp: vi.fn() }));
vi.mock("firebase/app-check", () => ({
  initializeAppCheck: vi.fn(),
  CustomProvider: class {},
  ReCaptchaEnterpriseProvider: class {},
  ReCaptchaV3Provider: class {},
}));

const app = {} as FirebaseApp;
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(initializeApp).mockReturnValue(app);
  vi.stubGlobal("FIREBASE_APPCHECK_DEBUG_TOKEN", undefined);
  vi.stubEnv("DEV", true);
  vi.stubEnv("VITE_FIREBASE_API_KEY", "test-key");
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "test-project");
  vi.stubEnv("VITE_FIREBASE_APP_ID", "test-app");
  vi.stubEnv("VITE_APPCHECK_PROVIDER", "debug");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("explains missing config without initializing Firebase", () => {
  vi.stubEnv("VITE_FIREBASE_API_KEY", undefined);
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "replace-with-project-id");

  expect(setupFirebase()).toEqual({
    mode: "none",
    reason: expect.stringContaining("VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID"),
  });
  expect(initializeApp).not.toHaveBeenCalled();
});

it("enables generated debug tokens before initializing dev App Check", () => {
  vi.mocked(initializeAppCheck).mockImplementation(() => {
    expect(self.FIREBASE_APPCHECK_DEBUG_TOKEN).toBe(true);
    return {} as ReturnType<typeof initializeAppCheck>;
  });

  expect(setupFirebase().mode).toBe("debug");
  expect(initializeAppCheck).toHaveBeenCalledOnce();
});

it("blocks debug mode in production", () => {
  vi.stubEnv("DEV", false);
  expect(setupFirebase().mode).toBe("none");
  expect(self.FIREBASE_APPCHECK_DEBUG_TOKEN).toBeUndefined();
  expect(initializeAppCheck).not.toHaveBeenCalled();
});

it.each([
  ["recaptcha-v3", ReCaptchaV3Provider],
  ["recaptcha-enterprise", ReCaptchaEnterpriseProvider],
] as const)("configures %s in production without enabling debug mode", (mode, Provider) => {
  vi.stubEnv("DEV", false);
  vi.stubEnv("VITE_APPCHECK_PROVIDER", mode);
  vi.stubEnv("VITE_RECAPTCHA_SITE_KEY", "placeholder-for-test");

  expect(setupFirebase().mode).toBe(mode);
  expect(initializeAppCheck).toHaveBeenCalledWith(
    app,
    expect.objectContaining({ provider: expect.any(Provider) }),
  );
  expect(self.FIREBASE_APPCHECK_DEBUG_TOKEN).toBeUndefined();
});
