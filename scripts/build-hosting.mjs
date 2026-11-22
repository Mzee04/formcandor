import { execSync } from "node:child_process";
import { loadEnv } from "vite";

const env = loadEnv("production", process.cwd(), "VITE_");
const provider = env.VITE_APPCHECK_PROVIDER;
if (provider !== "recaptcha-enterprise" && provider !== "recaptcha-v3") {
  console.error("Set VITE_APPCHECK_PROVIDER to recaptcha-enterprise or recaptcha-v3 in .env.production.");
  process.exit(1);
}

const required = [
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_APP_ID",
  "VITE_RECAPTCHA_SITE_KEY",
];
const missing = required.filter((name) => {
  const value = env[name]?.trim();
  return !value || value.startsWith("replace-with-");
});
if (missing.length) {
  console.error(`Set these variables before deploying Hosting: ${missing.join(", ")}.`);
  process.exit(1);
}

const hostingProject = process.env.GCLOUD_PROJECT;
if (hostingProject && env.VITE_FIREBASE_PROJECT_ID.trim() !== hostingProject) {
  console.error("VITE_FIREBASE_PROJECT_ID must match the Firebase project selected for Hosting.");
  process.exit(1);
}

execSync("npm run build", {
  env: { ...process.env, NODE_ENV: "production" },
  stdio: "inherit",
});
