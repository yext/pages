import { getGeneratorBundlePatterns } from "../../common/src/artifacts/internal/bundles.js";
import path from "path";
import { ProjectStructure } from "../../common/src/project/structure.js";
import fs from "node:fs";
import {
  type FunctionModuleCollection,
  loadFunctions,
} from "../../common/src/function/internal/loader.js";
import { ArtifactsConfig, Plugin } from "../../common/src/artifacts/internal/types.js";

/**
 * Creates the artifacts.json file with the Generator plugin.
 *
 * @param artifactPath path to the artifacts.json file
 */
export const createArtifactsJson = async (
  artifactPath: string,
  projectStructure: ProjectStructure,
  functions?: FunctionModuleCollection
) => {
  const artifactsDir = path.dirname(artifactPath);
  if (!fs.existsSync(artifactsDir)) {
    fs.mkdirSync(artifactsDir, { recursive: true });
  }

  const artifactsConfig = await getArtifactsConfig(projectStructure, functions);

  fs.writeFileSync(artifactPath, JSON.stringify(artifactsConfig, null, "  "));
};

/**
 * Describes the generator, serverless functions and public assets for deployment.
 */
export const getArtifactsConfig = async (
  projectStructure: ProjectStructure,
  functions?: FunctionModuleCollection
): Promise<ArtifactsConfig> => {
  const { rootFolders, subfolders } = projectStructure.config;
  const { assets, clientBundle, renderBundle, modules } = subfolders;
  const root = rootFolders.dist;
  // Standalone generation has no build output to validate, so load the source modules.
  const functionModules =
    functions ??
    (await loadFunctions(
      path.join(rootFolders.source, subfolders.serverlessFunctions),
      projectStructure
    ));

  const plugins = [getGeneratorPlugin(projectStructure)];
  for (const { config, slug } of functionModules.values()) {
    plugins.push({
      pluginName: config.name,
      event: config.event,
      functionName: config.functionName,
      apiPath: config.event === "API" ? slug.production : undefined,
      sourceFiles: [
        {
          root: path.join(root, subfolders.serverlessFunctions, config.name),
          pattern: "*{.js,.ts}",
        },
      ],
    });
  }

  return {
    artifactStructure: {
      // Never publish the whole assets tree. It also contains the generator and server modules.
      assets: [
        { root, pattern: `${assets}/{${clientBundle},${subfolders.static}}/**/*` },
        { root, pattern: `${assets}/${renderBundle}/_client.*.js` },
        { root: `${root}/public_assets`, pattern: "**/*" },
        { root, pattern: `${modules}/**/*` },
      ],
      plugins,
    },
  };
};

const getGeneratorPlugin = (projectStructure: ProjectStructure): Plugin => {
  const { rootFolders, subfolders } = projectStructure.config;

  return {
    pluginName: "PagesGenerator",
    sourceFiles: [
      {
        root: `${rootFolders.dist}/${subfolders.plugin}`,
        pattern: "*{.ts,.json}",
      },
      ...getGeneratorBundlePatterns(subfolders).map((pattern) => ({
        root: rootFolders.dist,
        pattern,
      })),
    ],
    event: "ON_PAGE_GENERATE",
    functionName: "PagesGenerator",
  };
};
