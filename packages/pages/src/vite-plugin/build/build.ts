import type { Plugin, Rolldown, UserConfig } from "vite";
import buildStart, { discoverInputs } from "./buildStart/buildStart.js";
import closeBundle from "./closeBundle/closeBundle.js";
import { ProjectStructure } from "../../common/src/project/structure.js";
import { processEnvVariables } from "../../util/processEnvVariables.js";
import { buildServerlessFunctions } from "../serverless-functions/plugin.js";
import { buildModules } from "../modules/plugin.js";

const intro = `
var global = globalThis;
`;

/**
 * This plugin defines how to build the project for production. It bundles
 * assets, copies Yext plugin files that execute the bundled assets in a Deno
 * environment, and puts them all in an output directory.
 */
export const build = async (
  projectStructure: ProjectStructure,
  pluginFilesizeLimit: number,
  pluginTotalFilesizeLimit: number
): Promise<Plugin> => {
  const { envVarConfig, subfolders } = projectStructure.config;
  let siteConfig: UserConfig;
  let external: Rolldown.ExternalOption | undefined;

  return {
    name: "vite-plugin:build",
    apply: "build",
    configResolved(config) {
      // Vite normalizes both rollupOptions and rolldownOptions here. Keep the
      // site's inputs, output options and plugins out of standalone functions.
      external = config.build.rolldownOptions.external;
    },
    /**
     * Vite builds a single bundle. We need multiple bundles: GenerationPlugin (server), renderer, client,
     * serverless functions. The user's package.json scripts will invoke the Vite CLI to execute the server
     * build. We then use this hook to kick off builds for the other bundles.
     *
     * Note that writeBundle executes before the main server plugin is bundled.
     */
    writeBundle: {
      sequential: true,
      handler: async (): Promise<void> => {
        await buildServerlessFunctions(projectStructure, external);
        await buildModules(projectStructure, siteConfig);
      },
    },
    config: async (config): Promise<UserConfig> => {
      // Save the evaluated site config before adding the template entry points.
      siteConfig = config;
      return {
        envDir: envVarConfig.envVarDir,
        envPrefix: envVarConfig.envVarPrefix,
        resolve: {
          dedupe: ["react", "react-dom"],
          conditions: ["worker", "webworker"],
        },
        publicDir: false,
        // Keep building with warnings for legacy styles such as nested @keyframes.
        css: { lightningcss: { errorRecovery: true } },
        build: {
          target: "es2022",
          outDir: projectStructure.config.rootFolders.dist,
          manifest: true,
          rolldownOptions: {
            input: await discoverInputs(
              projectStructure.getTemplatePaths(),
              projectStructure.getRedirectPaths(),
              projectStructure
            ),
            preserveEntrySignatures: "strict",
            output: {
              intro,
              assetFileNames: `${subfolders.assets}/${subfolders.static}/[name]-[hash][extname]`,
              chunkFileNames: `${subfolders.assets}/${subfolders.static}/[name]-[hash].js`,
              sanitizeFileName: false,
              entryFileNames: `${subfolders.assets}/[name].[hash].js`,
            },
          },
          reportCompressedSize: false,
          assetsDir: subfolders.assets,
        },
        define: processEnvVariables(envVarConfig.envVarPrefix),
      };
    },
    buildStart: buildStart(projectStructure),
    closeBundle: closeBundle(projectStructure, pluginFilesizeLimit, pluginTotalFilesizeLimit),
  };
};
