# Deploy FormCandor

## Local Firebase and App Check

1. In your Firebase project, open **AI Logic** setup, choose **Gemini Developer API**, and register a web app. Copy `.env.example` to `.env.local` and fill in the web app config. Set `VITE_APPCHECK_PROVIDER=debug` for local testing. Keep `.env.local` out of Git. [Firebase setup](https://firebase.google.com/docs/ai-logic/get-started)
2. Set up App Check for the web app and confirm enforcement for Firebase AI Logic. Follow the [local run steps](../README.md#run-or-deploy-it-yourself) to start the dev server.
3. In Chrome DevTools, find the App Check debug token and register it under **App Check → Apps → Manage debug tokens**. Keep the token private and reload after registering it. Restart Vite after editing `.env.local`. [App Check debug provider](https://firebase.google.com/docs/app-check/web/debug-provider)

## Prepare Firebase Hosting

Hosting serves the production build from `dist`, with the analyzer at `/` and Diagnostics at `/spike.html`. The default Firebase project is `formcandor`. [Firebase Hosting configuration](https://firebase.google.com/docs/hosting/full-config)

1. In Google Cloud Console, select the **formcandor** project and open **Fraud Defense → Keys → Create key**. Enable the reCAPTCHA Enterprise API if prompted. Name the key **FormCandor Hosting**, choose **Web**, and keep the default score-based option with challenges and test mode off. Keep domain verification enabled and add `formcandor.web.app` and `formcandor.firebaseapp.com`. Create the key and copy its site key. [Create a website key](https://docs.cloud.google.com/recaptcha/docs/create-key-website)
2. In Firebase Console, open **Security → App Check → Apps** for **formcandor**. Register the existing web app with **reCAPTCHA Enterprise**, enter the same site key, and save. Under **APIs**, confirm **Firebase AI Logic** shows **Enforced**. [Set up App Check](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider) · [Protect Firebase AI Logic](https://firebase.google.com/docs/ai-logic/app-check)
3. In the project folder, add these lines to the Git-ignored `.env.production`. Replace the placeholder with the site key. Vite reads the remaining Firebase web config from `.env.local` unless you set it in `.env.production`. [Vite environment files](https://vite.dev/guide/env-and-mode)

   ```dotenv
   VITE_APPCHECK_PROVIDER=recaptcha-enterprise
   VITE_RECAPTCHA_SITE_KEY=replace-with-your-site-key
   ```

4. When you're ready to publish, run each command from the project folder. Install the CLI only if `firebase` is missing. [Firebase CLI](https://firebase.google.com/docs/cli)

   ```sh
   npm install -g firebase-tools
   ```

   Sign in with the account that has access to `formcandor`.

   ```sh
   firebase login
   ```

   Confirm `formcandor` is listed.

   ```sh
   firebase projects:list
   ```

   Deploy Hosting. The predeploy check requires a reCAPTCHA provider, a site key, and Firebase web config for the selected project before it builds the app. [Deploy to Firebase Hosting](https://firebase.google.com/docs/hosting/quickstart)

   ```sh
   firebase deploy --only hosting --project formcandor
   ```

5. After deployment, confirm Diagnostics shows **App Check: recaptcha-enterprise** and **E · Cloud test** reports `IN_CLOUD` and **Sample coverage: Pass**. Use the analyzer URL as the judge link. [Analyzer](https://formcandor.web.app/) · [Diagnostics](https://formcandor.web.app/spike.html)
