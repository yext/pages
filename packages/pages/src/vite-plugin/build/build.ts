import type { Plugin, Rolldown, UserConfig } from "vite";
import { startServerBuild, discoverInputs } from "./buildStart/buildStart.js";
import { serverChunksDir } from "../../common/src/artifacts/internal/bundles.js";
import { finalizeBuild } from "./closeBundle/closeBundle.js";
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
  let buildingApp = false;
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
    async buildApp(builder) {
      const { ssr, client } = builder.environments;
      // The SSR build cleans dist and emits the plugin. Build serially because
      // both environments emit assets into the same content-hashed directory.
      buildingApp = true;
      try {
        await builder.build(ssr);
        await builder.build(client);
      } finally {
        buildingApp = false;
      }
      if (!ssr.manifest || !client.manifest) {
        throw new Error("PagesJS requires both server and client build manifests.");
      }

      const functions = await buildServerlessFunctions(projectStructure, external);
      await buildModules(projectStructure, siteConfig);
      await finalizeBuild(
        projectStructure,
        { server: ssr.manifest, client: client.manifest },
        functions,
        pluginFilesizeLimit,
        pluginTotalFilesizeLimit
      );
    },
    config: async (config): Promise<UserConfig> => {
      siteConfig = config;
      const entries = await discoverInputs(
        projectStructure.getTemplatePaths(),
        projectStructure.getRedirectPaths(),
        projectStructure
      );
      return {
        builder: { sharedConfigBuild: true },
        ssr: { target: "webworker" },
        environments: {
          client: { build: { manifest: true, rolldownOptions: { input: entries.client } } },
          ssr: {
            resolve: {
              noExternal: true,
              conditions: ["worker", "webworker", "module", "development|production"],
            },
            build: {
              emitAssets: true,
              minify: "oxc",
              manifest: ".vite/server.json",
              rolldownOptions: {
                input: entries.server,
                output: {
                  chunkFileNames: `${subfolders.assets}/${serverChunksDir}/[name]-[hash].js`,
                },
              },
            },
          },
        },
        envDir: envVarConfig.envVarDir,
        envPrefix: envVarConfig.envVarPrefix,
        resolve: {
          dedupe: ["react", "react-dom"],
        },
        publicDir: false,
        // Keep building with warnings for legacy styles such as nested @keyframes.
        css: { lightningcss: { errorRecovery: true } },
        build: {
          target: "es2022",
          outDir: projectStructure.config.rootFolders.dist,
          emptyOutDir: false,
          rolldownOptions: {
            preserveEntrySignatures: "strict",
            output: {
              intro,
              // The same stylesheet can have different chunk names in the two graphs.
              // A content-only name lets both point at the same emitted file.
              assetFileNames: (asset) =>
                asset.names.some((name) => name.endsWith(".css"))
                  ? `${subfolders.assets}/${subfolders.static}/[hash][extname]`
                  : `${subfolders.assets}/${subfolders.static}/[name]-[hash][extname]`,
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
    buildStart() {
      if (!buildingApp) {
        this.error(
          "PagesJS requires both environments. Use pages build, vite build or (await createBuilder()).buildApp()."
        );
      }
      if (this.environment.name === "ssr") startServerBuild(this, projectStructure);
    },
  };
};
