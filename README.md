# FormCandor

FormCandor is a tool for QA engineers, frontend developers, designers, and accessibility reviewers to flag differences between what a form says and what its HTML enforces.

A reader described getting locked out after a password reset form at a large financial site silently cut off a pasted password. A separate issue documents a similar password length limit. [Password reset write-up](https://tanin.nanakorn.com/input-type-password-maxlength-20-is-considered-harmful-and-why-i-couldnt-login-into-vanguard/) · [Password rules issue](https://github.com/duffn/dumb-password-rules/issues/411)

## Analyze a form

Run `npm install` and `npm run dev`, then open [FormCandor](http://localhost:5173/) in Chrome. Paste form HTML or choose a sample, then click **Analyze form**. Select a finding to locate its field in the preview. **Copy report** copies Markdown, and **Download JSON** exports the same findings. Suggested fixes come from the comparator and appear in both reports.

Live analysis is the default. It sends each instruction clause to Firebase AI Logic, prefers Gemini Nano on-device, and shows the inference path for each field. Cloud fallback sends the clause text to the cloud model. With missing Firebase configuration, HTML checks are available on their own.

Each inference attempt has a 60-second deadline. If a request times out, analysis shows the error, keeps completed fields, and finishes with HTML checks for the remaining fields. The next analysis starts with a fresh model.

To review the examples offline, select a sample and check **Replay saved results for this sample** before analyzing. Replay uses selected, quote-checked rules captured through Firebase AI Logic on-device and in the cloud for the bundled fixtures. The saved upload rules retain the stated maxima. Editing the HTML switches back to live analysis or HTML-only checks.

## Diagnostics

The first milestone tests structured rule extraction on a fixed sample through Firebase AI Logic. Run the dev server and open [Diagnostics](http://localhost:5173/spike.html).

```sh
npm install
npm run dev
```

1. Open `chrome://settings/help` in Chrome Desktop and install any update. Use Chrome 139 or later. On macOS, the listed requirements include 22 GB free on the Chrome profile volume and, for the CPU path, at least 16 GB of RAM and four cores. Check with `df -h ~` and `sysctl hw.memsize`. Use an unmetered connection for the first download. [Chrome requirements](https://developer.chrome.com/docs/ai/prompt-api#review_the_hardware_requirements)
2. Open `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, set it to **Enabled**, and relaunch. If step 3 shows **unavailable**, try `chrome://flags/#optimization-guide-on-device-model` set to **Enabled BypassPerfRequirement**, if shown, and relaunch again. [Firebase setup for Chrome](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started)
3. In a normal Chrome window, open [Diagnostics](http://localhost:5173/spike.html) and click **A · Check Chrome**. If it reports **downloadable** or **downloading**, click **B · Prepare on-device model** and wait for 100%. A first download can take several minutes. See `chrome://on-device-internals` for the model status.
4. In the Firebase console, create a Spark project named `formcandor` with Analytics off. Open **AI Services → AI Logic → Get started**, choose **Gemini Developer API**, and register a web app. Copy `.env.example` to `.env.local` if the local file does not exist, fill in the web app config, and keep `VITE_APPCHECK_PROVIDER=debug`. Restart the dev server after editing the file. [Firebase console](https://console.firebase.google.com/)
5. Under **Security → App Check → APIs**, check that Firebase AI Logic is **Enforced**. Reload Diagnostics and look for the **Firebase App Check debug token** in the Chrome DevTools console. Register it under **App Check → Apps → ⋮ → Manage debug tokens** for the web app, then reload. Keep the token private. [App Check debug provider](https://firebase.google.com/docs/app-check/web/debug-provider)
6. Click **C · On-device structured test**, **D · Hybrid test**, and **E · Cloud test**. C should show `ON_DEVICE` and E should show `IN_CLOUD`. D reports the path for each clause. Look for `Sample coverage: Pass` and valid Zod responses for all three buttons. Copy the on-page results when reporting the run.

### How the tests run

C uses Firebase AI Logic in `ONLY_ON_DEVICE` mode and waits for `initializeDeviceModel()` after the click. D uses `PREFER_ON_DEVICE` and can fall back while Chrome is downloading the model or when the device model is unavailable. E uses `ONLY_IN_CLOUD`. Both paths are configured for structured JSON, with a response constraint on-device and a JSON MIME type and response schema in the cloud. Diagnostics displays the SDK's inference source and checks the response with Zod. `VITE_CLOUD_MODEL` defaults to `gemini-3.5-flash-lite` when left blank. [Firebase inference options](https://firebase.google.com/docs/ai-logic/hybrid/web/configuration-options) · [Structured output](https://firebase.google.com/docs/ai-logic/hybrid/web/generate-structured-output)

After the clause extraction update, C and D returned both sample rules on-device without using the pattern fallback. E passed with both rules in the cloud. C and D send one clause at a time. Each response is checked with Zod, and each rule's quote is checked against its own clause. The fallback fills explicitly required character classes missing from the verified model rules, keeps the original wording, and marks its source as `pattern`. E sends the full sample in one cloud call.

## Deterministic comparison

The core parses HTML in an inert document, collects instruction snippets, and reads validation attributes directly. Setting a field's value in code and calling `checkValidity()` can miss length violations because the browser checks those conditions after user edits. [HTML form control infrastructure](https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#attr-fe-maxlength)

The comparator consumes validated stated rules and reports contradictions, HTML rules missing from the copy, stated rules missing HTML enforcement, and rules that need manual review. A quote check retains the original wording and discards model rules whose type, bounds, or values lack support in their own quote. Before reporting an undocumented constraint, the comparator checks labels and help text for explicit instructions such as ranges, international phone examples, and file types or limits. The fixture tests cover signup, parcel, document upload, and matching copy and constraints. Reports are available through the Markdown and JSON builders.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Serve both pages at `http://localhost:5173` |
| `npm test` | Run the offline diagnostics and deterministic core tests |
| `npm run typecheck` | Check TypeScript |
| `npm run check:words` | Check project wording |
| `npm run build` | Build the two pages |
| `npm run verify` | Run type checks, tests, wording check, and build |

## Limits

The diagnostics page exercises one English sample. The model can miss or misread rules. The local download depends on Chrome's Prompt API and device eligibility. Tests validate the wiring with mocked model calls. Use Diagnostics in the target Chrome profile to verify live model results.

Comparison covers static HTML and a limited set of pattern shapes. JavaScript and server validation require separate review. HTML cannot enforce file size, and its file type attribute configures the picker filter.

## Built during the submission period

Built the Vite and strict TypeScript scaffold, browser diagnostics, Firebase AI Logic wiring, HTML extraction, deterministic comparison, the analyzer and sanitized preview, sample replay, report exports, and offline tests. The project uses Firebase, Zod, DOMPurify, Vitest, jsdom, tsx, and an AI coding assistant.

## License

MIT · Toyyib Olamilekan
