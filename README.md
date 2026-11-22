# FormCandor

FormCandor compares what a web form tells people with what its HTML enforces. It helps front-end developers, QA testers, and accessibility reviewers find mismatches between labels, help text, and browser constraints before people run into them.

A password reset form, for example, can cut off a pasted password at a limit it never explains. That can leave someone unable to sign in. [Password reset write-up](https://tanin.nanakorn.com/input-type-password-maxlength-20-is-considered-harmful-and-why-i-couldnt-login-into-vanguard/) · [Password rules issue](https://github.com/duffn/dumb-password-rules/issues/411)

## How it works

1. FormCandor reads the fields, labels, help text, and validation attributes from the HTML. It shows a sanitized, inactive preview.
2. Firebase AI Logic extracts rules from the instructions one clause at a time. Hybrid inference prefers Gemini Nano on-device in Chrome and can fall back to a cloud Gemini model. Firebase App Check helps protect calls to the AI Logic backend. The results show which inference path was used. [Firebase hybrid inference](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started) · [App Check](https://firebase.google.com/docs/app-check)
3. Zod checks the structure of each model response. FormCandor checks each rule against its exact quote and discards rules whose kind or values lack support in that text. If a response stays invalid after one retry, the field uses HTML checks. Validation details are available in **Download JSON** and for test runs in **Diagnostics**.
4. Deterministic code reads the HTML constraints, recognizes common instructions such as required markers, ranges, file types, and character classes, and compares the rules. It writes each suggested fix using the evidence in the form.

### Finding types

| Finding | Example |
| --- | --- |
| Contradiction | The password help says 12–20 characters, but the HTML allows 8–16. |
| Enforced but not mentioned | The HTML limits a code to 10 characters, and its label and help text give no limit. |
| Mentioned but not enforced | The password instructions require a digit, and the HTML accepts a password with no digits. |
| Needs manual review | The upload instructions say 5 MB per file. Check that limit in application or server code. |

## Set up and run

1. Install Node.js 24 with npm. Run `npm ci` from the project folder.
2. For live inference, open your Firebase project's **AI Logic** setup, choose **Gemini Developer API**, and register a web app. Copy `.env.example` to `.env.local` and fill in the web app config. For local testing, set `VITE_APPCHECK_PROVIDER=debug`. Keep `.env.local` out of Git. [Firebase setup](https://firebase.google.com/docs/ai-logic/get-started)
3. Set up App Check for the web app and enforce it for Firebase AI Logic. Start the dev server with `npm run dev` and open the app. In Chrome DevTools, find the App Check debug token and register it under **App Check → Apps → Manage debug tokens**. Keep the token private and reload after registering it. Restart Vite after editing `.env.local`. [App Check debug provider](https://firebase.google.com/docs/app-check/web/debug-provider)
4. Open FormCandor in Chrome, choose a sample or paste a form's outer HTML, and click **Analyze form**. Click a finding to highlight its field. **Copy report** copies Markdown and **Download JSON** saves the findings and any field validation diagnostics. [Local app](http://localhost:5173/)

You can use the app without Firebase configuration for HTML checks. For a repeatable sample run, select a sample and check **Replay saved results for this sample**. Replay uses saved, quote-checked model output and makes no live model calls.

### Enable Chrome on-device AI

1. Use Chrome Desktop 139 or later and check for updates in `chrome://settings/help`. Gemini Nano needs a supported device, at least 22 GB of free disk space for the Chrome profile, and a connection for the first download. Check the current memory, processor, and download requirements. [Chrome hardware requirements](https://developer.chrome.com/docs/ai/prompt-api#review_the_hardware_requirements)
2. Open `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, set it to **Enabled** if present, and relaunch Chrome. [Firebase setup for Chrome](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started)
3. In a regular Chrome window, open **Diagnostics** and click **A · Check Chrome**. If the model is downloadable or downloading, click **B · Prepare on-device model** and wait for the download. Use `chrome://on-device-internals` to check its status. [Local Diagnostics](http://localhost:5173/spike.html)
4. With App Check configured, run **C · On-device structured test**, **D · Hybrid test**, and **E · Cloud test**. C should report `ON_DEVICE`, E should report `IN_CLOUD`, and D reports the path used for each clause. Check **Sample coverage: Pass** and the Zod result for each test.

### Live hybrid fallback check

Automatic cloud fallback was verified live in Chrome using the dev-only `?simulateNoNano=1` switch. Each sample showed **Cloud fallback** and matched its on-device findings. **Signup password** had 4, **Phone and postal code** had 3, **File upload** had 4, and **Clean request form** had 0. The production build ignores the switch.

### Privacy

Form HTML is parsed and previewed in your browser. When Gemini Nano is available and used, the form HTML and instruction text stay on-device. Cloud fallback sends the instruction clauses needed to extract rules. Those clauses can include text from labels and help text, so review what you paste if the form contains sensitive information. Replay and HTML-only checks keep that text local.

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

## Tests

| Command | What it runs |
| --- | --- |
| `npm test` | 129 tests across 17 files, including the analyzer, Diagnostics, and the four sample forms |
| `npm run typecheck` | TypeScript checks |
| `npm run check:words` | Project wording check |
| `npm run build` | Production build for the analyzer and Diagnostics |
| `npm run verify` | Type checks, all tests, the wording check, and the production build |

The sample checks expect 4 findings for **Signup password**, 3 for **Phone and postal code**, 4 for **File upload**, and 0 for **Clean request form**. Automated tests run offline with mocked model calls. Use Diagnostics in the Chrome profile you plan to use for live inference.

## Known limits

- FormCandor works with static HTML, English instructions, and a limited set of HTML pattern shapes. JavaScript, server-side rules, and business logic need separate review.
- A file input's `accept` attribute guides the picker. Check file types and sizes on the server.
- A model may miss a rule. Quote checks and deterministic rules cover supported cases. If a model request reaches its 60-second deadline, FormCandor keeps completed fields and finishes with HTML checks.

## License and author

[MIT License](LICENSE). Built by Toyyib Olamilekan.
