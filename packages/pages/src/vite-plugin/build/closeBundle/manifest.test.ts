import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { ProjectStructure } from "../../../common/src/project/structure.js";
import type { TemplateModuleCollection } from "../../../common/src/template/loader/loader.js";
import { type BuildManifests, generateManifestFile, indexBuildManifests } from "./manifest.js";

it("keeps scoped aliases and resolves ordered styles separately in each environment", () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "pages-manifest-"));
  const project = new ProjectStructure({
    rootFolders: { dist },
    subfolders: { serverBundle: "ssr/pages", clientBundle: "browser", renderBundle: "shell" },
    scope: "fr",
  });
  const source = "src/templates/fr/store.detail.jsx";
  const manifests: BuildManifests = {
    server: {
      [source]: {
        isEntry: true,
        name: "ssr/pages/store.detail",
        file: "store.123.js",
        css: ["template.css"],
        imports: ["shared"],
        dynamicImports: ["lazy"],
      },
      home: { isEntry: true, name: "ssr/pages/home", file: "home.123.js" },
      redirect: { isEntry: true, name: "redirect/closed", file: "closed.123.js" },
      render: { isEntry: true, name: "shell/_server", file: "server.js", css: ["shell.css"] },
      shared: { file: "ssr.js", css: ["shared.css"], imports: [source] },
      lazy: { file: "lazy.js", name: "ssr/pages/lazy", css: ["lazy.css"] },
    },
    client: {
      store: {
        isEntry: true,
        name: "browser/store.detail",
        file: "browser.js",
        imports: ["shared"],
      },
      shared: { file: "common.js", css: ["shared.css", "browser.css"] },
      render: { isEntry: true, name: "shell/_client", file: "client.js", css: ["hydrate.css"] },
    },
  };
  const templates: TemplateModuleCollection = new Map();
  for (const [name, templateName, filename, hydrate] of [
    ["store", "store.detail", "store.123.js", true],
    ["home", "home", "home.123.js", false],
  ] as const) {
    templates.set(name, {
      path: path.join(dist, filename),
      filename,
      templateName,
      config: { name, hydrate, templateType: "static" },
      getPath: () => name,
    });
  }

  try {
    const index = indexBuildManifests(manifests, project);
    expect(Object.keys(index.templates)).toEqual(["store.detail", "home"]);
    expect(index.redirects.closed.chunk.file).toBe("closed.123.js");
    generateManifestFile(templates, new Map(), project, index);
    const result = JSON.parse(fs.readFileSync(path.join(dist, "plugin", "manifest.json"), "utf8"));
    expect(result.serverPaths).toEqual({ store: "store.123.js", home: "home.123.js" });
    expect(result.clientPaths).toEqual({ "store.detail": "browser.js" });
    expect(result.renderPaths).toEqual({ _server: "server.js", _client: "client.js" });
    expect(result.bundlerManifest).toEqual({
      ...manifests.server,
      [source]: {
        ...manifests.server[source],
        css: ["template.css", "shared.css", "shell.css", "browser.css", "hydrate.css"],
      },
      home: { ...manifests.server.home, css: ["shell.css"] },
    });
    expect(manifests.server[source].css).toEqual(["template.css"]);
  } finally {
    fs.rmSync(dist, { recursive: true, force: true });
  }
});
