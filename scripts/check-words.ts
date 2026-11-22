import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const excludedNames = new Set(["node_modules", "dist", ".git"]);
const scriptPath = relative(root, fileURLToPath(import.meta.url));
const terms = [
  ["accu", "rate"],
  ["guaran", "teed"],
  ["unhack", "able"],
  ["100%", " safe"],
].map((parts) => parts.join(""));
const violations: string[] = [];

async function scan(directory: string): Promise<void> {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (excludedNames.has(entry.name)) continue;

    const path = join(directory, entry.name);
    const relativePath = relative(root, path);
    if (entry.isDirectory()) {
      await scan(path);
      continue;
    }
    if (!entry.isFile() || relativePath === scriptPath || relativePath === "CODEX_PROMPT.md") {
      continue;
    }

    const content = (await readFile(path, "utf8")).toLowerCase();
    if (terms.some((term) => content.includes(term))) {
      violations.push(relativePath);
    }
  }
}

await scan(root);
if (violations.length > 0) {
  console.error("Disallowed wording found in:");
  for (const path of violations.sort()) console.error(path);
  process.exitCode = 1;
} else {
  console.log("Word check passed.");
}
