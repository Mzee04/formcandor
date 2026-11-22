import signup from "./fixtures/signup-password.html?raw";
import contact from "./fixtures/contact-phone-postcode.html?raw";
import upload from "./fixtures/file-upload.html?raw";
import clean from "./fixtures/clean-form.html?raw";

const replays = import.meta.glob<Readonly<Record<string, unknown>>>("./replay/*.json", { eager: true, import: "default" });

export const samples = [
  { id: "signup-password", label: "Signup password", html: signup },
  { id: "contact-phone-postcode", label: "Phone and postal code", html: contact },
  { id: "file-upload", label: "File upload", html: upload },
  { id: "clean-form", label: "Clean request form", html: clean },
].map((sample) => ({ ...sample, replay: replays[`./replay/${sample.id}.json`] }));
