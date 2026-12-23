import { describe, it, expect, vi } from "vitest";
import React from "react";
import { TemplateModuleInternal } from "../../../../common/src/template/internal/types.js";
import {
  ServerRenderTemplate,
  TemplateProps,
  Manifest,
} from "../../../../common/src/template/types.js";
import { generateTemplateResponses } from "./templateUtils.js";
import path from "node:path";
import { ProjectStructure } from "../../../../common/src/project/structure.js";

const baseTemplateModule: TemplateModuleInternal<any, any> = {
  path: "path",
  filename: "filename",
  templateName: "template",
  config: {
    name: "name",
    hydrate: false,
    templateType: "entity",
  },
  getPath: () => {
    return "path";
  },
  default: () => <div></div>,
};

const manifest: Manifest = {
  serverPaths: {},
  redirectPaths: {},
  clientPaths: {},
  renderPaths: {},
  projectStructure: new ProjectStructure().config,
  bundlerManifest: {},
};

const baseProps: TemplateProps = {
  document: {},
  __meta: {
    mode: "development",
  },
};

const serverRenderTemplate: ServerRenderTemplate = {
  render: () => {
    return Promise.resolve("");
  },
  getIndexHtml: async () => {
    return `<!DOCTYPE html>
      <html lang="<!--app-lang-->">
        <head></head>
        <body>
          <div id="reactele"><!--REPLACE-ME></div>
        </body>
      </html>`;
  },
  getReplacementTag: async () => {
    return "<!--REPLACE-ME>";
  },
  indexHtml: "",
  replacementTag: "",
};

describe("generateResponses", () => {
  it("calls transformProps when transformProps is defined", async () => {
    const fn = vi.fn((props) => props);
    await generateTemplateResponses(
      { ...baseTemplateModule, transformProps: fn },
      baseProps,
      {
        client: path.join(process.cwd(), "src/common/src/template/internal/_client.tsx"),
        server: serverRenderTemplate,
      },
      manifest
    );
    expect(fn).toHaveBeenCalled();
  });

  it("calls getRedirects when getRedirects is defined", async () => {
    const fn = vi.fn();
    await generateTemplateResponses(
      { ...baseTemplateModule, getRedirects: fn },
      baseProps,
      {
        client: path.join(process.cwd(), "src/common/src/template/internal/_client.tsx"),
        server: serverRenderTemplate,
      },
      manifest
    );
    expect(fn).toHaveBeenCalled();
  });

  it("indexes styles once per manifest and isolates builds with identical filenames", async () => {
    const file = "assets/server/template.js";
    const readEntry = vi.fn(() => ({ file, isEntry: true, css: ["first.css"] }));
    const first = {
      ...manifest,
      serverPaths: { name: file, other: "assets/server/other.js" },
      bundlerManifest: {
        shared: { file, css: ["ignored.css"] },
        get template() {
          return readEntry();
        },
        other: { file: "assets/server/other.js", isEntry: true, css: ["other.css"] },
      },
    };
    const second = {
      ...first,
      bundlerManifest: { template: { file, isEntry: true, css: ["second.css"] } },
    };
    const render = async (build: Manifest, name = "name") => {
      const result = await generateTemplateResponses(
        { ...baseTemplateModule, config: { ...baseTemplateModule.config, name } },
        baseProps,
        { client: "", server: serverRenderTemplate },
        build
      );
      return result.content;
    };

    expect(await render(first)).toContain('href="/first.css"');
    expect(await render(first, "other")).toContain('href="/other.css"');
    expect(await render(second)).toContain('href="/second.css"');
    expect(await render(first)).toContain('href="/first.css"');
    expect(readEntry).toHaveBeenCalledTimes(1);
    expect(await render({ ...first, bundlerManifest: undefined })).not.toContain(
      'rel="stylesheet"'
    );
  });

  it.each([
    { description: "scoped template", folder: "fr", extension: "jsx" },
    { description: "root template fallback", folder: "", extension: "tsx" },
  ])(
    "injects the stylesheet for the $description from the manifest",
    async ({ folder, extension }) => {
      const templatePath = path.join("site", "pages", folder, `template.${extension}`);
      const stylesheet = "bundles/static/template.css";
      const result = await generateTemplateResponses(
        baseTemplateModule,
        baseProps,
        { client: "", server: serverRenderTemplate },
        {
          ...manifest,
          projectStructure: new ProjectStructure({
            rootFolders: { source: "site" },
            subfolders: { templates: "pages" },
            scope: "fr",
          }).config,
          serverPaths: { name: "bundles/server/template.js" },
          bundlerManifest: {
            [templatePath]: {
              file: "bundles/server/template.js",
              src: templatePath,
              isEntry: true,
              css: [stylesheet],
            },
          },
        }
      );

      expect(result.content).toContain(`<link rel="stylesheet" href="/${stylesheet}"/>`);
    }
  );
});
