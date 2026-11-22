import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  CustomProvider,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
} from "firebase/app-check";

declare global {
  var FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string | undefined;
}

type AppCheckMode = "debug" | "recaptcha-v3" | "recaptcha-enterprise";

export type FirebaseSetup =
  | { mode: "none"; reason: string }
  | { mode: AppCheckMode; app: FirebaseApp };

function configuredValue(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && !trimmed.startsWith("replace-with-") ? trimmed : undefined;
}

export function setupFirebase(): FirebaseSetup {
  const apiKey = configuredValue(import.meta.env.VITE_FIREBASE_API_KEY);
  const projectId = configuredValue(import.meta.env.VITE_FIREBASE_PROJECT_ID);
  const appId = configuredValue(import.meta.env.VITE_FIREBASE_APP_ID);
  if (!apiKey || !projectId || !appId) {
    const missing = [
      !apiKey && "VITE_FIREBASE_API_KEY",
      !projectId && "VITE_FIREBASE_PROJECT_ID",
      !appId && "VITE_FIREBASE_APP_ID",
    ].filter(Boolean);
    return { mode: "none", reason: `Fill in ${missing.join(", ")} in .env.local.` };
  }

  const mode = import.meta.env.VITE_APPCHECK_PROVIDER;
  const siteKey = configuredValue(import.meta.env.VITE_RECAPTCHA_SITE_KEY);
  let provider: CustomProvider | ReCaptchaV3Provider | ReCaptchaEnterpriseProvider;
  if (import.meta.env.DEV && mode === "debug") {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    // The SDK normally exchanges its generated debug token before using this provider.
    provider = new CustomProvider({
      async getToken() {
        throw new Error("App Check debug mode is unavailable.");
      },
    });
  } else if (mode === "recaptcha-v3" && siteKey) {
    provider = new ReCaptchaV3Provider(siteKey);
  } else if (mode === "recaptcha-enterprise" && siteKey) {
    provider = new ReCaptchaEnterpriseProvider(siteKey);
  } else {
    return {
      mode: "none",
      reason: mode === "debug"
        ? "App Check debug mode requires the local development server."
        : "Select an App Check provider and set its site key for reCAPTCHA.",
    };
  }

  const app = initializeApp({
    apiKey,
    projectId,
    appId,
    authDomain: configuredValue(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
    storageBucket: configuredValue(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
    messagingSenderId: configuredValue(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
  });
  initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: false });
  return { mode, app };
}
