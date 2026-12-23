import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { globSync } from "glob";
import type { ArtifactStructure, Asset } from "../../src/common/src/artifacts/internal/types.js";

const here = import.meta.dirname;

// Strip each configured root just as the artifact bundler does. Never give the
// plugin or browser a fallback to the full Vite output.
export function files(site: string, patterns: Asset[]) {
  const paths = new Map<string, string>();
  for (const { root, pattern } of patterns) {
    const cwd = join(site, root);
    for (const file of globSync(pattern ?? "**/*", { cwd, nodir: true, posix: true })) {
      paths.set(file, join(cwd, file));
    }
  }
  return paths;
}

export function buildFixture(site: string, plugin: string, legacy: boolean) {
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

  const config = join(site, legacy ? "sites-config/ci.json" : "dist/artifacts.json");
  const structure: ArtifactStructure = JSON.parse(readFileSync(config, "utf8")).artifactStructure;
  const pluginConfig = structure.plugins?.find((p) => p.event === "ON_PAGE_GENERATE");
  if (!pluginConfig) throw new Error("Missing page generator");
  const generator = files(site, pluginConfig.sourceFiles);
  for (const [file, source] of generator) {
    cpSync(source, join(plugin, file));
  }
  return { structure, generator };
}
