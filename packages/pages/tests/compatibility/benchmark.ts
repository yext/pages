import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { buildFixture } from "./fixture.js";

// Keep the site under the workspace so Vite resolves the same packages as the tests.
const root = mkdtempSync(join(import.meta.dirname, "bench-"));
try {
  const plugin = join(root, "plugin");
  buildFixture(join(root, "site"), plugin, false);
  cpSync(join(import.meta.dirname, "generation.bench.js"), join(plugin, "generation.bench.js"));
  execFileSync(
    process.env.DENO_BIN || "deno",
    [
      "bench",
      "--no-config",
      "--no-check",
      "--no-npm",
      "--cached-only",
      "--allow-read=.",
      "--allow-hrtime",
      "generation.bench.js",
    ],
    { cwd: plugin, stdio: "inherit" }
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
