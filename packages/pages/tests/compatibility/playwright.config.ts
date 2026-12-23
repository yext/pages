import { defineConfig } from "@playwright/test";

export default defineConfig({
  testMatch: "generation.pw.ts",
  outputDir: "./test-results",
  timeout: 60_000,
  workers: 1,
  use: {
    browserName: "chromium",
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
});
