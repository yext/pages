import { getGeneratorBundlePatterns } from "../../common/src/artifacts/internal/bundles.js";
import path from "path";
import { ProjectStructure } from "../../common/src/project/structure.js";
import fs from "node:fs";
import { loadFunctions } from "../../common/src/function/internal/loader.js";
import { ArtifactsConfig, Plugin } from "../../common/src/artifacts/internal/types.js";

/**
 * Creates the artifacts.json file with the Generator plugin.
 *
 * @param artifactPath path to the artifacts.json file
 */
export const createArtifactsJson = async (
  artifactPath: string,
  projectStructure: ProjectStructure
) => {
  const artifactsDir = path.dirname(artifactPath);
  if (!fs.existsSync(artifactsDir)) {
    fs.mkdirSync(artifactsDir, { recursive: true });
  }

  const artifactsConfig = await getArtifactsConfig(projectStructure);

  fs.writeFileSync(artifactPath, JSON.stringify(artifactsConfig, null, "  "));
};

/**
 * Does the work of actually adding or replacing the Generator plugin.
 */
export const getArtifactsConfig = async (
  projectStructure: ProjectStructure
): Promise<ArtifactsConfig> => {
  const { rootFolders, subfolders } = projectStructure.config;
  const { assets, clientBundle, renderBundle, modules } = subfolders;
  const root = rootFolders.dist;
  const artifactConfig: ArtifactsConfig = {
    artifactStructure: {
      // Never publish the whole assets tree. It also contains the generator and server modules.
      assets: [
        { root, pattern: `${assets}/{${clientBundle},${subfolders.static}}/**/*` },
        { root, pattern: `${assets}/${renderBundle}/_client.*.js` },
        { root: `${root}/public_assets`, pattern: "**/*" },
        { root, pattern: `${modules}/**/*` },
      ],
      plugins: [getGeneratorPlugin(projectStructure)],
    },
  };

  // add any user-defined functions
  const functionModules = await loadFunctions(
    path.join(rootFolders.source, subfolders.serverlessFunctions),
    projectStructure
  );
  functionModules.forEach((functionModule) => {
    const newEntry: Plugin = {
      pluginName: functionModule.config.name,
      event: functionModule.config.event,
      functionName: functionModule.config.functionName,
      apiPath: functionModule.config.event === "API" ? functionModule.slug.production : undefined,
      sourceFiles: [
        {
          root: path.join(
            rootFolders.dist,
            subfolders.serverlessFunctions,
            functionModule.config.name
          ),
          pattern: "*{.js,.ts}",
        },
      ],
    };

    if (artifactConfig.artifactStructure.plugins) {
      const functionPluginIndex = artifactConfig.artifactStructure.plugins.findIndex((plugin) => {
        return plugin.pluginName === functionModule.config.name;
      });

      if (functionPluginIndex !== -1) {
        artifactConfig.artifactStructure.plugins[functionPluginIndex] = newEntry;
      } else {
        artifactConfig.artifactStructure.plugins?.push(newEntry);
      }
    }
  });

  return artifactConfig;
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
