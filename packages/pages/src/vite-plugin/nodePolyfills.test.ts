import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { runInNewContext } from "node:vm";
import { build, createServer } from "vite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pagesNodePolyfills } from "./nodePolyfills.js";

describe("PagesJS polyfill resolution", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "pages-shims-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("prebundles path for the browser and keeps native path during SSR", async () => {
    writeFileSync(join(root, "entry.js"), 'export { basename } from "node:path";');
    const vite = await createServer({
      root,
      configFile: false,
      logLevel: "silent",
      plugins: [pagesNodePolyfills()],
      server: { middlewareMode: true, ws: false },
    });
    try {
      const ssr = await vite.ssrLoadModule("/entry.js");
      expect(ssr.basename).toBe(basename);
      const client = await vite.transformRequest("/entry.js");
      expect(client?.code).toContain("/.vite/deps/");
      expect(client?.code).not.toContain("node:path");
    } finally {
      await vite.close();
    }
  });

  // A bare shim import resolves relative to the module using the global.
  // Keep the consumer outside this workspace so pnpm cannot mask issue #81.
  it.each(["isolated", "older plugin", "sibling workspace"])(
    "bundles globals for dependencies (%s)",
    async (layout) => {
      const site = join(root, "site");
      const modules = join(site, "node_modules");
      mkdirSync(modules, { recursive: true });
      if (layout === "older plugin") {
        const older = join(modules, "vite-plugin-node-polyfills");
        mkdirSync(older);
        writeFileSync(
          join(older, "package.json"),
          JSON.stringify({ exports: { ".": "./index.js" } })
        );
      }

      const sibling = layout === "sibling workspace";
      const dependency = sibling ? join(root, "shared") : join(modules, "shared");
      mkdirSync(dependency);
      writeFileSync(
        join(dependency, "index.js"),
        `export const result = [
          Buffer.from("ready").toString("base64"), global === globalThis, process.browser
        ];`
      );
      const entry = join(site, "entry.js");
      writeFileSync(
        entry,
        `import { result } from "${sibling ? "../shared/index.js" : "shared/index.js"}";
        globalThis.result = result;`
      );

      const output = await build({
        root: site,
        configFile: false,
        logLevel: "silent",
        plugins: [pagesNodePolyfills()],
        build: {
          write: false,
          minify: false,
          rolldownOptions: { input: entry, output: { format: "iife" } },
        },
      });
      if (Array.isArray(output) || !("output" in output)) {
        throw new Error("Expected a single output");
      }
      // Run without Node globals so a missing shim cannot silently pass.
      const context = {};
      runInNewContext(output.output[0].code, context);
      expect(context).toMatchObject({ result: ["cmVhZHk=", true, true] });
    }
  );
});
