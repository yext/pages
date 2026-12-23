import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { globSync } from "glob";
import type { ArtifactStructure, Asset } from "../../src/common/src/artifacts/internal/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const deno = process.env.DENO_BIN || "deno";
const version = "1.46.3";
const requireFromFixture = createRequire(import.meta.url);
const react = requireFromFixture("react/package.json").version;
const reactDom = requireFromFixture("react-dom/package.json").version;

test("uses the requested Node and React versions", () => {
  console.log(`Node ${process.versions.node}, React ${react}, React DOM ${reactDom}`);
  const { EXPECTED_NODE_MAJOR, EXPECTED_REACT_MAJOR } = process.env;
  if (EXPECTED_NODE_MAJOR) {
    expect(process.versions.node.split(".")[0]).toBe(EXPECTED_NODE_MAJOR.split(".")[0]);
  }
  if (EXPECTED_REACT_MAJOR) {
    expect(react.split(".")[0]).toBe(EXPECTED_REACT_MAJOR);
  }
  expect(reactDom).toBe(react);
});

// Strip each configured root just as the artifact bundler does. Never give the
// plugin or browser a fallback to the full Vite output.
function files(site: string, patterns: Asset[]) {
  const paths = new Map<string, string>();
  for (const { root, pattern } of patterns) {
    const cwd = join(site, root);
    for (const file of globSync(pattern ?? "**/*", { cwd, nodir: true, posix: true })) {
      paths.set(file, join(cwd, file));
    }
  }
  return paths;
}

function stage(site: string, plugin: string, legacy: boolean) {
  cpSync(join(here, "site"), site, { recursive: true });
  // Browser is deliberately listed first so the worker build must omit that condition.
  const probe = join(site, "node_modules", "test-runtime-target");
  mkdirSync(probe, { recursive: true });
  writeFileSync(
    join(probe, "package.json"),
    JSON.stringify({
      name: "test-runtime-target",
      type: "module",
      exports: {
        ".": { browser: "./browser.js", worker: "./worker.js", default: "./fallback.js" },
      },
    })
  );
  for (const target of ["worker", "fallback"]) {
    writeFileSync(join(probe, target + ".js"), `export const target = "${target}";`);
  }
  writeFileSync(join(probe, "browser.css"), "button { color: rgb(93, 52, 18); }");
  writeFileSync(
    join(probe, "browser.js"),
    'import "./browser.css"; export const target = "browser";'
  );
  if (legacy) {
    mkdirSync(join(site, "sites-config"));
    writeFileSync(join(site, "sites-config/ci.json"), '{"artifactStructure":{}}');
  } else {
    writeFileSync(join(site, "config.yaml"), "{}");
  }
  execFileSync(process.execPath, [join(here, "../../dist/bin/spawn.js"), "build"], {
    cwd: site,
    stdio: "inherit",
  });

  const metadata = join(site, legacy ? "sites-config/features.json" : "dist/templates.json");
  const { features } = JSON.parse(readFileSync(metadata, "utf8"));
  expect(features).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: "store",
        templateType: "JS",
        streamId: "stores",
        entityPageSet: {},
      }),
      expect.objectContaining({ name: "home", templateType: "JS", staticPage: {} }),
    ])
  );

  const config = join(site, legacy ? "sites-config/ci.json" : "dist/artifacts.json");
  const structure: ArtifactStructure = JSON.parse(readFileSync(config, "utf8")).artifactStructure;
  const generators = structure.plugins?.filter((p) => p.event === "ON_PAGE_GENERATE") ?? [];
  expect(generators).toHaveLength(1);
  expect(generators[0]).toMatchObject({
    pluginName: "PagesGenerator",
    functionName: "PagesGenerator",
  });
  const generator = files(site, generators[0].sourceFiles);
  for (const [file, source] of generator) {
    cpSync(source, join(plugin, file));
  }
  for (const file of ["invoke.js", "worker.js"]) {
    cpSync(join(here, file), join(plugin, file));
  }
  const api = structure.plugins?.find((p) => p.event === "API" && p.apiPath === "status");
  if (!api) throw new Error("Missing status function");
  const apiDir = join(site, "published-api");
  for (const [file, source] of files(site, api.sourceFiles)) {
    cpSync(source, join(apiDir, file));
  }
  return { assets: files(site, structure.assets), generator, apiDir };
}

function input(feature: string, document = {}, pathOverride?: string) {
  return { feature, streamOutput: { __: { name: feature }, ...document }, pathOverride };
}

for (const legacy of [false, true]) {
  test.describe(legacy ? "ci.json" : "artifacts.json", () => {
    let assets: Map<string, string>;
    let generator: Map<string, string>;
    let plugin: string;
    let apiDir: string;

    test.beforeAll(() => {
      const info = test.info();
      const installed = execFileSync(deno, ["--version"], { encoding: "utf8" });
      expect(installed.split(" ")[1], `Set DENO_BIN to Deno ${version}`).toBe(version);
      plugin = info.outputPath("plugin");
      ({ assets, generator, apiDir } = stage(info.outputPath("site"), plugin, legacy));
    });

    test("keeps the public files and generator bundles disjoint", () => {
      const publicFiles = new Set(assets.values());
      expect([...generator.values()].filter((file) => publicFiles.has(file))).toEqual([]);
      const manifest = JSON.parse(readFileSync(join(plugin, "manifest.json"), "utf8"));
      for (const file of [
        ...Object.values<string>(manifest.serverPaths),
        ...Object.values<string>(manifest.redirectPaths),
        manifest.renderPaths._server,
        "assets/renderer/templateRenderer.js",
      ]) {
        expect(generator.has(file), file).toBe(true);
        expect(assets.has(file), file).toBe(false);
      }
      for (const file of [
        ...Object.values<string>(manifest.clientPaths),
        manifest.renderPaths._client,
      ]) {
        expect(assets.has(file), file).toBe(true);
        expect(generator.has(file), file).toBe(false);
      }
      expect([...generator.keys()].some((file) => file.startsWith("assets/ssr/"))).toBe(true);
      expect([...generator.keys()].some((file) => file.endsWith(".css"))).toBe(false);
    });

    test("inherits only the site's external dependencies for HTTP functions", () => {
      const renderer = join(plugin, "assets/renderer/templateRenderer.js");
      expect(readFileSync(renderer, "utf8")).toContain("__SITE_ONLY__");
      const code = readFileSync(join(apiDir, "mod.ts"), "utf8");
      expect(code).toMatch(/from ["']node:path["']/);
      expect(code).not.toContain("__SITE_ONLY__");
    });

    test("executes the standalone HTTP function in Deno", () => {
      const response = execFileSync(
        deno,
        ["run", "--no-config", "--no-check", "--no-npm", "--cached-only", "--allow-read=.", "-"],
        {
          cwd: apiDir,
          input: 'import status from "./mod.ts"; console.log(JSON.stringify(await status()));',
          encoding: "utf8",
          timeout: 15_000,
        }
      );
      expect(JSON.parse(response)).toEqual({ statusCode: 200, body: "cmVhZHk=", headers: {} });
    });

    test("mounts the standalone UMD module from published assets", async ({ page }) => {
      const path = assets.get("modules/Status.umd.js");
      if (!path) throw new Error("Missing Status module");
      await page.setContent('<div id="Status"></div>');
      await page.addScriptTag({ path });
      await expect(page.locator("#Status output")).toHaveText("Module loaded");
    });

    function generate(...inputs: ReturnType<typeof input>[]) {
      const result = execFileSync(
        deno,
        [
          "run",
          "--no-config",
          "--no-check",
          "--no-npm",
          "--cached-only",
          "--allow-read=.",
          "invoke.js",
          JSON.stringify(inputs),
        ],
        { cwd: plugin, encoding: "utf8", timeout: 15_000 }
      );
      return JSON.parse(result);
    }

    test("renders multiple documents with independent props and page metadata", () => {
      const [first, second] = generate(
        input("store", { name: "Boston", scope: "true" }, "preview/us/boston"),
        input("store", { name: "Denver" })
      );
      expect(first).toMatchObject({
        path: "stores/boston.html",
        redirects: ["old/boston"],
        authScope: "true",
      });
      expect(first.content).toContain(`data-react-version="${react}"`);
      expect(first.content).toContain("<title>Visit Boston</title>");
      expect(first.content).toContain("<h1>Boston</h1>");
      expect(first.content).toContain('src="../../logo.svg"');
      expect(second).toMatchObject({
        path: "stores/denver.html",
        redirects: ["old/denver"],
        authScope: "",
      });
      expect(second.content).toContain("<h1>Denver</h1>");
      expect(second.content).not.toContain("Boston");
    });

    test("supports static HTML without hydration and custom text rendering", () => {
      const [home, robots] = generate(input("home"), input("robots"));
      expect(home.path).toBe("index.html");
      expect(home.content).toContain("<h1>All stores</h1>");
      const styles = [...home.content.matchAll(/rel="stylesheet" href="\/([^"]+)"/g)];
      expect(styles).toHaveLength(1);
      expect(assets.has(styles[0][1])).toBe(true);
      expect(home.content).not.toContain("<script");
      expect(robots).toMatchObject({ path: "robots.txt", content: "User-agent: *\nAllow: /" });
    });

    test("returns permanent and temporary redirect sources", () => {
      const [redirect] = generate(input("closed", { slug: "old", alias: "alias" }));
      expect(redirect).toEqual({
        destination: "index.html",
        sources: [
          { source: "old", statusCode: 301 },
          { source: "alias", statusCode: 302 },
        ],
      });
    });

    test("hydrates the server HTML using only published assets", async ({ page }) => {
      const [store] = generate(input("store", { name: "Boston" }));
      expect(store.content).toContain("<h1>Boston</h1>");
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await page.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (url.origin === "https://site.test") {
          if (url.pathname === "/" + store.path) {
            return route.fulfill({ contentType: "text/html", body: store.content });
          }
          const path = assets.get(url.pathname.slice(1));
          if (path) return route.fulfill({ path });
        }
        errors.push(`Unexpected request: ${url}`);
        return route.abort();
      });
      await page.goto(`https://site.test/${store.path}`);
      await expect(page.getByRole("heading")).toHaveCSS("color", "rgb(12, 34, 56)");
      await expect(page.getByRole("img")).toHaveJSProperty("naturalWidth", 16);
      const button = page.getByRole("button");
      await expect(button).toHaveCSS("color", "rgb(93, 52, 18)");
      await expect(button).toHaveText("boston: 0");
      await button.click();
      await expect(button).toHaveText("boston: 1");
      expect(errors).toEqual([]);
    });
  });
}
