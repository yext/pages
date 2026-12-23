import { existsSync } from "node:fs";
import { defineConfig } from "vite";
import yextSSG from "@yext/pages/vite-plugin";

// Exercise both spellings of the bundler options through a config callback.
export default defineConfig(async ({ command }) => ({
  plugins: [yextSSG()],
  build: {
    [existsSync("sites-config/ci.json") ? "rollupOptions" : "rolldownOptions"]: {
      external: command === "build" ? ["node:path"] : [],
      output: { banner: "globalThis.__SITE_ONLY__ = true;" },
    },
  },
}));
