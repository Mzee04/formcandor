import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  server: { host: "localhost", port: 5173, strictPort: true },
  build: {
    rolldownOptions: {
      input: {
        index: fileURLToPath(new URL("./index.html", import.meta.url)),
        spike: fileURLToPath(new URL("./spike.html", import.meta.url)),
      },
    },
  },
  test: { environment: "jsdom" },
});
