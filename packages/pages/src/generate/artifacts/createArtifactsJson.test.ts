import { describe, it, expect } from "vitest";
import { ArtifactsConfig } from "../../common/src/artifacts/internal/types.js";
import { ProjectStructure } from "../../common/src/project/structure.js";
import { getArtifactsConfig } from "./createArtifactsJson.js";

describe("createArtifactsJson - getArtifactsConfig", () => {
  const projectStructure = new ProjectStructure();

  it("creates the proper default artifact structure", async () => {
    const expected: ArtifactsConfig = {
      artifactStructure: {
        assets: [
          {
            root: "dist",
            pattern: "assets/{client,static}/**/*",
          },
          {
            root: "dist",
            pattern: "assets/render/_client.*.js",
          },
          {
            root: "dist/public_assets",
            pattern: "**/*",
          },
          {
            root: "dist",
            pattern: "modules/**/*",
          },
        ],
        plugins: [
          {
            pluginName: "PagesGenerator",
            sourceFiles: [
              {
                root: "dist/plugin",
                pattern: "*{.ts,.json}",
              },
              {
                root: "dist",
                pattern: "assets/{server,ssr,renderer,redirect}/**/*.js",
              },
              {
                root: "dist",
                pattern: "assets/render/_server.*.js",
              },
            ],
            event: "ON_PAGE_GENERATE",
            functionName: "PagesGenerator",
          },
        ],
      },
    };

    await expect(getArtifactsConfig(projectStructure)).resolves.toEqual(expected);
  });
});
