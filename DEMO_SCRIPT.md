# FormCandor demo

About 2 minutes 55 seconds. Before recording, start FormCandor in a regular Chrome window with App Check configured and Gemini Nano ready. Leave **Replay saved results for this sample** unchecked for live runs. Trim model wait time in the edit. Read the narration and use the on-screen notes as directions.

## 0:00–0:32 · Signup password

**On screen**

Open FormCandor with **Signup password** selected. Click **Analyze form**, then show the **On-device (Gemini Nano)** result. Click the password length finding to highlight the field.

**Narration**

A signup form says your password should be 12 to 20 characters. Its HTML allows eight to 16. FormCandor puts those two rules side by side and highlights the field. Front-end developers, QA testers, and accessibility reviewers can see the wording, the browser constraint, and a suggested fix in one place.

## 0:32–1:00 · The rest of Signup

**On screen**

Show the digit and symbol findings and the optional middle name contradiction. Point to a suggested fix and the inference badge.

**Narration**

The instructions also ask for a number and a symbol, but the HTML misses both. Middle name says “optional” while the input is required. This run used Gemini Nano in Chrome. Firebase AI Logic prefers the on-device model and can fall back to the cloud if needed. The form text in this run stays on the device.

## 1:00–1:33 · Phone and postal code

**On screen**

Choose **Phone and postal code** and analyze. Show the phone example and its HTML constraints first, then the postal code and quantity findings.

**Narration**

Here the phone help gives an example with a country code. The input accepts exactly ten digits, so that example cannot fit. The postal code instructions allow letters but the input only accepts digits. The quantity label says one to ten and the HTML stops at five. The minimum matches, so FormCandor only flags the upper limit.

## 1:33–2:07 · File upload

**On screen**

Choose **File upload** and analyze. Show the file type and file count findings, then scroll to the size and date of birth findings. Click **Download JSON** or **Copy report**.

**Narration**

This upload says PDF or DOCX, but the picker allows JPG or PNG. It also says up to three files, while the input takes one. File size needs a separate check. The age requirement suggests setting a latest birth date or checking it on the server. The reports include the same suggested fixes you see here.

## 2:07–2:54 · Clean request form

**On screen**

Choose **Clean request form** and analyze. Show the optional PDF field in the preview and hold on **No findings**.

**Narration**

For the final sample, the label says one optional PDF and the HTML picker accepts PDF. The instructions and the HTML agree, so this form has zero findings. FormCandor checks that each model rule is supported by its own quote and uses code to compare the form's instructions with its attributes. That gives reviewers something concrete to check and fix. Thanks for watching.
