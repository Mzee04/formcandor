# FormCandor

## Try it

- [Live app](https://formcandor.web.app)
- [Diagnostics](https://formcandor.web.app/spike.html)
- [Source repository](https://github.com/Mzee04/formcandor)

**30-second judge walkthrough**

1. Open the live app and choose **Signup password** under **Sample form**.
2. Click **Analyze form**. Read the inference badge above the findings. It shows **On-device (Gemini Nano)** or **Cloud fallback**.
3. Click a finding to highlight its field in the preview.
4. Choose **Clean request form** and click **Analyze form** again. Look for **No findings**.

**Replay saved results for this sample** works without Gemini Nano. Check it to use saved results without a live model call.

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

Use **Copy report** to copy Markdown or **Download JSON** to save the findings and field validation details.

## Enable Chrome on-device AI

1. Use Chrome Desktop 139 or later and check for updates in `chrome://settings/help`. Gemini Nano needs a supported device, at least 22 GB of free disk space for the Chrome profile, and a connection for the first download. Check the current memory, processor, and download requirements. [Chrome hardware requirements](https://developer.chrome.com/docs/ai/prompt-api#review_the_hardware_requirements)
2. Open `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, set it to **Enabled** if present, and relaunch Chrome. [Firebase setup for Chrome](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started)
3. In a regular Chrome window, open **Diagnostics** and click **A · Check Chrome**. If the model is downloadable or downloading, click **B · Prepare on-device model** and wait for the download. Use `chrome://on-device-internals` to check its status. [Diagnostics](https://formcandor.web.app/spike.html)
4. When Chrome reports that the model is available, run **C · On-device structured test**, **D · Hybrid test**, and **E · Cloud test**. C should report `ON_DEVICE`, E should report `IN_CLOUD`, and D reports the path used for each clause. Check **Sample coverage: Pass** and the Zod result for each test.

### Live hybrid fallback check

Automatic cloud fallback was verified live in Chrome using the dev-only `?simulateNoNano=1` switch. Each sample showed **Cloud fallback** and matched its on-device findings. **Signup password** had 4, **Phone and postal code** had 3, **File upload** had 4, and **Clean request form** had 0. The production build ignores the switch.

### Privacy

Form HTML is parsed and previewed in your browser. When Gemini Nano is available and used, the form HTML and instruction text stay on-device. Cloud fallback sends the instruction clauses needed to extract rules. Those clauses can include text from labels and help text, so review what you paste if the form contains sensitive information. Replay and HTML-only checks keep that text local.

## Tests

| Command | What it runs |
| --- | --- |
| `npm test` | 129 tests across 17 files, including the analyzer, Diagnostics, and the four sample forms |
| `npm run typecheck` | TypeScript checks |
| `npm run check:words` | Project wording check |
| `npm run build` | Production build for the analyzer and Diagnostics |
| `npm run verify` | Type checks, all tests, the wording check, and the production build |

The sample checks expect 4 findings for **Signup password**, 3 for **Phone and postal code**, 4 for **File upload**, and 0 for **Clean request form**. Automated tests run offline with mocked model calls. Use Diagnostics in the Chrome profile you plan to use for live inference.

## Limits

FormCandor analyzes static HTML that you paste by hand and reads English instructions. Reading forms rendered by JavaScript directly from a live page is planned.

- FormCandor supports a limited set of HTML pattern shapes. Server rules and business logic need separate review.
- A file input's `accept` attribute guides the picker. Check file types and sizes on the server.
- A model may miss a rule. Quote checks and deterministic rules cover supported cases. If a model request reaches its 60-second deadline, FormCandor keeps completed fields and finishes with HTML checks.

## Run or deploy it yourself

Install Node.js 24 with npm. Run these commands from the project folder.

```sh
npm ci
npm run dev
```

Open the address printed by Vite. HTML checks and sample replay work without Firebase. See the [deployment guide](docs/DEPLOY.md) for local Firebase setup, App Check, and Hosting.

## License and author

[MIT License](LICENSE). Built by Toyyib Olamilekan.
