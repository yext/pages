import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { normalizePath, type Rolldown } from "vite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectStructure } from "../../common/src/project/structure.js";
import { getModuleInfoFromModuleName } from "../../dev/server/ssr/findMatchingModule.js";
import { buildModules } from "./plugin.js";
import { findUnwrappedTailwindBase } from "./tailwind.js";

describe("widget builds", () => {
  const cwd = process.cwd();
  const project = new ProjectStructure({ scope: "brand" });
  let site: string;

  beforeEach(() => {
    site = fs.mkdtempSync(path.join(os.tmpdir(), "pages-widgets-"));
    process.chdir(site);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.chdir(cwd);
    fs.rmSync(site, { recursive: true, force: true });
  });

  function write(file: string, contents: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents);
    return path.resolve(file);
  }

  it("uses the scoped widget and its PostCSS config in both dev and production", async () => {
    const scoped = write(
      "src/modules/brand/Search/Entry.tsx",
      `
      import "./styles.css";
      export const config = {name: "locator"};
      const Search: Module = () => <span>{__WIDGET_TEXT__}</span>;
      export default Search;
    `
    );
    const postCssPath = write(
      "src/modules/brand/Search/postcss.config.cjs",
      `
      module.exports = { plugins: [{
        postcssPlugin: "test-scoped",
        AtRule: { tailwind(rule) { rule.remove(); } },
        Declaration(decl) {
          if (decl.prop === "--color") decl.value = "scoped-color";
        }
      }] };
    `
    );
    write("src/modules/brand/Search/styles.css", "@tailwind base; .widget { --color: original; }");
    // A shadowed entry must not need component type resolution.
    write("src/modules/Other/Default.tsx", 'export const config = {name: "locator"};');
    const expected = { moduleName: "locator", modulePath: scoped, postCssPath };
    await expect(getModuleInfoFromModuleName("LOCATOR", project)).resolves.toEqual(expected);
    await expect(getModuleInfoFromModuleName("search", project)).resolves.toEqual(expected);

    fs.symlinkSync(path.join(cwd, "node_modules"), "node_modules", "junction");
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    await buildModules(project, {
      define: { __WIDGET_TEXT__: JSON.stringify("Scoped widget") },
      build: { rolldownOptions: { output: { banner: "globalThis.__SITE_ONLY__ = true;" } } },
    });
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining("styles.css contains an unwrapped @tailwind base")
    );
    const code = fs.readFileSync("dist/modules/locator.umd.js", "utf8");
    expect(code).not.toContain("__SITE_ONLY__");
    expect(code).toContain("Scoped widget");
    expect(code).toContain("scoped-color");
  });

  it.each([undefined, true])(
    "preserves widget import.meta diagnostics with emptyImportMeta set to %s",
    async (emptyImportMeta) => {
      write(
        "src/modules/Warnings/Entry.tsx",
        `
        import "./source.js";
        import "./load.js";
        export const config = { name: "widget" };
        const Widget: Module = () => <span>Widget</span>;
        export default Widget;
      `
      );
      // Long lines make Rolldown report the original span as offsets.
      const source = write(
        "src/modules/Warnings/source.js",
        `import.meta.url && console.log("${"x".repeat(10000)}");`
      );
      const loader = write(
        "src/modules/Warnings/load.js",
        `globalThis.filler = "${"x".repeat(10000)}"; void import("./lazy.js");`
      );
      write("src/modules/Warnings/lazy.js", 'console.log("Lazy module");');
      fs.symlinkSync(path.join(cwd, "node_modules"), "node_modules", "junction");

      const onLog = vi.fn<NonNullable<Rolldown.InputOptions["onLog"]>>();
      await buildModules(project, {
        build: { rolldownOptions: { checks: { emptyImportMeta }, onLog } },
      });

      const importMetaWarningIds = onLog.mock.calls
        .filter(([level, log]) => level === "warn" && log.code === "EMPTY_IMPORT_META")
        .map(([, log]) => log.id);
      if (emptyImportMeta) {
        expect(importMetaWarningIds).toEqual(
          expect.arrayContaining([
            normalizePath(source),
            normalizePath(loader),
            "\0vite/preload-helper.js",
          ])
        );
      } else {
        expect(importMetaWarningIds).toEqual([normalizePath(source)]);
      }
    }
  );

  it("keeps distinct names with the same filename and prefers entry names over folder aliases", async () => {
    write("src/modules/brand/Results/index.tsx", 'export const config = {name: "search"};');
    const other = write("src/modules/List/index.tsx", 'export const config = {name: "results"};');
    const jsx = write("src/modules/List/Details.jsx", "export default () => null;");
    await expect(getModuleInfoFromModuleName("Results", project)).resolves.toMatchObject({
      modulePath: other,
      moduleName: "results",
    });
    await expect(getModuleInfoFromModuleName("details", project)).resolves.toMatchObject({
      modulePath: jsx,
      moduleName: "Details",
    });
  });

  it("skips the CSS check when there are no widgets", async () => {
    const warning = vi.spyOn(console, "warn");
    write("src/site.css", "@tailwind base;");
    await buildModules(project, {});
    expect(warning).not.toHaveBeenCalled();
    expect(fs.existsSync("dist/modules")).toBe(false);
  });

  it("ignores comments, strings, other directives and base inside selectors", () => {
    write(
      "custom/style.css",
      `
      /* @tailwind base; */
      @tailwind utilities;
      .widget { content: "@tailwind base"; @media screen { @tailwind base; } }
    `
    );
    expect(findUnwrappedTailwindBase("custom")).toBeUndefined();
  });

  it("detects a global base even after a wrapped one and skips malformed CSS", () => {
    write("custom/invalid.css", ".invalid { @tailwind base;");
    write("custom/style.css", ".widget { @tailwind base; } @layer base { @tailwind  base; }");
    expect(findUnwrappedTailwindBase("custom")).toBe(path.join("custom", "style.css"));
  });
});
